import json
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DBSession, load_only

from .config import settings
from .consultation_report import consultation_pdf, pdf_response
from .db import get_db
from .models import ConsultationShare, DailyObservation, Period, Session, SymptomLog, User
from .observations import ObservationOut, observation_query
from .schemas import PeriodOut, UserOut
from .security import COOKIE, auth_rate_limit, current_user, passwords
from .symptoms import SymptomOut

router = APIRouter(prefix='/api/v1/privacy', tags=['privacy'])


class DeleteAccount(BaseModel):
    model_config = ConfigDict(extra='forbid')
    password: str = Field(min_length=1, max_length=128)


@router.get('/export.pdf', response_class=Response, responses={200: {'content': {'application/pdf': {}}}})
def export_pdf(user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    periods = db.scalars(select(Period).where(Period.user_id == user.id)).all()
    symptoms = db.scalars(select(SymptomLog).where(SymptomLog.user_id == user.id)
                          .order_by(SymptomLog.log_date.desc(), SymptomLog.symptom)).all()
    shares = db.scalars(select(ConsultationShare).where(ConsultationShare.user_id == user.id)
                        .order_by(ConsultationShare.id.desc()).options(
                            load_only(ConsultationShare.created_at, ConsultationShare.expires_at, ConsultationShare.revoked_at)
                        )).all()
    observations = db.scalars(observation_query(user.id)).all()
    return pdf_response(consultation_pdf(periods, symptoms, account=user, shares=shares,
                                        observations=observations), 'menstrual-care-data.pdf')


@router.get('/export', response_class=Response, responses={200: {'content': {'application/json': {}}}})
def export_data(user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    periods = db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date.desc()))
    symptoms = db.scalars(select(SymptomLog).where(SymptomLog.user_id == user.id)
                          .order_by(SymptomLog.log_date.desc(), SymptomLog.symptom))
    shares = db.execute(select(
        ConsultationShare.id, ConsultationShare.created_at,
        ConsultationShare.expires_at, ConsultationShare.revoked_at,
    ).where(ConsultationShare.user_id == user.id).order_by(ConsultationShare.id.desc()))
    payload = {
        'format_version': 1,
        'exported_at': datetime.now(UTC).isoformat(),
        'account': UserOut.model_validate(user).model_dump(mode='json'),
        'periods': [PeriodOut.model_validate(period).model_dump(mode='json') for period in periods],
        'daily_symptoms': [SymptomOut.model_validate(entry).model_dump(mode='json') for entry in symptoms],
        'daily_observations': [ObservationOut.model_validate(entry).model_dump(mode='json')
                               for entry in db.scalars(observation_query(user.id))],
        'consultation_shares': [dict(row) for row in shares.mappings()],
    }
    return Response(
        json.dumps(payload, ensure_ascii=False, indent=2) + '\n', media_type='application/json',
        headers={'Content-Disposition': 'attachment; filename="menstrual-care-data.json"'},
    )


@router.delete('/account', status_code=204, dependencies=[Depends(auth_rate_limit)])
def delete_account(data: DeleteAccount, user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    if not passwords.verify(data.password, user.password_hash):
        raise HTTPException(403, 'Password is incorrect.')
    user_id = user.id
    locked = db.scalar(select(User.id).where(User.id == user_id).with_for_update())
    if locked is None:
        raise HTTPException(401, 'Please sign in to continue.')
    for table in (ConsultationShare, DailyObservation, SymptomLog, Period, Session):
        db.execute(delete(table).where(table.user_id == user_id))
    db.execute(delete(User).where(User.id == user_id))
    db.commit()
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path='/', secure=settings.secure_cookies, httponly=True, samesite='strict')
    return response
