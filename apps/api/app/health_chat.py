from threading import BoundedSemaphore
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .config import settings
from .security import current_user

router = APIRouter(prefix='/api/v1/health-chat', dependencies=[Depends(current_user)])
OLLAMA_CHAT = 'http://127.0.0.1:11434/api/chat'
model_slot = BoundedSemaphore(1)
INSTRUCTIONS = (
    'You are a health education assistant for teens and adults. Answer general health and '
    'menstrual health questions in plain language. Match the user’s language, including Hinglish. '
    'Use previous turns to understand follow-up questions. Give general information and practical '
    'low-risk next steps. Do not diagnose, estimate personal disease risk, prescribe treatments or '
    'doses, or interpret research scores as diagnoses. State uncertainty and do not invent sources. '
    'For concerning symptoms encourage contacting a healthcare professional or trusted adult. '
    'For immediate danger tell the user to contact local emergency services now. '
    'Stay on health topics. Never request identifying information. Keep answers concise.'
)


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    role: Literal['user', 'assistant']
    content: str = Field(min_length=1, max_length=3000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    messages: list[ChatMessage] = Field(min_length=1, max_length=7)

    @model_validator(mode='after')
    def check_turns(self):
        if len(self.messages) % 2 == 0 or any(
            entry.role != ('user' if index % 2 == 0 else 'assistant')
            for index, entry in enumerate(self.messages)
        ):
            raise ValueError('Chat must alternate between user and assistant turns and end with a question.')
        return self


class ChatReply(BaseModel):
    reply: str


@router.post('', response_model=ChatReply)
def answer_health_question(data: ChatRequest):
    if not model_slot.acquire(blocking=False):
        raise HTTPException(429, 'Health chat is busy. Try again shortly.')
    try:
        with httpx.Client(timeout=httpx.Timeout(90, connect=3), trust_env=False) as client:
            response = client.post(OLLAMA_CHAT, json={
                'model': settings.health_chat_model,
                'messages': [{'role': 'system', 'content': INSTRUCTIONS},
                             *[message.model_dump() for message in data.messages]],
                'stream': False,
                'think': False,
                'options': {'num_ctx': 4096, 'num_predict': 360, 'temperature': 0.2},
            })
            response.raise_for_status()
            reply = response.json()['message']['content'].strip()
            if not reply:
                raise ValueError('Empty model reply')
    except (httpx.HTTPError, AttributeError, KeyError, TypeError, ValueError):
        raise HTTPException(503, 'The local health model is unavailable. Start Ollama and try again.') from None
    finally:
        model_slot.release()
    return ChatReply(reply=reply[:3000])
