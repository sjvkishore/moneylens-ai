import assert from 'node:assert/strict'
import { simulateLoanAmortization, loanTimeline, changePlan, resetJourney } from './dist/journey.js'
import { renderSlider, renderBeforeAfter } from './dist/sliders.js'
import { planner, changePlanner, resetPlanner } from './dist/goal-planner.js'
import { classify, scenario } from './dist/household.js'
import { reconcile } from './dist/reconcile.js'
import { DEMO_ALERTS, DEMO_ACCOUNTS } from './dist/demo-data.js'
import { newBook } from './dist/circle.js'

const f = n => '₹' + Number(n).toLocaleString('en-IN')

// 1. Reducing-balance home loan amortization math (₹50L @ 8.5%, 25 yrs, 12 mo elapsed)
const base = simulateLoanAmortization({ principal: 5000000, annualRate: 8.5, tenureMonths: 300, elapsedMonths: 12, extraMonthly: 0 })
const accel = simulateLoanAmortization({ principal: 5000000, annualRate: 8.5, tenureMonths: 300, elapsedMonths: 12, extraMonthly: 5000 })
assert.ok(base.emi > 40000 && base.emi < 41000, `Unexpected EMI: ${base.emi}`)
assert.ok(base.principalRepaidPct > 1 && base.principalRepaidPct < 3)
assert.ok(base.outstandingBalance < 5000000 && base.outstandingBalance > 4800000)
assert.ok(accel.simRemainingMonths < base.baseRemainingMonths)
assert.ok(accel.monthsSaved >= 40, `Expected significant tenure saved, got ${accel.monthsSaved}`)
assert.ok(accel.interestSaved > 1000000, `Expected >₹10L interest saved, got ${accel.interestSaved}`)

// 2. Loan timeline renders interactive sliders, suggestion & live Before vs. After
resetJourney()
changePlan('loanScenarioExtra', 5000)
const loanHtml = loanTimeline(f, 20000)
assert.match(loanHtml, /type="range"/)
assert.match(loanHtml, /id="loanScenarioExtra"/)
assert.match(loanHtml, /id="loanScenarioRate"/)
assert.match(loanHtml, /Live before vs\. after impact/)
assert.match(loanHtml, /principal repaid/)
assert.match(loanHtml, /Outstanding principal/)

// 3. Goal planner sliders: surplus allocation 0–100% (default 50%) and horizon 1–12 months
resetPlanner()
const all = classify(reconcile(DEMO_ALERTS, DEMO_ACCOUNTS), {}, 'Salaried')
const input = { all, accounts: DEMO_ACCOUNTS, month: '2026-12', role: 'Salaried', demo: true, personal: [], book: newBook(true), screen: 'Goals' }
const gpDefault = planner(input)
assert.match(gpDefault, /id="gpShare"[^>]*min="0"[^>]*max="100"/)
assert.match(gpDefault, /id="gpHorizon"[^>]*min="1"[^>]*max="12"/)
assert.match(gpDefault, /Live before vs\. after comparison/)
changePlanner({ id: 'gpShare', value: '25' })
changePlanner({ id: 'gpHorizon', value: '6' })
const gpMoved = planner(input)
assert.match(gpMoved, /25%/)
assert.match(gpMoved, /6 months/)

// 4. Reusable slider & Before/After escape untrusted text
const sHtml = renderSlider({ id: 'x', label: '<script>x</script>', value: 10, min: 0, max: 100, suggestedValue: 25, suggestedLabel: '<b>25</b>' })
assert.doesNotMatch(sHtml, /<script>/)
assert.match(sHtml, /Try suggestion/)
const baHtml = renderBeforeAfter({ title: '<img src=x>', items: [{ label: 'Test', before: '₹100', after: '₹50', delta: 'Save ₹50', deltaTone: 'good' }] })
assert.doesNotMatch(baHtml, /<img src=x>/)

console.log('PASS sliders & loan simulator: amortization math, tenure/interest savings, 0-100%/1-12 sliders, suggestions, Before/After & XSS')
