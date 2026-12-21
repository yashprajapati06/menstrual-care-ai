from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DBSession
from .config import settings
from .consultation_report import router as consultation_router
from .daily_log import router as daily_log_router
from .db import get_db
from .http_security import BrowserSecurity
from .health_chat import router as health_chat_router
from .journal_help import router as journal_help_router
from .models import Period, Session, User
from .observations import router as observations_router
from .privacy import router as privacy_router
from .quick_check_in import router as quick_check_in_router
from .report_sharing import router as report_sharing_router
from .schemas import Credentials, PeriodInput, PeriodOut, Registration, UserOut
from .security import COOKIE, DUMMY_HASH, auth_rate_limit, current_user, digest, issue_session, passwords
from .symptoms import router as symptoms_router

LOCAL_DOCS = settings.app_env == 'local'
app = FastAPI(
    title='Menstrual Care API', version='0.1.0',
    docs_url='/docs' if LOCAL_DOCS else None,
    redoc_url='/redoc' if LOCAL_DOCS else None,
    openapi_url='/openapi.json' if LOCAL_DOCS else None,
)
app.add_middleware(BrowserSecurity, origin=settings.web_origin, report_share_origin=settings.report_share_origin)
app.include_router(symptoms_router)
app.include_router(observations_router)
app.include_router(daily_log_router)
app.include_router(quick_check_in_router)
app.include_router(journal_help_router)
app.include_router(health_chat_router)
app.include_router(consultation_router)
app.include_router(report_sharing_router)
app.include_router(privacy_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _error: RequestValidationError):
    # FastAPI's default response includes the original invalid input.
    return JSONResponse({'detail': 'Check the submitted fields and try again.'}, status_code=422)


@app.get('/health')
@app.get('/api/v1/health')
def health(db: DBSession = Depends(get_db)):
    db.execute(text('SELECT 1'))
    return {'status': 'ok', 'version': '0.1.0'}


@app.post('/api/v1/auth/register', response_model=UserOut, status_code=201, dependencies=[Depends(auth_rate_limit)])
def register(data: Registration, request: Request, response: Response, db: DBSession = Depends(get_db)):
    name = data.name.strip()
    if not name:
        raise HTTPException(422, 'Please enter your name.')
    user = User(email=str(data.email).lower(), name=name, password_hash=passwords.hash(data.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'Unable to create this account. Try signing in.')
    issue_session(db, user, response, request.cookies.get(COOKIE))
    return user


@app.post('/api/v1/auth/login', response_model=UserOut, dependencies=[Depends(auth_rate_limit)])
def login(data: Credentials, request: Request, response: Response, db: DBSession = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == str(data.email).lower()))
    valid = passwords.verify(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid:
        raise HTTPException(401, 'Email or password is incorrect.')
    issue_session(db, user, response, request.cookies.get(COOKIE))
    return user


@app.get('/api/v1/auth/me', response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@app.post('/api/v1/auth/logout', status_code=204)
def logout(request: Request, response: Response, db: DBSession = Depends(get_db)):
    token = request.cookies.get(COOKIE)
    session = db.get(Session, digest(token)) if token else None
    if session:
        db.delete(session)
        db.commit()
    response.delete_cookie(COOKIE, path='/')


def check_overlap(db, user_id, data, exclude_id=None):
    entries = db.scalars(select(Period).where(Period.user_id == user_id)).all()
    for entry in entries:
        if entry.id == exclude_id:
            continue
        # An ongoing episode has no known upper boundary.
        if (data.end_date is None or entry.start_date <= data.end_date) and (entry.end_date is None or data.start_date <= entry.end_date):
            raise HTTPException(409, 'These dates overlap an existing entry. Update that entry first.')


def owned_period(db, user_id, period_id):
    entry = db.scalar(select(Period).where(Period.id == period_id, Period.user_id == user_id))
    if entry is None:
        raise HTTPException(404, 'Entry not found.')
    return entry


@app.get('/api/v1/periods', response_model=list[PeriodOut])
def list_periods(user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    return db.scalars(select(Period).where(Period.user_id == user.id).order_by(Period.start_date.desc())).all()


@app.post('/api/v1/periods', response_model=PeriodOut, status_code=201)
def add_period(data: PeriodInput, user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    db.scalar(select(User).where(User.id == user.id).with_for_update())
    check_overlap(db, user.id, data)
    entry = Period(user_id=user.id, **data.model_dump())
    db.add(entry)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, 'An entry already exists for this date.')
    return entry


@app.put('/api/v1/periods/{period_id}', response_model=PeriodOut)
def update_period(period_id: int, data: PeriodInput, user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    db.scalar(select(User).where(User.id == user.id).with_for_update())
    entry = owned_period(db, user.id, period_id)
    check_overlap(db, user.id, data, period_id)
    for key, value in data.model_dump().items():
        setattr(entry, key, value)
    db.commit()
    return entry


@app.delete('/api/v1/periods/{period_id}', status_code=204)
def delete_period(period_id: int, user: User = Depends(current_user), db: DBSession = Depends(get_db)):
    db.delete(owned_period(db, user.id, period_id))
    db.commit()
