# Authentication sequence — Fayda Verify (demo RP)

Flow: **OIDC authorization code + PKCE (S256), `private_key_jwt` client authentication,
server-side session, RP consent screen.**

```mermaid
sequenceDiagram
    autonumber
    actor U as Citizen (browser)
    participant RP as Fayda Verify (RP backend)
    participant AS as eSignet / Fayda sandbox
    participant ID as Identity system (behind eSignet)

    Note over RP: Fresh transaction — nothing derived from the user
    U->>RP: GET /login
    U->>RP: GET /api/auth/start?locale=am
    RP->>RP: state ← random(32), nonce ← random(32)<br/>code_verifier ← random(48)<br/>code_challenge = B64URL(SHA256(verifier))
    RP->>RP: INSERT sessions(id="p_"+state, stage=pending)<br/>10-minute TTL, server-side only

    RP-->>U: 302 → authorization_endpoint?<br/>scope, response_type=code, client_id, redirect_uri,<br/>state, nonce, code_challenge, code_challenge_method=S256,<br/>acr_values, prompt=consent, claims

    U->>AS: GET /authorize (browser redirect)
    AS->>AS: validate query params (oauth-details)
    AS->>U: Authentication screen — OTP / biometrics / wallet
    U->>AS: enter OTP
    AS->>ID: authenticate individual
    ID-->>AS: authentication result
    AS->>AS: consent screen (only for the claims shared)
    U->>AS: grant
    AS-->>U: 302 redirect_uri?code=…&state=…&iss=…

    U->>RP: GET /api/auth/callback?code&state&iss

    Note over RP: 1. state — single use, deleted on read
    RP->>RP: consumePendingAuth(state)<br/>miss ⇒ reject "state_mismatch"
    Note over RP: 2. issuer check on the authorization response
    RP->>RP: iss must equal discovery issuer (when published)

    RP->>AS: POST /v1/esignet/oauth/v2/token<br/>grant_type, code, redirect_uri, code_verifier,<br/>client_id, client_assertion_type, client_assertion(JWS)
    Note over RP,AS: client_assertion = RS256 JWT<br/>iss = sub = client_id, aud = token endpoint, exp, iat, jti<br/>(the only client auth method eSignet supports)
    AS->>AS: verify client_assertion against registered public key<br/>verify code, redirect_uri, PKCE S256
    AS-->>RP: 200 { access_token, id_token, token_type, expires_in }

    Note over RP: 3. ID token validation (OIDC Core 3.1.3.7)
    RP->>AS: GET /.well-known/jwks.json (cached)
    AS-->>RP: JWKS
    RP->>RP: verify RS256 signature, iss, aud, exp, iat<br/>+ nonce == stored nonce, auth_time, acr, sub<br/>eSignet carries NO user claims here

    Note over RP: 4. Userinfo — the only place claims live
    RP->>AS: GET /v1/esignet/oidc/userinfo  Authorization: Bearer
    AS->>ID: resolve consented claims
    ID-->>AS: claims
    AS-->>RP: 200 application/jwt (JWS, or nested JWS+JWE)
    RP->>RP: verify signature against IdP JWKS<br/>(decrypt with RP key first if JWE)

    RP->>RP: projectMinimumClaims(raw)<br/>keep name, masked phone, locale, sub_display<br/>drop email, address, birthdate, gender, picture, FIN/FAN
    RP->>RP: INSERT sessions(id="c_"+rand, stage=awaiting_consent)

    RP-->>U: 302 /consent?c=…
    U->>RP: GET /consent?c=…
    RP-->>U: consent screen — the four values, plus a list of what is NOT requested
    U->>RP: POST /api/auth/consent { cid, decision: "allow" }
    RP->>RP: UPDATE stage → active; set HttpOnly, SameSite=Lax cookie
    RP-->>U: 200 → /profile

    U->>RP: GET /profile  (cookie: opaque session id only)
    RP->>RP: readSession() — server-side row
    RP-->>U: profile page: 4 claim rows + "not collected" register

    Note over RP: Audit — redacted at write time
    RP->>RP: audit(auth.start / auth.callback / auth.consent)<br/>actor = SHA-style fingerprint of sub, claim KEYS only
```

## Rejection paths

| Step | Condition | Outcome |
|---|---|---|
| 5 | `state` absent, expired or already consumed | `state_mismatch` → `/login?error=state_mismatch`, audit `denied` |
| 5b | `iss` in the authorization response ≠ discovery issuer | `iss_mismatch`, audit `denied` |
| 8 | `client_assertion` invalid, code expired, `redirect_uri` mismatch | token endpoint 400, surfaced as `invalid_assertion` / `invalid_transaction` / `invalid_redirect_uri` |
| 8b | `code_verifier` does not match the challenge | `invalid_pkce_code_verifier` (eSignet's own error name) |
| 9 | signature / `iss` / `aud` / `exp` fail | `invalid_id_token`, no session created |
| 9b | `nonce` ≠ stored nonce | `nonce_mismatch` — replay of a captured id_token is rejected |
| 10 | userinfo signature invalid | `userinfo_invalid_signature`, no session created |
| 12 | user presses **Deny** | row deleted, `auth.consent = denied`, no cookie, no claim written |

## Session model

- Browser: one opaque cookie, `HttpOnly`, `SameSite=Lax`, `Secure` when `APP_BASE_URL` is `https`, `Path=/`.
- No `localStorage` / `sessionStorage` token — explicitly called out as wrong by the eSignet RP guide.
- TTL 30 minutes (configurable), server-side row expiry enforced in SQL on every read.
- `pending` rows are single-use and deleted on read; `awaiting_consent` rows are deleted on deny.
