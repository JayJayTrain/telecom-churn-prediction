import pandas as pd

FEATURES = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]


def load_customer_data(file_path: str):
    return pd.read_csv(file_path)


def calculate_analytics(df: pd.DataFrame):
    total_customers = len(df)

    churned_customers = 0
    active_customers = 0
    churn_rate = 0.0

    if "churn" in df.columns:
        known_churn = pd.to_numeric(
            df["churn"], errors="coerce"
        ).dropna()

        churned_customers = int((known_churn == 1).sum())
        active_customers = int((known_churn == 0).sum())

        if len(known_churn) > 0:
            churn_rate = (
                churned_customers / len(known_churn)
            ) * 100

    averages = {}

    for feature in FEATURES:
        if feature in df.columns:
            values = pd.to_numeric(df[feature], errors="coerce")
            averages[feature] = (
                round(float(values.mean()), 2)
                if values.notna().any()
                else 0.0
            )

    return {
        "total_customers": total_customers,
        "active_customers": active_customers,
        "churned_customers": churned_customers,
        "churn_rate_percent": round(churn_rate, 2),
        "averages": averages,
    }


def calculate_risk_summary(df: pd.DataFrame):

    total_customers = len(df)

    high_risk = int(
        (df["risk_category"] == "HIGH_RISK").sum()
    )

    medium_risk = int(
        (df["risk_category"] == "MEDIUM_RISK").sum()
    )

    low_risk = int(
        (df["risk_category"] == "LOW_RISK").sum()
    )

    if total_customers > 0:
        high_percentage = (
            high_risk / total_customers
        ) * 100

        medium_percentage = (
            medium_risk / total_customers
        ) * 100

        low_percentage = (
            low_risk / total_customers
        ) * 100
    else:
        high_percentage = 0
        medium_percentage = 0
        low_percentage = 0

    return {
        "total_customers": total_customers,
        "high_risk": high_risk,
        "medium_risk": medium_risk,
        "low_risk": low_risk,
        "high_risk_percentage": round(
            high_percentage, 2
        ),
        "medium_risk_percentage": round(
            medium_percentage, 2
        ),
        "low_risk_percentage": round(
            low_percentage, 2
        ),
    }



def get_risk_customers(
    df: pd.DataFrame,
    limit: int = 100
):
    required_columns = [
        "customer_id",
        "churn_probability",
        "prediction",
        "risk_category",
        "airtime_spend",
        "data_usage_mb",
        "call_minutes",
        "sms_count",
        "mobile_money_transactions",
        "days_since_last_activity",
    ]

    missing_columns = [
        column
        for column in required_columns
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing required columns: {missing_columns}"
        )

    output_columns = required_columns.copy()
    if "customer_name" in df.columns:
        output_columns.insert(1, "customer_name")

    customers = (
        df[output_columns]
        .sort_values(
            by="churn_probability",
            ascending=False
        )
        .head(limit)
    )

    return [
        {
            "customer_id": str(row["customer_id"]),
            "customer_name": (
                str(row["customer_name"]).strip()
                if "customer_name" in customers.columns
                and pd.notna(row.get("customer_name"))
                and str(row["customer_name"]).strip()
                else None
            ),
            "churn_probability": float(
                row["churn_probability"]
            ),
            "prediction": int(row["prediction"]),
            "risk_category": str(row["risk_category"]),
            "airtime_spend": float(row["airtime_spend"]),
            "data_usage_mb": float(row["data_usage_mb"]),
            "call_minutes": float(row["call_minutes"]),
            "sms_count": int(row["sms_count"]),
            "mobile_money_transactions": int(
                row["mobile_money_transactions"]
            ),
            "days_since_last_activity": int(
                row["days_since_last_activity"]
            ),
        }
        for _, row in customers.iterrows()
    ]


def calculate_usage_by_risk(df: pd.DataFrame):
    required_columns = [
        "risk_category",
        "airtime_spend",
        "data_usage_mb",
        "call_minutes",
        "sms_count",
        "mobile_money_transactions",
        "days_since_last_activity",
    ]

    missing_columns = [
        column
        for column in required_columns
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing required columns: {missing_columns}"
        )

    numeric_columns = [
        "airtime_spend",
        "data_usage_mb",
        "call_minutes",
        "sms_count",
        "mobile_money_transactions",
        "days_since_last_activity",
    ]

    data = df.copy()

    for column in numeric_columns:
        data[column] = pd.to_numeric(
            data[column],
            errors="coerce"
        )

    result = {}

    risk_categories = {
        "HIGH_RISK": "high_risk",
        "MEDIUM_RISK": "medium_risk",
        "LOW_RISK": "low_risk",
    }

    for category, key in risk_categories.items():
        group = data[data["risk_category"] == category]

        result[key] = {
            "customer_count": len(group),
            "average_airtime_spend": round(
                group["airtime_spend"].mean(), 2
            ) if group["airtime_spend"].notna().any() else 0.0,
            "average_data_usage_mb": round(
                group["data_usage_mb"].mean(), 2
            ) if group["data_usage_mb"].notna().any() else 0.0,
            "average_call_minutes": round(
                group["call_minutes"].mean(), 2
            ) if group["call_minutes"].notna().any() else 0.0,
            "average_sms_count": round(
                group["sms_count"].mean(), 2
            ) if group["sms_count"].notna().any() else 0.0,
            "average_mobile_money_transactions": round(
                group["mobile_money_transactions"].mean(), 2
            ) if group["mobile_money_transactions"].notna().any() else 0.0,
            "average_days_since_last_activity": round(
                group["days_since_last_activity"].mean(), 2
            ) if group["days_since_last_activity"].notna().any() else 0.0,
        }

    return result
