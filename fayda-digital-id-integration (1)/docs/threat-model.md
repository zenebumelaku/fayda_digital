# Threat model — Fayda Verify (demo relying party)

Scope: this repository only. The identity provider, the registry and the
VeriFayda verification service are **outside** the trust boundary and are treated
as a separate system with its own threat model.

## 1. Assets

| # | Asset | Sensitivity | Where it lives |
|---|---|---|---|
| A1 | `ESIGNET_CLIENT_PRIVATE_KEY` (RP signing key) | Critical — impersonates the RP | env only, server process |
| A2 | `ESIGNET_CLIENT_ID` | Medium | env only |
| A3 | `ADMIN_TOKEN` (back-office passphrase) | High — reveals the ticket queue | env only |
| A4 | Authorization `code`, `code_verifier`, `state`, `nonce` | High for the 10 minutes they live | server DB (`sessions`, stage `pending`) |
| A5 | `access_token`, `id_token` | High for 5–30 min | **never persisted**; used in-request, discarded |
| A6 | Minimum claims: name, masked phone, locale, pseudonymous subject | Personal data | server DB session row (30 min TTL) |
| A7 | Ticket bodies (user questions) | May contain self-disclosed PII | server DB, **redacted on write** |
| A8 | Audit log | Must contain **no** personal data by contract | server DB, redacted on write |
| A9 | Biometric data | N/A — **never collected** | — |

## 2. Trust boundaries

```
        ┌─ Browser (untrusted) ─────────────────────────────┐
        │  opaque HttpOnly cookie · no tokens · no PII cache │
        └───────────────┬───────────────────────────────────┘
                        │ HTTPS (production)
        ┌───────────────▼───────────────────────────────────┐
        │  Fayda Verify RP (this repo)                      │
        │  · validates state/nonce/PKCE/signatures          │
        │  · projects minimum claims                        │
        │  · redacts every log and audit write              │
        ├───────────────┬───────────────────────────────────┤
        │               │                                    │
   ┌────▼─────┐   ┌─────▼──────┐   ┌───────────────────────┐
   │ Postgres │   │ eSignet AS │──▶│ Identity system       │
   │ (RP data)│   │ (sandbox)  │   │ (registry, biometrics)│
   └──────────┘   └────────────┘   └───────────────────────┘
      private        public            outside scope
```

## 3. STRIDE

