// Local deterministic personal-finance utilities inspired by Actual Budget, YNAB, Monarch & Copilot.
// Zero external dependencies, zero network calls, strict per-account storage isolation.
import { loadAccountJson, saveAccountJson, removeAccountJson, escHtml } from './auth.js'

const GUEST_RULES_KEY = 'ml-guest-merchant-rules-1'
const RULE_SUFFIX = 'merchant-rules'

export function normalizeMerchant(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(upi|neft|imps|pos|ach|nach|tfr|wdl|dep|dr|cr|ref|pvt|ltd|india|blr|bangalore|mumbai|delhi|hyderabad|chennai)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 60)
}

export function rowFingerprint(t) {
  const date = String(t?.date || '').trim()
  const merch = String(t?.merchant || '').toLowerCase().replace(/\s+/g, ' ').trim()
  const amt = Math.round((Number(t?.amount) || 0) * 100)
  const dir = String(t?.direction || '').toLowerCase().trim()
  const ref = String(t?.reference || '').trim().toLowerCase()
  return `${date}|${merch}|${amt}|${dir}|${ref}`
}

// Re-import duplicate guard across separate batches (does NOT touch same-batch duplicates like D4).
export function markAlreadyImported(incoming, existing) {
  const counts = new Map()
  for (const t of existing || []) {
    const k = rowFingerprint(t)
    counts.set(k, (counts.get(k) || 0) + 1)
  }
  const seen = new Map()
  let duplicateCount = 0
  const marked = (incoming || []).map(t => {
    const k = rowFingerprint(t)
    const used = seen.get(k) || 0
    const avail = counts.get(k) || 0
    const alreadyImported = avail > used
    if (alreadyImported) {
      seen.set(k, used + 1)
      duplicateCount++
    }
    return { ...t, alreadyImported }
  })
  return { rows: marked, duplicateCount }
}

// Recurring bills & subscriptions detector across 2+ distinct calendar months.
export function detectRecurring(all) {
  const groups = new Map()
  for (const t of all || []) {
    if (t.kind !== 'spend' || t.direction !== 'debit' || !t.date) continue
    const key = normalizeMerchant(t.merchant) || String(t.merchant || '').toLowerCase().trim()
    if (!key || key.length < 3) continue
    if (!groups.has(key)) groups.set(key, { key, merchant: t.merchant, category: t.category || 'Uncategorised', items: [] })
    groups.get(key).items.push(t)
  }
  const found = []
  for (const g of groups.values()) {
    const months = [...new Set(g.items.map(t => t.date.slice(0, 7)))].sort()
    if (months.length < 2) continue
    const amounts = g.items.map(t => Number(t.amount) || 0).filter(n => n > 0)
    if (!amounts.length) continue
    const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length
    const maxDev = Math.max(...amounts.map(n => Math.abs(n - avg) / (avg || 1)))
    // Flag stable recurring payments (<= 15% amount variance across months, e.g., rent, EMI, broadband, OTT).
    if (maxDev > 0.15) continue
    const idxs = months.map(m => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)))
    const gaps = idxs.slice(1).map((v, i) => v - idxs[i])
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length
    const cadence = avgGap <= 1.25 ? 'Monthly' : avgGap <= 2.3 ? 'Bi-monthly' : 'Periodic'
    const sorted = [...g.items].sort((a, b) => a.date.localeCompare(b.date))
    found.push({
      key: g.key,
      merchant: sorted.at(-1).merchant,
      category: sorted.at(-1).category || g.category,
      avgAmount: Math.round(avg * 100) / 100,
      monthlyEstimate: Math.round((cadence === 'Monthly' ? avg : avg / Math.max(1, avgGap)) * 100) / 100,
      monthsCount: months.length,
      occurrences: g.items.length,
      cadence,
      lastDate: sorted.at(-1).date,
      lastMonth: months.at(-1)
    })
  }
  found.sort((a, b) => b.monthlyEstimate - a.monthlyEstimate || b.monthsCount - a.monthsCount)
  const totalMonthly = Math.round(found.reduce((s, r) => s + r.monthlyEstimate, 0) * 100) / 100
  return { items: found, totalMonthly }
}

