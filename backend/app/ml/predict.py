import joblib
import pandas as pd

MODEL_PATH = "app/ml/churn_model.joblib"

FEATURES = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]

model = joblib.load(MODEL_PATH)


def classify_risk(probability: float):
    if probability < 0.30:
        return "LOW_RISK"
    elif probability < 0.70:
        return "MEDIUM_RISK"
    else:
        return "HIGH_RISK"


def predict_churn(customer_data: dict):
    df = pd.DataFrame(
        [customer_data],
        columns=FEATURES
    )

    probability = model.predict_proba(df)[0][1]
    prediction = int(probability >= 0.5)

    return {
        "churn_probability": round(float(probability), 4),
        "prediction": prediction,
        "risk_category": classify_risk(probability),
    }


def predict_batch(df: pd.DataFrame):
    """
    Run churn prediction for multiple customers.
    """

    missing_columns = [
        column
        for column in FEATURES
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing required columns: {missing_columns}"
        )

    probabilities = model.predict_proba(
        df[FEATURES]
    )[:, 1]

    predictions = (
        probabilities >= 0.5
    ).astype(int)

    results = df.copy()

    results["churn_probability"] = probabilities.round(4)

    results["prediction"] = predictions

    results["risk_category"] = [
        classify_risk(probability)
        for probability in probabilities
    ]

    return results