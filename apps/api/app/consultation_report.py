from datetime import UTC, date, datetime
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from typing import Sequence
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import get_db
from .models import ConsultationShare, DailyObservation, Period, SymptomLog, User
from .security import current_user

router = APIRouter(prefix='/api/v1/reports', tags=['reports'])
INK = colors.HexColor('#35233B')
MUTED = colors.HexColor('#66586C')
ACCENT = colors.HexColor('#803D69')
TINT = colors.HexColor('#F7EDF5')
LINE = colors.HexColor('#EDDEE9')


def display_date(value):
    return value.strftime('%d %b %Y')


def display_average(values):
    if not values:
        return 'Insufficient records'
    average = (Decimal(sum(values)) / len(values)).quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)
    return format(average, 'f').rstrip('0').rstrip('.') + ' days'


def footer(canvas, document):
    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.line(44, 42, A4[0] - 44, 42)
    canvas.setFont('Helvetica', 9)
    canvas.setFillColor(MUTED)
    canvas.drawString(44, 28, document.title)
    canvas.drawRightString(A4[0] - 44, 28, f'Page {document.page}')
    canvas.restoreState()


def consultation_pdf(
    periods: Sequence[Period], symptoms: Sequence[SymptomLog], *,
    account: User | None = None, shares: Sequence[ConsultationShare] = (),
    start_date: date | None = None, end_date: date | None = None,
    appointment_notes: str = '',
    observations: Sequence[DailyObservation] = (),
) -> bytes:
    buffer = BytesIO()
    report_title = 'Personal data export' if account is not None else 'Consultation report'
    now = datetime.now(UTC)
    document = SimpleDocTemplate(
        buffer, pagesize=A4, title=f'Menstrual Care AI - {report_title}',
        leftMargin=44, rightMargin=44, topMargin=40, bottomMargin=58,
    )
    brand = ParagraphStyle('Brand', fontName='Helvetica-Bold', fontSize=10, leading=14, textColor=ACCENT)
    title = ParagraphStyle('Title', fontName='Helvetica-Bold', fontSize=25, leading=30, textColor=INK, spaceAfter=8)
    heading = ParagraphStyle('Heading', fontName='Helvetica-Bold', fontSize=14, leading=18, textColor=INK,
                             spaceBefore=17, spaceAfter=8, keepWithNext=True)
    body = ParagraphStyle('Body', fontName='Helvetica', fontSize=10, leading=14, textColor=MUTED, spaceAfter=7)
    story = [
        Paragraph('MENSTRUAL CARE AI', brand),
        Spacer(1, 7),
        Paragraph(report_title, title),
        Paragraph(f'Generated {display_date(now)} (UTC) | ' + (
            f'{display_date(start_date)} to {display_date(end_date)}' if start_date and end_date else 'All saved records'
        ), body),
    ]
    if appointment_notes:
        story.append(Paragraph('Appointment notes', heading))
        for line in appointment_notes.splitlines():
            if line.strip():
                story.append(Paragraph(escape(line), body))

    if account is not None:
        story.extend([
            Paragraph('Account details', heading),
            Paragraph(f'<b>Name:</b> {escape(account.name)}', body),
            Paragraph(f'<b>Email:</b> {escape(account.email)}', body),
        ])
    else:
        story.append(Paragraph('Self-reported observations and summaries for discussion at a healthcare appointment.', body))

    def table(headers, rows, widths):
        result = LongTable([headers, *rows], colWidths=[(document.width - 12) * fraction for fraction in widths],
                           repeatRows=1, hAlign='LEFT')
        result.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), TINT),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#FCF8FB')]),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('TEXTCOLOR', (0, 0), (-1, -1), INK),
            ('FONTSIZE', (0, 0), (-1, -1), 10),
            ('LEFTPADDING', (0, 0), (-1, -1), 9),
            ('TOPPADDING', (0, 0), (-1, -1), 7),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 7),
            ('LINEBELOW', (0, 0), (-1, 0), 0.6, LINE),
        ]))
        return result

    ordered = sorted(periods, key=lambda period: period.start_date)
    intervals = [
        (previous.start_date, current.start_date, (current.start_date - previous.start_date).days)
        for previous, current in zip(ordered, ordered[1:])
    ]
    def completed_in_range(period):
        return period.end_date is not None and (end_date is None or period.end_date <= end_date)

    durations = [(period.end_date - period.start_date).days + 1 for period in ordered if completed_in_range(period)]
    story.append(Paragraph('Cycle patterns', heading))
    story.append(table(
        ('Measure', 'Average', 'Records used'),
        [
            ('Cycle length', display_average([days for _, _, days in intervals]), str(len(intervals))),
            ('Period duration', display_average(durations), str(len(durations))),
        ],
        (0.40, 0.36, 0.24),
    ))
    story.append(Spacer(1, 8))
    story.append(Paragraph(
        'Cycle length counts days between consecutive recorded starts. Period duration includes both dates '
        'and uses completed periods. Missing entries can make recorded gaps appear longer.', body,
    ))
    if start_date:
        story.append(Paragraph('Period history uses starts within the selected dates. Durations use periods that also end within those dates.', body))
    if intervals:
        story.append(Paragraph('Recent cycle intervals', heading))
        story.append(table(
            ('Previous start', 'Next start', 'Gap'),
            [(display_date(start), display_date(end), f'{days} days') for start, end, days in reversed(intervals[-5:])],
            (0.40, 0.36, 0.24),
        ))

    story.append(Paragraph(f'Period history ({len(ordered)})', heading))
    if ordered:
        story.append(table(
            ('Start', 'End', 'Reported flow', 'Duration'),
            [
                (display_date(period.start_date), display_date(period.end_date) if completed_in_range(period)
                 else 'Outside range' if period.end_date else 'Ongoing',
                 period.flow.replace('_', ' ').capitalize(),
                 f'{(period.end_date - period.start_date).days + 1} days' if completed_in_range(period) else '-')
                for period in reversed(ordered)
            ],
            (0.27, 0.27, 0.26, 0.20),
        ))
    else:
        story.append(Paragraph('No periods recorded.', body))

    story.append(Paragraph(f'Daily symptoms ({len(symptoms)})', heading))
    if symptoms:
        story.append(table(
            ('Date', 'Symptom', 'Reported severity'),
            [(display_date(entry.log_date), entry.symptom.replace('_', ' ').capitalize(), entry.severity.capitalize())
             for entry in symptoms],
            (0.31, 0.34, 0.35),
        ))
    else:
        story.append(Paragraph('No daily symptoms recorded.', body))
    if observations:
        story.append(Paragraph('Daily observations' if account else 'Daily flow', heading))
        if account:
            story.append(table(('Date', 'Flow', 'Mood', 'Energy', 'Sleep (min)'),
                               [(display_date(r.log_date), r.flow or '-', r.mood or '-', r.energy or '-',
                                 str(r.sleep_minutes) if r.sleep_minutes is not None else '-') for r in observations],
                               (0.25, 0.18, 0.19, 0.18, 0.20)))
        else:
            story.append(table(('Date', 'Reported flow'),
                               [(display_date(r.log_date), r.flow.capitalize()) for r in observations],
                               (0.50, 0.50)))
    if account is not None:
        noted_days = [row for row in observations if row.notes]
        if noted_days:
            story.append(Paragraph('Daily journal notes', heading))
            for row in noted_days:
                story.append(Paragraph(display_date(row.log_date), body))
                for line in row.notes.splitlines():
                    if line.strip():
                        story.append(Paragraph(escape(line), body))
        story.append(Paragraph(f'Share link history ({len(shares)})', heading))
        if shares:
            def timestamp(value):
                return datetime.fromtimestamp(value, UTC).strftime('%d %b %Y, %H:%M')

            rows = []
            for share in shares:
                status = 'Expired' if share.expires_at <= now.timestamp() else 'Active'
                if share.revoked_at is not None:
                    status = 'Revoked'
                rows.append((
                    timestamp(share.created_at), timestamp(share.expires_at), status,
                    timestamp(share.revoked_at) if share.revoked_at is not None else '-',
                ))
            story.append(table(('Created (UTC)', 'Expires (UTC)', 'Status', 'Revoked (UTC)'), rows,
                               (0.28, 0.28, 0.16, 0.28)))
        else:
            story.append(Paragraph('No consultation links created.', body))
    document.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()


