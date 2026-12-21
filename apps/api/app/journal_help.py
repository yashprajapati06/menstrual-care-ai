import re
import time
from collections import deque
from threading import Lock
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .config import settings
from .security import current_user

router = APIRouter(prefix='/api/v1/journal-help', tags=['journal'], dependencies=[Depends(current_user)])


class SharedCycleSummary(BaseModel):
    model_config = ConfigDict(extra='forbid')
    cycle_day: int = Field(ge=1, le=3_652_059, strict=True)
    average_cycle_days: float | None = Field(default=None, ge=1, le=3_652_059, strict=True)
    average_period_days: float | None = Field(default=None, ge=1, le=3_652_059, strict=True)


class HelpRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=400)
    use_gemini: bool = False
    language: Literal['en', 'hi'] = 'en'
    cycle_summary: SharedCycleSummary | None = None


Topic = Literal['estimate', 'calendar', 'logging', 'privacy', 'export', 'faq']
TOPICS: tuple[tuple[Topic, re.Pattern], ...] = (
    ('export', re.compile(r'\b(?:backup|export|csv|pdf|download)\b|बैकअप|डाउनलोड')),
    ('privacy', re.compile(r'\b(?:privacy|private|discreet|share|hide)\b|गोपनीय|छिपा')),
    ('estimate', re.compile(r'\b(?:estimate|prediction|predict|next period|cycle day)\b|अनुमान|अगला पीरियड')),
    ('calendar', re.compile(r'\b(?:calendar|month|history)\b|कैलेंडर|महीना')),
    ('logging', re.compile(r'\b(?:log|save|flow|mood|sleep|symptoms?|notes|check-in)\b|लॉग|दर्ज|सेव')),
)
APP_FACTS: dict[Topic, str] = {
    'estimate': 'The Calendar displays a planning range based on recent gaps between saved period starts. Four start dates are required. Widely varying gaps or an already passed range can make the estimate unavailable.',
    'calendar': 'Select a date in Calendar to see its saved log. Jump to month opens a different month.',
    'logging': 'Use Daily Log to pick a date, record flow, mood, symptoms and notes, and choose Save Log.',
    'privacy': 'Discreet mode under Privacy hides details on Today. To revoke a consultation link, use Reports.',
    'export': 'Download my data under Privacy exports a personal PDF. Reports provides a CSV of the currently selected analytics view.',
    'faq': 'Help & FAQ is at the bottom of Profile Settings. It explains the estimate, privacy and backup.',
}
gemini_attempts: deque[float] = deque()
gemini_lock = Lock()


class HelpReply(BaseModel):
    topic: Topic
    gemini_reply: str | None = None
    gemini_unavailable: bool | None = None
    summary_included: bool | None = None


def gemini_configured() -> bool:
    return bool(settings.app_env == 'local' and settings.gemini_enabled and settings.gemini_api_key
                and settings.gemini_api_key.get_secret_value().strip())


@router.get('/status')
def chat_status():
    return {
        'gemini_available': gemini_configured(),
        'cycle_summary_available': gemini_configured() and settings.gemini_paid_services,
    }


def generate_help(topic: Topic, language: str, summary: SharedCycleSummary | None = None) -> str | None:
    key = settings.gemini_api_key
    if not key:
        return None
    with gemini_lock:
        now = time.monotonic()
        while gemini_attempts and gemini_attempts[0] <= now - 60:
            gemini_attempts.popleft()
        if len(gemini_attempts) >= 12:
            return None
        gemini_attempts.append(now)
    answer_language = 'Hindi' if language == 'hi' else 'English'
    prompt = f'Answer in {answer_language}. App facts: {APP_FACTS[topic]}'
    if summary is not None:
        prompt += '\nUser-approved journal statistics (days): ' + summary.model_dump_json(exclude_none=True)
        prompt += '\nBriefly relate the reply to these recorded values. Do not infer health status, fertility, diagnoses, or future dates.'
    try:
        response = httpx.post(
            f'https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent',
            headers={'x-goog-api-key': key.get_secret_value().strip()},
            json={
                'systemInstruction': {'parts': [{'text': 'Write one or two short plain-text sentences about using the journal. Use only the supplied app facts and any approved journal statistics. Do not add medical advice or claims beyond that information.'}]},
                'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
                'generationConfig': {'maxOutputTokens': 512},
            },
            timeout=12.0,
        )
        response.raise_for_status()
        candidate = response.json()['candidates'][0]
        if candidate.get('finishReason') not in {'STOP', 'MAX_TOKENS'}:
            return None
        text = ' '.join(part['text'] for part in candidate['content']['parts']
                        if isinstance(part.get('text'), str) and not part.get('thought')).strip()
        return text[:1500] or None
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError):
        return None


@router.post('', response_model=HelpReply, response_model_exclude_none=True)
def answer_journal_question(data: HelpRequest):
    message = data.message.casefold()
    topic = next((topic for topic, pattern in TOPICS if pattern.search(message)), 'faq')
    if data.cycle_summary is not None:
        if not data.use_gemini:
            raise HTTPException(422, 'Turn on Gemini before sharing your cycle summary.')
        if not gemini_configured() or not settings.gemini_paid_services:
            raise HTTPException(403, 'Cycle summary sharing requires a paid Gemini setup.')
    if data.use_gemini:
        reply = generate_help(topic, data.language, data.cycle_summary) if gemini_configured() else None
        return HelpReply(topic=topic, gemini_reply=reply, gemini_unavailable=True if not reply else None,
                         summary_included=True if reply and data.cycle_summary is not None else None)
    return HelpReply(topic=topic)
