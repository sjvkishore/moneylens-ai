// Public web application ID only. Never use a client secret or API key here.
import { isValidClientId, createNonce, savePendingNonce, consumePendingNonce, verifyGoogleIdToken, validateIdentityClaims } from './auth.js'

const GSI_SRC = 'https://accounts.google.com/gsi/client'
const IDENTITY_SCOPE = 'openid email profile'
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'

export let clientId = ''

// In-memory ONLY token storage for optional Gmail read-only access (never persisted).
let gmailToken = ''
let gmailEmail = ''
let gmailSub = ''
let gmailExpiresAt = 0
let gsiPromise = null

export function checkId(input) {
  return isValidClientId(input)
}

export function getConfiguredClientId() {
  try {
    const params = new URLSearchParams(globalThis.location?.search || '')
    const fromQuery = (params.get('google_client_id') || '').trim()
    if (checkId(fromQuery)) return fromQuery
  } catch {}
  const fromGlobal = (globalThis.MONEYLENS_CONFIG?.googleClientId || '').trim()
  if (checkId(fromGlobal)) return fromGlobal
  try {
    const meta = globalThis.document?.querySelector?.('meta[name="moneylens-google-client-id"]')
    const fromMeta = (meta?.getAttribute('content') || '').trim()
    if (checkId(fromMeta)) return fromMeta
  } catch {}
  return ''
}

export function clearGoogle() {
  disconnectGmail()
  try { globalThis.google?.accounts?.id?.disableAutoSelect?.() } catch {}
  clientId = ''
}

function loadGsiScript() {
  if (globalThis.google?.accounts?.oauth2 && globalThis.google?.accounts?.id) {
    return Promise.resolve()
  }
  if (gsiPromise) return gsiPromise
  gsiPromise = new Promise((resolve, reject) => {
    const existing = globalThis.document?.querySelector?.(`script[src="${GSI_SRC}"]`)
    const fail = (msg = 'Google Identity Services could not load here. Check browser permissions or use manual import.') => {
      gsiPromise = null
      reject(new Error(msg))
    }
    const timer = setTimeout(() => fail(), 15000)
    const onDone = () => {
      clearTimeout(timer)
      if (globalThis.google?.accounts?.oauth2 || globalThis.google?.accounts?.id) resolve()
      else fail()
    }
    if (existing) {
      existing.addEventListener('load', onDone, { once: true })
      existing.addEventListener('error', () => { clearTimeout(timer); fail() }, { once: true })
      return
    }
    const s = document.createElement('script')
    s.async = true
    s.defer = true
    s.onload = onDone
    s.onerror = () => { clearTimeout(timer); existing?.remove?.(); s.remove(); fail() }
    s.src = GSI_SRC
    document.head.append(s)
  })
  return gsiPromise
}

export async function configure(input) {
  const clean = String(input || '').trim()
  if (!checkId(clean)) {
    throw new Error('Enter a valid public Web OAuth client ID ending in .apps.googleusercontent.com. Do not enter any secret or API key.')
  }
  await loadGsiScript()
  clientId = clean
}

export function initGoogle() {
  const auto = getConfiguredClientId()
  if (auto && !clientId) clientId = auto
  if (!clientId) return
  loadGsiScript().catch(() => {})
}

export function renderGoogleSignInButton(slotEl, { onCredential, onError, theme = 'outline', text = 'signin_with', width } = {}) {
  if (!slotEl || !clientId || !globalThis.google?.accounts?.id) return false
  const nonce = createNonce()
  savePendingNonce(nonce)
  globalThis.google.accounts.id.initialize({
    client_id: clientId,
    nonce,
    auto_select: false,
    cancel_on_tap_outside: true,
    use_fedcm_for_prompt: false,
    callback: async resp => {
      try {
        if (!resp?.credential) throw new Error('Google sign-in was cancelled or returned no credential.')
        const expectedNonce = consumePendingNonce()
        const session = await verifyGoogleIdToken(resp.credential, {
          expectedClientId: clientId,
          expectedNonce: expectedNonce || undefined
        })
        onCredential?.(session)
      } catch (err) {
        onError?.(err)
      }
    }
  })
  slotEl.replaceChildren()
  const btnWidth = Math.max(200, Math.min(360, width || slotEl.clientWidth || 300))
  globalThis.google.accounts.id.renderButton(slotEl, {
    type: 'standard',
    theme,
    size: 'large',
    text,
    shape: 'pill',
    logo_alignment: 'left',
    width: btnWidth
  })
  return true
}

