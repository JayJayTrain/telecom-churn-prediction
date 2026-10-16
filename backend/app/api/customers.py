
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import (
    Customer,
    CustomerProfile,
    CustomerUsage,
    ChurnPrediction,
)
from app.schemas.customer import CustomerProfileUpdate

router = APIRouter(
    prefix="/customers",
    tags=["Subscriber Registry"],
)


def serialize_profile(profile):
    if profile is None:
        return None

    return {
        "customer_id": profile.customer_id,
        "phone_number": profile.phone_number,
        "date_of_birth": profile.date_of_birth,
        "tenure_months": profile.tenure_months,
        "customer_type": profile.customer_type,
        "tariff_plan": profile.tariff_plan,
        "region": profile.region,
        "subscription_date": profile.subscription_date,
        "created_at": profile.created_at,
        "updated_at": profile.updated_at,
    }


@router.get("")
def list_customers(
    search: str | None = Query(default=None, max_length=128),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    """List imported subscribers; optionally search by ID or name."""
    query = db.query(Customer)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Customer.customer_id.ilike(term),
                Customer.customer_name.ilike(term),
            )
        )

    total = query.count()
    customers = (
        query.order_by(
            Customer.created_at.desc(),
            Customer.customer_id.asc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )

    return {
        "items": [
            {
                "customer_id": customer.customer_id,
                "customer_name": customer.customer_name,
                "created_at": customer.created_at,
                "profile": serialize_profile(customer.profile),
                "profile_completed": customer.profile is not None,
            }
            for customer in customers
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/{customer_id}")
def get_customer(
    customer_id: str,
    db: Session = Depends(get_db),
):
    """Verify a Customer ID and return its subscriber details."""
    customer = (
        db.query(Customer)
        .filter(Customer.customer_id == customer_id)
        .first()
    )

    if customer is None:
        raise HTTPException(
            status_code=404,
            detail="Customer ID not found in imported customer data.",
        )

    usage = (
        db.query(CustomerUsage)
        .filter(CustomerUsage.customer_id == customer_id)
        .order_by(
            CustomerUsage.imported_at.desc(),
            CustomerUsage.id.desc(),
        )
        .first()
    )

    prediction = (
        db.query(ChurnPrediction)
        .filter(ChurnPrediction.customer_id == customer_id)
        .order_by(
            ChurnPrediction.predicted_at.desc(),
            ChurnPrediction.id.desc(),
        )
        .first()
    )

    return {
        "customer_id": customer.customer_id,
        "customer_name": customer.customer_name,
        "created_at": customer.created_at,
        "profile": serialize_profile(customer.profile),
        "usage": (
            {
                "airtime_spend": usage.airtime_spend,
                "data_usage_mb": usage.data_usage_mb,
                "call_minutes": usage.call_minutes,
                "sms_count": usage.sms_count,
                "mobile_money_transactions":
                    usage.mobile_money_transactions,
                "days_since_last_activity":
                    usage.days_since_last_activity,
                "imported_at": usage.imported_at,
            }
            if usage else None
        ),
        "latest_prediction": (
            {
                "churn_probability": prediction.churn_probability,
                "prediction": prediction.prediction,
                "risk_category": prediction.risk_category,
                "predicted_at": prediction.predicted_at,
            }
            if prediction else None
        ),
    }


@router.put("/{customer_id}/profile")
def save_customer_profile(
    customer_id: str,
    payload: CustomerProfileUpdate,
    db: Session = Depends(get_db),
):
    """Create or update a profile only for an imported customer."""
    customer = (
        db.query(Customer)
        .filter(Customer.customer_id == customer_id)
        .first()
    )

    if customer is None:
        raise HTTPException(
            status_code=404,
            detail="Customer ID not found. Import the customer data first.",
        )

    profile = (
        db.query(CustomerProfile)
        .filter(CustomerProfile.customer_id == customer_id)
        .first()
    )

    if profile is None:
        profile = CustomerProfile(customer_id=customer_id)
        db.add(profile)

    # Preserve fields omitted from a partial update.
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(profile, field, value)

    try:
        db.commit()
        db.refresh(profile)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to save subscriber profile.",
        )

    return {
        "message": "Subscriber profile saved successfully.",
        "profile": serialize_profile(profile),
    }
