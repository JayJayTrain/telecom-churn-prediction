import os
import shutil

from fastapi import APIRouter, UploadFile, File, HTTPException

from app.services.data_service import validate_customer_data


router = APIRouter(
    prefix="/data",
    tags=["Data"]
)

UPLOAD_DIR = "data/uploads"

os.makedirs(UPLOAD_DIR, exist_ok=True)


@router.post("/upload")
async def upload_customer_data(
    file: UploadFile = File(...)
):
    if not file.filename.endswith(".csv"):
        raise HTTPException(
            status_code=400,
            detail="Only CSV files are currently supported."
        )

    file_path = os.path.join(
        UPLOAD_DIR,
        file.filename
    )

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    validation_result = validate_customer_data(
        file_path
    )

    return {
        "filename": file.filename,
        **validation_result
    }