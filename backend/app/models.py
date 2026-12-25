from datetime import datetime, date, timezone
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    monthly_income: Mapped[float] = mapped_column(Float, default=65000.0, nullable=False)
    savings_goal: Mapped[float] = mapped_column(Float, default=20000.0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction", back_populates="user", cascade="all, delete-orphan"
    )
    upload_batches: Mapped[list["UploadBatch"]] = relationship(
        "UploadBatch", back_populates="user", cascade="all, delete-orphan"
    )
    anomalies: Mapped[list["AnomalyAlert"]] = relationship(
        "AnomalyAlert", back_populates="user", cascade="all, delete-orphan"
    )
    budgets: Mapped[list["BudgetGoal"]] = relationship(
        "BudgetGoal", back_populates="user", cascade="all, delete-orphan"
    )


class UploadBatch(Base):
    __tablename__ = "upload_batches"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    rows_total: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rows_inserted: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    rows_skipped: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    low_confidence_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    anomalies_detected: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="upload_batches")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        Index("ix_tx_user_date", "user_id", "tx_date"),
        Index("ix_tx_user_cat_date", "user_id", "category", "tx_date"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    upload_batch_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("upload_batches.id", ondelete="SET NULL"), nullable=True
    )
    tx_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    raw_narration: Mapped[str] = mapped_column(String(500), nullable=False)
    cleaned_narration: Mapped[str] = mapped_column(String(300), nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    tx_type: Mapped[str] = mapped_column(String(12), nullable=False, default="debit")  # 'debit' | 'credit'
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    predicted_category: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    confidence: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    needs_confirmation: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    user_confirmed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_anomaly: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    anomaly_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="transactions")
    anomaly_alert: Mapped[Optional["AnomalyAlert"]] = relationship(
        "AnomalyAlert", back_populates="transaction", uselist=False, cascade="all, delete-orphan"
    )


class AnomalyAlert(Base):
    __tablename__ = "anomaly_alerts"
    __table_args__ = (
        Index("ix_anom_user_status", "user_id", "status"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    transaction_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("transactions.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    tx_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    expected_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    z_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    iso_score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    trigger_reason: Mapped[str] = mapped_column(String(160), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), default="medium", nullable=False)  # low|medium|high
    status: Mapped[str] = mapped_column(String(16), default="open", nullable=False)  # open|confirmed|dismissed
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="anomalies")
    transaction: Mapped["Transaction"] = relationship("Transaction", back_populates="anomaly_alert")


class ForecastSnapshot(Base):
    __tablename__ = "forecast_snapshots"
    __table_args__ = (
        Index("ix_forecast_user_horizon", "user_id", "horizon_days"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    horizon_days: Mapped[int] = mapped_column(Integer, nullable=False)  # 7 | 14 | 30
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    predicted_spend: Mapped[float] = mapped_column(Float, nullable=False)
    baseline_spend: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    lower_bound: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    upper_bound: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    model_used: Mapped[str] = mapped_column(String(64), default="XGBoost", nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ModelMetric(Base):
    __tablename__ = "model_metrics"
    __table_args__ = (
        Index("ix_metrics_user_run", "user_id", "run_type"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    run_type: Mapped[str] = mapped_column(String(32), nullable=False)  # 'forecast' | 'nlp'
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    mae: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    rmse: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    mape: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    r2_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    macro_f1: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    precision_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    sample_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    trained_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class BudgetGoal(Base):
    __tablename__ = "budget_goals"
    __table_args__ = (
        UniqueConstraint("user_id", "category", name="uq_budget_user_cat"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    monthly_limit: Mapped[float] = mapped_column(Float, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship("User", back_populates="budgets")
