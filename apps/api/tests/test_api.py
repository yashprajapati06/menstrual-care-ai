import json
import os
import time
from types import SimpleNamespace
import pytest
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from pydantic import SecretStr
from app.db import Base, get_db
from app.http_security import BrowserSecurity
from app.main import app
from app.models import ConsultationShare, DailyObservation, Period, Session, SymptomLog, User
from app import health_chat, journal_help, quick_check_in, report_sharing
from app.security import attempts

ORIGIN = {'Origin': 'http://localhost:3000'}


@pytest.fixture
def clients():
    test_database = os.getenv('TEST_DATABASE_URL')
    if test_database:
        engine = create_engine(test_database)
        if (engine.dialect.name != 'postgresql'
                or engine.url.host not in {'127.0.0.1', 'localhost', '::1'}
                or not (engine.url.database or '').endswith('_test')
                or inspect(engine).get_table_names()):
            engine.dispose()
            raise ValueError('TEST_DATABASE_URL must point to an empty local PostgreSQL database ending in _test.')
    else:
        engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    factory = sessionmaker(engine)
    def override():
        with factory() as db:
            yield db
    app.dependency_overrides[get_db] = override
    attempts.clear()
    try:
        with TestClient(app) as a, TestClient(app) as b:
            yield a, b, factory
    finally:
        app.dependency_overrides.clear()
        if test_database:
            Base.metadata.drop_all(engine)
        engine.dispose()


def register(client, email='demo@example.com'):
    response = client.post('/api/v1/auth/register', headers=ORIGIN, json={'name': 'Demo User', 'email': email, 'password': 'local-demo-password'})
    assert response.status_code == 201
    assert 'httponly' in response.headers['set-cookie'].lower()


def test_health(clients):
    assert clients[0].get('/api/v1/health').json()['status'] == 'ok'


def test_health_chat_uses_only_conversation_and_local_model(clients, monkeypatch):
    client, _, _ = clients
    route = '/api/v1/health-chat'
    messages = [{'role': 'user', 'content': 'Why is sleep important?'},
                {'role': 'assistant', 'content': 'Sleep helps the body recover.'},
                {'role': 'user', 'content': 'What about teens?'}]
    assert client.post(route, headers=ORIGIN, json={'messages': messages}).status_code == 401
    register(client)
    assert client.post(route, headers=ORIGIN, json={'messages': messages[:-1]}).status_code == 422
    assert client.post(route, headers=ORIGIN, json={'messages': messages, 'notes': 'private'}).status_code == 422

    def local_reply(request):
        assert str(request.url) == 'http://127.0.0.1:11434/api/chat'
        payload = json.loads(request.content)
        assert payload['messages'][0]['role'] == 'system'
        assert payload['messages'][1:] == messages
        return httpx.Response(200, json={'message': {'content': 'Sleep supports learning and energy.'}})

    real_client = httpx.Client
    monkeypatch.setattr(health_chat.httpx, 'Client', lambda **options:
                        real_client(transport=httpx.MockTransport(local_reply), **options))
    response = client.post(route, headers=ORIGIN, json={'messages': messages})
    assert response.status_code == 200
    assert response.json() == {'reply': 'Sleep supports learning and energy.'}


def test_local_journal_help(clients):
    client, _, _ = clients
    route = '/api/v1/journal-help'
    assert client.post(route, headers=ORIGIN, json={'message': 'Where is Calendar?'}).status_code == 401
    register(client)
    assert client.post(route, headers=ORIGIN, json={'message': '   '}).status_code == 422
    assert client.post(route, headers=ORIGIN, json={'message': 'How is my next period estimated?'}).json() == {'topic': 'estimate'}
    assert client.post(route, headers=ORIGIN, json={'message': 'डेटा बैकअप कैसे रखें?'}).json() == {'topic': 'export'}
    assert client.post(route, headers=ORIGIN, json={'message': 'Hello'}).json() == {'topic': 'faq'}