function revokeToken(token) {
  if (!token) return
  try { globalThis.google?.accounts?.oauth2?.revoke?.(token, () => {}) } catch {}
}

export function gmailStatus() {
  const active = !!gmailToken && gmailExpiresAt > Math.floor(Date.now() / 1000)
  if (!active && gmailToken) disconnectGmail()
  return {
    connected: active,
    email: active ? gmailEmail : '',
    sub: active ? gmailSub : '',
    expiresAt: active ? gmailExpiresAt : 0
  }
}

export function disconnectGmail() {
  const t = gmailToken
  gmailToken = ''
  gmailEmail = ''
  gmailSub = ''
  gmailExpiresAt = 0
  revokeToken(t)
}

export function signOutGoogle() {
  disconnectGmail()
  try { globalThis.google?.accounts?.id?.disableAutoSelect?.() } catch {}
}

async function verifyOAuthAccessToken(accessToken, expectedClientId, { fetchFn = globalThis.fetch } = {}) {
  const infoRes = await fetchFn('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(accessToken), { cache: 'no-store' })
  if (!infoRes.ok) throw new Error('Google could not verify this access token. Please try again.')
  const tokenInfo = await infoRes.json()
  const audience = tokenInfo.aud || tokenInfo.azp || ''
  if (audience !== expectedClientId) {
    throw new Error('Google access token audience mismatch. Check your OAuth Client ID.')
  }
  const exp = Number(tokenInfo.exp) || (Math.floor(Date.now() / 1000) + Math.max(60, Number(tokenInfo.expires_in) || 3600))
  const userRes = await fetchFn('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + accessToken },
    cache: 'no-store'
  })
  if (!userRes.ok) throw new Error('Google could not retrieve your verified profile. Please try again.')
  const profile = await userRes.json()
  const claims = validateIdentityClaims({
    iss: 'https://accounts.google.com',
    aud: expectedClientId,
    sub: profile.sub,
    email: profile.email,
    email_verified: profile.email_verified,
    name: profile.name,
    picture: profile.picture,
    exp
  }, { expectedClientId })
  return { ...claims, authMethod: 'oauth2_tokeninfo' }
}

// Identity-only OAuth2 popup (for account switching or when GIS button isn't used).
// Never requests Gmail scope; revokes the access token immediately after verifying identity.
export async function signInWithGooglePopup({ loginHint = '', selectAccount = false } = {}) {
  if (!clientId) throw new Error('Configure a public Google OAuth Client ID first.')
  await loadGsiScript()
  if (!globalThis.google?.accounts?.oauth2) {
    throw new Error('Google sign-in is unavailable. Check browser permissions or OAuth setup.')
  }
  const token = await new Promise((resolve, reject) => {
    const fail = err => {
      const code = err?.type || ''
      if (code === 'popup_closed' || code === 'access_denied') {
        reject(new Error('Google sign-in was cancelled or denied. You can try again or explore the synthetic demo.'))
      } else {
        reject(new Error('Google access was cancelled or unavailable. Check the authorised origin and test account.'))
      }
    }
    const opts = {
      client_id: clientId,
      scope: IDENTITY_SCOPE,
      include_granted_scopes: false,
      prompt: selectAccount ? 'select_account' : '',
      ...(loginHint ? { login_hint: loginHint } : {}),
      error_callback: fail,
      callback: r => {
        if (r?.error) return fail({ type: r.error })
        if (r?.access_token && globalThis.google.accounts.oauth2.hasGrantedAllScopes(r, ...IDENTITY_SCOPE.split(' '))) {
          resolve(r.access_token)
        } else {
          fail({ type: 'access_denied' })
        }
      }
    }
    globalThis.google.accounts.oauth2.initTokenClient(opts).requestAccessToken()
  })
  try {
    return await verifyOAuthAccessToken(token, clientId)
  } finally {
    // Identity verification only — do not retain an unnecessary OAuth token.
    revokeToken(token)
  }
}

