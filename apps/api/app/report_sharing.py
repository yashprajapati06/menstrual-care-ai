import secrets
import time
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from .config import settings
from .consultation_report import pdf_response, report_for_user
from .db import get_db
from .models import ConsultationShare, User
from .security import current_user, digest

router = APIRouter(prefix='/api/v1/reports', tags=['report sharing'])
MAX_ACTIVE_SHARES = 10


class CreateShare(BaseModel):
    expires_in_minutes: Literal[15, 60, 1440] = 1440
    consent: StrictBool
    start_date: date | None = None
    end_date: date | None = None
    appointment_notes: str = Field(default='', max_length=1000)


class ShareInfo(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: int
    expires_at: int
    revoked_at: int | None
    download_count: int
    last_download_at: int | None


class IssuedShare(ShareInfo):
    token: str
    share_url: str


class RedeemShare(BaseModel):
    token: str = Field(pattern=r'^[A-Za-z0-9_-]{43}$')


@router.post('/shares', response_model=IssuedShare, status_code=201)
def create_share(data: CreateShare, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not data.consent:
        raise HTTPException(422, 'Confirm that you want to share this PDF.')
    if db.scalar(select(User.id).where(User.id == user.id).with_for_update()) is None:
        raise HTTPException(401, 'Please sign in to continue.')
    now = int(time.time())
    active = db.scalar(select(func.count()).select_from(ConsultationShare).where(
        ConsultationShare.user_id == user.id, ConsultationShare.expires_at > now,
        ConsultationShare.revoked_at.is_(None),
    ))
    if active >= MAX_ACTIVE_SHARES:
        raise HTTPException(409, 'Revoke an active link before creating another.')
    pdf = report_for_user(db, user.id, data.start_date, data.end_date, data.appointment_notes.strip())
    token = secrets.token_urlsafe(32)
    db.execute(update(ConsultationShare).where(
        ConsultationShare.user_id == user.id, ConsultationShare.expires_at <= now,
        ConsultationShare.pdf.is_not(None),
    ).values(pdf=None))
    share = ConsultationShare(
        user_id=user.id, token_hash=digest(token), created_at=now,
        expires_at=now + data.expires_in_minutes * 60, pdf=pdf,
    )
    db.add(share)
    db.commit()
    origin = settings.report_share_origin or settings.web_origin
    return IssuedShare(**ShareInfo.model_validate(share).model_dump(), token=token,
                       share_url=f'{origin}/shared-report#{token}')


@router.get('/shares', response_model=list[ShareInfo])
def list_shares(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.execute(select(
        ConsultationShare.id, ConsultationShare.created_at,
        ConsultationShare.expires_at, ConsultationShare.revoked_at,
        ConsultationShare.download_count, ConsultationShare.last_download_at,
    ).where(ConsultationShare.user_id == user.id).order_by(ConsultationShare.id.desc()))
    return rows.mappings().all()


@router.delete('/shares/{share_id}', status_code=204)
def revoke_share(share_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    share = db.scalar(select(ConsultationShare).where(
        ConsultationShare.id == share_id, ConsultationShare.user_id == user.id,
    ))
    if share is None:
        raise HTTPException(404, 'Share link not found.')
    if share.revoked_at is None:
        share.revoked_at = int(time.time())
        share.pdf = None
        db.commit()
    return Response(status_code=204)


@router.post('/shared-download', response_class=Response, responses={200: {'content': {'application/pdf': {}}}})
def redeem_share(data: RedeemShare, db: Session = Depends(get_db)):
    now = int(time.time())
    pdf = db.scalar(update(ConsultationShare).where(
        ConsultationShare.token_hash == digest(data.token),
        ConsultationShare.expires_at > now,
        ConsultationShare.revoked_at.is_(None),
        ConsultationShare.pdf.is_not(None),
    ).values(
        download_count=ConsultationShare.download_count + 1, last_download_at=now,
    ).returning(ConsultationShare.pdf))
    if pdf is None:
        raise HTTPException(404, 'This report link is invalid, expired or revoked.')
    db.commit()
    return pdf_response(pdf)
