# Fayda Digital

Fayda Digital is a demonstration **relying party** for Ethiopia's Fayda digital ID system. It uses OpenID Connect and eSignet to demonstrate authorization-code login, PKCE, explicit consent, minimum-claims handling, an Amharic/English support guide, and a back-office ticket and audit workflow.

> This project is a sandbox demo and is not an official Fayda service. It should not be used to process production identity data.

## Features

- **Fayda/eSignet sign-in** with authorization code flow, PKCE S256, `private_key_jwt`, state, nonce, and ID-token validation
- **Minimum-claims consent** that distinguishes requested identity attributes from attributes the demo does not collect
- **Amharic and English support assistant** with local BM25 retrieval and human-ticket escalation
- **Back-office queue** for ticket triage and resolution
- **Redacted audit trail** for application actions
- **Mock OIDC provider** for tests that require no Fayda credentials or external network access

## Tech stack

- Next.js 16 App Router
- React 19
- TypeScript
- PostgreSQL and Drizzle ORM
- JOSE
- Vitest
- Tailwind CSS 4

## Project structure

The application lives in [`fayda-digital-id-integration (1)/`](./fayda-digital-id-integration%20(1)/).

```text
fayda-digital-id-integration (1)/
├── content/corpus.json       # Amharic/English guide content
├── docs/                     # Sequence, threat-model, and verification notes
├── src/app/                  # Pages and API routes
├── src/components/           # Shared UI components
├── src/db/                   # Drizzle schema and PostgreSQL connection
├── src/lib/oidc/             # OIDC discovery, PKCE, sessions, and validation
├── src/lib/rag/              # Local BM25 guide implementation
└── tests/                    # OIDC, RAG, redaction, and security tests
```

## Prerequisites

- Node.js 20 or newer
- npm
- PostgreSQL
- Optional: Fayda/eSignet sandbox credentials for live sign-in

## Local setup

```bash
cd "fayda-digital-id-integration (1)"
npm install
```

Create a `.env` file in the application directory:

```dotenv
# Required for the application and database-backed routes
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db

# Optional live eSignet sandbox credentials
ESIGNET_CLIENT_ID=
ESIGNET_CLIENT_PRIVATE_KEY=
ESIGNET_BASE_URL=https://esignet.ida.fayda.et
OIDC_REDIRECT_URI=http://localhost:3000/api/auth/callback
APP_BASE_URL=http://localhost:3000

# Optional application settings
OIDC_ACR_VALUES=mosip:idp:acr:generated-code
OIDC_USE_CLAIMS_PARAM=1
SESSION_TTL_SECONDS=1800
ADMIN_TOKEN=fayda-demo-admin
RAG_ESCALATION_THRESHOLD=4.5
```

Create or update the database schema:

```bash
npx drizzle-kit push
```

Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Without `ESIGNET_CLIENT_ID` and `ESIGNET_CLIENT_PRIVATE_KEY`, the sign-in page reports that the live login is not configured. The guide and other local demo pages can still be explored.

## Configuration

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `ESIGNET_CLIENT_ID` | For live login | eSignet sandbox client ID |
| `ESIGNET_CLIENT_PRIVATE_KEY` | For live login | Base64-encoded RSA JWK used for `private_key_jwt` |
| `ESIGNET_BASE_URL` | No | eSignet sandbox base URL |
| `ESIGNET_DISCOVERY_URL` | No | Explicit OpenID discovery document URL |
| `ESIGNET_JWKS_URI` | No | Explicit JWKS URL |
| `OIDC_REDIRECT_URI` | No | Registered callback URL |
| `APP_BASE_URL` | No | Public application base URL |
| `OIDC_ACR_VALUES` | No | Requested authentication context |
| `OIDC_USE_CLAIMS_PARAM` | No | Set to `0` to omit the OIDC `claims` parameter |
| `SESSION_TTL_SECONDS` | No | Server-side session lifetime |
| `ADMIN_TOKEN` | No | Back-office login passphrase; change the demo default |
| `RAG_ESCALATION_THRESHOLD` | No | Confidence threshold for ticket escalation |

Keep `.env` and private keys out of source control.

## Main routes

| Route | Description |
|---|---|
| `/` | Demo overview |
| `/login` | Fayda sign-in entry point |
| `/consent` | Relying-party consent screen |
| `/profile` | Collected and explicitly not-collected claims |
| `/assist` | Amharic/English support assistant |
| `/admin` | Ticket and audit back office |
| `/api/health` | Database health check |

## Authentication flow

1. `/api/auth/start` creates server-side state, nonce, and a PKCE code verifier.
2. The browser is redirected to eSignet with the authorization request.
3. `/api/auth/callback` validates the callback state, exchanges the code using `private_key_jwt`, and validates the ID token and userinfo claims.
4. The application projects the response to the minimum claims needed by the demo.
5. `/consent` lets the user allow or deny the remaining data use.
6. Allowing consent creates an opaque server-side session and an HttpOnly cookie.

The detailed sequence diagram and rejection paths are in [`docs/sequence-diagram.md`](./fayda-digital-id-integration%20(1)/docs/sequence-diagram.md).

## Support guide

The guide is a local BM25 retrieval system over [`content/corpus.json`](./fayda-digital-id-integration%20(1)/content/corpus.json). It detects Amharic from Ethiopic script and can return answers in both Amharic and English.

A ticket is created when confidence is low, the top matches are too close to distinguish reliably, or the user asks to speak with a person. Ticket bodies pass through the shared redaction layer before they are stored.

## Testing and validation

Run the test suite without Fayda credentials:

```bash
cd "fayda-digital-id-integration (1)"
npx vitest run
npm run typecheck
npm run build
```

The Vitest suite starts an in-process mock OIDC server on `127.0.0.1`. It covers PKCE and OIDC flows, RAG behavior, redaction, and security-sensitive paths.

For linting:

```bash
npm run lint
```

## Security notes

- No biometric image, fingerprint, or template is collected or stored by this application.
- Personal identifiers should not appear in logs or audit records.
- The client private key and admin passphrase are environment-only values.
- Sessions are server-side; browser cookies contain opaque session identifiers rather than ID or access tokens.
- Denying consent does not create an active claims session.

See [`docs/threat-model.md`](./fayda-digital-id-integration%20(1)/docs/threat-model.md) and [`docs/unverified.md`](./fayda-digital-id-integration%20(1)/docs/unverified.md) for the security analysis and the items that could not be verified from available documentation.
