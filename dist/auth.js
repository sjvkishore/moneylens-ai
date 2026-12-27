// Client-side Google identity verification, session lifecycle, and per-account isolation.
// IMPORTANT: Never store client secrets, passwords, raw ID tokens, or OAuth access tokens here.
// Browser-only verification validates Google's RS256 signature and claims locally, but cannot
// prevent a local attacker with DevTools from altering client code (see docs/AUTH_SETUP.md).

const SESSION_KEY = 'ml-auth-session-v1'
const MODE_KEY = 'ml-auth-mode-v1'
const NONCE_KEY = 'ml-auth-nonce-v1'
const ACCT_PREFIX = 'ml-acct-v1:'
const GUEST_PROFILE_KEY = 'ml-guest-profile-1'
const ALLOWED_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com'])
const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
const SAFE_PIC_RE = /^https:\/\/([a-z0-9-]+\.)*googleusercontent\.com\//i
const CLIENT_ID_RE = /^\d{5,25}-[a-zA-Z0-9_-]{6,128}\.apps\.googleusercontent\.com$/

export const escHtml = v => String(v ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;')

export function isValidClientId(input) {
  return typeof input === 'string' && CLIENT_ID_RE.test(input.trim())
}

export function sanitizePictureUrl(url) {
  if (typeof url !== 'string') return ''
  const trimmed = url.trim()
  return SAFE_PIC_RE.test(trimmed) ? trimmed : ''
}

function getSessionStore(store) {
  if (store) return store
  try { return globalThis.sessionStorage } catch { return null }
}

function getLocalStore(store) {
  if (store) return store
  try { return globalThis.localStorage } catch { return null }
}

function base64UrlToBytes(input) {
  if (typeof input !== 'string' || !input) throw new Error('Invalid base64url segment')
  const padded = input.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - input.length % 4) % 4)
  if (typeof atob === 'function') {
    const bin = atob(padded)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  }
  return new Uint8Array(Buffer.from(padded, 'base64'))
}

function bytesToText(bytes) {
  return new TextDecoder().decode(bytes)
}

function textToBytes(str) {
  return new TextEncoder().encode(str)
}

export function decodeJwt(token) {
  if (typeof token !== 'string') throw new Error('Missing Google ID token.')
  const parts = token.split('.')
  if (parts.length !== 3 || parts.some(p => !p)) throw new Error('Malformed Google ID token.')
  let header, payload
  try {
    header = JSON.parse(bytesToText(base64UrlToBytes(parts[0])))
    payload = JSON.parse(bytesToText(base64UrlToBytes(parts[1])))
  } catch {
    throw new Error('Could not decode Google ID token.')
  }
  const signature = base64UrlToBytes(parts[2])
  const signingInput = textToBytes(parts[0] + '.' + parts[1])
  return { header, payload, signature, signingInput }
}

