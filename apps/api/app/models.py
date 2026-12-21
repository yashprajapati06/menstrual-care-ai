from datetime import date
from sqlalchemy import ForeignKey, LargeBinary, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column
from .db import Base


class User(Base):
    __tablename__ = 'users'
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    password_hash: Mapped[str] = mapped_column(String(255))


class Session(Base):
    __tablename__ = 'sessions'
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    expires_at: Mapped[int]


class Period(Base):
    __tablename__ = 'periods'
    __table_args__ = (UniqueConstraint('user_id', 'start_date'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    start_date: Mapped[date]
    end_date: Mapped[date | None]
    flow: Mapped[str] = mapped_column(String(20))


class SymptomLog(Base):
    __tablename__ = 'symptom_logs'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True)
    log_date: Mapped[date] = mapped_column(primary_key=True)
    symptom: Mapped[str] = mapped_column(String(24), primary_key=True)
    severity: Mapped[str] = mapped_column(String(12))


class ConsultationShare(Base):
    __tablename__ = 'consultation_shares'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[int]
    expires_at: Mapped[int]
    revoked_at: Mapped[int | None]
    pdf: Mapped[bytes | None] = mapped_column(LargeBinary)
    download_count: Mapped[int] = mapped_column(server_default=text('0'))
    last_download_at: Mapped[int | None]


class DailyObservation(Base):
    __tablename__ = 'daily_observations'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), primary_key=True)
    log_date: Mapped[date] = mapped_column(primary_key=True)
    flow: Mapped[str | None] = mapped_column(String(12))
    mood: Mapped[str | None] = mapped_column(String(12))
    energy: Mapped[str | None] = mapped_column(String(12))
    sleep_minutes: Mapped[int | None]
    notes: Mapped[str | None] = mapped_column(String(1000))
