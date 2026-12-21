# Local security review

This review covers the localhost journal, PostgreSQL records and consultation PDF sharing. It does not grant public release approval.

## Changes verified locally

| Area | Change |
|---|---|
| API input privacy | Validation responses do not include submitted values. Write requests have a 16 KiB limit, measured from the actual body. The API rejects writes outside the configured browser origin. |
| Sessions | Signing in replaces the previous cookie's server session. Separate browser sessions still work. An account's expired sessions are pruned at sign-in. |
| PDF access | Creating shares requires ownership and consent. Each account can hold up to ten active links. Expiration, revocation and account deletion block later access. |
| Browser headers | The frontend blocks framing, plugins, alternate base URLs and cross-origin form targets. The API sets no-store on handled responses. |
| Production settings | With `APP_ENV=production`, startup requires an HTTPS `WEB_ORIGIN` and secure session cookies. API documentation is served in local mode only. |

## Before public hosting

Configure TLS and trusted reverse proxy settings for the actual host. The local authentication limiter is per process, so use a shared limiter when deploying multiple workers. Review a strict script policy for the production frontend. Plan database and backup protection, retention, identity recovery and monitoring for the deployed environment.