def test_gemini_help_sends_only_app_facts(clients, monkeypatch):
    client, _, _ = clients
    register(client)
    monkeypatch.setattr(journal_help.settings, 'gemini_enabled', True)
    monkeypatch.setattr(journal_help.settings, 'gemini_api_key', SecretStr('synthetic-test-key'))
    monkeypatch.setattr(journal_help, 'gemini_attempts', journal_help.deque())
    requests = []

    def provider(url, **options):
        requests.append((url, options))
        return httpx.Response(200, request=httpx.Request('POST', url), json={
            'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': 'Use Calendar to see the estimate.'}]}}],
        })

    monkeypatch.setattr(journal_help.httpx, 'post', provider)
    route = '/api/v1/journal-help'
    monkeypatch.setattr(journal_help.settings, 'gemini_paid_services', False)
    assert client.get(route + '/status').json() == {'gemini_available': True, 'cycle_summary_available': False}
    assert client.post(route, headers=ORIGIN, json={'message': 'calendar'}).json() == {'topic': 'calendar'}
    assert requests == []
    result = client.post(route, headers=ORIGIN, json={'message': 'next period: sample identifier 1234', 'use_gemini': True})
    assert result.json() == {'topic': 'estimate', 'gemini_reply': 'Use Calendar to see the estimate.'}
    url, request_options = requests[0]
    assert url.startswith('https://generativelanguage.googleapis.com/')
    assert request_options['headers'] == {'x-goog-api-key': 'synthetic-test-key'}
    assert 'sample identifier 1234' not in str(request_options['json'])
    assert journal_help.APP_FACTS['estimate'] in str(request_options['json'])
    assert 'User-approved journal statistics' not in str(request_options['json'])
    summary = {'cycle_day': 11, 'average_cycle_days': 28, 'average_period_days': 5}
    body = {'message': 'calendar for test ID X1234', 'use_gemini': True, 'cycle_summary': summary}
    assert client.post(route, headers=ORIGIN, json=body).status_code == 403
    assert len(requests) == 1
    monkeypatch.setattr(journal_help.settings, 'gemini_paid_services', True)
    assert client.get(route + '/status').json()['cycle_summary_available'] is True
    assert client.post(route, headers=ORIGIN, json={**body, 'use_gemini': False}).status_code == 422
    assert client.post(route, headers=ORIGIN, json={**body, 'cycle_summary': {**summary, 'notes': 'Private note'}}).status_code == 422
    assert len(requests) == 1
    personalized = client.post(route, headers=ORIGIN, json=body)
    assert personalized.json()['summary_included'] is True
    prompt = requests[1][1]['json']['contents'][0]['parts'][0]['text']
    assert '{"cycle_day":11,"average_cycle_days":28.0,"average_period_days":5.0}' in prompt
    assert 'X1234' not in prompt
    assert 'Private note' not in prompt
    monkeypatch.setattr(journal_help.settings, 'gemini_enabled', False)
    assert client.post(route, headers=ORIGIN, json={'message': 'calendar', 'use_gemini': True}).json() == {
        'topic': 'calendar', 'gemini_unavailable': True,
    }
    assert len(requests) == 2


def test_auth_logout_and_session_expiry(clients):
    a, _, factory = clients
    assert a.get('/api/v1/periods').status_code == 401
    register(a)
    assert a.get('/api/v1/auth/me').status_code == 200
    with factory() as db:
        session = db.scalar(select(Session))
        session.expires_at = int(time.time()) - 1
        db.commit()
    assert a.get('/api/v1/auth/me').status_code == 401
    assert a.post('/api/v1/auth/login', headers=ORIGIN, json={'email': 'demo@example.com', 'password': 'local-demo-password'}).status_code == 200
    assert a.post('/api/v1/auth/logout', headers=ORIGIN).status_code == 204
    assert a.get('/api/v1/auth/me').status_code == 401


