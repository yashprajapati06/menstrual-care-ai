from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')
    app_env: Literal['local', 'production'] = 'local'
    database_url: str = 'sqlite:///./menstrual-care.db'
    web_origin: str = 'http://localhost:3000'
    report_share_origin: str | None = None
    secure_cookies: bool = False
    session_hours: int = Field(default=8, ge=1, le=24)
    gemini_enabled: bool = False
    health_chat_model: str = Field(default='qwen3.5:2b', pattern=r'^qwen3\.5:[a-z0-9._-]+$')
    gemini_paid_services: bool = False
    gemini_api_key: SecretStr | None = None
    gemini_model: str = Field(default='gemini-3.5-flash-lite', pattern=r'^gemini-[a-z0-9.\-]+$', max_length=80)

    @model_validator(mode='after')
    def check_origin_and_cookies(self):
        origin = urlsplit(self.web_origin)
        if (origin.scheme not in {'http', 'https'} or not origin.hostname or origin.username
                or origin.path or origin.query or origin.fragment or not self.web_origin.isascii()):
            raise ValueError('WEB_ORIGIN must be an HTTP(S) origin without a path.')
        if self.app_env == 'production' and (origin.scheme != 'https' or not self.secure_cookies):
            raise ValueError('Production requires an HTTPS WEB_ORIGIN and SECURE_COOKIES=true.')
        if self.report_share_origin is not None:
            share = urlsplit(self.report_share_origin)
            port = f':{share.port}' if share.port not in {None, 443} else ''
            if (not share.hostname or not self.report_share_origin.isascii()
                    or self.report_share_origin != f'https://{share.hostname}{port}'
                    or any(character.isspace() for character in self.report_share_origin)):
                raise ValueError('REPORT_SHARE_ORIGIN must be an HTTPS origin with a hostname and no path.')
        return self


settings = Settings()
