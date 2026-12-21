import hashlib
import secrets
import time
from collections import defaultdict, deque
from threading import Lock
from fastapi import Depends, HTTPException, Request, Response
from pwdlib import PasswordHash
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as DBSession
from .config import settings
from .db import get_db
from .models import Session, User

passwords = PasswordHash.recommended()
DUMMY_HASH = passwords.hash('dummy-password-for-timing-only')
COOKIE = 'mc_session'
attempts = defaultdict(deque)
attempt_lock = Lock()


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def auth_rate_limit(request: Request):
    # Local milestone limiter. Replace with a shared store before multiple workers.
    ip = request.client.host if request.client else 'unknown'
    now = time.monotonic()
    with attempt_lock:
        for key in list(attempts):
            while attempts[key] and attempts[key][0] < now - 60:
                attempts[key].popleft()
            if not attempts[key]:
                del attempts[key]
        bucket = attempts[ip]
        if len(bucket) >= 10:
            raise HTTPException(429, 'Too many attempts. Try again in one minute.')
        bucket.append(now)


def issue_session(db: DBSession, user: User, response: Response, replaced_token: str | None = None):
    if db.scalar(select(User.id).where(User.id == user.id).with_for_update()) is None:
        raise HTTPException(401, 'Please sign in to continue.')
    now = int(time.time())
    db.execute(delete(Session).where(Session.user_id == user.id, Session.expires_at <= now))
    if replaced_token:
        db.execute(delete(Session).where(Session.token_hash == digest(replaced_token)))
    token = secrets.token_urlsafe(32)
    seconds = settings.session_hours * 3600
    db.add(Session(token_hash=digest(token), user_id=user.id, expires_at=now + seconds))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=seconds, httponly=True, secure=settings.secure_cookies, samesite='strict', path='/')


def current_user(request: Request, db: DBSession = Depends(get_db)) -> User:
    token = request.cookies.get(COOKIE)
    session = db.get(Session, digest(token)) if token else None
    if session is None or session.expires_at <= int(time.time()):
        raise HTTPException(401, 'Please sign in to continue.')
    user = db.get(User, session.user_id)
    if user is None:
        raise HTTPException(401, 'Please sign in to continue.')
    return user
