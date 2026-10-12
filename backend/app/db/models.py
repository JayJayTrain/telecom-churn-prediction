from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class Customer(Base):
    __tablename__ = "customers"

    customer_id: Mapped[str] = mapped_column(
        String(128), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    usage_records: Mapped[list[CustomerUsage]] = relationship(
        back_populates="customer",
        cascade="all, delete-orphan",
    )
    predictions: Mapped[list[ChurnPrediction]] = relationship(
        back_populates="customer",
        cascade="all, delete-orphan",
    )


class DataImport(Base):
    __tablename__ = "data_imports"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    filename: Mapped[str] = mapped_column(
        String(255), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="pending"
    )
    total_records: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    valid_records: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    error_message: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    usage_records: Mapped[list[CustomerUsage]] = relationship(
        back_populates="data_import",
    )


class CustomerUsage(Base):
    __tablename__ = "customer_usage"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    customer_id: Mapped[str] = mapped_column(
        String(128),
        ForeignKey("customers.customer_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    import_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("data_imports.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    airtime_spend: Mapped[float] = mapped_column(
        Float, nullable=False
    )
    data_usage_mb: Mapped[float] = mapped_column(
        Float, nullable=False
    )
    call_minutes: Mapped[float] = mapped_column(
        Float, nullable=False
    )
    sms_count: Mapped[int] = mapped_column(
        Integer, nullable=False
    )
    mobile_money_transactions: Mapped[int] = mapped_column(
        Integer, nullable=False
    )
    days_since_last_activity: Mapped[int] = mapped_column(
        Integer, nullable=False
    )
    churn: Mapped[Optional[bool]] = mapped_column(
        Boolean, nullable=True
    )
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    customer: Mapped[Customer] = relationship(
        back_populates="usage_records"
    )
    data_import: Mapped[Optional[DataImport]] = relationship(
        back_populates="usage_records"
    )
    predictions: Mapped[list[ChurnPrediction]] = relationship(
        back_populates="usage_record"
    )


class ChurnPrediction(Base):
    __tablename__ = "churn_predictions"

    id: Mapped[int] = mapped_column(
        Integer, primary_key=True, index=True
    )
    customer_id: Mapped[str] = mapped_column(
        String(128),
        ForeignKey("customers.customer_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    usage_id: Mapped[Optional[int]] = mapped_column(
        Integer,
        ForeignKey("customer_usage.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    churn_probability: Mapped[Optional[float]] = mapped_column(
        Float, nullable=True
    )
    prediction: Mapped[int] = mapped_column(
        Integer, nullable=False
    )
    risk_category: Mapped[str] = mapped_column(
        String(20), nullable=False
    )
    model_version: Mapped[Optional[str]] = mapped_column(
        String(100), nullable=True
    )
    predicted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    customer: Mapped[Customer] = relationship(
        back_populates="predictions"
    )
    usage_record: Mapped[Optional[CustomerUsage]] = relationship(
        back_populates="predictions"
    )


Index(
    "ix_churn_predictions_risk_predicted",
    ChurnPrediction.risk_category,
    ChurnPrediction.predicted_at,
)
