from datetime import datetime, timezone, timedelta

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import Customer, CustomerProfile, CustomerUsage, ChurnPrediction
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


@router.get("/customer-profiles")
def get_customer_profile_analytics(db: Session = Depends(get_db)):
    """
    Analyse customer profiles and their latest saved churn predictions.

    The endpoint includes customers without profiles or predictions.
    Missing categorical values are grouped as Unknown.
    """
    from collections import defaultdict
    from datetime import date

    latest_ids = (
        db.query(
            func.max(ChurnPrediction.id).label("prediction_id"),
            ChurnPrediction.customer_id.label("customer_id"),
        )
        .group_by(ChurnPrediction.customer_id)
        .subquery()
    )

    records = (
        db.query(Customer, CustomerProfile, ChurnPrediction)
        .outerjoin(
            CustomerProfile,
            CustomerProfile.customer_id == Customer.customer_id,
        )
        .outerjoin(
            latest_ids,
            latest_ids.c.customer_id == Customer.customer_id,
        )
        .outerjoin(
            ChurnPrediction,
            ChurnPrediction.id == latest_ids.c.prediction_id,
        )
        .all()
    )

    today = date.today()

    def category(value):
        if value is None or not str(value).strip():
            return "Unknown"
        return str(value).strip()

    def age_for(dob):
        if not dob or dob > today:
            return None
        return today.year - dob.year - (
            (today.month, today.day) < (dob.month, dob.day)
        )

    def age_band(age):
        if age is None:
            return "Unknown"
        if age < 18:
            return "Under 18"
        if age <= 24:
            return "18-24"
        if age <= 34:
            return "25-34"
        if age <= 44:
            return "35-44"
        if age <= 54:
            return "45-54"
        return "55+"

    def tenure_band(months):
        if months is None or months < 0:
            return "Unknown"
        if months <= 3:
            return "0-3 months"
        if months <= 12:
            return "4-12 months"
        if months <= 24:
            return "13-24 months"
        if months <= 60:
            return "25-60 months"
        return "Over 60 months"

    def cohort_band(subscription_date):
        return (
            subscription_date.strftime("%Y-%m")
            if subscription_date
            else "Unknown"
        )

    rows = []
    profile_field_counts = {
        "phone_number": 0,
        "date_of_birth": 0,
        "tenure_months": 0,
        "customer_type": 0,
        "tariff_plan": 0,
        "region": 0,
        "subscription_date": 0,
    }
    customers_with_profile = 0
    customers_with_prediction = 0

    for customer, profile, prediction in records:
        if profile is not None:
            customers_with_profile += 1
            for field in profile_field_counts:
                value = getattr(profile, field, None)
                if value is not None and (
                    not isinstance(value, str) or value.strip()
                ):
                    profile_field_counts[field] += 1

        if prediction is not None:
            customers_with_prediction += 1

        dob = profile.date_of_birth if profile else None
        tenure = profile.tenure_months if profile else None
        subscription_date = (
            profile.subscription_date if profile else None
        )

        rows.append({
            "customer_id": customer.customer_id,
            "customer_type": category(
                profile.customer_type if profile else None
            ),
            "tariff_plan": category(
                profile.tariff_plan if profile else None
            ),
            "region": category(profile.region if profile else None),
            "tenure_band": tenure_band(tenure),
            "age_group": age_band(age_for(dob)),
            "subscription_cohort": cohort_band(subscription_date),
            "risk_category": (
                prediction.risk_category.upper()
                if prediction and prediction.risk_category
                else None
            ),
            "prediction": prediction.prediction if prediction else None,
            "churn_probability": (
                prediction.churn_probability
                if prediction else None
            ),
        })

    def make_breakdown(field):
        groups = defaultdict(list)
        for row in rows:
            groups[row[field]].append(row)

        result = []
        for name, members in groups.items():
            predicted = [
                item for item in members
                if item["risk_category"] is not None
            ]
            probabilities = [
                float(item["churn_probability"])
                for item in predicted
                if item["churn_probability"] is not None
            ]

            result.append({
                "name": name,
                "customer_count": len(members),
                "predicted_customers": len(predicted),
                "high_risk": sum(
                    item["risk_category"] == "HIGH_RISK"
                    for item in predicted
                ),
                "medium_risk": sum(
                    item["risk_category"] == "MEDIUM_RISK"
                    for item in predicted
                ),
                "low_risk": sum(
                    item["risk_category"] == "LOW_RISK"
                    for item in predicted
                ),
                "predicted_churn": sum(
                    item["prediction"] == 1
                    for item in predicted
                ),
                "average_churn_probability": round(
                    sum(probabilities) / len(probabilities), 4
                ) if probabilities else None,
            })

        return sorted(
            result,
            key=lambda item: (
                item["name"] == "Unknown",
                item["name"].casefold(),
            ),
        )

    total_customers = len(rows)

    return {
        "generated_at": datetime.now(timezone.utc),
        "summary": {
            "total_customers": total_customers,
            "customers_with_profile": customers_with_profile,
            "customers_without_profile": (
                total_customers - customers_with_profile
            ),
            "customers_with_prediction": customers_with_prediction,
            "profile_coverage_percent": round(
                customers_with_profile / total_customers * 100, 2
            ) if total_customers else 0.0,
            "profile_field_completion": {
                field: {
                    "populated": count,
                    "missing": total_customers - count,
                    "completion_percent": round(
                        count / total_customers * 100, 2
                    ) if total_customers else 0.0,
                }
                for field, count in profile_field_counts.items()
            },
        },
        "breakdowns": {
            "tariff_plan": make_breakdown("tariff_plan"),
            "customer_type": make_breakdown("customer_type"),
            "region": make_breakdown("region"),
            "tenure": make_breakdown("tenure_band"),
            "age_group": make_breakdown("age_group"),
            "subscription_cohort": make_breakdown(
                "subscription_cohort"
            ),
        },
        "notes": [
            "Risk counts use each customer's latest saved prediction.",
            "Predicted churn is not confirmed historical churn.",
            "Customers without a prediction are included in customer "
            "counts but excluded from risk and probability calculations.",
            "Missing profile values are grouped under Unknown.",
            "Subscription cohorts are grouped by calendar month.",
        ],
    }
