import os
import joblib
import pandas as pd

from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    confusion_matrix,
)


DATA_PATH = "data/training_customers.csv"
MODEL_PATH = "app/ml/churn_model.joblib"


FEATURES = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]

TARGET = "churn"


def train_model():

    df = pd.read_csv(DATA_PATH)

    X = df[FEATURES]
    y = df[TARGET]

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.25,
        random_state=42,
        stratify=y,
    )

    model = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "classifier",
                LogisticRegression(
                    random_state=42
                ),
            ),
        ]
    )

    model.fit(X_train, y_train)

    predictions = model.predict(X_test)
    probabilities = model.predict_proba(X_test)[:, 1]

    print("\n===== MODEL PERFORMANCE =====")

    print(
        f"Accuracy:  {accuracy_score(y_test, predictions):.3f}"
    )

    print(
        f"Precision: {precision_score(y_test, predictions, zero_division=0):.3f}"
    )

    print(
        f"Recall:    {recall_score(y_test, predictions, zero_division=0):.3f}"
    )

    print(
        f"F1 Score:  {f1_score(y_test, predictions, zero_division=0):.3f}"
    )

    print(
        f"ROC-AUC:   {roc_auc_score(y_test, probabilities):.3f}"
    )

    print("\nConfusion Matrix:")

    print(confusion_matrix(y_test, predictions))

    os.makedirs(
        os.path.dirname(MODEL_PATH),
        exist_ok=True
    )

    joblib.dump(model, MODEL_PATH)

    print(
        f"\nModel saved to: {MODEL_PATH}"
    )


if __name__ == "__main__":
    train_model()
