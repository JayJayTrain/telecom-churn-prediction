from datetime import datetime, timezone, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import Customer, CustomerUsage, ChurnPrediction
from app.services.analytics_service import (
    calculate_analytics,
    calculate_risk_summary,
    get_risk_customers as fetch_risk_customers,
    calculate_usage_by_risk,
)

from app.schemas.analytics import (
    AnalyticsResponse,
    AnalyticsSnapshotResponse,
    RiskSummaryResponse,
    RiskCustomersResponse,
    UsageAnalyticsResponse,
    RiskHistoryResponse,
    RiskMovementResponse,
)


router = APIRouter(prefix="/analytics", tags=["Analytics"])

FEATURES = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]


def latest_usage_dataframe(db: Session) -> pd.DataFrame:
    """Return the latest usage record for each customer."""
    latest_ids = (
        db.query(func.max(CustomerUsage.id).label("usage_id"))
        .group_by(CustomerUsage.customer_id)
        .subquery()
    )

    records = (
        db.query(CustomerUsage)
        .join(latest_ids, CustomerUsage.id == latest_ids.c.usage_id)
        .all()
    )

    rows = []
    for usage in records:
        row = {
            "customer_id": usage.customer_id,
            "churn": usage.churn,
        }
        for feature in FEATURES:
            row[feature] = getattr(usage, feature)
        rows.append(row)

    return pd.DataFrame(
        rows,
        columns=["customer_id", "churn", *FEATURES],
    )


def latest_predictions_dataframe(db: Session) -> pd.DataFrame:
    """Return the latest saved prediction per customer with linked usage."""
    latest_ids = (
        db.query(func.max(ChurnPrediction.id).label("prediction_id"))
        .group_by(ChurnPrediction.customer_id)
        .subquery()
    )

    records = (
        db.query(ChurnPrediction, CustomerUsage, Customer.customer_name)
        .join(
            latest_ids,
            ChurnPrediction.id == latest_ids.c.prediction_id,
        )
        .join(
            CustomerUsage,
            ChurnPrediction.usage_id == CustomerUsage.id,
        )
        .outerjoin(
            Customer,
            Customer.customer_id == ChurnPrediction.customer_id,
        )
        .all()
    )

    rows = []
    for prediction, usage, customer_name in records:
        row = {
            "customer_id": prediction.customer_id,
            "customer_name": customer_name,
            "churn_probability": prediction.churn_probability,
            "prediction": prediction.prediction,
            "risk_category": prediction.risk_category,
        }
        for feature in FEATURES:
            row[feature] = getattr(usage, feature)
        rows.append(row)

    return pd.DataFrame(
        rows,
        columns=[
            "customer_id",
            "customer_name",
            "churn_probability",
            "prediction",
            "risk_category",
            *FEATURES,
        ],
    )


@router.get("", response_model=AnalyticsResponse)
def get_analytics(db: Session = Depends(get_db)):
    df = latest_usage_dataframe(db)
    return calculate_analytics(df)


@router.get("/risk", response_model=RiskSummaryResponse)
def get_risk_summary(db: Session = Depends(get_db)):
    df = latest_predictions_dataframe(db)
    return calculate_risk_summary(df)


