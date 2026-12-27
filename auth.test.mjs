import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import {
  isValidClientId,
  sanitizePictureUrl,
  verifyGoogleIdToken,
  validateIdentityClaims,
  isSessionExpired,
  saveAuthSession,
  clearAuthSession,
  setGuestMode,
  restoreAuthState,
  accountKey,
  loadAccountJson,
  saveAccountJson,
  removeAccountJson,
  clearAccountStorage,
  loadGuestProfile,
  saveGuestProfile,
  renderLoginScreen
} from './dist/auth.js'

const CLIENT_ID = '123456789012-moneylenstestclient.apps.googleusercontent.com'
const OTHER_CLIENT_ID = '999999999999-otherclient.apps.googleusercontent.com'
const subtle = webcrypto.subtle

function createMemoryStorage() {
  const map = new Map()
  return {
    get length() { return map.size },
    key(i) { return [...map.keys()][i] ?? null },
    getItem(k) { return map.has(k) ? map.get(k) : null },
    setItem(k, v) { map.set(k, String(v)) },
    removeItem(k) { map.delete(k) },
    clear() { map.clear() }
  }
}

const b64url = buf => Buffer.from(buf).toString('base64').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
const encJson = obj => b64url(Buffer.from(JSON.stringify(obj), 'utf8'))

async function generateRsaPair(kid = 'test-kid-1') {
  const pair = await subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  )
  const pubJwk = await subtle.exportKey('jwk', pair.publicKey)
  pubJwk.kid = kid
  pubJwk.alg = 'RS256'
  pubJwk.use = 'sig'
  return { privateKey: pair.privateKey, jwk: pubJwk }
}

async function signJwt(header, payload, privateKey) {
  const input = `${encJson(header)}.${encJson(payload)}`
  const sig = await subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(input, 'utf8'))
  return `${input}.${b64url(sig)}`
}

const now = Math.floor(Date.now() / 1000)
const { privateKey, jwk } = await generateRsaPair('kid-a')
const { privateKey: wrongKey } = await generateRsaPair('kid-wrong')

const basePayload = {
  iss: 'https://accounts.google.com',
  aud: CLIENT_ID,
  azp: CLIENT_ID,
  sub: '109876543210987654321',
  email: 'alice@example.com',
  email_verified: true,
  name: 'Alice Sharma',
  picture: 'https://lh3.googleusercontent.com/a/avatar-alice',
  nonce: 'nonce-abc-123',
  iat: now - 30,
  exp: now + 3600
}

// 1. Client ID & picture URL checks
assert.equal(isValidClientId(CLIENT_ID), true)
assert.equal(isValidClientId('GOCSPX-secret-not-a-client-id'), false)
assert.equal(isValidClientId(''), false)
assert.equal(sanitizePictureUrl('https://lh3.googleusercontent.com/a/ok'), 'https://lh3.googleusercontent.com/a/ok')
assert.equal(sanitizePictureUrl('javascript:alert(1)'), '')
assert.equal(sanitizePictureUrl('https://evil.example/pic.png'), '')

// 2. Valid RS256 Google ID token verifies cleanly
const validToken = await signJwt({ alg: 'RS256', typ: 'JWT', kid: 'kid-a' }, basePayload, privateKey)
const session = await verifyGoogleIdToken(validToken, {
  expectedClientId: CLIENT_ID,
  expectedNonce: 'nonce-abc-123',
  jwks: [jwk],
  subtle,
  nowSec: now
})
assert.equal(session.mode, 'authenticated')
assert.equal(session.sub, basePayload.sub)
assert.equal(session.email, basePayload.email)
assert.equal(session.emailVerified, true)
assert.equal(session.authMethod, 'gis_id_token')

// 3. Tampered / bad signature rejected
const badSigToken = await signJwt({ alg: 'RS256', typ: 'JWT', kid: 'kid-a' }, basePayload, wrongKey)
await assert.rejects(
  () => verifyGoogleIdToken(badSigToken, { expectedClientId: CLIENT_ID, expectedNonce: 'nonce-abc-123', jwks: [jwk], subtle, nowSec: now }),
  /signature verification failed/i
)

// 4. alg:none rejected
const noneToken = `${encJson({ alg: 'none', kid: 'kid-a' })}.${encJson(basePayload)}.x`
await assert.rejects(
  () => verifyGoogleIdToken(noneToken, { expectedClientId: CLIENT_ID, jwks: [jwk], subtle, nowSec: now }),
  /Unsupported/i
)

