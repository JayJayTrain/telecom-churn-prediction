from __future__ import annotations

from datetime import date, datetime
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
    Date,

)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class Customer(Base):
    __tablename__ = "customers"

    customer_id: Mapped[str] = mapped_column(
        String(128), primary_key=True
    )
    customer_name: Mapped[Optional[str]] = mapped_column(
        String(255), nullable=True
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
    profile: Mapped[Optional["CustomerProfile"]] = relationship(
    back_populates="customer",
    cascade="all, delete-orphan",
    uselist=False,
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

class CustomerProfile(Base):
    __tablename__ = "customer_profiles"

    customer_id: Mapped[str] = mapped_column(
        String(128),
        ForeignKey("customers.customer_id", ondelete="CASCADE"),
        primary_key=True,
    )

    phone_number: Mapped[Optional[str]] = mapped_column(
        String(32),
        nullable=True,
    )
    date_of_birth: Mapped[Optional[date]] = mapped_column(
        Date,
        nullable=True,
    )
    tenure_months: Mapped[Optional[int]] = mapped_column(
        Integer,
        nullable=True,
    )
    customer_type: Mapped[Optional[str]] = mapped_column(
        String(50),
        nullable=True,
    )
    tariff_plan: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
    )
    region: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
    )
    subscription_date: Mapped[Optional[date]] = mapped_column(
        Date,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    customer: Mapped["Customer"] = relationship(
        back_populates="profile",
    )



Index(
    "ix_churn_predictions_risk_predicted",
    ChurnPrediction.risk_category,
    ChurnPrediction.predicted_at,
)
