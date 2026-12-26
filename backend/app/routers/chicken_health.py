"""Riwayat kesehatan ayam berbasis event (sakit / pengobatan / pulih / mati).

Catatan disimpan per kejadian dan daftar selalu disusun dari data terbaru
(`date` desc, `id` desc). Bila event tertaut ke ayam di register, kode & nama
ayam disalin sebagai snapshot; status ayam di register ikut disesuaikan
berdasarkan event kesehatan terbaru untuk ayam tersebut.
"""

from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.auth import get_current_active_user, require_editor
from app.database import get_db
from app.models import Chicken, ChickenHealthRecord, User
from app.schemas import (
    ChickenHealthBulkCreate,
    ChickenHealthCreate,
    ChickenHealthResponse,
    ChickenHealthUpdate,
)

router = APIRouter(prefix="/api/chicken-health", tags=["Chicken Health"])

EVENT_TYPES = ("sakit", "pengobatan", "pulih", "mati")
# Event yang menentukan status ayam di Register (event terbaru yang menang).
STATUS_EVENTS = {"sakit": "sakit", "pulih": "aktif", "mati": "mati"}


def _clean_text(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    text = value.strip()
    return text or None


def _validate_event_type(value: Optional[str]) -> str:
    if value not in EVENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Event harus salah satu dari: {', '.join(EVENT_TYPES)}",
        )
    return value


def _get_record(db: Session, record_id: int) -> ChickenHealthRecord:
    record = (
        db.query(ChickenHealthRecord)
        .filter(ChickenHealthRecord.id == record_id)
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Catatan kesehatan tidak ditemukan")
    return record


def _resolve_chicken(db: Session, chicken_id: Optional[int]) -> Optional[Chicken]:
    if chicken_id is None:
        return None
    chicken = db.query(Chicken).filter(Chicken.id == chicken_id).first()
    if not chicken:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ayam tidak ditemukan di register",
        )
    return chicken


def _latest_status_event(
    db: Session, chicken_id: int
) -> Optional[ChickenHealthRecord]:
    """Event sakit/pulih/mati terbaru untuk satu ayam (penentu status)."""
    return (
        db.query(ChickenHealthRecord)
        .filter(
            ChickenHealthRecord.chicken_id == chicken_id,
            ChickenHealthRecord.event_type.in_(tuple(STATUS_EVENTS)),
        )
        .order_by(ChickenHealthRecord.date.desc(), ChickenHealthRecord.id.desc())
        .first()
    )


def _apply_latest_status(
    db: Session, chicken_id: int, fallback_aktif: bool = False
) -> None:
    """Samakan status ayam dengan event kesehatan terbaru.

    `fallback_aktif` dipakai saat event terbaru dihapus/diubah: bila tidak ada
    event status tersisa, ayam dikembalikan ke aktif (kecuali sudah terjual).
    """
    chicken = db.query(Chicken).filter(Chicken.id == chicken_id).first()
    if not chicken:
        return
    latest = _latest_status_event(db, chicken_id)
    if latest:
        new_status = STATUS_EVENTS[latest.event_type]
    elif fallback_aktif and chicken.status != "terjual":
        new_status = "aktif"
    else:
        return
    if chicken.status != new_status:
        chicken.status = new_status


def _can_delete(record: ChickenHealthRecord, current_user: User) -> bool:
    """Hapus hanya oleh pencatat atau admin (pola sama dengan hapus ayam)."""
    return current_user.role.value == "admin" or record.user_id == current_user.id


@router.post("/", response_model=ChickenHealthResponse)
def create_health_record(
    payload: ChickenHealthCreate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    event_type = _validate_event_type(payload.event_type)
    chicken = _resolve_chicken(db, payload.chicken_id)

    record = ChickenHealthRecord(
        user_id=current_user.id,
        chicken_id=chicken.id if chicken else None,
        chicken_code=chicken.code if chicken else None,
        chicken_name=(
            (chicken.name or "").strip() or None
            if chicken
            else _clean_text(payload.chicken_name)
        ),
        date=payload.date,
        event_type=event_type,
        symptoms=_clean_text(payload.symptoms),
        treatment=_clean_text(payload.treatment),
        notes=_clean_text(payload.notes),
    )
    db.add(record)
    db.flush()

    # Hanya event yang menjadi terbaru untuk ayam tsb yang mengubah status.
    if chicken and event_type in STATUS_EVENTS:
        latest = _latest_status_event(db, chicken.id)
        if latest and latest.id == record.id:
            _apply_latest_status(db, chicken.id)

    db.commit()
    db.refresh(record)
    return record


@router.post("/bulk", response_model=List[ChickenHealthResponse])
def create_health_records_bulk(
    payload: ChickenHealthBulkCreate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    """Catat satu event yang sama untuk beberapa ayam register sekaligus.

    Satu catatan dibuat per ayam (duplikat id diabaikan, urutan dipertahankan)
    agar status register & riwayat tiap ekor tetap akurat. Semua ayam
    divalidasi lebih dulu — bila ada yang tidak ditemukan, tidak ada catatan
    yang dibuat.
    """
    event_type = _validate_event_type(payload.event_type)
    ids = list(dict.fromkeys(payload.chicken_ids or []))
    if not ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Pilih minimal satu ayam",
        )
    if len(ids) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Maksimal 100 ayam sekaligus per catatan",
        )
    chickens = {
        c.id: c for c in db.query(Chicken).filter(Chicken.id.in_(ids)).all()
    }
    if any(cid not in chickens for cid in ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ayam tidak ditemukan di register",
        )

    symptoms = _clean_text(payload.symptoms)
    treatment = _clean_text(payload.treatment)
    notes = _clean_text(payload.notes)
    records: List[ChickenHealthRecord] = []
    for cid in ids:
        chicken = chickens[cid]
        record = ChickenHealthRecord(
            user_id=current_user.id,
            chicken_id=chicken.id,
            chicken_code=chicken.code,
            chicken_name=(chicken.name or "").strip() or None,
            date=payload.date,
            event_type=event_type,
            symptoms=symptoms,
            treatment=treatment,
            notes=notes,
        )
        db.add(record)
        records.append(record)
    db.flush()

    if event_type in STATUS_EVENTS:
        for cid in ids:
            _apply_latest_status(db, cid)

    db.commit()
    for record in records:
        db.refresh(record)
    return records


