import assert from 'node:assert/strict'
import {
  createLedgerState,
  commitStatementImport,
  deleteStatement,
  summarizeImports,
  computePeriodAnalytics,
  renderImportActivityCard,
  renderStatementHistoryCard
} from './dist/ledger-store.js'
import { reconcile, summarize } from './dist/reconcile.js'

const makeRow = (date, merchant, amount, direction, account, type, reference = '', category = 'Groceries') => ({
  date, time: '10:00', merchant, amount, direction, account, bank: account, type, category, reference, source: 'CSV'
})

// Scenario 1: One user imports statements from 3 different banks
const state = createLedgerState()
const r1 = commitStatementImport(state, {
  fileName: 'HDFC_Jan.csv', bank: 'HDFC Bank', account: 'HDFC Savings', accountType: 'savings',
  rows: [
    makeRow('2026-07-01', 'Salary', 100000, 'credit', 'HDFC Savings', 'savings', 'H1', 'Salary'),
    makeRow('2026-07-05', 'BigBasket', 4000, 'debit', 'HDFC Savings', 'savings', 'H2', 'Groceries')
  ]
})
const r2 = commitStatementImport(state, {
  fileName: 'ICICI_Jan.csv', bank: 'ICICI Bank', account: 'ICICI Savings', accountType: 'savings',
  rows: [makeRow('2026-07-08', 'Swiggy', 1200, 'debit', 'ICICI Savings', 'savings', 'I1', 'Food & dining')]
})
const r3 = commitStatementImport(state, {
  fileName: 'SBI_Card_Jan.csv', bank: 'SBI Card', account: 'SBI Card', accountType: 'credit_card',
  rows: [makeRow('2026-07-10', 'Amazon', 3500, 'debit', 'SBI Card', 'credit_card', 'S1', 'Shopping')]
})
assert.equal(r1.status, 'Successful')
assert.equal(r2.status, 'Successful')
assert.equal(r3.status, 'Successful')
assert.equal(summarizeImports(state).bankCount, 3)
assert.equal(summarizeImports(state).transactionCount, 4)
assert.equal(state.transactions.every(t => !!t.statementId && t.id.startsWith('tx-')), true)

// Scenario 2: Import 6 months of history (Jul–Dec 2026)
for (const m of ['08', '09', '10', '11', '12']) {
  const res = commitStatementImport(state, {
    fileName: `HDFC_2026_${m}.csv`, bank: 'HDFC Bank', account: 'HDFC Savings', accountType: 'savings',
    rows: [
      makeRow(`2026-${m}-01`, 'Salary', 100000, 'credit', 'HDFC Savings', 'savings', `HS${m}`, 'Salary'),
      makeRow(`2026-${m}-12`, 'Rent', 20000, 'debit', 'HDFC Savings', 'savings', `HR${m}`, 'Housing')
    ]
  })
  assert.equal(res.status, 'Successful')
}
const analytics6m = computePeriodAnalytics(
  reconcile(state.transactions, [...new Map(state.transactions.map(t => [t.accountId, { id: t.accountId, name: t.account, type: t.type, bank: t.bank, last4: '—' }])).values()]),
  [],
  { mode: 'quarterly' }
)
assert.equal(analytics6m.periods.length, 2) // 2026 Q3 and 2026 Q4
assert.equal(analytics6m.totals.income, 600000)

// Scenario 3: Overlapping statement periods do NOT double-count
const overlap = commitStatementImport(state, {
  fileName: 'HDFC_Overlap_Nov_Dec.csv', bank: 'HDFC Bank', account: 'HDFC Savings', accountType: 'savings',
  rows: [
    makeRow('2026-12-01', 'Salary', 100000, 'credit', 'HDFC Savings', 'savings', 'HS12', 'Salary'), // already exists
    makeRow('2026-12-12', 'Rent', 20000, 'debit', 'HDFC Savings', 'savings', 'HR12', 'Housing'),     // already exists
    makeRow('2026-12-20', 'Metro', 500, 'debit', 'HDFC Savings', 'savings', 'HM12', 'Transport')    // new!
  ]
})
assert.equal(overlap.status, 'Partially Imported')
assert.equal(overlap.statement.importedCount, 1)
assert.equal(overlap.statement.duplicateCount, 2)

// Scenario 4: Uploading the exact same statement twice is logged as Duplicate with 0 rows added
const dup = commitStatementImport(state, {
  fileName: 'SBI_Card_Jan.csv', bank: 'SBI Card', account: 'SBI Card', accountType: 'credit_card',
  rows: [makeRow('2026-07-10', 'Amazon', 3500, 'debit', 'SBI Card', 'credit_card', 'S1', 'Shopping')]
})
assert.equal(dup.status, 'Duplicate')
assert.equal(dup.added.length, 0)
assert.equal(summarizeImports(state).statusCounts.Duplicate, 1)

