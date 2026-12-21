# Fayda Verify — demo relying party for Ethiopia's Fayda digital ID

A demonstration **relying party** that signs in with Fayda through the eSignet
developer sandbox, shows the user exactly what was shared, answers ID-service
questions in **Amharic and English**, and hands anything it cannot answer to a
back-office queue.

> Sandbox data only. Not an official Fayda service. No biometric data is stored,
> no personal data reaches a log line, and no secret is committed.

---

## Contents

| Path | What it is |
|---|---|
| `src/app/login` | Sign-in page + the requested-claims checklist |
| `src/app/consent` | RP consent screen (with the stamp) |
| `src/app/profile` | Minimum-claims profile + the "not collected" register |
| `src/app/assist` | Amharic/English RAG guide → ticket escalation |
| `src/app/admin` | Back office: ticket queue + audit log |
| `src/lib/oidc/*` | Discovery, PKCE, `private_key_jwt`, token exchange, validation |
| `src/lib/rag/*` | Corpus, BM25 retriever, escalation logic |
| `src/lib/redact.ts` | The single redaction contract for logs and tickets |
| `content/corpus.json` | **Your** FAQ / step content goes here |
| `tests/mock-oidc.ts` | In-process mock identity provider used by CI |
| `docs/sequence-diagram.md` | Full auth sequence (Mermaid) + rejection paths |
| `docs/threat-model.md` | STRIDE analysis, data-flow guarantees, residual risk |
| `docs/unverified.md` | **What I could not verify in the official docs, and why** |

---

## Quick start

```bash
# 1. install
npm install

# 2. configure — see the table below
cp .env.example .env

# 3. database
npx drizzle-kit push

# 4. run
npm run dev
```

Open <http://localhost:3000>.

### Tests (no sandbox credentials needed)

```bash
npx vitest run     # 34 tests against tests/mock-oidc.ts on 127.0.0.1
npx next typegen
npm exec tsc -- --noEmit
npm run build
```

---

## Environment

| Variable | Required | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | — | Postgres connection string |
| `ESIGNET_CLIENT_ID` | for live login | — | From the Fayda Partner Portal. Without it the sign-in page says so and everything else still works |
| `ESIGNET_CLIENT_PRIVATE_KEY` | for live login | — | Base64 RSA JWK, exactly as the portal publishes it. **Never commit it** |
| `ESIGNET_BASE_URL` | no | `https://esignet.ida.fayda.et` | Sandbox host |
| `ESIGNET_DISCOVERY_URL` | no | probed | Set to skip discovery probing (U-1) |
| `ESIGNET_JWKS_URI` | no | probed | Set to skip JWKS probing (U-2) |
| `ESIGNET_AUTHORIZATION_ENDPOINT` / `ESIGNET_TOKEN_ENDPOINT` / `ESIGNET_USERINFO_ENDPOINT` | no | discovered → portal values | Explicit overrides, highest precedence |
| `OIDC_REDIRECT_URI` | no | `${APP_BASE_URL}/api/auth/callback` | Must be pre-registered with eSignet |
| `APP_BASE_URL` | no | `http://localhost:3000` | Also flips the cookie to `Secure` when `https` |
| `OIDC_ACR_VALUES` | no | `mosip:idp:acr:generated-code` | See U-10 |
| `OIDC_USE_CLAIMS_PARAM` | no | `1` | Set `0` if the sandbox rejects `claims` (U-4) |
| `SESSION_TTL_SECONDS` | no | `1800` | Server-side session lifetime |
| `ADMIN_TOKEN` | no | `fayda-demo-admin` | Back-office passphrase. **Change it** |
| `RAG_ESCALATION_THRESHOLD` | no | `4.5` | BM25 score below which a ticket is opened |

**Secrets live only in env.** `.env` is ignored by git; `.env.example` contains
placeholders. The portal's published sandbox key and test FANs were deliberately
not copied into this repository — paste them into your own `.env`.

---

## The authentication flow in one paragraph