@router.get("/", response_model=List[ChickenHealthResponse])
def get_health_records(
    skip: int = 0,
    limit: int = 100,
    chicken_id: Optional[int] = None,
    event_type: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    # Ayam adalah aset kandang bersama → riwayat kesehatan terlihat semua
    # user login (meniru aturan register ayam).
    query = db.query(ChickenHealthRecord)
    if chicken_id is not None:
        query = query.filter(ChickenHealthRecord.chicken_id == chicken_id)
    if event_type:
        query = query.filter(ChickenHealthRecord.event_type == event_type)
    if start_date:
        query = query.filter(ChickenHealthRecord.date >= start_date)
    if end_date:
        # end_date inklusif seharian penuh (bukan tengah malam awal hari)
        query = query.filter(
            ChickenHealthRecord.date < end_date + timedelta(days=1)
        )
    return (
        query.order_by(
            ChickenHealthRecord.date.desc(), ChickenHealthRecord.id.desc()
        )
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.get("/{record_id}", response_model=ChickenHealthResponse)
def get_health_record(
    record_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    return _get_record(db, record_id)


@router.put("/{record_id}", response_model=ChickenHealthResponse)
def update_health_record(
    record_id: int,
    payload: ChickenHealthUpdate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    record = _get_record(db, record_id)
    update_data = payload.dict(exclude_unset=True)

    if "event_type" in update_data:
        update_data["event_type"] = _validate_event_type(update_data["event_type"])
    if "date" in update_data and update_data["date"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Tanggal event wajib diisi",
        )
    for field in ("symptoms", "treatment", "notes", "chicken_name"):
        if field in update_data:
            update_data[field] = _clean_text(update_data[field])

    old_chicken_id = record.chicken_id
    old_event_type = record.event_type
    old_was_latest = False
    if old_chicken_id and old_event_type in STATUS_EVENTS:
        latest = _latest_status_event(db, old_chicken_id)
        old_was_latest = bool(latest and latest.id == record.id)

    if "chicken_id" in update_data:
        new_chicken = _resolve_chicken(db, update_data["chicken_id"])
        update_data["chicken_id"] = new_chicken.id if new_chicken else None
        if new_chicken:
            # Snapshot kode/nama mengikuti ayam yang dipilih.
            update_data["chicken_code"] = new_chicken.code
            update_data["chicken_name"] = (new_chicken.name or "").strip() or None
        else:
            update_data["chicken_code"] = None
    elif record.chicken_id:
        # Ayam tertaut tidak berubah: label bebas tidak boleh menimpa nama ayam.
        update_data.pop("chicken_name", None)

    for field, value in update_data.items():
        setattr(record, field, value)
    db.flush()

    # 1) Bila event ini sebelumnya event status terbaru untuk ayam lama,
    #    hitung ulang status ayam lama dari event yang tersisa.
    if old_chicken_id and old_event_type in STATUS_EVENTS and old_was_latest:
        _apply_latest_status(db, old_chicken_id, fallback_aktif=True)

    # 2) Bila event sekarang adalah event status terbaru untuk ayamnya,
    #    terapkan status tersebut (kecuali sudah ditangani di langkah 1).
    already_handled = (
        record.chicken_id == old_chicken_id
        and old_event_type in STATUS_EVENTS
        and old_was_latest
    )
    if (
        record.chicken_id
        and record.event_type in STATUS_EVENTS
        and not already_handled
    ):
        latest = _latest_status_event(db, record.chicken_id)
        if latest and latest.id == record.id:
            _apply_latest_status(db, record.chicken_id)

    db.commit()
    db.refresh(record)
    return record


@router.delete("/{record_id}")
def delete_health_record(
    record_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    record = _get_record(db, record_id)
    if not _can_delete(record, current_user):
        raise HTTPException(
            status_code=403,
            detail="Hanya pencatat atau admin yang boleh menghapus catatan ini",
        )

    chicken_id = record.chicken_id
    was_latest = False
    if chicken_id and record.event_type in STATUS_EVENTS:
        latest = _latest_status_event(db, chicken_id)
        was_latest = bool(latest and latest.id == record.id)

    db.delete(record)
    db.flush()

    if was_latest and chicken_id:
        # Kembalikan status ke event terbaru yang tersisa (atau aktif).
        _apply_latest_status(db, chicken_id, fallback_aktif=True)

    db.commit()
    return {"message": "Catatan kesehatan dihapus"}