// Scenario 5: Importing additional transactions after budgets keeps totals consistent
const prevCount = state.transactions.length
const extra = commitStatementImport(state, {
  fileName: 'HDFC_Extra_Dec.csv', bank: 'HDFC Bank', account: 'HDFC Savings', accountType: 'savings',
  rows: [makeRow('2026-12-25', 'Electricity', 2500, 'debit', 'HDFC Savings', 'savings', 'HE12', 'Utilities')]
})
assert.equal(extra.status, 'Successful')
assert.equal(state.transactions.length, prevCount + 1)
assert.equal(state.transactions.filter(t => t.date.startsWith('2026-12') && t.direction === 'debit').reduce((s, t) => s + t.amount, 0), 23000)

// Scenario 6: Credit card repayments across bank + card statements are NOT double-counted as spending
const ccState = createLedgerState()
commitStatementImport(ccState, {
  fileName: 'Bank_Dec.csv', bank: 'HDFC Bank', account: 'HDFC Savings', accountType: 'savings',
  rows: [
    makeRow('2026-12-10', 'Card bill', 15000, 'debit', 'HDFC Savings', 'savings', 'CC1', 'Bills')
  ]
})
commitStatementImport(ccState, {
  fileName: 'Card_Dec.csv', bank: 'HDFC Card', account: 'HDFC Regalia', accountType: 'credit_card',
  rows: [
    makeRow('2026-12-03', 'Laptop bag', 15000, 'debit', 'HDFC Regalia', 'credit_card', 'CC2', 'Shopping'),
    makeRow('2026-12-10', 'Payment received', 15000, 'credit', 'HDFC Regalia', 'credit_card', 'CC3', 'Bills')
  ]
})
const ccAccts = [
  { id: 'savings-HDFC Savings', name: 'HDFC Savings', type: 'savings', bank: 'HDFC Bank', last4: '—' },
  { id: 'credit_card-HDFC Regalia', name: 'HDFC Regalia', type: 'credit_card', bank: 'HDFC Card', last4: '—' }
]
const ccReconciled = reconcile(ccState.transactions, ccAccts)
const ccSum = summarize(ccReconciled)
assert.equal(ccSum.actualSpending, 15000)
assert.equal(ccSum.repayments, 15000)

// Scenario 7: Failed import followed by retry succeeds without corrupting ledger
const failed = commitStatementImport(state, {
  fileName: 'Bad_File.pdf', bank: 'Axis Bank', account: 'Axis Savings', accountType: 'savings',
  rows: [], unmatchedCount: 4, errors: ['Incorrect password']
})
assert.equal(failed.status, 'Failed')
assert.equal(state.transactions.length, prevCount + 1)
const retry = commitStatementImport(state, {
  fileName: 'Bad_File.pdf', bank: 'Axis Bank', account: 'Axis Savings', accountType: 'savings',
  rows: [makeRow('2026-12-18', 'Fuel', 1800, 'debit', 'Axis Savings', 'savings', 'A1', 'Transport')]
})
assert.equal(retry.status, 'Successful')
assert.equal(summarizeImports(state).bankCount, 4)

// Scenario 8: Deleting one imported statement removes ONLY its rows cleanly
const beforeDel = state.transactions.length
const del = deleteStatement(state, r2.statement.id)
assert.equal(del.removed, true)
assert.equal(del.removedCount, 1)
assert.equal(state.transactions.length, beforeDel - 1)
assert.equal(state.transactions.some(t => t.statementId === r2.statement.id), false)
assert.equal(summarizeImports(state).bankCount, 3) // ICICI Bank cleanly gone, HDFC/SBI/Axis intact!

// Render checks (XSS safe)
const actHtml = renderImportActivityCard(state)
const histHtml = renderStatementHistoryCard(state)
assert.match(actHtml, /Connected banks/)
assert.match(histHtml, /Delete statement/)
assert.match(histHtml, /Failed/)
assert.match(histHtml, /Duplicate/)
assert.match(histHtml, /Partially Imported/)

console.log('PASS ledger-store: all 8 multi-bank, 6-month, overlap, duplicate, budget, card-repayment, retry & delete scenarios passed')


// V24: matched incoming/outgoing card payments and transfers are not double-counted.
const payments=[{kind:'card_repayment',date:'2026-12-01',direction:'debit',amount:2000},{kind:'card_repayment',date:'2026-12-01',direction:'credit',amount:2000},{kind:'internal_transfer',date:'2026-12-01',direction:'debit',amount:1000},{kind:'internal_transfer',date:'2026-12-01',direction:'credit',amount:1000}]
assert.equal(computePeriodAnalytics(payments).totals.repayments,2000)
assert.equal(computePeriodAnalytics(payments).totals.transfers,1000)
const overrideState=createLedgerState()
const sameRow=makeRow('2026-12-12','Metro',180,'debit','HDFC Savings','savings','R1','Transport')
commitStatementImport(overrideState,{account:'HDFC Savings',rows:[sameRow]})
assert.equal(commitStatementImport(overrideState,{account:'HDFC Savings',rows:[sameRow]}).added.length,0)
assert.equal(commitStatementImport(overrideState,{account:'HDFC Savings',rows:[{...sameRow,allowDuplicate:true}]}).added.length,1)
assert.equal(overrideState.transactions.length,2)
console.log('PASS V24 outgoing-only repayment/transfer totals, explicit duplicate override')
