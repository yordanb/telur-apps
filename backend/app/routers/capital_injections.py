from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import date, timedelta
import os
import uuid
from app.database import get_db
from app.auth import get_current_active_user, require_editor, can_view_all_data
from app.models import User, CashTransaction, CashDirection, CapitalInjection
from app.schemas import (
    CapitalInjectionCreate,
    CapitalInjectionUpdate,
    CapitalInjectionResponse,
    CapitalSummary,
    PemodalSummary,
)

router = APIRouter(prefix="/api/capital-injections", tags=["Capital Injections"])

# Kategori & pola deskripsi kas yang dibuat otomatis dari setiap setoran modal.
# Disamakan dengan CASH_IN_CATS di web (web/src/lib/crud.ts) dan
# incomeCategories di Android (cash_transaction_screen.dart).
MODAL_CASH_CATEGORY = "Setoran modal"

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "/app/uploads")
ALLOWED_EVIDENCE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_EVIDENCE_BYTES = 5 * 1024 * 1024


def _cash_description(pemodal: str) -> str:
    return f"Setoran modal dari {pemodal}"


def _delete_evidence_file(evidence_path: Optional[str]) -> None:
    """Hapus file bukti dari disk (best-effort; data DB tidak digagalkan)."""
    if not evidence_path:
        return
    try:
        full = os.path.join(UPLOAD_DIR, os.path.basename(evidence_path))
        if os.path.isfile(full):
            os.remove(full)
    except OSError:
        pass


def _get_owned(db: Session, ci_id: int, current_user: User) -> CapitalInjection:
    """Ambil catatan + tegakkan hak akses (pegawai hanya miliknya)."""
    ci = db.query(CapitalInjection).filter(CapitalInjection.id == ci_id).first()
    if not ci:
        raise HTTPException(status_code=404, detail="Catatan pemodalan tidak ditemukan")
    if not can_view_all_data(current_user) and ci.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this record")
    return ci


def _validate(pemodal: str, amount: float) -> str:
    """Validasi aturan bisnis; kembalikan nama pemodal yang sudah di-trim."""
    name = (pemodal or "").strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nama pemodal wajib diisi",
        )
    if len(name) > 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nama pemodal maksimal 100 karakter",
        )
    if amount is None or amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Jumlah modal harus lebih dari 0",
        )
    return name


def _scoped_query(db: Session, current_user: User, start_date, end_date):
    """Query dasar + filter hak lihat (pegawai hanya miliknya) & tanggal."""
    query = db.query(CapitalInjection)
    if not can_view_all_data(current_user):
        query = query.filter(CapitalInjection.user_id == current_user.id)
    if start_date:
        query = query.filter(CapitalInjection.date >= start_date)
    if end_date:
        # end_date inklusif seharian penuh (bukan tengah malam awal hari)
        query = query.filter(CapitalInjection.date < end_date + timedelta(days=1))
    return query


