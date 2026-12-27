import assert from 'node:assert/strict'
import {
  normalizeMerchant,
  importAccount,
  markAlreadyImported,
  detectRecurring,
  loadMerchantRules,
  saveMerchantRule,
  lookupMerchantRule,
  deleteMerchantRule,
  resetMerchantRules,
  buildReconciledCsv,
  csvSafeCell
} from './dist/insights.js'

function memStore() {
  const m = new Map()
  return {
    get length() { return m.size },
    key(i) { return [...m.keys()][i] ?? null },
    getItem(k) { return m.has(k) ? m.get(k) : null },
    setItem(k, v) { m.set(k, String(v)) },
    removeItem(k) { m.delete(k) }
  }
}

// 1. Recurring bills & subscriptions detection
const txns = [
  { date: '2026-10-05', merchant: 'Netflix India', amount: 649, direction: 'debit', kind: 'spend', category: 'Subscriptions' },
  { date: '2026-11-05', merchant: 'Netflix India', amount: 649, direction: 'debit', kind: 'spend', category: 'Subscriptions' },
  { date: '2026-12-05', merchant: 'Netflix India', amount: 649, direction: 'debit', kind: 'spend', category: 'Subscriptions' },
  { date: '2026-10-01', merchant: 'BESCOM Electricity', amount: 2400, direction: 'debit', kind: 'spend', category: 'Utilities' },
  { date: '2026-11-01', merchant: 'BESCOM Electricity', amount: 2550, direction: 'debit', kind: 'spend', category: 'Utilities' },
  { date: '2026-11-10', merchant: 'Volatile Shop', amount: 500, direction: 'debit', kind: 'spend', category: 'Shopping' },
  { date: '2026-12-10', merchant: 'Volatile Shop', amount: 5000, direction: 'debit', kind: 'spend', category: 'Shopping' },
  { date: '2026-12-01', merchant: 'Salary', amount: 80000, direction: 'credit', kind: 'income', category: 'Salary' }
]
const rec = detectRecurring(txns)
assert.equal(rec.items.length, 2)
assert.equal(rec.items[0].merchant, 'BESCOM Electricity')
assert.equal(rec.items[0].cadence, 'Monthly')
assert.equal(rec.items[1].merchant, 'Netflix India')
assert.equal(rec.items[1].monthsCount, 3)

// 2. Cross-batch re-import duplicate guard (does not disturb same-batch rows!)
const existing = [
  { date: '2026-12-09', merchant: 'Namma Metro', amount: 180, direction: 'debit', reference: 'D4' }
]
const incoming = [
  { date: '2026-12-09', merchant: 'Namma Metro', amount: 180, direction: 'debit', reference: 'D4' },
  { date: '2026-12-09', merchant: 'Namma Metro', amount: 180, direction: 'debit', reference: 'D4' },
  { date: '2026-12-12', merchant: 'Blinkit', amount: 2420, direction: 'debit', reference: 'D7' }
]
const marked = markAlreadyImported(incoming, existing)
assert.equal(marked.duplicateCount, 1)
assert.deepEqual(marked.rows.map(r => r.alreadyImported), [true, false, false])

// Empty existing session flags 0 duplicates (preserves fresh 11-row sample.csv!)
assert.equal(markAlreadyImported(incoming, []).duplicateCount, 0)

// 3. Per-account merchant rule memory & cross-account isolation
const ls = memStore()
loadMerchantRules('authenticated', 'sub-alice', ls)
assert.equal(normalizeMerchant('UPI-SWIGGY-BANGALORE'), 'swiggy')
assert.equal(saveMerchantRule('UPI-SWIGGY-BANGALORE', 'Food & dining', ls), true)
assert.equal(lookupMerchantRule('POS SWIGGY BLR'), 'Food & dining')

loadMerchantRules('authenticated', 'sub-bob', ls)
assert.equal(lookupMerchantRule('POS SWIGGY BLR'), '') // isolated from Alice!

loadMerchantRules('authenticated', 'sub-alice', ls)
assert.equal(lookupMerchantRule('POS SWIGGY BLR'), 'Food & dining')
assert.equal(deleteMerchantRule('swiggy', ls), true)
assert.equal(lookupMerchantRule('POS SWIGGY BLR'), '')
resetMerchantRules()

// 4. Formula-injection safe CSV export
assert.equal(csvSafeCell('=cmd|"/C calc"!A0'), '"\'=cmd|""/C calc""!A0"')
assert.equal(csvSafeCell('+123'), "'+123")
const csv = buildReconciledCsv(
  [{ date: '2026-12-12', time: '10:00', merchant: 'Blinkit, Inc', direction: 'debit', amount: 2420, kind: 'spend', category: 'Groceries', owner: 'Household', who: 'Me', forWhom: 'Household', accountId: 'a1', reference: 'D7', source: 'CSV' }],
  [{ id: 'a1', name: 'HDFC Savings' }],
  { spend: 'Spending' }
)
assert.match(csv, /^Date,Time,Merchant,Direction,Amount \(INR\)/)
assert.match(csv, /"Blinkit, Inc",debit,2420\.00,Spending,Groceries,Household,Me,Household,HDFC Savings,D7,CSV/)

console.log('PASS insights: recurring detector, re-import duplicate guard, sub-isolated merchant rules, safe CSV export')


// V23 review regressions: resolve account identity before comparing fingerprints.
const purchase={date:'2026-12-01',merchant:'Metro',amount:100,direction:'debit',reference:''}
const bankA=importAccount(purchase,'HDFC','Savings')
const bankB=importAccount(purchase,'SBI','Savings')
const cardA=importAccount(purchase,'HDFC','Credit card')
assert.equal(markAlreadyImported([bankB,cardA],[bankA]).duplicateCount,0)
assert.equal(markAlreadyImported([bankA],[bankA]).duplicateCount,1)
assert.equal(importAccount(purchase,'','', 'Dec statement.pdf').account,'Dec statement.pdf')
assert.equal(importAccount({...purchase,account:'Original',type:'Credit card'},'Renamed','Savings').accountId,'savings-Renamed')
const twice=['2026-10-01','2026-10-15','2026-11-01','2026-11-15'].map(date=>({...purchase,date,merchant:'Example bill',kind:'spend'}))
assert.equal(detectRecurring(twice).totalMonthly,200)
assert.equal(detectRecurring(twice.map(t=>({...t,kind:'emi'}))).totalMonthly,200)
assert.equal(detectRecurring(twice.map((t,i)=>({...t,accountId:i%2?'B':'A'}))).items.length,2)
assert.equal(csvSafeCell(' =1+1'),"' =1+1")
assert.equal(csvSafeCell('\uFEFF@SUM(A1)'),"'\uFEFF@SUM(A1)")
assert.equal(csvSafeCell('\n=1'), String.fromCharCode(34,39,10)+'=1'+String.fromCharCode(34))
console.log('PASS V23 review: account-level dedupe, monthly bill totals, EMI, CSV whitespace protection')
