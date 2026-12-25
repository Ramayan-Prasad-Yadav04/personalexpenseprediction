from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import CATEGORIES
from app.database import get_db
from app.models import AnomalyAlert, ForecastSnapshot, ModelMetric, Transaction, User
from app.schemas import CategoryBreakdownItem, DashboardSummary, MonthlyTrendPoint
from app.security import get_current_user

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("/summary", response_model=DashboardSummary)
def get_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    today = date.today()
    month_start = today.replace(day=1)
    prev_month_end = month_start - timedelta(days=1)
    prev_month_start = prev_month_end.replace(day=1)

    total_tx = (
        db.query(func.count(Transaction.id))
        .filter(Transaction.user_id == current_user.id)
        .scalar() or 0
    )

    min_d = (
        db.query(func.min(Transaction.tx_date))
        .filter(Transaction.user_id == current_user.id)
        .scalar()
    )
    max_d = (
        db.query(func.max(Transaction.tx_date))
        .filter(Transaction.user_id == current_user.id)
        .scalar()
    )
    history_days = (max_d - min_d).days + 1 if min_d and max_d else 0

    current_spend = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0.0))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.tx_type == "debit",
            Transaction.tx_date >= month_start,
        )
        .scalar() or 0.0
    )
    prev_spend = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0.0))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.tx_type == "debit",
            Transaction.tx_date >= prev_month_start,
            Transaction.tx_date <= prev_month_end,
        )
        .scalar() or 0.0
    )
    current_income = (
        db.query(func.coalesce(func.sum(Transaction.amount), 0.0))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.tx_type == "credit",
            Transaction.tx_date >= month_start,
        )
        .scalar() or 0.0
    )
    effective_income = float(current_income) if float(current_income) > 0 else float(current_user.monthly_income)

    spend_change_pct = (
        ((float(current_spend) - float(prev_spend)) / float(prev_spend)) * 100.0
        if float(prev_spend) > 0
        else 0.0
    )

    pred_30d = (
        db.query(func.coalesce(func.sum(ForecastSnapshot.predicted_spend), 0.0))
        .filter(
            ForecastSnapshot.user_id == current_user.id,
            ForecastSnapshot.horizon_days == 30,
        )
        .scalar() or 0.0
    )

    open_anomalies = (
        db.query(func.count(AnomalyAlert.id))
        .filter(AnomalyAlert.user_id == current_user.id, AnomalyAlert.status == "open")
        .scalar() or 0
    )
    low_conf = (
        db.query(func.count(Transaction.id))
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.needs_confirmation.is_(True),
            Transaction.tx_type == "debit",
        )
        .scalar() or 0
    )

    nlp_m = (
        db.query(ModelMetric)
        .filter(ModelMetric.user_id == current_user.id, ModelMetric.run_type == "nlp")
        .order_by(ModelMetric.trained_at.desc())
        .first()
    )
    xgb_m = (
        db.query(ModelMetric)
        .filter(
            ModelMetric.user_id == current_user.id,
            ModelMetric.run_type == "forecast",
            ModelMetric.is_active.is_(True),
        )
        .order_by(ModelMetric.trained_at.desc())
        .first()
    )

    return DashboardSummary(
        total_transactions=int(total_tx),
        history_days=int(history_days),
        current_month_spend=round(float(current_spend), 2),
        prev_month_spend=round(float(prev_spend), 2),
        spend_change_pct=round(spend_change_pct, 1),
        current_month_income=round(effective_income, 2),
        predicted_30d_spend=round(float(pred_30d), 2),
        projected_savings=round(effective_income - float(pred_30d), 2),
        savings_goal=round(float(current_user.savings_goal), 2),
        open_anomalies_count=int(open_anomalies),
        low_confidence_count=int(low_conf),
        nlp_macro_f1=round(nlp_m.macro_f1, 4) if nlp_m and nlp_m.macro_f1 is not None else None,
        xgboost_r2=round(xgb_m.r2_score, 4) if xgb_m and xgb_m.r2_score is not None else None,
        cold_start_warning=history_days < 45,
        last_trained_at=xgb_m.trained_at if xgb_m else (nlp_m.trained_at if nlp_m else None),
    )


@router.get("/trends", response_model=list[MonthlyTrendPoint])
def get_trends(
    months: int = Query(default=12, ge=3, le=24),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(Transaction.tx_date, Transaction.tx_type, Transaction.amount)
        .filter(Transaction.user_id == current_user.id)
        .all()
    )
    spend_by_month: dict[str, float] = defaultdict(float)
    income_by_month: dict[str, float] = defaultdict(float)

    for tx_date, tx_type, amount in rows:
        key = tx_date.strftime("%Y-%m")
        if tx_type == "debit":
            spend_by_month[key] += float(amount)
        else:
            income_by_month[key] += float(amount)

    all_keys = sorted(set(spend_by_month.keys()) | set(income_by_month.keys()))[-months:]
    points = [
        MonthlyTrendPoint(
            month=k,
            actual=round(spend_by_month.get(k, 0.0), 2),
            income=round(income_by_month.get(k, 0.0) or current_user.monthly_income, 2),
            forecast=None,
        )
        for k in all_keys
    ]

    pred_30d = (
        db.query(func.coalesce(func.sum(ForecastSnapshot.predicted_spend), 0.0))
        .filter(
            ForecastSnapshot.user_id == current_user.id,
            ForecastSnapshot.horizon_days == 30,
        )
        .scalar() or 0.0
    )
    if float(pred_30d) > 0:
        next_month = (date.today().replace(day=28) + timedelta(days=5)).strftime("%Y-%m")
        if points and points[-1].month == next_month:
            points[-1].forecast = round(float(pred_30d), 2)
        else:
            points.append(
                MonthlyTrendPoint(
                    month=next_month,
                    actual=0.0,
                    income=round(float(current_user.monthly_income), 2),
                    forecast=round(float(pred_30d), 2),
                )
            )
    return points


@router.get("/categories", response_model=list[CategoryBreakdownItem])
def get_category_breakdown(
    days: int = Query(default=30, ge=7, le=365),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    since = date.today() - timedelta(days=days)
    rows = (
        db.query(
            Transaction.category,
            func.coalesce(func.sum(Transaction.amount), 0.0),
            func.count(Transaction.id),
        )
        .filter(
            Transaction.user_id == current_user.id,
            Transaction.tx_type == "debit",
            Transaction.tx_date >= since,
        )
        .group_by(Transaction.category)
        .all()
    )
    amt_map = {cat: float(amt) for cat, amt, _ in rows}
    cnt_map = {cat: int(cnt) for cat, _, cnt in rows}
    total = sum(amt_map.values()) or 1.0

    fc_rows = (
        db.query(ForecastSnapshot.category, ForecastSnapshot.predicted_spend)
        .filter(
            ForecastSnapshot.user_id == current_user.id,
            ForecastSnapshot.horizon_days == 30,
        )
        .all()
    )
    fc_map = {cat: float(val) for cat, val in fc_rows}

    result = [
        CategoryBreakdownItem(
            category=cat,
            amount=round(amt_map.get(cat, 0.0), 2),
            share_pct=round((amt_map.get(cat, 0.0) / total) * 100.0, 1) if sum(amt_map.values()) > 0 else 0.0,
            predicted_30d=round(fc_map.get(cat, 0.0), 2),
            tx_count=cnt_map.get(cat, 0),
        )
        for cat in CATEGORIES
    ]
    result.sort(key=lambda x: x.amount, reverse=True)
    return result