@router.post("/", response_model=CapitalInjectionResponse)
def create_capital_injection(
    ci: CapitalInjectionCreate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    pemodal = _validate(ci.pemodal, ci.amount)

    # 1) Kas masuk otomatis agar setoran ikut saldo Keuangan.
    cash = CashTransaction(
        user_id=current_user.id,
        date=ci.date,
        direction=CashDirection.masuk,
        category=MODAL_CASH_CATEGORY,
        description=_cash_description(pemodal),
        amount=ci.amount,
        notes=ci.notes,
    )
    db.add(cash)
    db.flush()  # dapatkan cash.id dalam transaksi yang sama

    # 2) Catatan pemodalan yang tertaut ke kas tersebut.
    db_ci = CapitalInjection(
        user_id=current_user.id,
        date=ci.date,
        pemodal=pemodal,
        amount=ci.amount,
        notes=ci.notes,
        cash_transaction_id=cash.id,
    )
    db.add(db_ci)
    db.commit()
    db.refresh(db_ci)
    return db_ci


@router.get("/", response_model=List[CapitalInjectionResponse])
def get_capital_injections(
    skip: int = 0,
    limit: int = 100,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    pemodal: Optional[str] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    query = _scoped_query(db, current_user, start_date, end_date)
    if pemodal:
        query = query.filter(CapitalInjection.pemodal.ilike(f"%{pemodal.strip()}%"))
    return (
        query.order_by(CapitalInjection.date.desc(), CapitalInjection.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.get("/summary", response_model=CapitalSummary)
def get_capital_summary(
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Total modal disetor + rekap per pemodal (tanpa terpengaruh paginasi)."""
    base = _scoped_query(db, current_user, start_date, end_date)
    sub = base.with_entities(
        CapitalInjection.pemodal.label("pemodal"),
        func.coalesce(func.sum(CapitalInjection.amount), 0).label("total"),
        func.count(CapitalInjection.id).label("count"),
    )
    rows = (
        sub.group_by(CapitalInjection.pemodal)
        .order_by(func.sum(CapitalInjection.amount).desc())
        .all()
    )
    by_pemodal = [
        PemodalSummary(
            pemodal=r.pemodal,
            total=float(r.total or 0),
            count=int(r.count or 0),
        )
        for r in rows
    ]
    return CapitalSummary(
        total=sum(p.total for p in by_pemodal),
        count=sum(p.count for p in by_pemodal),
        by_pemodal=by_pemodal,
    )


@router.get("/{ci_id}", response_model=CapitalInjectionResponse)
def get_capital_injection(
    ci_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ci = db.query(CapitalInjection).filter(CapitalInjection.id == ci_id).first()
    if not ci:
        raise HTTPException(status_code=404, detail="Catatan pemodalan tidak ditemukan")
    if not can_view_all_data(current_user) and ci.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this record")
    return ci


@router.put("/{ci_id}", response_model=CapitalInjectionResponse)
def update_capital_injection(
    ci_id: int,
    ci_update: CapitalInjectionUpdate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    ci = db.query(CapitalInjection).filter(CapitalInjection.id == ci_id).first()
    if not ci:
        raise HTTPException(status_code=404, detail="Catatan pemodalan tidak ditemukan")
    if not can_view_all_data(current_user) and ci.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this record")

    update_data = ci_update.dict(exclude_unset=True)
    if "pemodal" in update_data:
        update_data["pemodal"] = _validate(
            update_data["pemodal"], update_data.get("amount", ci.amount)
        )
    if "amount" in update_data:
        _validate(update_data.get("pemodal", ci.pemodal), update_data["amount"])

    for field, value in update_data.items():
        setattr(ci, field, value)

    # Sinkronkan kas masuk yang tertaut (jika masih ada).
    if ci.cash_transaction_id:
        cash = (
            db.query(CashTransaction)
            .filter(CashTransaction.id == ci.cash_transaction_id)
            .first()
        )
        if cash:
            cash.date = ci.date
            cash.direction = CashDirection.masuk
            cash.category = MODAL_CASH_CATEGORY
            cash.description = _cash_description(ci.pemodal)
            cash.amount = ci.amount
            cash.notes = ci.notes

    db.commit()
    db.refresh(ci)
    return ci


@router.delete("/{ci_id}")
def delete_capital_injection(
    ci_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    ci = db.query(CapitalInjection).filter(CapitalInjection.id == ci_id).first()
    if not ci:
        raise HTTPException(status_code=404, detail="Catatan pemodalan tidak ditemukan")
    if not can_view_all_data(current_user) and ci.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this record")

    # Hapus kas masuk yang dibuat otomatis agar saldo Keuangan ikut benar.
    if ci.cash_transaction_id:
        cash = (
            db.query(CashTransaction)
            .filter(CashTransaction.id == ci.cash_transaction_id)
            .first()
        )
        if cash:
            db.delete(cash)
    evidence_path = ci.evidence_path
    db.delete(ci)
    db.commit()
    _delete_evidence_file(evidence_path)
    return {"message": "Catatan pemodalan dihapus"}


@router.post("/{ci_id}/evidence", response_model=CapitalInjectionResponse)
async def upload_capital_evidence(
    ci_id: int,
    evidence: UploadFile = File(...),
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    """Unggah gambar bukti transfer (JPG/PNG/WebP, ≤5MB) untuk catatan modal."""
    ci = _get_owned(db, ci_id, current_user)

    ext = os.path.splitext(evidence.filename or "")[1].lower()
    if ext not in ALLOWED_EVIDENCE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Format bukti harus JPG, PNG, atau WebP",
        )

    content = await evidence.read()
    if len(content) > MAX_EVIDENCE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ukuran bukti maksimal 5 MB",
        )
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File bukti kosong",
        )

    os.makedirs(UPLOAD_DIR, exist_ok=True)
    filename = f"evidence_{ci_id}_{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    old_path = ci.evidence_path
    ci.evidence_path = f"uploads/{filename}"
    db.commit()
    db.refresh(ci)
    _delete_evidence_file(old_path)
    return ci


@router.delete("/{ci_id}/evidence", response_model=CapitalInjectionResponse)
def delete_capital_evidence(
    ci_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    """Hapus gambar bukti transfer dari catatan modal (data tetap ada)."""
    ci = _get_owned(db, ci_id, current_user)
    old_path = ci.evidence_path
    ci.evidence_path = None
    db.commit()
    db.refresh(ci)
    _delete_evidence_file(old_path)
    return ci