`GET /api/auth/start` mints a fresh `state`, `nonce` and PKCE verifier, stores
them server-side in a single-use row, and redirects to
`esignet.ida.fayda.et/authorize` with `response_type=code`,
`code_challenge_method=S256`, `prompt=consent` and a `claims` object that marks
email/address/birthdate/gender/picture as **not essential**. The callback
validates `state` (single-use) and `iss`, exchanges the code with a
`private_key_jwt` assertion and the stored verifier, verifies the ID token's
signature, `iss`, `aud`, `exp`, `nonce`, `auth_time` and `acr`, then calls
userinfo — the only place eSignet puts user claims — and **projects** that
response down to four values before anything is written. The consent screen shows
those four plus a list of what was *not* requested; only on **Allow** does the
session row become `active` and the HttpOnly cookie get set.

Full diagram with every rejection path: [`docs/sequence-diagram.md`](docs/sequence-diagram.md).

---

## The guide (Amharic / English)

Retrieval is a local BM25 index over `content/corpus.json` — no embedding API, no
network, which is why it runs in CI. Language is detected from the script of the
question (Ethiopic → Amharic); the other language's documents are still searched
at a 0.72 weight so a mixed question still finds an answer.

**Drop your own content in** — the shape is:

```jsonc
{
  "id": "faq-013",
  "category": "የስህተት መጠገን · Corrections",
  "lang": ["am", "en"],
  "title": { "am": "…", "en": "…" },
  "body":  { "am": "…", "en": "…" },
  "steps": { "am": ["…"], "en": ["…"] }
}
```

A ticket (and a human) is produced when **any** of these is true:

1. the best score is below `RAG_ESCALATION_THRESHOLD`;
2. the top two hits are nearly tied (the retriever is guessing);
3. the question explicitly asks for a person — `wantsHuman()` matches phrases in
   either language (`"I want to talk to a person"`, `"ሰው ጋር እንድነጋገር እፈልጋለሁ"`, …).

Escalation returns a `TK-YYYY-NNNN` reference, writes the **redacted** message to
the queue, and audits `assist.escalate` with the locale, the reason and the top
document id — never the question itself.

---

## Back office

`/admin` → passphrase from `ADMIN_TOKEN`. Two registers:

- **Tickets** — filter by status, expand a row for the full (redacted) message,
  transition `open → triaged → resolved`. Empty and loading states are real.
- **Audit** — `#, time, action, outcome, actor fingerprint, request id, detail`.
  Tabular figures, monospace, hairline rules. Every `detail` went through
  `redact()` before it was written.

---

## Security posture (summary)

| Requirement | How it is met |
|---|---|
| No biometric data stored | No schema field, request field or log key for a face, fingerprint or template exists. Proofing happens at the identity service |
| No personal data in logs | `logLine()` and `audit()` both call `redact()`; blocked key list + email/phone/JWT/long-digit patterns; actors stored as `fp_…` fingerprints; audit records claim **keys**, not values. Locked by `tests/redact.test.ts` |
| Secrets only in env | `ESIGNET_CLIENT_PRIVATE_KEY`, `ESIGNET_CLIENT_ID`, `ADMIN_TOKEN`, `DATABASE_URL` read from `process.env`; nothing secret in the bundle |
| Sandbox data only | Default base URL is the Fayda sandbox; test personas are not committed |
| State / nonce / PKCE | 256-bit random, server-held, single-use `state`, `nonce` compared against the ID token, S256 challenge always sent and verified at the token endpoint |
| Consent | RP-side screen, `prompt=consent` to the provider, Deny deletes the record without writing a single claim |
| Session | Server-side row + opaque `HttpOnly` `SameSite=Lax` cookie; no token in `localStorage`/`sessionStorage`, per the eSignet RP guide |

Full analysis, including accepted residual risk: [`docs/threat-model.md`](docs/threat-model.md).
Things I could not verify in the official docs: [`docs/unverified.md`](docs/unverified.md).

---

## CI

`.github/workflows/ci.yml` runs typegen → typecheck → `vitest` → `build` with **no
secrets configured**. The tests boot `tests/mock-oidc.ts`, a real HTTP server that
speaks the eSignet dialect — discovery document, `/authorize` redirect,
`private_key_jwt` + PKCE token endpoint, signed-JWT userinfo — so the relying
party code is exercised end to end without touching the sandbox.

---

## Support contacts (published by Fayda)

`api_support@id.et` · `+251 113 720 006` · Grand Palace Parking, Menelik II
Avenue, 2nd floor, office 23, Addis Ababa. These appear in the guide's hand-off
message when a ticket is opened.
