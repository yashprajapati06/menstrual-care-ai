from datetime import date
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)


class Registration(Credentials):
    name: str = Field(min_length=1, max_length=80)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    name: str


class PeriodInput(BaseModel):
    start_date: date
    end_date: date | None = None
    flow: Literal['not_recorded', 'light', 'moderate', 'heavy'] = 'not_recorded'

    @model_validator(mode='after')
    def validate_dates(self):
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError('End date must be on or after the start date.')
        return self


class PeriodOut(PeriodInput):
    model_config = ConfigDict(from_attributes=True)
    id: int
