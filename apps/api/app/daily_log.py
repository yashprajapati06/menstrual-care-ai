from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete
from sqlalchemy.orm import Session

from .db import get_db
from .models import SymptomLog, User
from .observations import FlowMoodInput, ObservationOut, save_observation
from .security import current_user
from .symptoms import CheckInEntry, Severity, Symptom, SymptomOut, save_entries

router = APIRouter(prefix='/api/v1/daily-log', tags=['check-in'])


class DailyLogInput(FlowMoodInput):
    notes: str | None = Field(default=None, max_length=1000, pattern=r'^[^\x00]*$')
    symptoms: dict[Symptom, Severity | None] = Field(default_factory=dict)


class DailyLogOut(BaseModel):
    observation: ObservationOut | None
    symptoms: list[SymptomOut]


@router.patch('/{log_date}', response_model=DailyLogOut)
def save_daily_log(log_date: date, data: DailyLogInput,
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    changes = data.model_dump(exclude_unset=True, exclude={'symptoms'})
    if 'notes' in changes:
        changes['notes'] = (data.notes or '').strip() or None
    if not changes and not data.symptoms:
        raise HTTPException(422, 'Choose something to save.')

    observation = save_observation(log_date, changes, user.id, db) if changes else None
    entries = [CheckInEntry(symptom=symptom, severity=severity)
               for symptom, severity in data.symptoms.items() if severity is not None]
    removed = [symptom for symptom, severity in data.symptoms.items() if severity is None]
    saved = save_entries(log_date, entries, user.id, db) if entries else []
    if removed:
        db.execute(delete(SymptomLog).where(
            SymptomLog.user_id == user.id, SymptomLog.log_date == log_date, SymptomLog.symptom.in_(removed),
        ))
    db.commit()
    return DailyLogOut(observation=observation, symptoms=saved)
