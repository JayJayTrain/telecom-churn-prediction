
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class CustomerProfileUpdate(BaseModel):
    phone_number: Optional[str] = Field(default=None, max_length=32)
    date_of_birth: Optional[date] = None
    tenure_months: Optional[int] = Field(default=None, ge=0, le=1200)
    customer_type: Optional[str] = Field(default=None, max_length=50)
    tariff_plan: Optional[str] = Field(default=None, max_length=100)
    region: Optional[str] = Field(default=None, max_length=100)
    subscription_date: Optional[date] = None


class CustomerProfileRead(CustomerProfileUpdate):
    customer_id: str
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
