from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import date, timedelta
from app.database import get_db
from app.auth import get_current_active_user, require_editor, can_view_all_data
from app.models import (
    User, CashTransaction, CashDirection, CapitalInjection, CostRecord, EggSale,
)
from app.schemas import (
    CashTransactionCreate,
    CashTransactionUpdate,
    CashTransactionResponse,
)

router = APIRouter(prefix="/api/cash-transactions", tags=["Cash Transactions"])


@router.post("/", response_model=CashTransactionResponse)
def create_cash_transaction(
    tx: CashTransactionCreate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    if tx.amount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nominal harus lebih dari 0",
        )
    db_tx = CashTransaction(**tx.dict(), user_id=current_user.id)
    db.add(db_tx)
    db.commit()
    db.refresh(db_tx)
    return db_tx


@router.get("/", response_model=List[CashTransactionResponse])
def get_cash_transactions(
    skip: int = 0,
    limit: int = 100,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    direction: Optional[str] = None,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    query = db.query(CashTransaction)

    if not can_view_all_data(current_user):
        query = query.filter(CashTransaction.user_id == current_user.id)

    if start_date:
        query = query.filter(CashTransaction.date >= start_date)
    if end_date:
        # end_date inklusif seharian penuh (bukan tengah malam awal hari)
        query = query.filter(CashTransaction.date < end_date + timedelta(days=1))
    if direction:
        query = query.filter(CashTransaction.direction == direction)

    return query.order_by(CashTransaction.date.desc()).offset(skip).limit(limit).all()


@router.get("/company-summary")
def get_company_cash_summary(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    """Ringkasan saldo kas perusahaan (seluruh data, semua role login).

    Sengaja hanya angka total tanpa rincian transaksi, agar pegawai yang
    catatannya dibatasi miliknya sendiri tetap bisa melihat posisi kas
    perusahaan (read-only) tanpa membuka daftar Kas milik user lain.
    Aturan hitung sama dengan halaman Keuangan:
    pemasukan = penjualan telur + kas masuk;
    pengeluaran = semua Biaya + kas keluar.
    """
    income_egg = float(
        db.query(func.coalesce(func.sum(EggSale.total_price), 0.0)).scalar() or 0
    )
    income_cash = float(
        db.query(func.coalesce(func.sum(CashTransaction.amount), 0.0))
        .filter(CashTransaction.direction == CashDirection.masuk)
        .scalar() or 0
    )
    expense_cost = float(
        db.query(func.coalesce(func.sum(CostRecord.amount), 0.0)).scalar() or 0
    )
    expense_cash = float(
        db.query(func.coalesce(func.sum(CashTransaction.amount), 0.0))
        .filter(CashTransaction.direction == CashDirection.keluar)
        .scalar() or 0
    )
    income = income_egg + income_cash
    expense = expense_cost + expense_cash
    return {
        "balance": income - expense,
        "income": income,
        "expense": expense,
        "income_egg": income_egg,
        "income_cash": income_cash,
        "expense_cost": expense_cost,
        "expense_cash": expense_cash,
    }


@router.get("/{tx_id}", response_model=CashTransactionResponse)
def get_cash_transaction(
    tx_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    tx = db.query(CashTransaction).filter(CashTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Cash transaction not found")

    if not can_view_all_data(current_user) and tx.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to access this record")

    return tx


@router.put("/{tx_id}", response_model=CashTransactionResponse)
def update_cash_transaction(
    tx_id: int,
    tx_update: CashTransactionUpdate,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    tx = db.query(CashTransaction).filter(CashTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Cash transaction not found")

    if not can_view_all_data(current_user) and tx.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to update this record")

    update_data = tx_update.dict(exclude_unset=True)
    if "amount" in update_data and update_data["amount"] <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nominal harus lebih dari 0",
        )
    for field, value in update_data.items():
        setattr(tx, field, value)

    db.commit()
    db.refresh(tx)
    return tx


@router.delete("/{tx_id}")
def delete_cash_transaction(
    tx_id: int,
    current_user: User = Depends(require_editor),
    db: Session = Depends(get_db)
):
    tx = db.query(CashTransaction).filter(CashTransaction.id == tx_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Cash transaction not found")

    if not can_view_all_data(current_user) and tx.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this record")

    # Kas yang dihapus dari sini bisa saja tertaut ke catatan pemodalan;
    # lepaskan tautannya agar catatan tidak menunjuk kas yang sudah tiada.
    db.query(CapitalInjection).filter(
        CapitalInjection.cash_transaction_id == tx.id
    ).update({CapitalInjection.cash_transaction_id: None}, synchronize_session=False)

    db.delete(tx)
    db.commit()
    return {"message": "Cash transaction deleted successfully"}
