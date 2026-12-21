from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .db import get_db
from .models import SymptomLog, User
from .security import current_user

router = APIRouter(prefix='/api/v1/symptoms', tags=['symptoms'])
Symptom = Literal['cramps', 'headache', 'fatigue', 'bloating', 'spotting', 'mood_changes']
Severity = Literal['mild', 'moderate', 'severe']


class SymptomInput(BaseModel):
    severity: Severity


class SymptomOut(SymptomInput):
    model_config = ConfigDict(from_attributes=True)
    log_date: date
    symptom: Symptom


class CheckInEntry(SymptomInput):
    symptom: Symptom


class CheckIn(BaseModel):
    entries: list[CheckInEntry] = Field(min_length=1, max_length=6)

    @model_validator(mode='after')
    def no_duplicates(self):
        if len({entry.symptom for entry in self.entries}) != len(self.entries):
            raise ValueError('Each symptom can be submitted once per check-in.')
        return self


@router.get('', response_model=list[SymptomOut])
def history(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(
        select(SymptomLog).where(SymptomLog.user_id == user.id)
        .order_by(SymptomLog.log_date.desc(), SymptomLog.symptom)
    ).all()


def save_entries(log_date: date, entries: list[CheckInEntry], user_id: int, db: Session):
    insert = sqlite_insert if db.get_bind().dialect.name == 'sqlite' else pg_insert
    statement = insert(SymptomLog).values([
        {'user_id': user_id, 'log_date': log_date, **entry.model_dump()}
        for entry in sorted(entries, key=lambda item: item.symptom)
    ])
    db.execute(statement.on_conflict_do_update(
        index_elements=['user_id', 'log_date', 'symptom'],
        set_={'severity': statement.excluded.severity},
    ))
    return [SymptomOut(log_date=log_date, **entry.model_dump()) for entry in entries]


@router.put('/{log_date}', response_model=list[SymptomOut])
def save_check_in(log_date: date, data: CheckIn,
                  user: User = Depends(current_user), db: Session = Depends(get_db)):
    saved = save_entries(log_date, data.entries, user.id, db)
    db.commit()
    return saved


@router.put('/{log_date}/{symptom}', response_model=SymptomOut)
def save(log_date: date, symptom: Symptom, data: SymptomInput,
         user: User = Depends(current_user), db: Session = Depends(get_db)):
    saved = save_entries(log_date, [CheckInEntry(symptom=symptom, severity=data.severity)], user.id, db)[0]
    db.commit()
    return saved


@router.delete('/{log_date}/{symptom}', status_code=204)
def remove(log_date: date, symptom: Symptom, user: User = Depends(current_user),
           db: Session = Depends(get_db)):
    db.execute(delete(SymptomLog).where(
        SymptomLog.user_id == user.id, SymptomLog.log_date == log_date, SymptomLog.symptom == symptom,
    ))
    db.commit()
    return Response(status_code=204)
