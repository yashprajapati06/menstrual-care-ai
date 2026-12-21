from fastapi.responses import JSONResponse

WRITE_METHODS = {'POST', 'PUT', 'PATCH', 'DELETE'}
MAX_BODY_BYTES = 16 * 1024
SECURITY_HEADERS = {b'cache-control': b'no-store', b'x-content-type-options': b'nosniff'}


class BrowserSecurity:
    def __init__(self, app, *, origin: str, report_share_origin: str | None = None):
        self.app = app
        self.origin = origin.encode('ascii')
        self.report_share_origin = report_share_origin.encode('ascii') if report_share_origin else None

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            await self.app(scope, receive, send)
            return

        async def secured_send(message):
            if message['type'] == 'http.response.start':
                message['headers'] = [
                    (name, value) for name, value in message.get('headers', [])
                    if name.lower() not in SECURITY_HEADERS
                ] + list(SECURITY_HEADERS.items())
            await send(message)

        if scope['method'] not in WRITE_METHODS:
            await self.app(scope, receive, secured_send)
            return

        origins = [value for key, value in scope['headers'] if key == b'origin']
        allowed_report_download = (
            self.report_share_origin is not None and origins == [self.report_share_origin]
            and scope['method'] == 'POST' and scope['path'] == '/api/v1/reports/shared-download'
        )
        if origins != [self.origin] and not allowed_report_download:
            await JSONResponse({'detail': 'Request origin is not allowed.'}, status_code=403)(scope, receive, secured_send)
            return

        body = bytearray()
        while True:
            message = await receive()
            if message['type'] == 'http.disconnect':
                return
            chunk = message.get('body', b'')
            if len(body) + len(chunk) > MAX_BODY_BYTES:
                await JSONResponse({'detail': 'Request is too large.'}, status_code=413)(scope, receive, secured_send)
                return
            body.extend(chunk)
            if not message.get('more_body', False):
                break

        delivered = False

        async def replay():
            nonlocal delivered
            if delivered:
                return await receive()
            delivered = True
            return {'type': 'http.request', 'body': bytes(body), 'more_body': False}

        await self.app(scope, replay, secured_send)
