from datetime import date, datetime, timezone
from typing import Any

import pandas as pd
from sqlalchemy.orm import Session

from app.config import (
    CATEGORIES,
    CONFIDENCE_THRESHOLD,
    DEMO_EMAIL,
    DEMO_NAME,
    DEMO_PASSWORD,
)
from app.ml.anomaly import detect_anomalies
from app.ml.categorizer import get_user_categorizer
from app.ml.forecaster import generate_forecasts_and_metrics
from app.ml.seed_data import generate_demo_transactions
from app.models import (
    AnomalyAlert,
    BudgetGoal,
    ForecastSnapshot,
    ModelMetric,
    Transaction,
    User,
)
from app.security import hash_password

DEFAULT_BUDGETS = {
    "Food & Dining": 13000.0,
    "Housing & Utilities": 17500.0,
    "Transport": 5500.0,
    "Shopping": 8000.0,
    "Subscriptions": 3000.0,
    "Others": 4000.0,
}


def load_user_transactions_df(db: Session, user_id: int) -> pd.DataFrame:
    rows = (
        db.query(Transaction)
        .filter(Transaction.user_id == user_id)
        .order_by(Transaction.tx_date.asc(), Transaction.id.asc())
        .all()
    )
    if not rows:
        return pd.DataFrame(
            columns=["id", "tx_date", "amount", "tx_type", "category", "raw_narration", "user_confirmed"]
        )
    return pd.DataFrame([
        {
            "id": r.id,
            "tx_date": r.tx_date,
            "amount": float(r.amount),
            "tx_type": r.tx_type,
            "category": r.category,
            "raw_narration": r.raw_narration,
            "user_confirmed": bool(r.user_confirmed),
        }
        for r in rows
    ])


def ensure_default_budgets(db: Session, user_id: int) -> None:
    existing = {
        b.category for b in db.query(BudgetGoal).filter(BudgetGoal.user_id == user_id).all()
    }
    created = False
    for cat in CATEGORIES:
        if cat not in existing:
            db.add(BudgetGoal(
                user_id=user_id,
                category=cat,
                monthly_limit=DEFAULT_BUDGETS.get(cat, 5000.0),
            ))
            created = True
    if created:
        db.commit()


def refresh_anomalies(db: Session, user_id: int) -> int:
    """Recompute dual anomaly flags (Isolation Forest + μ+2.5σ) while preserving user-resolved statuses."""
    tx_df = load_user_transactions_df(db, user_id)
    flagged = detect_anomalies(tx_df)
    flagged_by_tx = {f["transaction_id"]: f for f in flagged}

    existing_alerts = {
        a.transaction_id: a
        for a in db.query(AnomalyAlert).filter(AnomalyAlert.user_id == user_id).all()
    }
    tx_rows = db.query(Transaction).filter(Transaction.user_id == user_id).all()

    for tx in tx_rows:
        if tx.id in flagged_by_tx:
            info = flagged_by_tx[tx.id]
            tx.is_anomaly = True
            tx.anomaly_score = info["iso_score"]
            if tx.id in existing_alerts:
                alert = existing_alerts[tx.id]
                alert.expected_amount = info["expected_amount"]
                alert.z_score = info["z_score"]
                alert.iso_score = info["iso_score"]
                alert.trigger_reason = info["trigger_reason"]
                alert.severity = info["severity"]
                alert.category = info["category"]
                alert.amount = info["amount"]
            else:
                db.add(AnomalyAlert(
                    user_id=user_id,
                    transaction_id=tx.id,
                    tx_date=info["tx_date"],
                    category=info["category"],
                    amount=info["amount"],
                    expected_amount=info["expected_amount"],
                    z_score=info["z_score"],
                    iso_score=info["iso_score"],
                    trigger_reason=info["trigger_reason"],
                    severity=info["severity"],
                    status="open",
                ))
        else:
            tx.is_anomaly = False
            tx.anomaly_score = None
            if tx.id in existing_alerts and existing_alerts[tx.id].status == "open":
                db.delete(existing_alerts[tx.id])

    db.commit()
    return len(flagged)