// 5. Claim validations: issuer, audience, unverified email, expiry, nonce
assert.throws(() => validateIdentityClaims({ ...basePayload, iss: 'https://evil.example' }, { expectedClientId: CLIENT_ID, nowSec: now }), /issuer/i)
assert.throws(() => validateIdentityClaims({ ...basePayload, aud: OTHER_CLIENT_ID }, { expectedClientId: CLIENT_ID, nowSec: now }), /audience/i)
assert.throws(() => validateIdentityClaims({ ...basePayload, email_verified: false }, { expectedClientId: CLIENT_ID, nowSec: now }), /not verified/i)
assert.throws(() => validateIdentityClaims({ ...basePayload, exp: now - 1 }, { expectedClientId: CLIENT_ID, nowSec: now }), /expired/i)
assert.throws(() => validateIdentityClaims({ ...basePayload, nonce: 'wrong' }, { expectedClientId: CLIENT_ID, expectedNonce: 'nonce-abc-123', nowSec: now }), /nonce/i)

// 6. Session persistence, expiry, logout & guest separation
const ss = createMemoryStorage()
assert.equal(restoreAuthState(ss, now).mode, 'gate')

saveAuthSession(session, ss)
assert.equal(isSessionExpired(session, now), false)
assert.equal(isSessionExpired(session, now + 4000), true)

const resumed = restoreAuthState(ss, now)
assert.equal(resumed.mode, 'authenticated')
assert.equal(resumed.session.email, 'alice@example.com')
assert.equal(JSON.stringify(resumed.session).includes('access_token'), false)

const expired = restoreAuthState(ss, now + 4000)
assert.equal(expired.mode, 'gate')
assert.match(expired.reason, /expired/i)

clearAuthSession(ss)
setGuestMode(ss)
const guest = restoreAuthState(ss, now)
assert.equal(guest.mode, 'guest')
assert.equal(guest.session, null)

// Reject saving unverified session
assert.throws(() => saveAuthSession({ mode: 'authenticated', sub: '1234', email: 'x@y.com', emailVerified: false }, ss), /unverified/i)

// 7. Cross-account localStorage isolation (sub A vs sub B vs guest)
const ls = createMemoryStorage()
assert.notEqual(accountKey('sub-alice', 'profile'), accountKey('sub-bob', 'profile'))
saveAccountJson('sub-alice', 'profile', { name: 'Alice', goals: [{ name: 'Alice Goal' }] }, ls)
saveAccountJson('sub-bob', 'profile', { name: 'Bob', goals: [{ name: 'Bob Goal' }] }, ls)
saveGuestProfile({ name: 'Guest User', goals: [] }, ls)

assert.equal(loadAccountJson('sub-alice', 'profile', ls).name, 'Alice')
assert.equal(loadAccountJson('sub-bob', 'profile', ls).name, 'Bob')
assert.equal(loadGuestProfile(ls).name, 'Guest User')

removeAccountJson('sub-alice', 'profile', ls)
assert.equal(loadAccountJson('sub-alice', 'profile', ls), null)
assert.equal(loadAccountJson('sub-bob', 'profile', ls).name, 'Bob')
assert.equal(loadGuestProfile(ls).name, 'Guest User')

saveAccountJson('sub-bob', 'budget-prefs', { budgetSort: 'spent', budgetOrder: 'reverse' }, ls)
assert.equal(clearAccountStorage('sub-bob', ls), 2)
assert.equal(loadAccountJson('sub-bob', 'profile', ls), null)
assert.equal(loadGuestProfile(ls).name, 'Guest User')

// 8. Login screen renders cleanly & escapes untrusted strings
const htmlNoId = renderLoginScreen({ origin: 'http://localhost:8000', error: '<script>alert(1)</script>' })
assert.match(htmlNoId, /Sign in with Google/)
assert.match(htmlNoId, /Explore synthetic demo \(not signed in\)/)
assert.match(htmlNoId, /Configure Google OAuth Client ID/)
assert.doesNotMatch(htmlNoId, /<script>alert\(1\)<\/script>/)

const htmlWithId = renderLoginScreen({ clientId: CLIENT_ID, origin: 'http://localhost:8000' })
assert.match(htmlWithId, /gisButtonSlot/)
assert.match(htmlWithId, /googlePopupBtn/)
assert.match(htmlWithId, /openid email profile/)
assert.match(htmlWithId, /Gmail read-only PDF import is requested separately/)

console.log('PASS auth: RS256 verification, claim checks, expiry, guest separation, sub isolation, XSS escaping')
