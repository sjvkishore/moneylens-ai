import assert from 'node:assert/strict'
import {
  localModelHint,
  checkLocalModelAvailability,
  buildDeterministicSummary,
  buildInsightsPrompt,
  generateInsights,
  renderInsightsLoading,
  renderInsightsOutput
} from './dist/ai-insights.js'
import { planner, goalSnapshot, resetPlanner } from './dist/goal-planner.js'
import { loanScenario, loanTimeline, getLoanScenarioState, changePlan, resetJourney } from './dist/journey.js'
import { DEMO_ALERTS, DEMO_ACCOUNTS } from './dist/demo-data.js'
import { reconcile } from './dist/reconcile.js'
import { classify } from './dist/household.js'
import { newBook } from './dist/circle.js'

// 1. UI rename check: "Generate AI Insights" replaces "Explain this scenario on device"
resetPlanner()
resetJourney()
const all = classify(reconcile(DEMO_ALERTS, DEMO_ACCOUNTS), {}, 'Salaried')
const html = planner({
  all,
  accounts: DEMO_ACCOUNTS,
  month: '2026-12',
  role: 'Salaried',
  demo: true,
  personal: [],
  book: newBook(true),
  screen: 'Goals'
})
assert.match(html, /id="goalAI"[^>]*>Generate AI Insights<\/button>/)
assert.doesNotMatch(html, /Explain this scenario on device/)
assert.match(loanTimeline(n => '₹' + Number(n).toLocaleString('en-IN')), /id="loanAI"[^>]*>Generate AI Insights<\/button>/)

// 2. Snapshot captures surplus & goal figures cleanly without altering calculations
const snap = goalSnapshot()
assert.ok(snap && snap.surplus && snap.goals)
assert.equal(snap.surplus.share, 50)
assert.equal(snap.goals.total, 3)
assert.equal(snap.goals.items.length, 3)

changePlan('loanScenarioType', 'home')
changePlan('loanScenarioYears', 25)
changePlan('loanScenarioPace', 120)
const loanState = getLoanScenarioState()
const loan = loanScenario(loanState.type, loanState.years, loanState.pace)

const context = {
  spending: {
    monthLabel: 'December 2026',
    recordCount: 11,
    actualSpending: 4600,
    refunds: 600,
    pendingMatches: 0,
    comparison: '₹400 less than November 2026'
  },
  surplus: snap.surplus,
  goals: snap.goals,
  loan
}

// 3. Deterministic summary covers all 4 areas with exact calculated figures
const summary = buildDeterministicSummary(context)
assert.deepEqual(summary.sections.map(s => s.key), ['spending', 'surplus', 'goals', 'loan'])
assert.match(summary.plainText, /December 2026: net spending ₹4,600/)
assert.match(summary.plainText, /Refunds counted: ₹600/)
assert.match(summary.plainText, /50% share/)
assert.match(summary.plainText, /3 tracked goals/)
assert.match(summary.plainText, /Home loan \(25-year term at 120% principal pace\)/)
assert.match(summary.plainText, /earlier/)

// 4. Prompt embeds grounding rules and all 4 calculated sections
const prompt = buildInsightsPrompt(context, 'goals')
assert.match(prompt, /Use ONLY the exact numbers/)
assert.match(prompt, /illustrative/i)
assert.match(prompt, /Spending trends:/)
assert.match(prompt, /Surplus scenario/)
assert.match(prompt, /Goal progress:/)
assert.match(prompt, /Loan timeline changes/)

// 5. Missing browser-local model -> deterministic calculated fallback
assert.match(localModelHint(undefined), /fallback/i)
const availMissing = await checkLocalModelAvailability(undefined)
assert.equal(availMissing.available, false)
assert.equal(availMissing.status, 'missing')
const missingRes = await generateInsights({ scope: 'goals', context, languageModel: undefined })
assert.equal(missingRes.source, 'calculated-fallback')
assert.equal(missingRes.status, 'missing')
assert.equal(missingRes.sections.length, 4)
assert.match(renderInsightsOutput(missingRes), /data-ai-source="calculated-fallback"/)
assert.match(renderInsightsOutput(missingRes), /aiFallback/)
assert.doesNotMatch(renderInsightsOutput(missingRes), /aiGenerated/)

// 6. Unavailable / downloadable model -> fallback with clear reason
const dlRes = await generateInsights({
  scope: 'monthly',
  context,
  languageModel: { availability: async () => 'downloadable' }
})
assert.equal(dlRes.source, 'calculated-fallback')
assert.equal(dlRes.status, 'downloadable')
assert.match(dlRes.reason, /downloadable/i)

// 7. Available local model -> distinct AI-generated output + session lifecycle + XSS escaping
let destroyed = 0
let receivedPrompt = ''
const fakeModel = {
  availability: async () => 'available',
  create: async () => ({
    prompt: async p => {
      receivedPrompt = p
      return '• Spending was ₹4,600 in December 2026.\n• <script>alert(1)</script> Illustrative scenario only.'
    },
    destroy: () => { destroyed++ }
  })
}
assert.match(localModelHint(fakeModel), /detected/i)
const aiRes = await generateInsights({ scope: 'loan', context, languageModel: fakeModel })
assert.equal(aiRes.source, 'local-ai')
assert.equal(destroyed, 1)
assert.match(receivedPrompt, /loan timeline change first/i)
const aiHtml = renderInsightsOutput(aiRes)
assert.match(aiHtml, /data-ai-source="local-ai"/)
assert.match(aiHtml, /aiGenerated/)
assert.match(aiHtml, /AI-generated · On-device model/)
assert.match(aiHtml, /View deterministic calculated figures used/)
assert.doesNotMatch(aiHtml, /<script>/)
assert.match(aiHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/)

// 8. Empty model output -> safe fallback
const emptyRes = await generateInsights({
  scope: 'goals',
  context,
  languageModel: {
    availability: async () => 'available',
    create: async () => ({ prompt: async () => '   ', destroy: () => {} })
  }
})
assert.equal(emptyRes.source, 'calculated-fallback')
assert.equal(emptyRes.status, 'empty-response')

// 9. Thrown model error -> caught, session destroyed, clear error + fallback returned
let destroyedOnErr = 0
const errRes = await generateInsights({
  scope: 'goals',
  context,
  languageModel: {
    availability: async () => 'available',
    create: async () => ({
      prompt: async () => { throw new Error('Simulated GPU context lost') },
      destroy: () => { destroyedOnErr++ }
    })
  }
})
assert.equal(errRes.source, 'calculated-fallback')
assert.equal(errRes.status, 'error')
assert.equal(destroyedOnErr, 1)
assert.match(errRes.error, /Simulated GPU context lost/)
const errHtml = renderInsightsOutput(errRes)
assert.match(errHtml, /Error details: Simulated GPU context lost/)
assert.match(errHtml, /data-ai-source="calculated-fallback"/)

// 10. Loading state markup is accessible
const loadingHtml = renderInsightsLoading('Drafting…')
assert.match(loadingHtml, /role="status"/)
assert.match(loadingHtml, /aiSpinner/)
assert.match(loadingHtml, /Drafting…/)

resetPlanner()
resetJourney()
console.log('PASS ai-insights: rename, 4-area summary, local model lifecycle, fallback, error handling, loading state, XSS escaping')