export function createNonce(cryptoObj = globalThis.crypto) {
  const bytes = new Uint8Array(24)
  cryptoObj.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

export function savePendingNonce(nonce, store) {
  const s = getSessionStore(store)
  if (!s) return
  try { s.setItem(NONCE_KEY, nonce) } catch {}
}

export function consumePendingNonce(store) {
  const s = getSessionStore(store)
  if (!s) return ''
  try {
    const n = s.getItem(NONCE_KEY) || ''
    s.removeItem(NONCE_KEY)
    return n
  } catch { return '' }
}

let jwksCache = { keys: [], fetchedAt: 0 }
const JWKS_TTL_MS = 60 * 60 * 1000

async function loadGoogleJwks({ fetchFn = globalThis.fetch, forceRefresh = false } = {}) {
  const now = Date.now()
  if (!forceRefresh && jwksCache.keys.length && now - jwksCache.fetchedAt < JWKS_TTL_MS) {
    return jwksCache.keys
  }
  if (typeof fetchFn !== 'function') throw new Error('Network fetch is unavailable for token verification.')
  const res = await fetchFn(GOOGLE_JWKS_URL, { cache: 'default' })
  if (!res.ok) throw new Error('Could not fetch Google public signing keys.')
  const body = await res.json()
  if (!Array.isArray(body?.keys) || !body.keys.length) throw new Error('Invalid Google public key response.')
  jwksCache = { keys: body.keys, fetchedAt: now }
  return body.keys
}

export function clearJwksCache() {
  jwksCache = { keys: [], fetchedAt: 0 }
}

export function validateIdentityClaims(claims, { expectedClientId, expectedNonce, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  if (!claims || typeof claims !== 'object') throw new Error('Invalid Google identity claims.')
  if (!ALLOWED_ISSUERS.has(claims.iss)) throw new Error('Untrusted token issuer.')
  if (!expectedClientId || claims.aud !== expectedClientId) throw new Error('Google token audience does not match this app client ID.')
  if (claims.azp && claims.azp !== expectedClientId) throw new Error('Google token authorized party mismatch.')
  if (typeof claims.sub !== 'string' || claims.sub.length < 4 || claims.sub.length > 255) throw new Error('Missing Google account identifier.')
  if (typeof claims.email !== 'string' || !claims.email.includes('@')) throw new Error('Google account email is missing.')
  if (claims.email_verified !== true) throw new Error('Google account email is not verified.')
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= nowSec) {
    throw new Error('Your Google sign-in token has expired. Please sign in again.')
  }
  if (typeof claims.iat === 'number' && (!Number.isFinite(claims.iat) || claims.iat > nowSec + 60)) {
    throw new Error('Google token issued-at time is invalid.')
  }
  if (expectedNonce && claims.nonce !== expectedNonce) {
    throw new Error('Sign-in security nonce mismatch. Please try signing in again.')
  }
  return {
    mode: 'authenticated',
    sub: claims.sub,
    email: claims.email,
    name: typeof claims.name === 'string' ? claims.name.trim().slice(0, 80) : claims.email.split('@')[0],
    picture: sanitizePictureUrl(claims.picture),
    issuer: claims.iss,
    clientId: expectedClientId,
    emailVerified: true,
    verifiedAt: nowSec,
    exp: claims.exp
  }
}

export async function verifyGoogleIdToken(idToken, {
  expectedClientId,
  expectedNonce,
  jwks = null,
  fetchFn = globalThis.fetch,
  subtle = globalThis.crypto?.subtle,
  nowSec = Math.floor(Date.now() / 1000)
} = {}) {
  if (!isValidClientId(expectedClientId)) throw new Error('Missing or invalid public Google OAuth Client ID.')
  if (!subtle?.importKey || !subtle?.verify) {
    throw new Error('Browser Web Crypto API is unavailable to verify Google identity.')
  }
  const { header, payload, signature, signingInput } = decodeJwt(idToken)
  if (header?.alg !== 'RS256') throw new Error('Unsupported Google ID token algorithm.')
  if (typeof header?.kid !== 'string' || !header.kid) throw new Error('Missing Google signing key identifier.')

  let keys = Array.isArray(jwks) ? jwks : await loadGoogleJwks({ fetchFn })
  let jwk = keys.find(k => k.kid === header.kid && k.kty === 'RSA')
  if (!jwk && !Array.isArray(jwks)) {
    keys = await loadGoogleJwks({ fetchFn, forceRefresh: true })
    jwk = keys.find(k => k.kid === header.kid && k.kty === 'RSA')
  }
  if (!jwk) throw new Error('Google signing key not found for this token.')

  const key = await subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  )
  const ok = await subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signingInput)
  if (!ok) throw new Error('Google ID token signature verification failed.')

  const session = validateIdentityClaims(payload, { expectedClientId, expectedNonce, nowSec })
  return { ...session, authMethod: 'gis_id_token' }
}

export function isSessionExpired(session, nowSec = Math.floor(Date.now() / 1000)) {
  if (!session || session.mode !== 'authenticated') return true
  return typeof session.exp !== 'number' || !Number.isFinite(session.exp) || session.exp <= nowSec
}

export function remainingMinutes(session, nowSec = Math.floor(Date.now() / 1000)) {
  if (isSessionExpired(session, nowSec)) return 0
  return Math.max(1, Math.ceil((session.exp - nowSec) / 60))
}