| ID | Threat | Vector | Mitigation in this code | Residual |
|---|---|---|---|---|
| **S** | **Spoofing** — attacker forges an ID token | Stolen/forged `id_token` | RS256 signature verified against the IdP JWKS; `iss`, `aud`, `exp`, `iat` checked; `nonce` must equal the value generated for *this* transaction (`src/lib/oidc/flow.ts:verifyIdToken`) | Depends on IdP key hygiene — out of scope |
| **S** | **Login CSRF** — victim logged into attacker's session | Crafted `/api/auth/callback?code&state` | `state` is 256-bit random, stored server-side, **single-use**, deleted on read; callback rejects on mismatch before any network call | None known |
| **S** | **Session fixation** | Pre-set cookie | Session id is generated *after* successful verification and only then set; cookie id is never accepted as input to session creation | None |
| **T** | **Tampering** — authorization response modified in transit | Redirect interception | PKCE S256 binds code to this transaction (eSignet returns `invalid_pkce_code_verifier`); `iss` checked when the AS publishes it; `redirect_uri` is sent again at token time and must match | Sandbox uses `http://` on localhost only — production must be HTTPS (see README) |
| **T** | **Token/code replay** | Reuse of a captured code or id_token | Code consumed once by the AS; `pending` session row deleted on read; `nonce` rejects a replayed id_token | None known |
| **R** | **Repudiation** — "I never approved this" | Missing trail | Append-only `audit_logs` with `auth.start`, `auth.callback`, `auth.consent`, `assist.*`, `ticket.*`, `admin.*`; each with outcome, request id, severity | Log integrity not chained (no hash chain) — noted as a follow-up |
| **R** | **Audit trail leaks personal data** | Claim values in `detail` | Single `redact()` contract applied on every audit write and every ticket write: blocked key list + email/phone/JWT/long-digit patterns. `tests/redact.test.ts` locks the behaviour | A value nested under a non-blocked key in an unusual shape could survive — mitigated by the pattern pass |
| **I** | **Information disclosure — tokens in the browser** | XSS reading storage | Tokens never leave the server; the browser holds an opaque id only. Explicitly follows the eSignet RP guidance against `localStorage`/`sessionStorage` | An XSS can still call same-origin APIs as the user — HttpOnly cookie does not stop that; see residual below |
| **I** | **Excess collection** | Over-broad scope/claims | `scope = openid profile phone` (no `email`); `claims` marks email/address/birthdate/gender/picture `essential: false`; `projectMinimumClaims` drops anything not on the allow-list **before** the session row is written; profile page lists what was not collected | Provider may still return extra claims — they are dropped, never rendered or logged |
| **I** | **Biometric leakage** | — | No biometric field exists in any schema, request, log or table. Proofing happens inside the identity service; only the result crosses the boundary | None |
| **D** | **Denial of service** on the guide | Message flooding | `message` capped at 1200 chars; retrieval is local BM25 with no external call; ticket creation only on escalation | No rate limiting — see residual |
| **D** | **Denial of service** on sign-in | `state` row spam | Pending rows carry a 10-minute TTL; expired rows are ignored by the single read query (a periodic sweep is a follow-up) | Un-swept rows accumulate until vacuum |
| **E** | **Elevation — back office** | Guessing `ADMIN_TOKEN` | Constant-shape comparison against env; HttpOnly `SameSite=Strict` cookie; every admin route calls `requireAdmin()`; failed attempts audited as `denied` | No lockout / no rate limit — demo limitation |
| **E** | **Elevation — consent bypass** | Hitting `/profile` without consent | `/profile` calls `readSession()` which requires `stage = active`; `awaiting_consent` rows are not readable as sessions; cookie is only set by `approveConsent` | None |

## 4. Data-flow guarantees

1. **No biometric data stored.** No column, field or log key exists for a face
   image, fingerprint or template anywhere in `src/db/schema.ts` or `src/lib/**`.
2. **No personal data in logs.** `logLine()` and `audit()` both call `redact()`.
   Actors are stored as a non-reversible fingerprint (`fp_…`), never a raw `sub`.
   Audit `detail` records claim **keys**, never claim **values**.
3. **Secrets only in env.** `ESIGNET_CLIENT_PRIVATE_KEY`, `ESIGNET_CLIENT_ID`,
   `ADMIN_TOKEN`, `DATABASE_URL` are read via `process.env`. `.env` is git-ignored;
   `.env.example` carries placeholders only.
4. **Sandbox data only.** Default base URL is `https://esignet.ida.fayda.et`.
   Test personas and the portal's published client key are deliberately **not**
   committed — they belong in your `.env`.

## 5. Accepted residual risk (demo scope)

| Risk | Why accepted | What production needs |
|---|---|---|
| No CSRF token on `POST /api/auth/consent` | SameSite=Lax + opaque single-use `cid` + `stage` check; the action only promotes a row the server created | Double-submit token or origin check |
| No rate limiting on login, assist or admin | Demo, single operator | Edge rate limiting + lockout on `admin.login` |
| Admin token compared in constant-ish time without `timingSafeEqual` | Low value target in demo | `crypto.timingSafeEqual` |
| `AUDIT` rows are not hash-chained | Out of scope | Append-only table + hash chain |
| Localhost uses `http://` redirect URI | Required by the sandbox Test Client 1 registration | HTTPS everywhere; register an `https` redirect URI |
| No session-expiry sweep job | TTL enforced on read | Periodic `DELETE … WHERE expires_at < now()` |

## 6. Verification

```bash
npm test        # 34 tests, mock IdP on 127.0.0.1 — no sandbox credentials
```

Covered: PKCE length/challenge/verification, state and nonce round-trip,
`nonce` mismatch, wrong `aud`, expired token, rogue signing key, wrong PKCE
verifier, wrong client key, invalid userinfo bearer, claim projection dropping
email/address/birthdate, redaction of email/phone/JWT/long digits, masking,
escalation in both languages.