def test_ownership_and_crud(clients):
    a, b, _ = clients
    register(a)
    register(b, 'other@example.com')
    data = {'start_date': '2026-10-02', 'end_date': '2026-10-06', 'flow': 'moderate'}
    response = a.post('/api/v1/periods', headers=ORIGIN, json=data)
    assert response.status_code == 201
    id = response.json()['id']
    assert b.get('/api/v1/periods').json() == []
    assert b.put(f'/api/v1/periods/{id}', headers=ORIGIN, json=data).status_code == 404
    assert b.delete(f'/api/v1/periods/{id}', headers=ORIGIN).status_code == 404
    assert a.put(f'/api/v1/periods/{id}', headers=ORIGIN, json={**data, 'end_date': '2026-10-07'}).status_code == 200
    assert a.get('/api/v1/periods').json()[0]['end_date'] == '2026-10-07'
    assert a.delete(f'/api/v1/periods/{id}', headers=ORIGIN).status_code == 204
    assert a.get('/api/v1/periods').json() == []


def test_dates_overlap_and_origin(clients):
    a, _, _ = clients
    register(a)
    data = {'start_date': '2026-10-02', 'end_date': '2026-10-06'}
    assert a.post('/api/v1/periods', json=data).status_code == 403
    assert a.post('/api/v1/periods', headers={'Origin': 'https://untrusted.example'}, json=data).status_code == 403
    assert a.post('/api/v1/periods', headers=ORIGIN, json={**data, 'end_date': '2026-10-01'}).status_code == 422
    assert a.post('/api/v1/periods', headers=ORIGIN, json=data).status_code == 201
    assert a.post('/api/v1/periods', headers=ORIGIN, json={**data, 'start_date': '2026-10-04'}).status_code == 409


def test_rate_limit(clients):
    a, _, _ = clients
    data = {'email': 'absent@example.com', 'password': 'local-demo-password'}
    for _ in range(10):
        assert a.post('/api/v1/auth/login', headers=ORIGIN, json=data).status_code == 401
    assert a.post('/api/v1/auth/login', headers=ORIGIN, json=data).status_code == 429


def test_sensitive_validation_and_bounded_writes(clients):
    a, _, _ = clients
    short_password = 'demo-secret'
    invalid = a.post('/api/v1/auth/login', headers=ORIGIN, json={'email': 'demo@example.com', 'password': short_password})
    assert invalid.status_code == 422 and short_password not in invalid.text
    assert invalid.headers['cache-control'] == 'no-store'
    large = a.post('/api/v1/auth/login', headers=ORIGIN, json={'password': 'a' * 17000})
    assert large.status_code == 413 and large.headers['cache-control'] == 'no-store'


def test_sign_in_replaces_previous_browser_session(clients):
    a, b, _ = clients
    register(a)
    b.cookies.set('mc_session', a.cookies.get('mc_session'))
    credentials = {'email': 'demo@example.com', 'password': 'local-demo-password'}
    assert a.post('/api/v1/auth/login', headers=ORIGIN, json=credentials).status_code == 200
    assert a.get('/api/v1/auth/me').status_code == 200
    assert b.get('/api/v1/auth/me').status_code == 401


def test_daily_symptom_update_and_account_isolation(clients):
    a, b, _ = clients
    path = '/api/v1/symptoms/2026-10-04/cramps'
    assert a.get('/api/v1/symptoms').status_code == 401
    register(a)
    register(b, 'other@example.com')
    assert a.put(path, headers=ORIGIN, json={'severity': 'invalid'}).status_code == 422
    assert a.put(path, headers=ORIGIN, json={'severity': 'mild'}).status_code == 200
    assert a.put(path, headers=ORIGIN, json={'severity': 'severe'}).status_code == 200
    assert b.get('/api/v1/symptoms').json() == []
    assert b.delete(path, headers=ORIGIN).status_code == 204
    assert a.get('/api/v1/symptoms').json() == [
        {'log_date': '2026-10-04', 'symptom': 'cramps', 'severity': 'severe'},
    ]
    assert a.delete(path, headers=ORIGIN).status_code == 204
    assert a.get('/api/v1/symptoms').json() == []


