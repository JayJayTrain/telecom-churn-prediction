
import pandas as pd
from sqlalchemy.orm import Session

from app.db.models import Customer, CustomerUsage, DataImport


REQUIRED_COLUMNS = [
    "customer_id",
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]

NUMERIC_COLUMNS = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]


def validate_customer_data(file_path: str):
    df = pd.read_csv(file_path)

    missing_columns = [
        column
        for column in REQUIRED_COLUMNS
        if column not in df.columns
    ]

    if missing_columns:
        return {
            "records": len(df),
            "columns": len(df.columns),
            "column_names": list(df.columns),
            "missing_columns": missing_columns,
            "missing_values": None,
            "valid": False,
        }

    missing_values = int(
        df[REQUIRED_COLUMNS].isnull().sum().sum()
    )

    return {
        "records": len(df),
        "columns": len(df.columns),
        "column_names": list(df.columns),
        "missing_columns": [],
        "missing_values": missing_values,
        "valid": missing_values == 0,
    }


def import_customer_data(
    file_path: str,
    filename: str,
    db: Session,
):
    df = pd.read_csv(file_path)

    missing_columns = [
        column for column in REQUIRED_COLUMNS
        if column not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing required columns: {missing_columns}"
        )

    if df.empty:
        raise ValueError("The CSV file contains no customer records.")

    if df[REQUIRED_COLUMNS].isnull().any().any():
        raise ValueError(
            "Required customer fields contain missing values."
        )

    df["customer_id"] = df["customer_id"].astype(str).str.strip()

    if (df["customer_id"] == "").any():
        raise ValueError("customer_id cannot be empty.")

    for column in NUMERIC_COLUMNS:
        df[column] = pd.to_numeric(
            df[column], errors="raise"
        )

    if df[NUMERIC_COLUMNS].isnull().any().any():
        raise ValueError("Numeric fields cannot contain missing values.")

    if (df[NUMERIC_COLUMNS] < 0).any().any():
        raise ValueError("Usage values cannot be negative.")

    integer_columns = [
        "sms_count",
        "mobile_money_transactions",
        "days_since_last_activity",
    ]

    for column in integer_columns:
        if not (df[column] % 1 == 0).all():
            raise ValueError(
                f"{column} must contain whole numbers."
            )
        df[column] = df[column].astype(int)

    if "churn" in df.columns:
        churn = pd.to_numeric(df["churn"], errors="raise")

        if churn.notna().any() and not churn.dropna().isin([0, 1]).all():
            raise ValueError("churn must contain only 0, 1, or blank values.")

        df["churn"] = churn

    data_import = DataImport(
        filename=filename,
        status="processing",
        total_records=len(df),
        valid_records=0,
    )

    try:
        db.add(data_import)
        db.flush()

        for _, row in df.iterrows():
            customer_id = row["customer_id"]

            customer = db.get(Customer, customer_id)

            if customer is None:
                customer = Customer(customer_id=customer_id)
                db.add(customer)
                db.flush()

            churn_value = None

            if "churn" in df.columns and pd.notna(row.get("churn")):
                churn_value = bool(int(row["churn"]))

            usage = CustomerUsage(
                customer_id=customer_id,
                import_id=data_import.id,
                airtime_spend=float(row["airtime_spend"]),
                data_usage_mb=float(row["data_usage_mb"]),
                call_minutes=float(row["call_minutes"]),
                sms_count=int(row["sms_count"]),
                mobile_money_transactions=int(
                    row["mobile_money_transactions"]
                ),
                days_since_last_activity=int(
                    row["days_since_last_activity"]
                ),
                churn=churn_value,
            )
            db.add(usage)

        data_import.status = "completed"
        data_import.valid_records = len(df)
        db.commit()

        return {
            "import_id": data_import.id,
            "status": data_import.status,
            "total_records": data_import.total_records,
            "valid_records": data_import.valid_records,
        }

    except Exception:
        db.rollback()
        raise
