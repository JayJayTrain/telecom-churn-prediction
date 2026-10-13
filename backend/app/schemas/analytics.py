from pydantic import BaseModel
from typing import Dict, List
from datetime import datetime


class AnalyticsResponse(BaseModel):
    total_customers: int
    active_customers: int
    churned_customers: int
    churn_rate_percent: float
    averages: Dict[str, float]


class RiskSummaryResponse(BaseModel):
    total_customers: int
    high_risk: int
    medium_risk: int
    low_risk: int
    high_risk_percentage: float
    medium_risk_percentage: float
    low_risk_percentage: float


class RiskCustomer(BaseModel):
    customer_id: str
    customer_name: str | None = None
    churn_probability: float
    prediction: int
    risk_category: str

    airtime_spend: float
    data_usage_mb: float
    call_minutes: float
    sms_count: int
    mobile_money_transactions: int
    days_since_last_activity: int


class RiskCustomersResponse(BaseModel):
    total_customers: int
    customers: List[RiskCustomer]


class UsageMetrics(BaseModel):
    customer_count: int
    average_airtime_spend: float
    average_data_usage_mb: float
    average_call_minutes: float
    average_sms_count: float
    average_mobile_money_transactions: float
    average_days_since_last_activity: float


class UsageAnalyticsResponse(BaseModel):
    high_risk: UsageMetrics
    medium_risk: UsageMetrics
    low_risk: UsageMetrics


class AnalyticsSnapshotResponse(BaseModel):
    generated_at: datetime
    risk_summary: RiskSummaryResponse
    usage_by_risk: UsageAnalyticsResponse
    historical_trends_available: bool
    note: str


class DailyRiskTrend(BaseModel):
    date: str
    total_customers: int
    high_risk: int
    medium_risk: int
    low_risk: int
    average_churn_probability: float


class RiskHistoryResponse(BaseModel):
    days_requested: int
    days_with_predictions: int
    history: List[DailyRiskTrend]
    note: str


class CustomerRiskMovement(BaseModel):
    customer_id: str
    previous_risk_category: str
    current_risk_category: str
    previous_probability: float
    current_probability: float
    probability_change: float
    movement: str
    previous_predicted_at: datetime
    current_predicted_at: datetime


class RiskMovementResponse(BaseModel):
    customers_compared: int
    increasing: int
    decreasing: int
    unchanged: int
    customers: List[CustomerRiskMovement]
