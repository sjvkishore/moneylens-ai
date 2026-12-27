import assert from 'node:assert/strict'
import { estimateIncomeContext, suggestScaledLimits, analyzeCashflowImpact, renderAdaptiveCard } from './dist/adaptive.js'

// 1. User's exact example: ₹4.5L credit-card spending with missing income -> ₹7L–₹10L estimated range
const cardCtx = estimateIncomeContext({
  current: [{ kind: 'spend', direction: 'debit', accountId: 'cc1', amount: 450000 }],
  accounts: [{ id: 'cc1', type: 'credit_card' }],
  actualIncome: 0,
  actualSpending: 450000
})
assert.equal(cardCtx.isEstimate, true)
assert.equal(cardCtx.source, 'estimated')
assert.ok(cardCtx.low >= 680000 && cardCtx.low <= 720000, `Expected low near 7L, got ${cardCtx.low}`)
assert.ok(cardCtx.high >= 980000 && cardCtx.high <= 1050000, `Expected high near 10L, got ${cardCtx.high}`)

// 2. Recorded income is never overwritten by heuristics
const realCtx = estimateIncomeContext({ actualIncome: 120000, actualSpending: 45000 })
assert.equal(realCtx.isEstimate, false)
assert.equal(realCtx.source, 'recorded')
assert.equal(realCtx.mid, 120000)

// 3. Dynamic budget scaling adapts to ₹4.5L spending instead of rigid ₹35k caps
const scaled = suggestScaledLimits({
  labels: ['Groceries', 'Shopping', 'Dining', 'Travel', 'Utilities'],
  used: [50000, 200000, 80000, 90000, 30000],
  incomeMid: cardCtx.mid,
  spending: 450000
})
assert.ok(scaled.total > 400000, `Expected scaled budget > 4L, got ${scaled.total}`)
assert.ok(scaled.limits[1] > scaled.limits[4]) // Shopping limit > Utilities limit

// 4. Overspending / deficit shows severe goal impact & time vs income suggestions
const deficitImpact = analyzeCashflowImpact({
  incomeCtx: { mid: 100000, low: 100000, high: 100000, isEstimate: false },
  actualSpending: 120000,
  month: '2026-12',
  goals: [
    { name: 'Gold loan', kind: 'Reduce debt', target: 500000, done: 400000, due: '2027-12' }
  ]
})
assert.equal(deficitImpact.severity, 'critical')
assert.equal(deficitImpact.surplus, -20000)
assert.equal(deficitImpact.goalImpacts[0].status, 'stalled')
assert.equal(deficitImpact.goalImpacts[0].currentPace, 0)
assert.ok(deficitImpact.recommendations.length >= 2)

// 5. Delayed savings goal shows exact delay months & trim/income alternatives
const delayed = analyzeCashflowImpact({
  incomeCtx: { mid: 100000, low: 100000, high: 100000, isEstimate: false },
  actualSpending: 85000,
  month: '2026-12',
  goals: [
    { name: 'Emergency fund', kind: 'Build savings', target: 300000, done: 60000, due: '2027-12' }
  ]
})
assert.equal(delayed.goalImpacts[0].status, 'delayed')
assert.equal(delayed.goalImpacts[0].requiredPerMonth, 20000)
assert.equal(delayed.goalImpacts[0].currentPace, 15000)
assert.equal(delayed.goalImpacts[0].monthsAtPace, 16)
assert.equal(delayed.goalImpacts[0].delayMonths, 4)

// 6. Card renders cleanly and escapes untrusted names
const html = renderAdaptiveCard({
  incomeCtx: cardCtx,
  scaling: scaled,
  impact: analyzeCashflowImpact({ incomeCtx: cardCtx, actualSpending: 450000, goals: [{ name: '<img src=x>', kind: 'Build savings', target: 1000000, done: 0, due: '2027-12' }], month: '2026-12' })
})
assert.match(html, /ESTIMATE · INCOME MISSING/)
assert.match(html, /Apply scaled budget/)
assert.doesNotMatch(html, /<img src=x>/)

console.log('PASS adaptive: ₹4.5L->₹7–10L estimate, recorded income preservation, dynamic scaling, deficit/delay impact, XSS escaping')
