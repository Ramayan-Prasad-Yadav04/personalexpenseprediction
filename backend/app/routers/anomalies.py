from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import AnomalyAlert, User
from app.schemas import AnomalyOut, AnomalyStatusUpdate
from app.security import get_current_user
from app.services.pipeline import refresh_anomalies

router = APIRouter(prefix="/api/anomalies", tags=["Anomaly Alerts"])


@router.get("", response_model=list[AnomalyOut])
def list_anomalies(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = (
        db.query(AnomalyAlert)
        .options(joinedload(AnomalyAlert.transaction))
        .filter(AnomalyAlert.user_id == current_user.id)
    )
    if status and status != "all":
        q = q.filter(AnomalyAlert.status == status)
    if severity and severity != "all":
        q = q.filter(AnomalyAlert.severity == severity)

    rows = q.order_by(AnomalyAlert.tx_date.desc(), AnomalyAlert.id.desc()).all()
    out = []
    for a in rows:
        out.append(AnomalyOut(
            id=a.id,
            transaction_id=a.transaction_id,
            tx_date=a.tx_date,
            category=a.category,
            amount=a.amount,
            expected_amount=a.expected_amount,
            z_score=a.z_score,
            iso_score=a.iso_score,
            trigger_reason=a.trigger_reason,
            severity=a.severity,
            status=a.status,
            raw_narration=a.transaction.raw_narration if a.transaction else None,
            cleaned_narration=a.transaction.cleaned_narration if a.transaction else None,
            created_at=a.created_at,
        ))
    return out


@router.patch("/{alert_id}", response_model=AnomalyOut)
def update_anomaly_status(
    alert_id: int,
    payload: AnomalyStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alert = (
        db.query(AnomalyAlert)
        .options(joinedload(AnomalyAlert.transaction))
        .filter(AnomalyAlert.id == alert_id, AnomalyAlert.user_id == current_user.id)
        .first()
    )
    if not alert:
        raise HTTPException(status_code=404, detail="Anomaly alert not found")

    alert.status = payload.status
    db.commit()
    db.refresh(alert)
    return AnomalyOut(
        id=alert.id,
        transaction_id=alert.transaction_id,
        tx_date=alert.tx_date,
        category=alert.category,
        amount=alert.amount,
        expected_amount=alert.expected_amount,
        z_score=alert.z_score,
        iso_score=alert.iso_score,
        trigger_reason=alert.trigger_reason,
        severity=alert.severity,
        status=alert.status,
        raw_narration=alert.transaction.raw_narration if alert.transaction else None,
        cleaned_narration=alert.transaction.cleaned_narration if alert.transaction else None,
        created_at=alert.created_at,
    )


@router.post("/scan")
def rescan_anomalies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    count = refresh_anomalies(db, current_user.id)
    return {"status": "ok", "anomalies_detected": count}
