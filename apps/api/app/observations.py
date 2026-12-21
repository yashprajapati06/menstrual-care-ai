from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .db import get_db
from .models import DailyObservation, User
from .security import current_user

router = APIRouter(prefix='/api/v1/observations', tags=['observations'])


class FlowMoodInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    flow: Literal['none', 'spotting', 'light', 'moderate', 'heavy'] | None = None
    mood: Literal['calm', 'happy', 'low', 'stressed', 'irritable'] | None = None


class ObservationInput(FlowMoodInput):
    energy: Literal['low', 'steady', 'high'] | None = None
    sleep_minutes: int | None = Field(default=None, ge=0, le=1440, strict=True)


class ObservationOut(ObservationInput):
    model_config = ConfigDict(from_attributes=True)
    log_date: date
    notes: str | None = None


def observation_query(user_id: int):
    return select(DailyObservation).where(DailyObservation.user_id == user_id).order_by(DailyObservation.log_date.desc())


@router.get('', response_model=list[ObservationOut])
def list_observations(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return db.scalars(observation_query(user.id)).all()


@router.patch('/{log_date}', response_model=ObservationOut)
def update_observation(log_date: date, data: ObservationInput,
                       user: User = Depends(current_user), db: Session = Depends(get_db)):
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, 'Choose an observation to save.')
    result = save_observation(log_date, changes, user.id, db)
    db.commit()
    return result


def save_observation(log_date: date, changes: dict, user_id: int, db: Session) -> ObservationOut:
    insert = sqlite_insert if db.get_bind().dialect.name == 'sqlite' else pg_insert
    statement = insert(DailyObservation).values(user_id=user_id, log_date=log_date, **changes)
    row = db.scalars(statement.on_conflict_do_update(
        index_elements=['user_id', 'log_date'], set_=changes,
    ).returning(DailyObservation)).one()
    result = ObservationOut.model_validate(row)
    if all(getattr(result, name) is None for name in ('flow', 'mood', 'energy', 'sleep_minutes', 'notes')):
        db.execute(delete(DailyObservation).where(
            DailyObservation.user_id == user_id, DailyObservation.log_date == log_date,
        ))
    return result
