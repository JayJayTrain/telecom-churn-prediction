import re

import pandas as pd
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.api.analytics import latest_predictions_dataframe
from app.schemas.assistant import AssistantQuestion, AssistantAnswer


router = APIRouter(prefix="/assistant", tags=["AICHurn Assistant"])


def format_customer(row) -> str:
    name = str(row.get("customer_name") or "").strip()
    customer_id = str(row["customer_id"])
    label = f"{name} ({customer_id})" if name else customer_id

    probability = row.get("churn_probability")
    probability_text = (
        f"{float(probability) * 100:.1f}%"
        if pd.notna(probability)
        else "unavailable"
    )

    return (
        f"{label}: {str(row['risk_category']).replace('_', ' ').title()}, "
        f"churn probability {probability_text}, "
        f"{int(row['days_since_last_activity'])} days since last activity."
    )


@router.post("/ask", response_model=AssistantAnswer)
def ask_assistant(
    payload: AssistantQuestion,
    db: Session = Depends(get_db),
):
    question = payload.question.strip()
    normalised = question.lower()

    df = latest_predictions_dataframe(db)

    if df.empty:
        return AssistantAnswer(
            question=question,
            answer=(
                "There are no saved customer predictions to analyse yet. "
                "Import customer usage data and run churn predictions first."
            ),
            data_basis="No saved predictions were found.",
        )

    df = df.copy()
    df["churn_probability"] = pd.to_numeric(
        df["churn_probability"], errors="coerce"
    )
    df["days_since_last_activity"] = pd.to_numeric(
        df["days_since_last_activity"], errors="coerce"
    )

    risk = df["risk_category"].astype(str).str.upper()
    high = df[risk == "HIGH_RISK"]
    medium = df[risk == "MEDIUM_RISK"]
    low = df[risk == "LOW_RISK"]

    basis = (
        f"Latest saved prediction and linked usage record for "
        f"{len(df)} customers."
    )

    if any(term in normalised for term in (
        "network quality", "network problem", "poor network",
        "coverage", "signal", "dropped calls"
    )):
        answer = (
            "The current churn dataset does not contain network-quality "
            "measurements such as signal strength, dropped-call rates, "
            "latency, or outage history. Network quality could be investigated "
            "as a possible factor, but this dataset cannot establish it as a cause."
        )
        basis = "Network-quality telemetry is not present in the available analytics fields."

    elif any(term in normalised for term in (
        "tariff", "bundle price", "expensive", "pricing", "price"
    )):
        answer = (
            "The current analytics contain airtime spend and data usage, "
            "but not tariff prices, bundle prices, or competitor pricing. "
            "High spend alone does not prove that a customer considers a plan "
            "too expensive. Add tariff and bundle pricing data to investigate this."
        )
        basis = "Usage and spend are available; tariff and bundle price data are not."

    elif any(term in normalised for term in (
        "how many", "count", "number of", "total customers", "risk distribution"
    )):
        answer = (
            f"There are {len(df)} customers with saved predictions: "
            f"{len(high)} high risk, {len(medium)} medium risk, "
            f"and {len(low)} low risk."
        )

    elif any(term in normalised for term in (
        "inactive", "inactivity", "longest", "not active", "last activity"
    )):
        count = 10 if any(x in normalised for x in ("top", "list", "which", "who")) else 5
        ranked = df.dropna(
            subset=["days_since_last_activity"]
        ).sort_values("days_since_last_activity", ascending=False).head(count)

        if ranked.empty:
            answer = "No inactivity measurements are available for these customers."
        else:
            answer = "Customers with the longest recorded inactivity:\n" + "\n".join(
                f"- {format_customer(row)}"
                for _, row in ranked.iterrows()
            )

    elif any(term in normalised for term in (
        "highest risk", "most likely", "top risk", "about to churn",
        "likely to churn", "highest probability"
    )):
        ranked = df.sort_values(
            "churn_probability", ascending=False, na_position="last"
        ).head(10)

        if ranked.empty:
            answer = "No churn probabilities are available."
        else:
            answer = "Customers with the highest predicted churn probabilities:\n" + "\n".join(
                f"- {format_customer(row)}"
                for _, row in ranked.iterrows()
            )

    else:
        # Try to match a customer ID mentioned in the question.
        customer_id = None
        for candidate in df["customer_id"].astype(str):
            if candidate.lower() in normalised:
                customer_id = candidate
                break

        if customer_id is not None:
            row = df[df["customer_id"].astype(str) == customer_id].iloc[0]
            answer = (
                f"{format_customer(row)} "
                f"Recorded airtime spend: KES {float(row['airtime_spend']):,.2f}; "
                f"data usage: {float(row['data_usage_mb']):,.2f} MB; "
                f"calls: {float(row['call_minutes']):,.2f} minutes; "
                f"SMS: {int(row['sms_count'])}; "
                f"mobile-money transactions: {int(row['mobile_money_transactions'])}. "
                "These are observed indicators, not proof of the cause of churn."
            )
        else:
            from app.services.schema_query import answer_schema_question

            schema_answer, schema_basis = answer_schema_question(question)

            if schema_answer:
                answer = schema_answer
                basis = schema_basis
            else:
                answer = (
                    "I could not safely answer that question from the database. "
                    "Try asking about customer profiles, usage, churn predictions, "
                    "risk categories, or inactivity."
                )
                basis = schema_basis

    return AssistantAnswer(
        question=question,
        answer=answer,
        data_basis=basis,
    )