export function saveAuthSession(session, store) {
  const s = getSessionStore(store)
  if (!s) return
  if (!session || session.mode !== 'authenticated' || !session.sub || !session.email || session.emailVerified !== true) {
    throw new Error('Refusing to save unverified session.')
  }
  // Store strictly non-secret verified claims in tab-scoped sessionStorage.
  const record = {
    mode: 'authenticated',
    sub: String(session.sub),
    email: String(session.email),
    name: String(session.name || '').slice(0, 80),
    picture: sanitizePictureUrl(session.picture),
    issuer: String(session.issuer || 'https://accounts.google.com'),
    clientId: String(session.clientId || ''),
    authMethod: String(session.authMethod || 'gis_id_token'),
    emailVerified: true,
    verifiedAt: Number(session.verifiedAt) || Math.floor(Date.now() / 1000),
    exp: Number(session.exp)
  }
  try {
    s.setItem(SESSION_KEY, JSON.stringify(record))
    s.setItem(MODE_KEY, 'authenticated')
  } catch {}
}

export function clearAuthSession(store) {
  const s = getSessionStore(store)
  if (!s) return
  try {
    s.removeItem(SESSION_KEY)
    s.removeItem(MODE_KEY)
    s.removeItem(NONCE_KEY)
  } catch {}
}

export function setGuestMode(store) {
  const s = getSessionStore(store)
  if (!s) return
  try {
    s.removeItem(SESSION_KEY)
    s.removeItem(NONCE_KEY)
    s.setItem(MODE_KEY, 'guest')
  } catch {}
}

export function restoreAuthState(store, nowSec = Math.floor(Date.now() / 1000)) {
  const s = getSessionStore(store)
  if (!s) return { mode: 'gate', session: null, reason: '' }
  try {
    const mode = s.getItem(MODE_KEY) || ''
    const raw = s.getItem(SESSION_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (!parsed || parsed.mode !== 'authenticated' || !parsed.sub || !parsed.email || parsed.emailVerified !== true || !isValidClientId(parsed.clientId)) {
        clearAuthSession(s)
        return { mode: 'gate', session: null, reason: 'Your previous session could not be verified. Please sign in again.' }
      }
      if (isSessionExpired(parsed, nowSec)) {
        clearAuthSession(s)
        return { mode: 'gate', session: null, reason: 'Your Google session expired. Sign in again to continue.' }
      }
      return { mode: 'authenticated', session: parsed, reason: '' }
    }
    if (mode === 'guest') return { mode: 'guest', session: null, reason: '' }
  } catch {
    clearAuthSession(s)
  }
  return { mode: 'gate', session: null, reason: '' }
}

// Per-account localStorage isolation keyed by verified Google `sub`.
export function accountKey(sub, suffix) {
  if (typeof sub !== 'string' || !sub.trim()) throw new Error('Account identifier required for isolated storage.')
  if (typeof suffix !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(suffix)) throw new Error('Invalid storage suffix.')
  return ACCT_PREFIX + encodeURIComponent(sub.trim()) + ':' + suffix
}

export function loadAccountJson(sub, suffix, store) {
  const ls = getLocalStore(store)
  if (!ls || !sub) return null
  try {
    const raw = ls.getItem(accountKey(sub, suffix))
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function saveAccountJson(sub, suffix, value, store) {
  const ls = getLocalStore(store)
  if (!ls || !sub) return false
  try {
    ls.setItem(accountKey(sub, suffix), JSON.stringify(value))
    return true
  } catch { return false }
}

export function removeAccountJson(sub, suffix, store) {
  const ls = getLocalStore(store)
  if (!ls || !sub) return
  try { ls.removeItem(accountKey(sub, suffix)) } catch {}
}

export function clearAccountStorage(sub, store) {
  const ls = getLocalStore(store)
  if (!ls || !sub) return 0
  const prefix = ACCT_PREFIX + encodeURIComponent(sub.trim()) + ':'
  const keys = []
  try {
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i)
      if (k && k.startsWith(prefix)) keys.push(k)
    }
    for (const k of keys) ls.removeItem(k)
  } catch {}
  return keys.length
}