def test_check_in_validates_whole_batch_and_preserves_unselected_entries(clients):
    owner, other, _ = clients
    register(owner)
    register(other, 'other@example.com')
    date = '/api/v1/symptoms/2026-11-25'
    cramps = {'symptom': 'cramps', 'severity': 'mild'}
    fatigue = {'symptom': 'fatigue', 'severity': 'moderate'}
    assert owner.put(date, headers=ORIGIN, json={'entries': [cramps, cramps]}).status_code == 422
    assert owner.get('/api/v1/symptoms').json() == []
    assert owner.put(date, headers=ORIGIN, json={'entries': [cramps, fatigue]}).status_code == 200
    assert owner.put(date, headers=ORIGIN, json={'entries': [{**cramps, 'severity': 'severe'}]}).status_code == 200
    assert [(row['symptom'], row['severity']) for row in owner.get('/api/v1/symptoms').json()] == [
        ('cramps', 'severe'), ('fatigue', 'moderate'),
    ]
    assert other.get('/api/v1/symptoms').json() == []


def test_report_share_consent_snapshot_expiry_and_revocation(clients, monkeypatch):
    owner, other, _ = clients
    recipient = TestClient(app)
    register(owner)
    register(other, 'other@example.com')
    route = '/api/v1/reports/shares'
    redeem = '/api/v1/reports/shared-download'
    settings = {'expires_in_minutes': 15, 'consent': True}
    assert owner.post(route, headers=ORIGIN, json={**settings, 'consent': False}).status_code == 422
    assert recipient.post(route, headers=ORIGIN, json=settings).status_code == 401
    created = owner.post(route, headers=ORIGIN, json=settings)
    assert created.status_code == 201
    share = created.json()
    token = {'token': share['token']}
    assert share['expires_at'] - share['created_at'] == 900
    assert other.get(route).json() == []
    assert 'token' not in owner.get(route).json()[0]
    assert other.delete(f"{route}/{share['id']}", headers=ORIGIN).status_code == 404
    monkeypatch.setattr(report_sharing, 'MAX_ACTIVE_SHARES', 1)
    assert owner.post(route, headers=ORIGIN, json=settings).status_code == 409

    first = recipient.post(redeem, headers=ORIGIN, json=token)
    assert first.status_code == 200 and first.content.startswith(b'%PDF-')
    assert first.headers['cache-control'] == 'no-store'
    activity = owner.get(route).json()[0]
    assert activity['download_count'] == 1 and activity['last_download_at'] is not None
    assert owner.post('/api/v1/periods', headers=ORIGIN, json={'start_date': '2026-10-01'}).status_code == 201
    assert recipient.post(redeem, headers=ORIGIN, json=token).content == first.content

    monkeypatch.setattr(report_sharing, 'time', SimpleNamespace(time=lambda: share['expires_at']))
    assert recipient.post(redeem, headers=ORIGIN, json=token).status_code == 404
    assert owner.get(route).json()[0]['download_count'] == 2
    second = owner.post(route, headers=ORIGIN, json=settings).json()
    assert owner.delete(f"{route}/{second['id']}", headers=ORIGIN).status_code == 204
    assert recipient.post(redeem, headers=ORIGIN, json={'token': second['token']}).status_code == 404


def test_report_share_default_and_recipient_origin(clients, monkeypatch):
    owner, _, _ = clients
    register(owner)
    share_origin = 'https://reports.example.com'
    monkeypatch.setattr(report_sharing.settings, 'report_share_origin', share_origin)
    created = owner.post('/api/v1/reports/shares', headers=ORIGIN, json={'consent': True})
    assert created.status_code == 201
    share = created.json()
    assert share['expires_at'] - share['created_at'] == 86_400
    assert share['share_url'] == f"{share_origin}/shared-report#{share['token']}"

    recipient_app = FastAPI()
    recipient_app.add_middleware(BrowserSecurity, origin=ORIGIN['Origin'], report_share_origin=share_origin)
    recipient_app.include_router(report_sharing.router)
    recipient_app.dependency_overrides.update(app.dependency_overrides)
    with TestClient(recipient_app, base_url=share_origin) as recipient:
        headers = {'Origin': share_origin}
        redeem = '/api/v1/reports/shared-download'
        token = {'token': share['token']}
        assert recipient.post(redeem, headers={'Origin': 'https://other.example.com'}, json=token).status_code == 403
        assert recipient.post('/api/v1/reports/shares', headers=headers, json={'consent': True}).status_code == 403
        download = recipient.post(redeem, headers=headers, json=token)
        assert download.status_code == 200 and download.content.startswith(b'%PDF-')


