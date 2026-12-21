# Unverified details — read this before pointing the app at the sandbox

The instruction for this build was: **do not guess endpoints.** Everything below
is either (a) transcribed from a page I actually read, or (b) listed here because
I could **not** verify it. Where a detail is unverified, the code does not hardcode
a guess — it is configurable, or it probes the documented alternatives and falls
back to the published value.

## Sources actually read

| Source | What I took from it |
|---|---|
| `https://partner.fayda.et/docs` (Fayda Partner Portal → *Fayda Integration Documentation*) | Sandbox endpoints for Test Client 1, `CLIENT_ASSERTION_TYPE`, `ALGORITHM=RS256`, `PRIVATE_KEY` = base64 RSA JWK, redirect URI `http://localhost:3000/callback`, test FANs and OTP (not copied into this repo) |
| `https://docs.esignet.io/.../relying-party/development-and-integration-with-esignet` | `private_key_jwt` only; id_token claim set; no user claims in id_token; pairwise `sub`; userinfo is a signed JWT (JWS), nested JWS+JWE per the OpenAPI; validation list (signature, `aud`, `iss`, `exp`, `iat`, `auth_time`, `nonce`, `acr`, `at_hash`); do **not** store tokens in `localStorage`/`sessionStorage`; server-side session + short-lived HttpOnly cookie; `prompt=consent` semantics; `code_challenge_method` is `const S256`; token-endpoint error codes incl. `invalid_pkce_code_verifier`; `claims` parameter example; PAR endpoint |
| `https://docs.esignet.io/.../configuration/.well-known/openid-configuration` | Discovery fields, `scopes_supported`, `claims_supported`, `subject_types_supported: pairwise`, `id_token_signing_alg_values_supported: RS256`, `claims_parameter_supported` |
| `https://docs.esignet.io/.../configuration/.well-known/oauth-configuration` | `grant_types_supported: ["authorization_code"]`, `token_endpoint_auth_methods_supported: ["private_key_jwt"]`, `authorization_response_iss_parameter_supported: true` |
| `https://docs.esignet.io/.../configure-esignet` | `mosip.esignet.openid.scope.claims` mapping — scope `phone` → claim `phone_number` |
| `https://id.gov.et/authentication` | Fayda/eSignet overview, VeriFayda 2.0 flow, support contacts used in the assistant's hand-off text |

**Verified sandbox endpoints (transcribed, not invented):**

```
AUTHORIZATION_ENDPOINT=https://esignet.ida.fayda.et/authorize
TOKEN_ENDPOINT=https://esignet.ida.fayda.et/v1/esignet/oauth/v2/token
USERINFO_ENDPOINT=https://esignet.ida.fayda.et/v1/esignet/oidc/userinfo
```

## Could not be verified

| ID | Item | Why | What the code does |
|---|---|---|---|
| **U-1** | The Fayda sandbox's `/.well-known/openid-configuration` URL | The portal publishes explicit endpoint URLs rather than a discovery URL, and the eSignet path differs between the Go (`/.well-known/openid-configuration`) and Java (`/v1/esignet/oidc/.well-known/openid-configuration`) deployments (mosip/mosip-config#DSD-10860 notes the Java path 404s on Go) | `resolveEndpoints()` probes **both** documented paths with a 3.5 s timeout, then falls back to the portal's published URLs. Override with `ESIGNET_DISCOVERY_URL`. Reported in the audit row as `discovery: discovery \| static-sandbox \| static-env` |
| **U-2** | The Fayda sandbox's `jwks_uri` | Same path ambiguity (`/.well-known/jwks.json` vs `/v1/esignet/oauth/.well-known/jwks.json`) | `resolveJwksUri()` uses the discovery value, else probes both documented paths, else assumes `/.well-known/jwks.json`. Override with `ESIGNET_JWKS_URI` |
| **U-3** | Whether PKCE is **mandatory** on `esignet.ida.fayda.et` | The eSignet `authorize` spec describes `code_challenge` as "required if its a VC scoped request" — ambiguous for a plain OIDC client | Always sent with `S256`. If the sandbox ignores it, the token request still sends `code_verifier` (harmless); if it requires it, we comply |
| **U-4** | Whether the Fayda sandbox accepts the `claims` parameter | eSignet's OpenAPI documents `claims` with an example and discovery advertises `claims_parameter_supported: true`, but I could not confirm it for `ida.fayda.et` specifically | Sent by default; **kill switch** `OIDC_USE_CLAIMS_PARAM=0`. Scope alone (`openid profile phone`) already yields the same two claims |
| **U-5** | Whether userinfo is a bare JWS or a nested JWS+JWE for this client | The RP guide says "signed JWT (JWS) **by default**"; the OpenAPI response schema says "nested JWT, signed then encrypted". Contradictory | `fetchUserinfo()` handles JSON, bare JWS and JWE (decrypts with the RP key, then verifies the inner JWS). Any of the three works |
| **U-6** | Whether the sandbox returns `phone_number` or `phone` | eSignet's config maps scope `phone` → claim `phone_number`; the userinfo OpenAPI example payload uses `phone` | `projectMinimumClaims()` reads **both** and masks whichever is present |
| **U-7** | Availability of `locale`, `zone_id`, `updated_at` | Not in the published `claims_supported` list for the collab deployment | Optional: read only if present, never requested as essential |
| **U-8** | Whether `ui_locales` / `claims_locales` are honoured | One eSignet deployment publishes `ui_locales_supported: []` | Sent as a preference only; no code depends on it. Our own UI is bilingual regardless |
| **U-9** | `end_session_endpoint` / RP-initiated logout | Not present in the documents I read | **Not used.** Logout destroys only our own session and clears our own cookie |
| **U-10** | Exact `acr` values accepted by the sandbox | The spec lists `mosip:idp:acr:generated-code`, `password`, `static-code`, `linked-wallet`, `biometrics`, `knowledge`, `id-token`; the portal's default test OTP implies an OTP factor | Configurable via `OIDC_ACR_VALUES`, default `mosip:idp:acr:generated-code` |
| **U-11** | The portal's published `PRIVATE_KEY` and test FANs | They are published, but committing a private key — even a sandbox one — would violate the "secrets only in env" rule for this build | **Not committed.** Copy them into `.env` yourself |
| **U-12** | The VeriFayda 2.0 RP Integration wiki page | `nidp.atlassian.net` returned a cookie wall | Not consulted; the eSignet docs plus the portal covered the flow |

## Deliberate deviations from the published sample

| Deviation | Reason |
|---|---|
| Redirect URI is `/api/auth/callback`, not `/callback` | The token exchange and all validation must happen server-side; a browser-served `/callback` cannot hold the code verifier safely |
| We request `prompt=consent` | eSignet only shows consent on first authorisation otherwise; this demo's consent screen must be reachable on every sign-in |
| We do not use PAR | PAR is supported but adds a back-channel round trip; the demo keeps the plain front-channel request so the sequence diagram stays readable. `buildAuthorizationUrl` is the single place to add it |
| We do not store tokens at all | The RP guide says not to keep them in the browser; we go further and do not persist them server-side either — they are used within the request that validates them |

If you find any of U-1…U-12 resolved differently in the live sandbox, the fix is
almost always one environment variable — see `.env.example`.
