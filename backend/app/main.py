from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.data import router as data_router
from app.api.prediction import router as prediction_router
from app.api.analytics import router as analytics_router
from app.api.customers import router as customers_router
from app.api.assistant import router as assistant_router


app = FastAPI(
    title="Telecom Churn Prediction API",
    description="Backend API for telecom customer churn analytics and prediction",
    version="0.3.0",

)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(data_router)
app.include_router(prediction_router)
app.include_router(analytics_router)
app.include_router(customers_router)
app.include_router(assistant_router)


@app.get("/")
def root():
    return {
        "message": "Telecom Churn Prediction API is running"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy"
    }