def test_export_and_delete_account(clients):
    owner, other, factory = clients
    export = '/api/v1/privacy/export'
    delete = '/api/v1/privacy/account'
    password = {'password': 'local-demo-password'}
    assert owner.get(export).status_code == 401
    register(owner)
    register(other, 'retained@example.com')
    owner_id = owner.get('/api/v1/auth/me').json()['id']
    other_id = other.get('/api/v1/auth/me').json()['id']
    for client, day in [(owner, '2026-10-01'), (other, '2026-10-02')]:
        assert client.post('/api/v1/periods', headers=ORIGIN, json={'start_date': day}).status_code == 201
    assert owner.put('/api/v1/symptoms/2026-10-01/cramps', headers=ORIGIN, json={'severity': 'mild'}).status_code == 200
    assert owner.patch('/api/v1/observations/2026-10-01', headers=ORIGIN, json={'flow': 'light'}).status_code == 200
    assert other.patch('/api/v1/observations/2026-10-02', headers=ORIGIN, json={'mood': 'calm'}).status_code == 200
    share = owner.post('/api/v1/reports/shares', headers=ORIGIN, json={'consent': True, 'expires_in_minutes': 15}).json()
    token = {'token': share['token']}
    second_session = TestClient(app)
    credentials = {'email': 'demo@example.com', **password}
    assert second_session.post('/api/v1/auth/login', headers=ORIGIN, json=credentials).status_code == 200

    response = owner.get(export)
    payload = response.json()
    assert response.headers['cache-control'] == 'no-store'
    assert 'attachment' in response.headers['content-disposition']
    assert set(payload['account']) == {'id', 'email', 'name'}
    assert [entry['start_date'] for entry in payload['periods']] == ['2026-10-01']
    assert payload['daily_symptoms'][0]['symptom'] == 'cramps'
    assert set(payload['consultation_shares'][0]) == {'id', 'created_at', 'expires_at', 'revoked_at'}
    assert share['token'] not in response.text

    assert owner.request('DELETE', delete, headers=ORIGIN, json={'password': 'wrong'}).status_code == 403
    assert owner.get(export).status_code == 200
    deleted = owner.request('DELETE', delete, headers=ORIGIN, json=password)
    assert deleted.status_code == 204 and 'Max-Age=0' in deleted.headers['set-cookie']
    assert owner.get(export).status_code == 401
    assert second_session.get('/api/v1/auth/me').status_code == 401
    assert second_session.post('/api/v1/auth/login', headers=ORIGIN, json=credentials).status_code == 401
    assert other.post('/api/v1/reports/shared-download', headers=ORIGIN, json=token).status_code == 404
    assert other.get(export).json()['periods'][0]['start_date'] == '2026-10-02'
    assert other.get(export).json()['daily_observations'][0]['mood'] == 'calm'
    with factory() as db:
        assert db.get(User, owner_id) is None
        assert db.get(User, other_id) is not None
        for table in (Period, SymptomLog, ConsultationShare, DailyObservation, Session):
            assert db.scalar(select(table).where(table.user_id == owner_id)) is None


def test_daily_observations_are_private_and_partial_updates_preserve_fields(clients):
    owner, other, _ = clients
    register(owner)
    register(other, 'other@example.com')
    path = '/api/v1/observations/2026-11-25'
    assert owner.patch(path, headers=ORIGIN, json={'flow': 'spotting'}).status_code == 200
    saved = owner.patch(path, headers=ORIGIN, json={'mood': 'calm', 'energy': 'steady', 'sleep_minutes': 450})
    assert saved.json() == {'log_date': '2026-11-25', 'flow': 'spotting', 'mood': 'calm',
                            'energy': 'steady', 'sleep_minutes': 450, 'notes': None}
    assert owner.patch(path, headers=ORIGIN, json={'sleep_minutes': 1500}).status_code == 422
    assert other.get('/api/v1/observations').json() == []
    assert owner.get('/api/v1/privacy/export').json()['daily_observations'] == [saved.json()]
    assert owner.patch(path, headers=ORIGIN, json={'mood': None, 'energy': None, 'sleep_minutes': None}).status_code == 200
    assert owner.get('/api/v1/observations').json()[0]['flow'] == 'spotting'
    assert owner.patch(path, headers=ORIGIN, json={'flow': None}).status_code == 200
    assert owner.get('/api/v1/observations').json() == []