@router.get("/risk/customers", response_model=RiskCustomersResponse)
def get_risk_customers(
    limit: int = Query(default=100, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    df = latest_predictions_dataframe(db)

    try:
        customers = fetch_risk_customers(df, limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "total_customers": len(customers),
        "customers": customers,
    }


@router.get("/usage", response_model=UsageAnalyticsResponse)
def get_usage_analytics(db: Session = Depends(get_db)):
    df = latest_predictions_dataframe(db)

    try:
        return calculate_usage_by_risk(df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/risk/top", response_model=RiskCustomersResponse)
def get_top_risk_customers(
    limit: int = Query(default=10, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    df = latest_predictions_dataframe(db)
    high_risk_df = df[df["risk_category"] == "HIGH_RISK"]

    try:
        customers = fetch_risk_customers(high_risk_df, limit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "total_customers": len(customers),
        "customers": customers,
    }


@router.get("/trends", response_model=AnalyticsSnapshotResponse)
def get_analytics_snapshot(db: Session = Depends(get_db)):
    df = latest_predictions_dataframe(db)

    try:
        risk_summary = calculate_risk_summary(df)
        usage_summary = calculate_usage_by_risk(df)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "generated_at": datetime.now(timezone.utc),
        "risk_summary": risk_summary,
        "usage_by_risk": usage_summary,
        "historical_trends_available": False,
        "note": (
            "This is a current snapshot based on the latest saved prediction "
            "for each customer. Historical trends require dated snapshots."
        ),
    }


@router.get("/trends/history", response_model=RiskHistoryResponse)
def get_historical_risk_trends(
    days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
):
    """
    Return daily risk distributions using the latest prediction
    for each customer on each day.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    records = (
        db.query(ChurnPrediction)
        .filter(ChurnPrediction.predicted_at >= cutoff)
        .order_by(
            ChurnPrediction.predicted_at.asc(),
            ChurnPrediction.id.asc(),
        )
        .all()
    )

    if not records:
        return {
            "days_requested": days,
            "days_with_predictions": 0,
            "history": [],
            "note": "No saved predictions were found in this time window.",
        }

    df = pd.DataFrame([
        {
            "customer_id": record.customer_id,
            "predicted_at": record.predicted_at,
            "risk_category": record.risk_category,
            "churn_probability": record.churn_probability,
            "id": record.id,
        }
        for record in records
    ])

    # Use the latest prediction for each customer on each date.
    df["date"] = pd.to_datetime(df["predicted_at"]).dt.date

    df = (
        df.sort_values(["predicted_at", "id"])
        .drop_duplicates(
            subset=["date", "customer_id"],
            keep="last",
        )
    )

    history = []

    for day, group in df.groupby("date", sort=True):
        categories = group["risk_category"]

        history.append({
            "date": day.isoformat(),
            "total_customers": int(group["customer_id"].nunique()),
            "high_risk": int((categories == "HIGH_RISK").sum()),
            "medium_risk": int((categories == "MEDIUM_RISK").sum()),
            "low_risk": int((categories == "LOW_RISK").sum()),
            "average_churn_probability": round(
                float(group["churn_probability"].mean()), 4
            ),
        })

    return {
        "days_requested": days,
        "days_with_predictions": len(history),
        "history": history,
        "note": (
            "Each daily count uses the latest saved prediction per "
            "customer for that date. Only dates with predictions are shown."
        ),
    }


@router.get("/risk/movement", response_model=RiskMovementResponse)
def get_customer_risk_movement(
    limit: int = Query(default=100, ge=1, le=1000),
    db: Session = Depends(get_db),
):
    """
    Compare each customer's two most recent saved predictions.
    """
    records = (
        db.query(ChurnPrediction)
        .order_by(
            ChurnPrediction.customer_id.asc(),
            ChurnPrediction.predicted_at.asc(),
            ChurnPrediction.id.asc(),
        )
        .all()
    )

    if not records:
        return {
            "customers_compared": 0,
            "increasing": 0,
            "decreasing": 0,
            "unchanged": 0,
            "customers": [],
        }

    df = pd.DataFrame([
        {
            "customer_id": record.customer_id,
            "predicted_at": record.predicted_at,
            "risk_category": record.risk_category,
            "churn_probability": record.churn_probability,
            "id": record.id,
        }
        for record in records
    ])

    risk_levels = {
        "LOW_RISK": 0,
        "MEDIUM_RISK": 1,
        "HIGH_RISK": 2,
    }

    customers = []

    for customer_id, group in df.groupby("customer_id", sort=False):
        group = group.sort_values(["predicted_at", "id"])

        if len(group) < 2:
            continue

        previous = group.iloc[-2]
        current = group.iloc[-1]

        previous_level = risk_levels.get(previous["risk_category"])
        current_level = risk_levels.get(current["risk_category"])

        if previous_level is None or current_level is None:
            continue

        if current_level > previous_level:
            movement = "INCREASING"
        elif current_level < previous_level:
            movement = "DECREASING"
        else:
            movement = "UNCHANGED"

        previous_probability = float(previous["churn_probability"] or 0)
        current_probability = float(current["churn_probability"] or 0)

        customers.append({
            "customer_id": customer_id,
            "previous_risk_category": previous["risk_category"],
            "current_risk_category": current["risk_category"],
            "previous_probability": round(previous_probability, 4),
            "current_probability": round(current_probability, 4),
            "probability_change": round(
                current_probability - previous_probability, 4
            ),
            "movement": movement,
            "previous_predicted_at": previous["predicted_at"],
            "current_predicted_at": current["predicted_at"],
        })

    # Prioritise customers whose risk category has increased,
    # then those with the largest increase in probability.
    movement_order = {
        "INCREASING": 0,
        "UNCHANGED": 1,
        "DECREASING": 2,
    }

    customers.sort(
        key=lambda customer: (
            movement_order[customer["movement"]],
            -customer["probability_change"],
        )
    )

    return {
        "customers_compared": len(customers),
        "increasing": sum(
            customer["movement"] == "INCREASING"
            for customer in customers
        ),
        "decreasing": sum(
            customer["movement"] == "DECREASING"
            for customer in customers
        ),
        "unchanged": sum(
            customer["movement"] == "UNCHANGED"
            for customer in customers
        ),
        "customers": customers[:limit],
    }
