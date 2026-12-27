# Google Sign-In, Onboarding & Data Isolation Setup

## Overview

MoneyLens AI is a static HTML/CSS/JS application (`dist/`) with **no backend auth server or database**. This branch (`feature/auth-onboarding`) adds:

- Mobile-first login gate styled to match V19 (light & dark themes, 360px/390px retest required).
- Real Google identity verification via **Google Identity Services (GIS)** and local **Web Crypto RS256** verification against Google's public JWKS (`https://www.googleapis.com/oauth2/v3/certs`), checking `alg`, `kid`, signature, `iss`, `aud`, `azp`, `sub`, `email`, `email_verified`, `exp`, `iat`, and `nonce`.
- Strict separation between **identity scopes** (`openid email profile`) and **optional Gmail read-only PDF import** (`https://www.googleapis.com/auth/gmail.readonly`).
- Optional first-time profile onboarding modal (name, age, gender, financial profile, journey character, focus areas, optional starter goal, explicit remember checkbox, or Skip).
- Returning-user welcome flow after a fresh verified sign-in, session expiry enforcement (timer + focus/visibility checks), logout, and account switching with full in-memory reset. Reload requires a new Google sign-in; unsigned stored claims are never trusted.
- Strict per-account `localStorage` isolation keyed by verified Google `sub` (`ml-acct-v1:<encodeURIComponent(sub)>:<suffix>`), separated from guest synthetic demo keys (`ml-guest-profile-1`, `moneylens-demo-v3`).
- Retained public **synthetic-only unauthenticated guest demo** (`GUEST · SYNTHETIC DEMO (UNAUTHENTICATED)`) so hackathon judges can review without Google test-user allowlisting.

## Manual Google Cloud Console Setup

No secrets or private OAuth credentials are committed. For another deployment, configure your own public **Web application** OAuth Client ID:

1. Open [Google Cloud Console → Create project](https://console.cloud.google.com/projectcreate) and create/select **MoneyLens AI**.
2. *(Optional, only for Gmail PDF import)* Enable the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com).
3. Open [Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding):
   - App name: `MoneyLens AI`
   - User support & developer contact email: your email
   - Audience: **External**, Publishing status: **Testing**
4. Under [Audience](https://console.cloud.google.com/auth/audience), add test user Gmail addresses (including any judge email if real sign-in is required).
5. Under [Data Access](https://console.cloud.google.com/auth/scopes), add:
   - Identity: `openid`, `email`, `profile`
   - Optional Gmail import only: `https://www.googleapis.com/auth/gmail.readonly`
6. Under [Clients](https://console.cloud.google.com/auth/clients), create an OAuth 2.0 Client ID of type **Web application**.
7. Add **Authorised JavaScript origins** (exact match, no trailing slash):
   - `https://moneylens-spend-review.quirkymangrove16.chatgpt.site`
   - `http://localhost:8000` (for local testing)
8. Copy the **public Client ID** (ends in `.apps.googleusercontent.com`). **Never** copy or paste a client secret or API key into frontend code.

### Wiring the Public Client ID into the App

Pick one option:

- **Static deploy (recommended):** Set the `<meta name="moneylens-google-client-id" content="YOUR_ID.apps.googleusercontent.com">` tag in `dist/index.html`, or define `window.MONEYLENS_CONFIG = { googleClientId: 'YOUR_ID.apps.googleusercontent.com' }` before `app.js`.
- **Runtime testing (no code change):** Open the login screen → *Configure Google OAuth Client ID (Testing)* → paste the public Client ID → *Load real Google Sign-In*, if no public ID is configured. The existing hosted origin is configured with the owner-provided public client ID.

## Browser-Only Limitation & Smallest Viable Production Backend

> **Honest security boundary:** A browser-only static app **cannot provide tamper-proof server-grade authentication**. Client-side RS256 verification protects against forged/mismatched/expired tokens coming through the OAuth flow, and keeps raw tokens out of `localStorage`. However, a user with browser DevTools can modify client JavaScript, and there is no `HttpOnly; Secure; SameSite` session cookie or server-side authorization boundary guarding data.

### Smallest Viable Auth Service (if mandatory server-backed auth is required)

- **Stack:** 1 lightweight stateless worker/edge service (e.g., **Cloudflare Worker**, **Vercel Function**, or **Supabase Auth** — free tier, zero paid AI APIs).
- **Endpoints (3 routes):**
  1. `POST /auth/google` — accepts Google ID token (`credential`), verifies RS256 signature + `iss`/`aud`/`exp`/`email_verified`/`nonce` server-side, issues signed `HttpOnly; Secure; SameSite=Lax` session cookie.
  2. `GET /auth/me` — returns verified `{ sub, email, name, picture, exp }` from cookie (401 when missing/expired).
  3. `POST /auth/logout` — clears cookie (and optionally revokes session ID).
- **Storage:** Optional encrypted per-`sub` profile table (Postgres/D1/KV) if cross-device sync is needed; statement CSVs can remain local in browser for privacy.
- **No client secret needed** for Google GIS ID-token verification (`google-auth-library` / Web Crypto JWKS only). A secret is only required if upgrading to Authorization Code flow for persistent Gmail refresh tokens.

## Dependencies & Security Notes

- **Zero new npm runtime dependencies.**
- Runtime external dependency (loaded only when a public Client ID is configured): `https://accounts.google.com/gsi/client` and Google JWKS `https://www.googleapis.com/oauth2/v3/certs`.
- **Never persisted:** raw ID tokens, OAuth access tokens, Gmail tokens, passwords, client secrets, or imported statement rows.
- **Gmail account mismatch guard:** When signed in, authorizing `gmail.readonly` requires account identity, verifies token audience and rejects a mismatched or unidentified Gmail inbox to prevent cross-account data leakage.
- **Cross-account isolation:** Switching accounts or logging out wipes in-memory statements, overrides, budgets, goals, planner/corpus/journey module state, Gmail tokens, and tab `sessionStorage`, then loads only the new account's `ml-acct-v1:<sub>:*` namespace.

## Review updates

Guest mode permits only the built-in synthetic sample and cannot authorize Gmail or upload personal files. Google sign-in uses the GIS ID-token button only; the optional Gmail authorization remains separate. Browser-local sessions do not survive refresh; saved profile preferences are opt-in and restored after a new verified sign-in. Local unit and calculation checks pass; live Google consent and authorized Gmail access must be tested on the registered origin.