def test_quick_check_in_saves_selected_fields_and_keeps_other_logs(clients, monkeypatch):
    owner, other, _ = clients
    path = '/api/v1/quick-check-in/2026-11-26'
    assert owner.patch(path, headers=ORIGIN, json={'mood': 'happy'}).status_code == 401
    register(owner)
    register(other, 'quick-check-other@example.com')
    assert owner.patch('/api/v1/observations/2026-11-26', headers=ORIGIN, json={'energy': 'steady'}).status_code == 200
    assert owner.patch(path, headers=ORIGIN, json={}).status_code == 422
    assert owner.patch(path, headers=ORIGIN, json={'flow': 'light', 'cramps': 'invalid'}).status_code == 422
    assert owner.get('/api/v1/observations').json()[0]['flow'] is None
    def fail_cramps_write(*_args):
        raise HTTPException(503, 'Simulated write failure')

    with monkeypatch.context() as patch:
        patch.setattr(quick_check_in, 'save_entries', fail_cramps_write)
        assert owner.patch(path, headers=ORIGIN, json={'flow': 'light', 'cramps': 'mild'}).status_code == 503
    assert owner.get('/api/v1/observations').json()[0]['flow'] is None

    response = owner.patch(path, headers=ORIGIN, json={'flow': 'light', 'cramps': 'moderate', 'mood': 'calm'})
    assert response.status_code == 200
    assert response.json()['cramps']['severity'] == 'moderate'
    response = owner.patch(path, headers=ORIGIN, json={'mood': 'happy'})
    assert response.status_code == 200
    assert response.json()['observation'] == {
        'log_date': '2026-11-26', 'flow': 'light', 'mood': 'happy', 'energy': 'steady', 'sleep_minutes': None, 'notes': None,
    }
    assert owner.get('/api/v1/symptoms').json()[0]['severity'] == 'moderate'
    assert other.get('/api/v1/observations').json() == []
    assert other.get('/api/v1/symptoms').json() == []


def test_daily_log_saves_and_clears_selected_values(clients):
    owner, other, _ = clients
    day = '2026-11-26'
    path = '/api/v1/daily-log/' + day
    assert owner.patch(path, headers=ORIGIN, json={'notes': 'private'}).status_code == 401
    register(owner)
    register(other, 'daily-log-other@example.com')
    observation_path = '/api/v1/observations/' + day
    assert owner.patch(observation_path, headers=ORIGIN, json={'sleep_minutes': 450}).status_code == 200
    bad = {'notes': 'x' * 1001, 'symptoms': {'cramps': 'mild'}}
    assert owner.patch(path, headers=ORIGIN, json=bad).status_code == 422
    assert owner.get('/api/v1/symptoms').json() == []
    saved = owner.patch(path, headers=ORIGIN, json={
        'flow': 'light', 'mood': 'calm', 'notes': 'Private & personal',
        'symptoms': {'cramps': 'moderate', 'fatigue': 'mild'},
    })
    assert saved.status_code == 200
    assert saved.json()['observation']['sleep_minutes'] == 450
    assert saved.json()['observation']['notes'] == 'Private & personal'
    assert len(saved.json()['symptoms']) == 2
    assert other.get('/api/v1/observations').json() == []
    assert owner.get('/api/v1/privacy/export').json()['daily_observations'][0]['notes'] == 'Private & personal'
    assert owner.get('/api/v1/privacy/export.pdf').content.startswith(b'%PDF-')
    assert owner.patch(path, headers=ORIGIN, json={'notes': '', 'symptoms': {'cramps': None}}).status_code == 200
    kept = owner.get('/api/v1/observations').json()[0]
    assert (kept['notes'], kept['flow'], kept['mood']) == (None, 'light', 'calm')
    assert [entry['symptom'] for entry in owner.get('/api/v1/symptoms').json()] == ['fatigue']
