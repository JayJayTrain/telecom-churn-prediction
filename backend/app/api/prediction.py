import os
from pathlib import Path

import pandas as pd
from fastapi import APIRouter, UploadFile, File, HTTPException, Depends
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db.models import Customer, CustomerUsage, ChurnPrediction
from app.schemas.prediction import CustomerData
from app.ml.predict import predict_churn, predict_batch

router = APIRouter(prefix="/predict", tags=["Prediction"])

UPLOAD_DIR = "data/uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

MODEL_VERSION = os.getenv("CHURN_MODEL_VERSION", "churn-model-v1")

FEATURES = [
    "airtime_spend",
    "data_usage_mb",
    "call_minutes",
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]

INTEGER_FEATURES = [
    "sms_count",
    "mobile_money_transactions",
    "days_since_last_activity",
]


@router.post("")
def predict(customer: CustomerData):
    return predict_churn(customer.model_dump())


def get_or_create_customer(
    db: Session,
    customer_id: str,
    customer_name: str | None = None,
) -> Customer:
    if customer_name is not None:
        customer_name = customer_name.strip() or None
        if customer_name is not None and len(customer_name) > 255:
            raise ValueError(
                f"customer_name for {customer_id} exceeds 255 characters."
            )

    customer = db.get(Customer, customer_id)

    if customer is None:
        customer = Customer(
            customer_id=customer_id,
            customer_name=customer_name,
        )
        db.add(customer)
        db.flush()
    elif customer_name is not None:
        customer.customer_name = customer_name

    return customer


def get_or_create_usage(
    db: Session,
    customer_id: str,
    row: pd.Series,
) -> CustomerUsage:
    """Reuse an exact matching usage record or create one from this batch row."""

    filters = [
        CustomerUsage.customer_id == customer_id,
        CustomerUsage.airtime_spend == float(row["airtime_spend"]),
        CustomerUsage.data_usage_mb == float(row["data_usage_mb"]),
        CustomerUsage.call_minutes == float(row["call_minutes"]),
        CustomerUsage.sms_count == int(row["sms_count"]),
        CustomerUsage.mobile_money_transactions
        == int(row["mobile_money_transactions"]),
        CustomerUsage.days_since_last_activity
        == int(row["days_since_last_activity"]),
    ]

    usage = (
        db.query(CustomerUsage)
        .filter(*filters)
        .order_by(CustomerUsage.id.desc())
        .first()
    )

    if usage is not None:
        return usage

    churn_value = None
    if "churn" in row.index and pd.notna(row["churn"]):
        try:
            numeric_churn = int(row["churn"])
        except (TypeError, ValueError):
            raise ValueError("The optional churn column must contain 0, 1, or blank values.")

        if numeric_churn not in (0, 1) or float(row["churn"]) != numeric_churn:
            raise ValueError("The optional churn column must contain 0, 1, or blank values.")

        churn_value = bool(numeric_churn)

    usage = CustomerUsage(
        customer_id=customer_id,
        airtime_spend=float(row["airtime_spend"]),
        data_usage_mb=float(row["data_usage_mb"]),
        call_minutes=float(row["call_minutes"]),
        sms_count=int(row["sms_count"]),
        mobile_money_transactions=int(row["mobile_money_transactions"]),
        days_since_last_activity=int(row["days_since_last_activity"]),
        churn=churn_value,
    )

    db.add(usage)
    db.flush()

    return usage


@router.post("/batch")
async def predict_batch_customers(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    original_filename = Path(file.filename or "batch.csv").name

    if not original_filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Only CSV files are currently supported.",
        )

    try:
        df = pd.read_csv(file.file)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to read CSV file: {exc}",
        ) from exc
    finally:
        await file.close()

    if df.empty:
        raise HTTPException(
            status_code=400,
            detail="The CSV file contains no customer records.",
        )

    if "customer_id" not in df.columns:
        raise HTTPException(
            status_code=400,
            detail="The CSV must include a customer_id column to save predictions.",
        )

    if df["customer_id"].isna().any():
        raise HTTPException(
            status_code=400,
            detail="customer_id cannot contain blank values.",
        )

    df["customer_id"] = df["customer_id"].astype(str).str.strip()

    if (df["customer_id"] == "").any():
        raise HTTPException(
            status_code=400,
            detail="customer_id cannot contain blank values.",
        )

    missing_features = [column for column in FEATURES if column not in df.columns]
    if missing_features:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {missing_features}",
        )

    try:
        for column in FEATURES:
            df[column] = pd.to_numeric(df[column], errors="raise")

        if df[FEATURES].isna().any().any():
            raise ValueError("Usage features cannot contain blank values.")

        if (df[FEATURES] < 0).any().any():
            raise ValueError("Usage features cannot contain negative values.")

        for column in INTEGER_FEATURES:
            if not (df[column] % 1 == 0).all():
                raise ValueError(f"{column} must contain whole numbers.")
            df[column] = df[column].astype(int)

        results = predict_batch(df)

    except (ValueError, TypeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to generate predictions: {exc}",
        ) from exc

    saved_count = 0

    try:
        for _, row in results.iterrows():
            customer_id = str(row["customer_id"])

            raw_name = row.get("customer_name")
            customer_name = (
                str(raw_name).strip()
                if pd.notna(raw_name)
                else None
            )
            customer_name = customer_name or None

            get_or_create_customer(
                db,
                customer_id,
                customer_name,
            )

            usage = get_or_create_usage(db, customer_id, row)

            prediction_record = ChurnPrediction(
                customer_id=customer_id,
                usage_id=usage.id,
                churn_probability=float(row["churn_probability"]),
                prediction=int(row["prediction"]),
                risk_category=str(row["risk_category"]),
                model_version=MODEL_VERSION,
            )

            db.add(prediction_record)
            saved_count += 1

        db.commit()

    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Failed to save predictions to the database: {exc}",
        ) from exc

    output_filename = f"{Path(original_filename).stem}_predictions.csv"
    output_path = os.path.join(UPLOAD_DIR, output_filename)

    try:
        results.to_csv(output_path, index=False)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Predictions were saved, but the CSV could not be written: {exc}",
        ) from exc

    risk_counts = results["risk_category"].value_counts().to_dict()

    return {
        "filename": original_filename,
        "total_customers": len(results),
        "predictions_saved": saved_count,
        "high_risk": int(risk_counts.get("HIGH_RISK", 0)),
        "medium_risk": int(risk_counts.get("MEDIUM_RISK", 0)),
        "low_risk": int(risk_counts.get("LOW_RISK", 0)),
        "output_file": output_filename,
        "model_version": MODEL_VERSION,
        "message": "Batch predictions completed and saved to PostgreSQL.",
    }

@router.get("/download/{filename}")
def download_prediction_csv(filename: str):
    safe_filename = Path(filename).name

    if safe_filename != filename or not safe_filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Invalid download filename.")

    upload_root = Path(UPLOAD_DIR).resolve()
    output_path = (upload_root / safe_filename).resolve()

    if output_path.parent != upload_root or not output_path.is_file():
        raise HTTPException(status_code=404, detail="Prediction CSV file not found.")

    return FileResponse(
        path=str(output_path),
        media_type="text/csv",
        filename=safe_filename,
    )

