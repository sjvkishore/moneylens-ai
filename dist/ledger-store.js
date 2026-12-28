// Centralized single-source-of-truth ledger for imported bank/card statements & transactions.
// Keeps every transaction traceable to its original bank, account, statement ID, and import batch.
// Pure, deterministic, zero external dependencies, in-memory scoped to the active tab/account.
import { escHtml } from './auth.js'
import { rowFingerprint } from './insights.js'
import { computeImportHealth } from './statements.js'

const KIND_IS_SPEND = t => t.kind === 'spend' && t.direction === 'debit'
const KIND_IS_REFUND = t => t.kind === 'refund' && t.direction === 'credit'
const round2 = n => Math.round((Number(n) || 0) * 100) / 100

// Fast deterministic FNV-1a 32-bit content hash for statement-level duplicate detection.
export function hashText(text) {
  let h = 0x811c9dc5
  const s = String(text || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return 'h' + (h >>> 0).toString(16).padStart(8, '0')
}

export function createLedgerState() {
  return {
    nextStmtSeq: 1,
    nextTxSeq: 1,
    nextBatchSeq: 1,
    latestBatchId: '',
    statements: [],
    transactions: [],
    activity: []
  }
}

export function getActiveAccounts(state) {
  const map = new Map()
  for (const t of state.transactions) {
    if (!map.has(t.accountId)) {
      map.set(t.accountId, {
        id: t.accountId,
        name: t.account,
        type: t.type,
        bank: t.bank || t.account,
        last4: '—'
      })
    }
  }
  return [...map.values()]
}

function logActivity(state, entry) {
  state.activity.unshift({
    at: entry.at || new Date().toISOString(),
    ...entry
  })
  if (state.activity.length > 30) state.activity.length = 30
}

function statementSignature(rows) {
  const fps = (rows || []).map(rowFingerprint).sort()
  return hashText(fps.join('\n'))
}

function dateBounds(rows) {
  const dates = (rows || []).map(r => r.date).filter(Boolean).sort()
  return {
    periodStart: dates[0] || '',
    periodEnd: dates.at(-1) || ''
  }
}

/**
 * Atomically commit one statement import (or log a failed/duplicate attempt).
 * Never mutates previously imported rows. Uses stable unique IDs (never array indices).
 */
export function commitStatementImport(state, {
  fileName = 'statement',
  source = 'CSV',
  bank = '',
  account = '',
  accountType = 'savings',
  rows = [],
  unmatchedCount = 0,
  errors = [],
  warnings = [],
  statementCheck = null,
  balanceCheck = null,
  nowIso = new Date().toISOString()
} = {}) {
  const stmtId = 'stmt-' + String(state.nextStmtSeq++).padStart(4, '0')
  const normAcct = String(account || bank || 'Main account').trim() || 'Main account'
  const normBank = String(bank || normAcct).trim() || normAcct
  const normType = /credit.card|card/i.test(accountType) ? 'credit_card' : 'savings'
  const defaultAccountId = normType + '-' + normAcct
  const totalRows = (rows?.length || 0) + (unmatchedCount || 0)

  // Normalized rows with explicit account identity
  const normalized = (rows || []).map(r => {
    const rAcct = String(r.account || normAcct).trim() || normAcct
    const rType = /credit.card|card/i.test(r.type || normType) ? 'credit_card' : 'savings'
    const rAccountId = r.accountId || (rType + '-' + rAcct)
    const rBank = String(r.bank || bank || rAcct).trim() || rAcct
    return {
      ...r,
      bank: rBank,
      account: rAcct,
      type: rType,
      accountId: rAccountId
    }
  })

  const contentHash = normalized.length ? statementSignature(normalized) : hashText(`${fileName}|${errors.join('|')}|${nowIso}`)
  const { periodStart, periodEnd } = dateBounds(normalized)

  // Hard failure (0 rows available)
  if (!normalized.length) {
    const record = {
      id: stmtId,
      fileName,
      source,
      bank: normBank,
      account: normAcct,
      accountId: defaultAccountId,
      accountType: normType,
      periodStart: '',
      periodEnd: '',
      importedAt: nowIso,
      status: 'Failed',
      totalRows,
      importedCount: 0,
      duplicateCount: 0,
      unmatchedCount: unmatchedCount || 0,
      errors: errors.length ? [...errors] : ['No valid transactions found in this file.'],
      warnings: [...warnings],
      health: computeImportHealth({ failed: true }),
      contentHash,
      batchId: '',
      active: false
    }
    state.statements.unshift(record)
    logActivity(state, { at: nowIso, type: 'import_failed', statementId: stmtId, fileName, bank: normBank, count: 0, status: 'Failed' })
    return { statement: record, added: [], duplicateRows: [], status: 'Failed', accounts: getActiveAccounts(state) }
  }

  // Exact duplicate statement guard (same account + identical normalized content hash among active imports)
  const existingExact = state.statements.find(
    s => s.active && s.contentHash === contentHash && s.accountId === defaultAccountId
  )
  if (existingExact && !normalized.some(r=>r.allowDuplicate===true)) {
    const record = {
      id: stmtId,
      fileName,
      source,
      bank: normBank,
      account: normAcct,
      accountId: defaultAccountId,
      accountType: normType,
      periodStart,
      periodEnd,
      importedAt: nowIso,
      status: 'Duplicate',
      totalRows,
      importedCount: 0,
      duplicateCount: normalized.length,
      unmatchedCount: unmatchedCount || 0,
      errors: [],
      warnings: [`Matches previously imported statement ${existingExact.fileName} (${existingExact.id}). No rows were added.`],
      health: { level: 'Needs Review', code: 'review', reason: `Duplicate of ${existingExact.fileName} (${existingExact.id}). No rows were added.` },
      contentHash,
      batchId: '',
      active: false
    }
    state.statements.unshift(record)
    logActivity(state, { at: nowIso, type: 'import_duplicate', statementId: stmtId, fileName, bank: normBank, count: 0, duplicateCount: normalized.length, status: 'Duplicate' })
    return { statement: record, added: [], duplicateRows: normalized, status: 'Duplicate', accounts: getActiveAccounts(state) }
  }

  // Row-level multiset dedupe against existing active transactions ONLY
  // (preserves legitimate same-statement duplicate alerts like sample.csv D4!)
  const existingCounts = new Map()
  for (const t of state.transactions) {
    const fp = t.fingerprint || rowFingerprint(t)
    existingCounts.set(fp, (existingCounts.get(fp) || 0) + 1)
  }
  const consumed = new Map()
  const uniqueIncoming = []
  const duplicateRows = []
  for (const r of normalized) {
    const fp = rowFingerprint(r)
    const used = consumed.get(fp) || 0
    const avail = existingCounts.get(fp) || 0
    if (avail > used) {
      consumed.set(fp, used + 1)
      if(r.allowDuplicate===true)uniqueIncoming.push({row:r,fp});else duplicateRows.push(r)
    } else {
      uniqueIncoming.push({ row: r, fp })
    }
  }

  if (!uniqueIncoming.length) {
    const record = {
      id: stmtId,
      fileName,
      source,
      bank: normBank,
      account: normAcct,
      accountId: defaultAccountId,
      accountType: normType,
      periodStart,
      periodEnd,
      importedAt: nowIso,
      status: 'Duplicate',
      totalRows,
      importedCount: 0,
      duplicateCount: duplicateRows.length,
      unmatchedCount: unmatchedCount || 0,
      errors: [],
      warnings: ['All transactions in this file already exist in your ledger. No duplicate rows were added.'],
      health: { level: 'Needs Review', code: 'review', reason: 'All transactions already existed in your ledger. No duplicates were added.' },
      contentHash,
      batchId: '',
      active: false
    }
    state.statements.unshift(record)
    logActivity(state, { at: nowIso, type: 'import_duplicate', statementId: stmtId, fileName, bank: normBank, count: 0, duplicateCount: duplicateRows.length, status: 'Duplicate' })
    return { statement: record, added: [], duplicateRows, status: 'Duplicate', accounts: getActiveAccounts(state) }
  }

  const batchId = 'batch-' + String(state.nextBatchSeq++).padStart(4, '0')
  const added = uniqueIncoming.map(({ row, fp }) => {
    const id = 'tx-' + String(state.nextTxSeq++).padStart(6, '0')
    return {
      ...row,
      id,
      statementId: stmtId,
      importBatchId: batchId,
      fingerprint: fp,
      source: row.source || source,
      importedAt: nowIso
    }
  })

  state.transactions.push(...added)
  state.latestBatchId = batchId

  const hasPartial = unmatchedCount > 0 || errors.length > 0 || duplicateRows.length > 0
  const status = hasPartial ? 'Partially Imported' : 'Successful'
  const allWarnings = [...warnings]
  if(added.some(r=>r.allowDuplicate===true))allWarnings.push('Some previously flagged rows were explicitly included by the user; review reconciliation.')
  if (duplicateRows.length > 0) allWarnings.push(`${duplicateRows.length} overlapping transaction${duplicateRows.length === 1 ? '' : 's'} skipped as already imported.`)
  if (unmatchedCount > 0) allWarnings.push(`${unmatchedCount} unrecognised line${unmatchedCount === 1 ? '' : 's'} were skipped during parsing.`)

  const record = {
    id: stmtId,
    fileName,
    source,
    bank: normBank,
    account: normAcct,
    accountId: defaultAccountId,
    accountType: normType,
    periodStart,
    periodEnd,
    importedAt: nowIso,
    status,
    totalRows,
    importedCount: added.length,
    duplicateCount: duplicateRows.length,
    unmatchedCount: unmatchedCount || 0,
    errors: [...errors],
    warnings: allWarnings,
    health: computeImportHealth({ statementCheck, balanceCheck, unmatchedCount, duplicateCount: duplicateRows.length, importedCount: added.length }),
    statementCheck,
    balanceCheck,
    contentHash,
    batchId,
    active: true
  }
  state.statements.unshift(record)
  logActivity(state, {
    at: nowIso,
    type: 'import_added',
    statementId: stmtId,
    fileName,
    bank: normBank,
    count: added.length,
    duplicateCount: duplicateRows.length,
    status
  })
  return { statement: record, added, duplicateRows, status, accounts: getActiveAccounts(state) }
}

/**
 * Remove one imported statement (and only its transactions) without touching other statements.
 * Returns removed transaction IDs so the caller can prune overrides/assignments cleanly.
 */
export function deleteStatement(state, statementId, nowIso = new Date().toISOString()) {
  const idx = state.statements.findIndex(s => s.id === statementId)
  if (idx < 0) return { removed: false, removedIds: [], removedCount: 0, statement: null, accounts: getActiveAccounts(state) }
  const stmt = state.statements[idx]
  const removedIds = []
  const kept = []
  for (const t of state.transactions) {
    if (t.statementId === statementId) removedIds.push(t.id)
    else kept.push(t)
  }
  state.transactions = kept
  state.statements.splice(idx, 1)
  if (stmt.batchId && stmt.batchId === state.latestBatchId) {
    const nextLatest = state.statements.find(s => s.active && s.batchId)
    state.latestBatchId = nextLatest?.batchId || ''
  }
  logActivity(state, {
    at: nowIso,
    type: 'statement_deleted',
    statementId,
    fileName: stmt.fileName,
    bank: stmt.bank,
    count: removedIds.length,
    status: 'Removed'
  })
  return { removed: true, removedIds, removedCount: removedIds.length, statement: stmt, accounts: getActiveAccounts(state) }
}

export function summarizeImports(state) {
  const activeStmts = state.statements.filter(s => s.active)
  const banks = new Set(state.transactions.map(t => t.bank || t.account))
  const latest = activeStmts[0] || state.statements[0] || null
  const latestBatchCount = state.latestBatchId
    ? state.transactions.filter(t => t.importBatchId === state.latestBatchId).length
    : 0
  const statusCounts = { Successful: 0, 'Partially Imported': 0, Failed: 0, Duplicate: 0 }
  for (const s of state.statements) {
    if (Object.hasOwn(statusCounts, s.status)) statusCounts[s.status]++
  }
  return {
    bankCount: banks.size,
    statementCount: state.statements.length,
    activeStatementCount: activeStmts.length,
    transactionCount: state.transactions.length,
    latestImportAt: latest?.importedAt || '',
    latestBatchCount,
    statusCounts,
    recentStatements: state.statements.slice(0, 6),
    recentActivity: state.activity.slice(0, 6)
  }
}

const formatShortDate = iso => {
  if (!iso) return '—'
  const d = new Date(iso)
  return isFinite(+d) ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : iso
}

const statusClass = s => s === 'Successful' ? 'stOk'
  : s === 'Partially Imported' ? 'stWarn'
  : s === 'Duplicate' ? 'stDup' : 'stBad'

const healthClass = code => code === 'verified' ? 'stOk' : code === 'failed' ? 'stBad' : 'stWarn'
const healthBadge = st => st?.health ? `<span class="stmtStatus ${healthClass(st.health.code)}" title="${escHtml(st.health.reason)}">${escHtml(st.health.level)}</span>` : ''

export function renderImportActivityCard(state) {
  const s = summarizeImports(state)
  if (!s.statementCount) return ''
  return `<article class="importActivityCard" aria-label="Imported statements and recent activity">
    <div class="bar">
      <div><h2>Imported data &amp; activity</h2><small>Single source of truth across Home, Spending, Budgets &amp; Goals</small></div>
      <div class="actions"><button type="button" data-pane="import">+ Import</button><button type="button" data-view="Profile">Manage</button></div>
    </div>
    <div class="impStats">
      <div><small>Connected banks</small><strong>${s.bankCount}</strong></div>
      <div><small>Statements logged</small><strong>${s.activeStatementCount}<small>/${s.statementCount}</small></strong></div>
      <div><small>Transactions tracked</small><strong>${s.transactionCount}</strong></div>
      <div><small>Latest import</small><strong>${escHtml(formatShortDate(s.latestImportAt))}</strong></div>
    </div>
    ${s.latestBatchCount ? `<small class="newBatchNote">${s.latestBatchCount} newly imported transaction${s.latestBatchCount === 1 ? '' : 's'} tagged <b>NEW</b> in Transactions.</small>` : ''}
    <div class="stmtMiniList">${s.recentStatements.slice(0, 4).map(st => `<div class="stmtMiniRow">
      <div><b>${escHtml(st.fileName)}</b><small>${escHtml(st.bank)} · ${escHtml(st.account)}${st.periodStart ? ` · ${escHtml(st.periodStart)} to ${escHtml(st.periodEnd)}` : ''}</small></div>
      <div class="stmtMiniRight">${healthBadge(st)} <span class="stmtStatus ${statusClass(st.status)}">${escHtml(st.status)}</span><small>+${st.importedCount} added${st.duplicateCount ? ` · ${st.duplicateCount} dup` : ''}</small></div>
    </div>`).join('')}</div>
  </article>`
}

export function renderStatementHistoryCard(state) {
  if (!state.statements.length) return ''
  return `<article class="stmtHistoryCard" aria-label="Statement import history">
    <div class="bar"><div><h2>Statement import history</h2><small>${state.statements.length} record${state.statements.length === 1 ? '' : 's'} · Traceable per bank &amp; account</small></div><button type="button" data-pane="import">+ Add statement</button></div>
    <div class="stmtList">${state.statements.map(st => `<div class="stmtItem">
      <div class="bar">
        <div><b>${escHtml(st.fileName)}</b> ${healthBadge(st)} <span class="stmtStatus ${statusClass(st.status)}">${escHtml(st.status)}</span>
        <small>${escHtml(st.bank)} · ${escHtml(st.account)} (${st.accountType === 'credit_card' ? 'Credit card' : 'Savings'}) · ${escHtml(st.source)} · ID ${escHtml(st.id)}</small></div>
        <button type="button" class="stmtDelBtn" data-del-stmt="${escHtml(st.id)}">${st.active ? 'Delete statement' : 'Dismiss log'}</button>
      </div>
      <div class="stmtCounts">
        <span><b>${st.importedCount}</b> imported</span>
        <span><b>${st.duplicateCount}</b> duplicate skipped</span>
        <span><b>${st.unmatchedCount}</b> unmatched</span>
        <span>Period: <b>${st.periodStart ? `${escHtml(st.periodStart)} – ${escHtml(st.periodEnd)}` : '—'}</b></span>
        <span>Uploaded: <b>${escHtml(formatShortDate(st.importedAt))}</b></span>
      </div>
      ${st.health?.reason ? `<small class="${st.health.code === 'failed' ? 'stmtErr' : st.health.code === 'verified' ? 'balOk' : 'stmtWarn'}"><b>${escHtml(st.health.level)}:</b> ${escHtml(st.health.reason)}</small>` : ''}
      ${st.warnings.length ? `<small class="stmtWarn">${st.warnings.map(escHtml).join(' · ')}</small>` : ''}
      ${st.errors.length ? `<small class="stmtErr">${st.errors.map(escHtml).join(' · ')}</small>` : ''}
    </div>`).join('')}</div>
  </article>`
}

function periodKey(dateStr, mode) {
  const m = String(dateStr || '').slice(0, 7)
  if (!/^\d{4}-\d{2}$/.test(m)) return ''
  if (mode === 'yearly') return m.slice(0, 4)
  if (mode === 'quarterly') {
    const q = Math.floor((Number(m.slice(5, 7)) - 1) / 3) + 1
    return `${m.slice(0, 4)} Q${q}`
  }
  return m
}

/**
 * Multi-bank, multi-month / quarterly / yearly spending analytics.
 * Strictly separates income, net spending (debits - refunds), refunds, transfers, and card repayments.
 */
export function computePeriodAnalytics(allRows, accounts = [], { mode = 'monthly', startDate = '', endDate = '', accountFilter = '' } = {}) {
  const acctMap = new Map((accounts || []).map(a => [a.id, a]))
  const filtered = (allRows || []).filter(t => {
    if (accountFilter && t.accountId !== accountFilter) return false
    if (startDate && t.date < startDate) return false
    if (endDate && t.date > endDate) return false
    return true
  })

  const totals = { income: 0, spending: 0, refunds: 0, transfers: 0, repayments: 0, duplicates: 0, count: filtered.length }
  const byPeriod = new Map()
  const byBank = new Map()
  const byCategory = new Map()

  for (const t of filtered) {
    const amt = Number(t.amount) || 0
    const pk = periodKey(t.date, mode)
    const bankName = t.bank || acctMap.get(t.accountId)?.bank || acctMap.get(t.accountId)?.name || t.accountId || 'Other'
    const catName = t.budgetCategory || t.category || 'Uncategorised'

    if (pk && !byPeriod.has(pk)) byPeriod.set(pk, { period: pk, income: 0, spending: 0, refunds: 0, transfers: 0, repayments: 0, count: 0 })
    const p = pk ? byPeriod.get(pk) : null
    if (p) p.count++

    if (t.kind === 'income') {
      totals.income += amt; if (p) p.income += amt
    } else if (KIND_IS_SPEND(t)) {
      totals.spending += amt; if (p) p.spending += amt
      byBank.set(bankName, (byBank.get(bankName) || 0) + amt)
      byCategory.set(catName, (byCategory.get(catName) || 0) + amt)
    } else if (KIND_IS_REFUND(t)) {
      totals.refunds += amt; totals.spending -= amt
      if (p) { p.refunds += amt; p.spending -= amt }
      byBank.set(bankName, (byBank.get(bankName) || 0) - amt)
      byCategory.set(catName, (byCategory.get(catName) || 0) - amt)
    } else if (t.kind === 'internal_transfer') {
      if(t.direction==='debit'){totals.transfers += amt; if (p) p.transfers += amt}
    } else if (t.kind === 'card_repayment') {
      if(t.direction==='debit'){totals.repayments += amt; if (p) p.repayments += amt}
    } else if (t.kind === 'duplicate') {
      totals.duplicates += amt
    }
  }

  for (const k of ['income', 'spending', 'refunds', 'transfers', 'repayments', 'duplicates']) totals[k] = round2(totals[k])
  const periods = [...byPeriod.values()]
    .map(p => ({ ...p, income: round2(p.income), spending: round2(p.spending), refunds: round2(p.refunds), transfers: round2(p.transfers), repayments: round2(p.repayments) }))
    .sort((a, b) => a.period.localeCompare(b.period))
  const banks = [...byBank.entries()].map(([name, amount]) => ({ name, amount: round2(amount) })).sort((a, b) => b.amount - a.amount)
  const categories = [...byCategory.entries()].map(([name, amount]) => ({ name, amount: round2(amount) })).sort((a, b) => b.amount - a.amount)

  return { totals, periods, banks, categories, filtered }
}

export function renderPeriodAnalyticsCard(allRows, accounts = [], opts = {}, rupees) {
  const { mode = 'monthly', startDate = '', endDate = '', accountFilter = '' } = opts
  const data = computePeriodAnalytics(allRows, accounts, opts)
  const peak = Math.max(1, ...data.periods.map(p => Math.max(0, p.spending)))
  const acctOpts = `<option value="">All banks &amp; accounts</option>` + (accounts || []).map(a => `<option value="${escHtml(a.id)}" ${a.id === accountFilter ? 'selected' : ''}>${escHtml(a.bank || a.name)} · ${escHtml(a.name)}</option>`).join('')
  return `<article class="periodAnalyticsCard" aria-label="Multi-period and multi-bank analytics">
    <div class="bar"><div><h2>Multi-bank &amp; period analytics</h2><small>${data.totals.count} records · Income, expenses, refunds, transfers &amp; card payments separated</small></div></div>
    <div class="paControls">
      <select id="paMode" aria-label="Comparison period"><option value="monthly" ${mode === 'monthly' ? 'selected' : ''}>Monthly</option><option value="quarterly" ${mode === 'quarterly' ? 'selected' : ''}>Quarterly</option><option value="yearly" ${mode === 'yearly' ? 'selected' : ''}>Yearly</option></select>
      <select id="paAccount" aria-label="Filter analytics by bank account">${acctOpts}</select>
      <label>From <input type="date" id="paStart" value="${escHtml(startDate)}" aria-label="Start date"></label>
      <label>To <input type="date" id="paEnd" value="${escHtml(endDate)}" aria-label="End date"></label>
      ${(startDate || endDate || accountFilter) ? '<button type="button" id="paClear">Reset</button>' : ''}
    </div>
    <div class="paTotals">
      <div><small>Net spending</small><strong>${rupees(data.totals.spending)}</strong></div>
      <div><small>Income</small><strong class="green">${rupees(data.totals.income)}</strong></div>
      <div><small>Refunds</small><strong>${rupees(data.totals.refunds)}</strong></div>
      <div><small>Card repayments · outgoing (excl.)</small><strong>${rupees(data.totals.repayments)}</strong></div>
      <div><small>Own transfers · outgoing (excl.)</small><strong>${rupees(data.totals.transfers)}</strong></div>
    </div>
    <div class="paPeriods">${data.periods.map(p => `<div class="paRow"><b>${escHtml(p.period)}</b><span class="paBar"><i style="width:${Math.max(0, Math.min(100, (p.spending / peak) * 100))}%"></i></span><b>${rupees(p.spending)}</b><small>In ${rupees(p.income)} · Ref ${rupees(p.refunds)}</small></div>`).join('') || '<small>No transactions in the selected range.</small>'}</div>
    <div class="paSplit">
      <div><h3>By bank / account</h3>${data.banks.map(b => `<div class="hline"><span>${escHtml(b.name)}</span><b>${rupees(b.amount)}</b></div>`).join('') || '<small>None</small>'}</div>
      <div><h3>By category</h3>${data.categories.slice(0, 8).map(c => `<div class="hline"><span>${escHtml(c.name)}</span><b>${rupees(c.amount)}</b></div>`).join('') || '<small>None</small>'}</div>
    </div>
  </article>`
}