export function loadGuestProfile(store) {
  const ls = getLocalStore(store)
  if (!ls) return null
  try {
    const raw = ls.getItem(GUEST_PROFILE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

export function saveGuestProfile(value, store) {
  const ls = getLocalStore(store)
  if (!ls) return false
  try {
    if (value) ls.setItem(GUEST_PROFILE_KEY, JSON.stringify(value))
    else ls.removeItem(GUEST_PROFILE_KEY)
    return true
  } catch { return false }
}

export function renderLoginScreen({ clientId = '', notice = '', error = '', origin = '', busy = false } = {}) {
  const hasId = isValidClientId(clientId)
  const ellipses = Array.from({ length: 14 }, (_, i) => `<ellipse cx="320" cy="80" rx="${55 + i * 11}" ry="${26 + i * 6}" transform="rotate(-28 320 80)"/>`).join('')
  return `<section class="authWrap" aria-label="Sign in to MoneyLens AI">
    <div class="authCard">
      <div class="authHero">
        <svg class="authArt" viewBox="0 0 460 180" aria-hidden="true" stroke="white" fill="none">${ellipses}</svg>
        <div class="authEyebrow">PERSONAL FINANCE · INDIA · INR</div>
        <h1>MoneyLens <small>AI</small></h1>
        <p>Reconcile statements, spot duplicates &amp; refunds, track budgets across six life stages, and model goals locally in your browser.</p>
      </div>

      <div class="authBody">
        ${notice ? `<div class="authBanner authInfo" role="status">${escHtml(notice)}</div>` : ''}
        ${error ? `<div class="authBanner authError" role="alert">${escHtml(error)}</div>` : ''}

        <div class="authSection">
          <h2>Sign in with Google</h2>
          <p class="authSub">Identity only (<code>openid email profile</code>). Optional Gmail read-only PDF import is requested separately inside the app.</p>

          ${hasId ? `
            <div class="authGoogleRow">
              <div id="gisButtonSlot" class="gisSlot" aria-label="Google Sign-In button"></div>
              <button type="button" id="googlePopupBtn" class="authBtnGoogle" ${busy ? 'disabled' : ''}>
                <span class="gMark" aria-hidden="true">G</span>
                <span>${busy ? 'Verifying with Google…' : 'Continue with Google account chooser'}</span>
              </button>
            </div>
            <div class="authConfigured">
              <small>Public OAuth client loaded · ${escHtml(clientId.slice(0, 12))}…</small>
              <button type="button" id="authClearClient" class="authLinkBtn">Change client ID</button>
            </div>
          ` : `
            <div class="authNoClient">
              <p><strong>No Google OAuth Client ID is configured on this static site yet.</strong></p>
              <p>Real Google Sign-In requires a public Web application Client ID ending in <code>.apps.googleusercontent.com</code>. No passwords, client secrets, or fake logins are accepted.</p>
            </div>
            <details class="authSetup" open>
              <summary>Configure Google OAuth Client ID (Testing)</summary>
              <div class="authSetupBody">
                <small>Add this exact JavaScript origin in Google Cloud Console → Google Auth Platform → Clients:</small>
                <div class="authOriginRow">
                  <code>${escHtml(origin)}</code>
                  <button type="button" id="authCopyOrigin">Copy</button>
                </div>
                <label class="authLabel" for="authClientId">Public Web OAuth Client ID
                  <input id="authClientId" type="text" maxlength="190" autocomplete="off" spellcheck="false" placeholder="123456789-abc….apps.googleusercontent.com">
                </label>
                <button type="button" id="authLoadClient" class="primary">Load real Google Sign-In</button>
                <small id="authSetupStatus" role="status"></small>
              </div>
            </details>
          `}
        </div>

        <div class="authDivider"><span>or review without signing in</span></div>

        <div class="authGuest">
          <button type="button" id="enterGuestDemo" class="authGuestBtn">Explore synthetic demo (not signed in)</button>
          <small>Uses public synthetic data only · Clearly marked unauthenticated · Strictly separated from signed-in profiles and local statements.</small>
        </div>

        <details class="authHonesty">
          <summary>How verification &amp; privacy work</summary>
          <ul>
            <li>Google ID tokens are verified locally via Web Crypto RS256 against Google’s public keys (issuer, audience, expiry, email verification, and nonce).</li>
            <li>Raw tokens and optional Gmail read-only tokens stay in memory only—never written to <code>localStorage</code>.</li>
            <li>Profile &amp; goals are isolated per verified Google account (<code>sub</code>) and only remembered on this device if you opt in.</li>
            <li>Browser-only static apps have no backend session cookie. See <code>docs/AUTH_SETUP.md</code> for the recommended minimal backend service for production enforcement.</li>
            <li>No paid AI APIs or cloud databases are used.</li>
          </ul>
        </details>
      </div>
    </div>
  </section>`
}
