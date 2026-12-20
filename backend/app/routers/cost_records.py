from fastapi import APIRouter, Depends, HTTPException, status, Query, UploadFile, File
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import date, timedelta
import os
import uuid
from app.database import get_db
from app.auth import get_current_active_user, require_editor, can_view_all_data
from app.models import User, CostRecord
from app.schemas import CostRecordCreate, CostRecordUpdate, CostRecordResponse

router = APIRouter(prefix="/api/cost-records", tags=["Cost Records"])

UPLOAD_DIR = os.environ.get("UPLOAD_DIR", "/app/uploads")
ALLOWED_EVIDENCE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_EVIDENCE_BYTES = 5 * 1024 * 1024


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


def _get_writable_record(db: Session, record_id: int, current_user: User) -> CostRecord:
    record = db.query(CostRecord).filter(CostRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Cost record not found")
    if not can_view_all_data(current_user) and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this record")
    return record


@router.post("/", response_model=CostRecordResponse)
def create_cost_record(
    record: CostRecordCreate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    db_record = CostRecord(
        **record.dict(),
        user_id=current_user.id
    )
    db.add(db_record)
    db.commit()
    db.refresh(db_record)
    return db_record


@router.get("/", response_model=List[CostRecordResponse])
def get_cost_records(
    skip: int = 0,
    limit: int = 100,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    category: Optional[str] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    query = db.query(CostRecord)

    if not can_view_all_data(current_user):
        query = query.filter(CostRecord.user_id == current_user.id)

    if start_date:
        query = query.filter(CostRecord.date >= start_date)
    if end_date:
        # end_date inklusif seharian penuh (bukan tengah malam awal hari)
        query = query.filter(CostRecord.date < end_date + timedelta(days=1))
    if category:
        query = query.filter(CostRecord.category == category)

    return query.order_by(CostRecord.date.desc()).offset(skip).limit(limit).all()


@router.get("/{record_id}", response_model=CostRecordResponse)
def get_cost_record(
    record_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    record = db.query(CostRecord).filter(CostRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Cost record not found")

    if not can_view_all_data(current_user) and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this record")

    return record


@router.put("/{record_id}", response_model=CostRecordResponse)
def update_cost_record(
    record_id: int,
    record_update: CostRecordUpdate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    record = db.query(CostRecord).filter(CostRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Cost record not found")

    if not can_view_all_data(current_user) and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this record")

    update_data = record_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(record, field, value)

    db.commit()
    db.refresh(record)
    return record


@router.delete("/{record_id}")
def delete_cost_record(
    record_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    record = db.query(CostRecord).filter(CostRecord.id == record_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Cost record not found")

    if not can_view_all_data(current_user) and record.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this record")

    evidence_path = record.evidence_path
    db.delete(record)
    db.commit()
    _delete_evidence_file(evidence_path)
    return {"message": "Cost record deleted successfully"}


@router.post("/{record_id}/evidence", response_model=CostRecordResponse)
async def upload_cost_evidence(
    record_id: int,
    evidence: UploadFile = File(...),
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    """Unggah gambar bukti belanja (JPG/PNG/WebP, ≤5MB) untuk transaksi biaya."""
    record = _get_writable_record(db, record_id, current_user)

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
    filename = f"cost_{record_id}_{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(UPLOAD_DIR, filename)
    with open(filepath, "wb") as f:
        f.write(content)

    old_path = record.evidence_path
    record.evidence_path = f"uploads/{filename}"
    db.commit()
    db.refresh(record)
    _delete_evidence_file(old_path)
    return record


@router.delete("/{record_id}/evidence", response_model=CostRecordResponse)
def delete_cost_evidence(
    record_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db),
):
    """Hapus gambar bukti belanja dari transaksi biaya (data tetap ada)."""
    record = _get_writable_record(db, record_id, current_user)
    old_path = record.evidence_path
    record.evidence_path = None
    db.commit()
    db.refresh(record)
    _delete_evidence_file(old_path)
    return record
