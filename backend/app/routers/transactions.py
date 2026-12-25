from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.config import CATEGORIES, CONFIDENCE_THRESHOLD
from app.database import get_db
from app.ml.categorizer import get_user_categorizer
from app.ml.cleaner import clean_narration
from app.models import Transaction, User
from app.schemas import (
    TransactionCreate,
    TransactionListResponse,
    TransactionOut,
    TransactionUpdate,
)
from app.security import get_current_user
from app.services.pipeline import refresh_anomalies

router = APIRouter(prefix="/api/transactions", tags=["Transactions"])


@router.get("", response_model=TransactionListResponse)
def list_transactions(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    tx_type: Optional[str] = Query(default=None),
    needs_confirmation: Optional[bool] = Query(default=None),
    only_anomalies: Optional[bool] = Query(default=None),
    date_from: Optional[date] = Query(default=None),
    date_to: Optional[date] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=5, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Transaction).filter(Transaction.user_id == current_user.id)

    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Transaction.raw_narration.ilike(like),
                Transaction.cleaned_narration.ilike(like),
                Transaction.category.ilike(like),
            )
        )
    if category and category != "All":
        q = q.filter(Transaction.category == category)
    if tx_type and tx_type in ("debit", "credit"):
        q = q.filter(Transaction.tx_type == tx_type)
    if needs_confirmation is not None:
        q = q.filter(Transaction.needs_confirmation.is_(needs_confirmation))
    if only_anomalies:
        q = q.filter(Transaction.is_anomaly.is_(True))
    if date_from:
        q = q.filter(Transaction.tx_date >= date_from)
    if date_to:
        q = q.filter(Transaction.tx_date <= date_to)

    total = q.count()
    items = (
        q.order_by(Transaction.tx_date.desc(), Transaction.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return TransactionListResponse(
        items=[TransactionOut.model_validate(i) for i in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.tx_type == "credit":
        pred_cat, conf, cleaned = "Income", 1.0, clean_narration(payload.raw_narration)
        final_cat = "Income"
        needs_conf = False
        user_conf = True
    else:
        categorizer = get_user_categorizer(current_user.id)
        pred_cat, conf, cleaned = categorizer.predict_one(payload.raw_narration)
        if payload.category and payload.category in CATEGORIES:
            final_cat = payload.category
            user_conf = True
            needs_conf = False
        else:
            final_cat = pred_cat
            user_conf = False
            needs_conf = conf < CONFIDENCE_THRESHOLD

    tx = Transaction(
        user_id=current_user.id,
        tx_date=payload.tx_date,
        raw_narration=payload.raw_narration.strip(),
        cleaned_narration=cleaned,
        amount=round(payload.amount, 2),
        tx_type=payload.tx_type,
        category=final_cat,
        predicted_category=pred_cat,
        confidence=conf,
        needs_confirmation=needs_conf,
        user_confirmed=user_conf,
        notes=payload.notes,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    if payload.tx_type == "debit":
        refresh_anomalies(db, current_user.id)
        db.refresh(tx)

    return TransactionOut.model_validate(tx)


@router.patch("/{tx_id}", response_model=TransactionOut)
def update_transaction(
    tx_id: int,
    payload: TransactionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.user_id == current_user.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    if payload.tx_date is not None:
        tx.tx_date = payload.tx_date
    if payload.raw_narration is not None:
        tx.raw_narration = payload.raw_narration.strip()
        tx.cleaned_narration = clean_narration(payload.raw_narration)
    if payload.amount is not None:
        tx.amount = round(payload.amount, 2)
    if payload.tx_type is not None:
        tx.tx_type = payload.tx_type
    if payload.category is not None:
        if payload.category != "Income" and payload.category not in CATEGORIES:
            raise HTTPException(status_code=400, detail="Invalid category")
        tx.category = payload.category
        tx.needs_confirmation = False
        tx.user_confirmed = True
    if payload.user_confirmed is not None:
        tx.user_confirmed = payload.user_confirmed
        if payload.user_confirmed:
            tx.needs_confirmation = False
    if payload.notes is not None:
        tx.notes = payload.notes

    db.commit()
    db.refresh(tx)
    return TransactionOut.model_validate(tx)


@router.post("/{tx_id}/confirm", response_model=TransactionOut)
def confirm_transaction_category(
    tx_id: int,
    category: str = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Invalid category")
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.user_id == current_user.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")

    tx.category = category
    tx.needs_confirmation = False
    tx.user_confirmed = True
    tx.confidence = 1.0
    db.commit()
    db.refresh(tx)
    return TransactionOut.model_validate(tx)


@router.delete("/{tx_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    tx_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tx = (
        db.query(Transaction)
        .filter(Transaction.id == tx_id, Transaction.user_id == current_user.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    db.delete(tx)
    db.commit()
    return None
