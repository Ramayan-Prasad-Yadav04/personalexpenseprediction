from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import CATEGORIES
from app.database import get_db
from app.models import BudgetGoal, ForecastSnapshot, Transaction, User
from app.schemas import BudgetBulkUpdate, BudgetItemOut
from app.security import get_current_user
from app.services.pipeline import ensure_default_budgets

router = APIRouter(prefix="/api/budgets", tags=["Budgets & Goals"])


@router.get("", response_model=list[BudgetItemOut])
def get_budgets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ensure_default_budgets(db, current_user.id)
    month_start = date.today().replace(day=1)

    limits = {
        b.category: float(b.monthly_limit)
        for b in db.query(BudgetGoal).filter(BudgetGoal.user_id == current_user.id).all()
    }
    actuals = {
        cat: float(val)
        for cat, val in db.query(
            Transaction.category, func.coalesce(func.sum(Transaction.amount), 0.0)
        )
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.tx_type == "debit",
            Transaction.tx_date >= month_start,
        )
        .group_by(Transaction.category)
        .all()
    }
    forecasts = {
        s.category: float(s.predicted_spend)
        for s in db.query(ForecastSnapshot)
        .filter(
            ForecastSnapshot.user_id == current_user.id,
            ForecastSnapshot.horizon_days == 30,
        )
        .all()
    }

    out = []
    for cat in CATEGORIES:
        limit = limits.get(cat, 5000.0)
        act = actuals.get(cat, 0.0)
        pred = forecasts.get(cat, 0.0)
        out.append(BudgetItemOut(
            category=cat,
            monthly_limit=round(limit, 2),
            current_month_spend=round(act, 2),
            predicted_30d_spend=round(pred, 2),
            utilization_pct=round((act / limit) * 100.0, 1) if limit > 0 else 0.0,
            projected_pct=round((pred / limit) * 100.0, 1) if limit > 0 else 0.0,
        ))
    return out


@router.put("", response_model=list[BudgetItemOut])
def update_budgets(
    payload: BudgetBulkUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ensure_default_budgets(db, current_user.id)
    existing = {
        b.category: b
        for b in db.query(BudgetGoal).filter(BudgetGoal.user_id == current_user.id).all()
    }
    for item in payload.items:
        if item.category not in CATEGORIES:
            continue
        if item.category in existing:
            existing[item.category].monthly_limit = round(item.monthly_limit, 2)
        else:
            db.add(BudgetGoal(
                user_id=current_user.id,
                category=item.category,
                monthly_limit=round(item.monthly_limit, 2),
            ))

    if payload.monthly_income is not None:
        current_user.monthly_income = round(payload.monthly_income, 2)
    if payload.savings_goal is not None:
        current_user.savings_goal = round(payload.savings_goal, 2)

    db.commit()
    return get_budgets(db, current_user)
