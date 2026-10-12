from pydantic import BaseModel, Field


class CustomerData(BaseModel):

    airtime_spend: float = Field(
        ge=0,
        description="Customer airtime spending"
    )

    data_usage_mb: float = Field(
        ge=0,
        description="Customer mobile data usage in MB"
    )

    call_minutes: float = Field(
        ge=0,
        description="Total call minutes"
    )

    sms_count: int = Field(
        ge=0,
        description="Number of SMS messages"
    )

    mobile_money_transactions: int = Field(
        ge=0,
        description="Number of mobile money transactions"
    )

    days_since_last_activity: int = Field(
        ge=0,
        description="Days since customer's last activity"
    )