def retrain_and_forecast(db: Session, user_id: int, retrain_nlp: bool = True) -> dict[str, Any]:
    """Run full ML refresh: optional NLP retrain + anomaly guard + multi-horizon XGBoost forecasts."""
    tx_df = load_user_transactions_df(db, user_id)

    # 1. NLP categorizer retrain using user-confirmed labels when available
    nlp_metrics = None
    categorizer = get_user_categorizer(user_id)
    if retrain_nlp and not tx_df.empty:
        confirmed = tx_df[tx_df["user_confirmed"] & (tx_df["tx_type"] == "debit")]
        texts = confirmed["raw_narration"].tolist()
        labels = confirmed["category"].tolist()
        nlp_metrics = categorizer.fit(texts, labels, persist=True)
    else:
        nlp_metrics = categorizer.last_metrics

    if nlp_metrics:
        db.query(ModelMetric).filter(
            ModelMetric.user_id == user_id, ModelMetric.run_type == "nlp"
        ).delete()
        db.add(ModelMetric(
            user_id=user_id,
            run_type="nlp",
            model_name="TF-IDF + Calibrated Logistic Regression",
            macro_f1=nlp_metrics.get("macro_f1", 0.0),
            precision_score=nlp_metrics.get("precision", 0.0),
            sample_count=int(nlp_metrics.get("sample_count", 0)),
            is_active=True,
            trained_at=datetime.now(timezone.utc),
        ))

    # 2. Refresh anomalies
    anomalies_count = refresh_anomalies(db, user_id)

    # 3. Multi-horizon forecasts & fair chronological benchmarks
    result = generate_forecasts_and_metrics(tx_df, horizons=(7, 14, 30))

    now = datetime.now(timezone.utc)
    db.query(ForecastSnapshot).filter(ForecastSnapshot.user_id == user_id).delete()
    for h, items in result["forecasts"].items():
        for item in items:
            db.add(ForecastSnapshot(
                user_id=user_id,
                horizon_days=h,
                category=item["category"],
                predicted_spend=item["predicted_spend"],
                baseline_spend=item["baseline_spend"],
                lower_bound=item["lower_bound"],
                upper_bound=item["upper_bound"],
                model_used=item["model_used"],
                generated_at=now,
            ))

    if result["benchmarks"]:
        db.query(ModelMetric).filter(
            ModelMetric.user_id == user_id, ModelMetric.run_type == "forecast"
        ).delete()
        for b in result["benchmarks"]:
            db.add(ModelMetric(
                user_id=user_id,
                run_type="forecast",
                model_name=b["model_name"],
                mae=b["mae"],
                rmse=b["rmse"],
                mape=b["mape"],
                r2_score=b["r2_score"],
                sample_count=b["sample_count"],
                is_active=b["is_active"],
                trained_at=now,
            ))

    db.commit()
    return {
        "history_days": result["history_days"],
        "cold_start_warning": result["cold_start_warning"],
        "anomalies_detected": anomalies_count,
        "daily_series": result["daily_series"],
        "nlp_metrics": nlp_metrics,
        "benchmarks": result["benchmarks"],
    }


def seed_demo_user_if_missing(db: Session) -> User:
    """Create the demo account with ~12 months of realistic UPI logs & trained models."""
    user = db.query(User).filter(User.email == DEMO_EMAIL).first()
    if user:
        ensure_default_budgets(db, user.id)
        has_tx = db.query(Transaction).filter(Transaction.user_id == user.id).first()
        if has_tx:
            return user
    else:
        user = User(
            name=DEMO_NAME,
            email=DEMO_EMAIL,
            password_hash=hash_password(DEMO_PASSWORD),
            monthly_income=65000.0,
            savings_goal=20000.0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        ensure_default_budgets(db, user.id)

    raw_rows = generate_demo_transactions(days=365, seed=42)
    categorizer = get_user_categorizer(user.id)

    # Fit NLP categorizer once on clear demo records + bootstrap corpus
    non_ambig = [r for r in raw_rows if r["tx_type"] == "debit" and not r["is_ambiguous"]]
    # Sample balanced subset so fit is fast and generalizes cleanly
    sample_rows = non_ambig[::3]
    categorizer.fit(
        [r["raw_narration"] for r in sample_rows],
        [r["true_category"] for r in sample_rows],
        persist=True,
    )

    preds = categorizer.predict_batch([r["raw_narration"] for r in raw_rows])

    tx_objects = []
    for r, (pred_cat, conf, cleaned) in zip(raw_rows, preds):
        if r["tx_type"] == "credit":
            category = "Income"
            needs_conf = False
            final_conf = 1.0
        elif r["is_ambiguous"]:
            # Intentionally surface low-confidence narrations for user review demo
            category = pred_cat
            final_conf = min(conf, 0.56)
            needs_conf = True
        else:
            category = r["true_category"]
            final_conf = max(conf, 0.72) if pred_cat == r["true_category"] else conf
            needs_conf = final_conf < CONFIDENCE_THRESHOLD

        tx_objects.append(Transaction(
            user_id=user.id,
            tx_date=r["tx_date"],
            raw_narration=r["raw_narration"],
            cleaned_narration=cleaned,
            amount=r["amount"],
            tx_type=r["tx_type"],
            category=category,
            predicted_category="Income" if r["tx_type"] == "credit" else pred_cat,
            confidence=round(final_conf, 4),
            needs_confirmation=needs_conf,
            user_confirmed=(not r["is_ambiguous"] and r["tx_type"] == "debit"),
            is_anomaly=False,
        ))

    db.bulk_save_objects(tx_objects)
    db.commit()

    retrain_and_forecast(db, user.id, retrain_nlp=False)
    return user