def report_queries(user_id: int, start_date: date | None, end_date: date | None):
    if (start_date is None) != (end_date is None) or (start_date and end_date and start_date > end_date):
        raise HTTPException(422, 'Choose a valid start and end date.')
    periods = select(Period).where(Period.user_id == user_id)
    symptoms = select(SymptomLog).where(SymptomLog.user_id == user_id)
    if start_date and end_date:
        periods = periods.where(Period.start_date.between(start_date, end_date))
        symptoms = symptoms.where(SymptomLog.log_date.between(start_date, end_date))
    return periods, symptoms


def flow_query(user_id: int, start_date: date | None, end_date: date | None):
    flow = select(DailyObservation).where(DailyObservation.user_id == user_id, DailyObservation.flow.is_not(None))
    if start_date and end_date:
        flow = flow.where(DailyObservation.log_date.between(start_date, end_date))
    return flow


def report_for_user(db: Session, user_id: int, start_date: date | None = None, end_date: date | None = None,
                    appointment_notes: str = '') -> bytes:
    periods, symptoms = report_queries(user_id, start_date, end_date)
    flow = flow_query(user_id, start_date, end_date)
    return consultation_pdf(
        db.scalars(periods).all(),
        db.scalars(symptoms.order_by(SymptomLog.log_date.desc(), SymptomLog.symptom)).all(),
        start_date=start_date, end_date=end_date,
        appointment_notes=appointment_notes,
        observations=db.scalars(flow.order_by(DailyObservation.log_date.desc())).all(),
    )


def pdf_response(contents: bytes, filename: str = 'menstrual-care-consultation.pdf') -> Response:
    return Response(
        contents, media_type='application/pdf',
        headers={'Content-Disposition': f'attachment; filename="{filename}"'},
    )


@router.get('/consultation-preview')
def preview_consultation(
    start_date: date | None = None, end_date: date | None = None,
    user: User = Depends(current_user), db: Session = Depends(get_db),
):
    periods, symptoms = report_queries(user.id, start_date, end_date)
    flow = flow_query(user.id, start_date, end_date)
    return {
        'periods': db.scalar(select(func.count()).select_from(periods.subquery())),
        'symptoms': db.scalar(select(func.count()).select_from(symptoms.subquery())),
        'daily_flow': db.scalar(select(func.count()).select_from(flow.subquery())),
    }


@router.get('/consultation.pdf', response_class=Response, responses={200: {'content': {'application/pdf': {}}}})
def download_consultation(
    start_date: date | None = None, end_date: date | None = None,
    user: User = Depends(current_user), db: Session = Depends(get_db),
):
    return pdf_response(report_for_user(db, user.id, start_date, end_date))


class ConsultationRequest(BaseModel):
    start_date: date | None = None
    end_date: date | None = None
    appointment_notes: str = Field(default='', max_length=1000)


@router.post('/consultation.pdf', response_class=Response, responses={200: {'content': {'application/pdf': {}}}})
def download_with_notes(data: ConsultationRequest, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return pdf_response(report_for_user(db, user.id, data.start_date, data.end_date, data.appointment_notes.strip()))