export async function connect(mail = false, { expectedSub = '', loginHint = '' } = {}) {
  if (!globalThis.google?.accounts?.oauth2) {
    throw new Error('Google sign-in is unavailable. Check the OAuth setup or use a file.')
  }
  const scope = mail ? GMAIL_SCOPE : IDENTITY_SCOPE
  const tokenResp = await new Promise((resolve, reject) => {
    const fail = err => {
      const code = err?.type || ''
      if (code === 'popup_closed' || code === 'access_denied') {
        reject(new Error(mail ? 'Gmail read-only permission was cancelled or denied. Your account sign-in is unaffected.' : 'Google sign-in was cancelled or denied.'))
      } else {
        reject(new Error('Google access was cancelled or unavailable. Check the registered site and test account.'))
      }
    }
    globalThis.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      ...(loginHint ? { login_hint: loginHint } : {}),
      error_callback: fail,
      callback: r => {
        if (r?.error) return fail({ type: r.error })
        if (r?.access_token && globalThis.google.accounts.oauth2.hasGrantedAllScopes(r, ...scope.split(' '))) {
          resolve(r)
        } else {
          fail({ type: 'access_denied' })
        }
      }
    }).requestAccessToken()
  })

  const token = tokenResp.access_token
  if (mail) {
    // Confirm token audience and (when signed in) prevent attaching a different Google account's inbox.
    const res = await fetch('https://oauth2.googleapis.com/tokeninfo?access_token=' + encodeURIComponent(token), { cache: 'no-store' })
    if (!res.ok) { revokeToken(token); throw new Error('Google could not verify the Gmail permission token.') }
    const info = await res.json()
    const aud = info.aud || info.azp || ''
    if (aud !== clientId) { revokeToken(token); throw new Error('Gmail token audience mismatch. Check your OAuth Client ID.') }
    let verifiedEmail = info.email || ''
    let verifiedSub = info.sub || ''
    if (!verifiedEmail && loginHint) {
      const profRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store'
      })
      if (profRes.ok) {
        const prof = await profRes.json()
        verifiedEmail = prof.emailAddress || ''
      }
    }
    if (expectedSub && verifiedSub && verifiedSub !== expectedSub) {
      revokeToken(token)
      throw new Error('The Gmail account you authorized does not match your signed-in Google account. Connection rejected to prevent cross-account leakage.')
    }
    if (loginHint && verifiedEmail && verifiedEmail.toLowerCase() !== loginHint.toLowerCase()) {
      revokeToken(token)
      throw new Error('The Gmail inbox (' + verifiedEmail + ') does not match your signed-in account (' + loginHint + '). Connection rejected.')
    }
    disconnectGmail()
    gmailToken = token
    gmailSub = verifiedSub || expectedSub || ''
    gmailEmail = verifiedEmail || loginHint || ''
    gmailExpiresAt = Number(info.exp) || (Math.floor(Date.now() / 1000) + Math.max(60, Number(tokenResp.expires_in) || 3600))
  }

  return async path => {
    const activeToken = mail ? gmailToken : token
    if (!activeToken) throw new Error('Gmail is disconnected. Authorise again to search PDFs.')
    if (mail && gmailExpiresAt <= Math.floor(Date.now() / 1000)) {
      disconnectGmail()
      throw new Error('Gmail permission expired. Authorise read-only access again.')
    }
    const url = mail ? 'https://gmail.googleapis.com/gmail/v1/users/me/messages' + path : 'https://openidconnect.googleapis.com/v1/userinfo'
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + activeToken }, cache: 'no-store' })
    if (res.status === 401 && mail) {
      disconnectGmail()
      throw new Error('Gmail permission expired or was revoked. Authorise read-only access again.')
    }
    if (!res.ok) throw new Error('Google could not retrieve this item. Check permissions or reconnect.')
    return res.json()
  }
}

export async function findMail(get, months, filter, pageToken = '') {
  const q = 'newer_than:' + months + 'm has:attachment filename:pdf ' + filter
  const r = await get('?' + new URLSearchParams({ q, maxResults: '10', ...(pageToken ? { pageToken } : {}) }))
  const items = []
  for (const { id } of r.messages || []) {
    const msg = await get('/' + id + '?format=full')
    function read(part) {
      if (/\.pdf$/i.test(part.filename) && part.body?.size <= 10485760)
        items.push({
          name: part.filename,
          date: new Date(+msg.internalDate).toLocaleDateString('en-IN'),
          load: async () => {
            let data = part.body.data
            if (!data) data = (await get('/' + id + '/attachments/' + part.body.attachmentId)).data
            return Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
          }
        })
      for (const p of part.parts || []) read(p)
    }
    read(msg.payload)
  }
  return { items, next: r.nextPageToken }
}
