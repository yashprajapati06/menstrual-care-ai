from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .observations import FlowMoodInput, ObservationOut, save_observation
from .security import current_user
from .symptoms import CheckInEntry, Severity, SymptomOut, save_entries

router = APIRouter(prefix='/api/v1/quick-check-in', tags=['check-in'])


class QuickCheckInInput(FlowMoodInput):
    cramps: Severity | None = None


class QuickCheckInOut(BaseModel):
    observation: ObservationOut | None
    cramps: SymptomOut | None


@router.patch('/{log_date}', response_model=QuickCheckInOut)
def save_quick_check_in(log_date: date, data: QuickCheckInInput,
                        user: User = Depends(current_user), db: Session = Depends(get_db)):
    # Blank fields leave existing entries alone. Full journal forms can clear them.
    changes = data.model_dump(exclude_none=True, exclude={'cramps'})
    if not changes and data.cramps is None:
        raise HTTPException(422, 'Choose at least one field to save.')
    observation = save_observation(log_date, changes, user.id, db) if changes else None
    cramps = None
    if data.cramps is not None:
        cramps = save_entries(log_date, [CheckInEntry(symptom='cramps', severity=data.cramps)], user.id, db)[0]
    db.commit()
    return QuickCheckInOut(observation=observation, cramps=cramps)