export function renderRecurringCard(all, rupees) {
  const { items, totalMonthly } = detectRecurring(all)
  if (!items.length) return ''
  const shown = items.slice(0, 8)
  return `<article class="recurringCard">
    <div class="bar"><div><h2>Recurring bills &amp; subscriptions</h2><small>${items.length} detected across 2+ months · deterministic local rule</small></div><b class="recTotal">${rupees(totalMonthly)}<small>/mo est.</small></b></div>
    <div class="recList">${shown.map(r => `<div class="recRow"><div><b>${escHtml(r.merchant)}</b><small>${escHtml(r.cadence)} · ${r.monthsCount} months · ${escHtml(r.category)} · Last ${escHtml(r.lastDate)}</small></div><b>${rupees(r.avgAmount)}</b></div>`).join('')}</div>
    ${items.length > 8 ? `<small>Showing top 8 of ${items.length} recurring items.</small>` : ''}
    <small>Detected locally from repeated debits with similar amounts (±15%). Verify against your active mandates or autopay list.</small>
  </article>`
}

// Per-account merchant category rule memory (isolated by Google `sub` vs guest mode).
let rules = {}
let ruleMode = 'gate'
let ruleSub = ''

export function resetMerchantRules() {
  rules = {}
  ruleMode = 'gate'
  ruleSub = ''
}

export function loadMerchantRules(mode, sub = '', store = null) {
  ruleMode = mode
  ruleSub = mode === 'authenticated' ? String(sub || '') : ''
  rules = {}
  try {
    if (mode === 'authenticated' && ruleSub) {
      const saved = loadAccountJson(ruleSub, RULE_SUFFIX, store)
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) rules = { ...saved }
    } else if (mode === 'guest') {
      const ls = store || globalThis.localStorage
      const raw = ls?.getItem(GUEST_RULES_KEY)
      const saved = raw ? JSON.parse(raw) : null
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) rules = { ...saved }
    }
  } catch { rules = {} }
  return { ...rules }
}

function persistRules(store = null) {
  try {
    if (ruleMode === 'authenticated' && ruleSub) {
      if (Object.keys(rules).length) saveAccountJson(ruleSub, RULE_SUFFIX, rules, store)
      else removeAccountJson(ruleSub, RULE_SUFFIX, store)
    } else if (ruleMode === 'guest') {
      const ls = store || globalThis.localStorage
      if (Object.keys(rules).length) ls?.setItem(GUEST_RULES_KEY, JSON.stringify(rules))
      else ls?.removeItem(GUEST_RULES_KEY)
    }
  } catch {}
}

export function saveMerchantRule(merchant, category, store = null) {
  const key = normalizeMerchant(merchant)
  const cat = String(category || '').trim()
  if (!key || !cat) return false
  rules[key] = cat
  persistRules(store)
  return true
}

export function lookupMerchantRule(merchant) {
  const key = normalizeMerchant(merchant)
  return key && Object.hasOwn(rules, key) ? rules[key] : ''
}

export function listMerchantRules() {
  return Object.entries(rules).map(([merchant, category]) => ({ merchant, category }))
}

export function deleteMerchantRule(key, store = null) {
  if (!Object.hasOwn(rules, key)) return false
  delete rules[key]
  persistRules(store)
  return true
}

// Formula-injection safe RFC 4180 CSV export of reconciled transactions.
export function csvSafeCell(value) {
  let s = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\r\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
}

export function buildReconciledCsv(rows, accounts = [], kindLabel = {}) {
  const acctMap = new Map((accounts || []).map(a => [a.id, a.name || a.id]))
  const header = ['Date', 'Time', 'Merchant', 'Direction', 'Amount (INR)', 'Kind', 'Category', 'Owner', 'Paid By', 'For', 'Account', 'Reference', 'Source']
  const lines = [header.map(csvSafeCell).join(',')]
  for (const t of rows || []) {
    lines.push([
      t.date,
      t.time || '00:00',
      t.merchant,
      t.direction,
      Number(t.amount || 0).toFixed(2),
      kindLabel[t.kind] || t.kind || '',
      t.budgetCategory || t.category || '',
      t.owner || '',
      t.who || '',
      t.forWhom || '',
      acctMap.get(t.accountId) || t.account || t.accountId || '',
      t.reference || '',
      t.source || ''
    ].map(csvSafeCell).join(','))
  }
  return lines.join('\n')
}
