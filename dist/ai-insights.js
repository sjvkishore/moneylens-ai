import { esc, money } from './profiles.js'

export function localModelHint(languageModel = globalThis.LanguageModel) {
  if (!languageModel || typeof languageModel.availability !== 'function') {
    return 'Browser-local AI unavailable · Uses calculated summary fallback'
  }
  return 'Browser-local AI detected · Click to generate (with calculated fallback)'
}

export async function checkLocalModelAvailability(languageModel = globalThis.LanguageModel) {
  if (!languageModel || typeof languageModel.availability !== 'function') {
    return {
      status: 'missing',
      available: false,
      message: 'This browser does not expose the built-in LanguageModel API.'
    }
  }
  const status = await languageModel.availability()
  if (status === 'available') {
    return {
      status: 'available',
      available: true,
      message: 'On-device language model is ready.'
    }
  }
  if (status === 'downloadable' || status === 'after-download') {
    return {
      status: String(status),
      available: false,
      message: 'On-device language model is downloadable but not ready yet.'
    }
  }
  if (status === 'downloading') {
    return {
      status: 'downloading',
      available: false,
      message: 'On-device language model is still downloading.'
    }
  }
  if (status === 'unavailable') {
    return {
      status: 'unavailable',
      available: false,
      message: 'On-device language model is unavailable on this device or browser.'
    }
  }
  return {
    status: String(status),
    available: false,
    message: `On-device language model is not ready (${String(status)}).`
  }
}

export function buildDeterministicSummary(ctx = {}, formatMoney = money) {
  const f = n => formatMoney(Number(n) || 0)
  const sections = []

  // 1. Spending trends
  const sp = ctx.spending
  if (sp) {
    const parts = [
      `${sp.monthLabel || 'Selected month'}: net spending ${f(sp.actualSpending)} across ${sp.recordCount ?? 0} record${sp.recordCount === 1 ? '' : 's'}.`
    ]
    if (sp.refunds) parts.push(`Refunds counted: ${f(sp.refunds)}.`)
    if (typeof sp.pendingMatches === 'number') {
      parts.push(`${sp.pendingMatches} review match${sp.pendingMatches === 1 ? '' : 'es'} awaiting confirmation.`)
    }
    if (sp.comparison) parts.push(`${sp.comparison}.`)
    sections.push({ key: 'spending', title: 'Spending trends', body: parts.join(' ') })
  }

  // 2. Surplus scenarios
  const su = ctx.surplus
  if (su) {
    const parts = []
    if (su.hasHistory) {
      parts.push(`Recorded average surplus is ${f(su.avg)} (latest month ${f(su.latest)}).`)
    } else {
      parts.push('No complete recorded surplus history yet.')
    }
    if (su.trend) parts.push(su.trend)
    parts.push(
      `Modeling ${su.share ?? 0}% share gives ${f(su.monthly)}/month (${f(su.assigned)} assigned, ${f(su.unassigned)} unassigned next month).`
    )
    if (su.incomplete) parts.push('Incomplete months prevent a usable planning estimate.')
    if (su.withdrawalsExcluded) parts.push('Retirement corpus withdrawals are excluded.')
    sections.push({ key: 'surplus', title: 'Surplus scenario (illustrative)', body: parts.join(' ') })
  }

  // 3. Goal progress
  const g = ctx.goals
  if (g) {
    const total = g.total ?? 0
    if (total === 0) {
      sections.push({
        key: 'goals',
        title: 'Goal progress',
        body: 'No tracked savings, reserve, or debt reduction goals are configured yet.'
      })
    } else {
      const parts = [
        `${g.horizonCovered ?? 0} of ${total} tracked goal${total === 1 ? '' : 's'} covered within ${g.periods ?? 12} months; ${g.dueMissed ?? 0} projected to miss a deadline in this horizon.`
      ]
      const highlights = (g.items || []).slice(0, 3).map(item =>
        `${item.name}: ${item.progress}% complete, ${f(item.gap)} left (${item.eta})`
      )
      if (highlights.length) parts.push(highlights.join('; ') + '.')
      sections.push({ key: 'goals', title: 'Goal progress', body: parts.join(' ') })
    }
  }

  // 4. Loan timeline changes
  const ln = ctx.loan
  if (ln) {
    const name = ln.type === 'other' ? 'Other loan' : 'Home loan'
    const delta = (ln.projected ?? 0) - (ln.months ?? 0)
    const shift = delta === 0
      ? 'on the original schedule'
      : `${Math.abs(delta)} month${Math.abs(delta) === 1 ? '' : 's'} ${delta > 0 ? 'later' : 'earlier'}`
    const body = `${name} (${ln.term}-year term at ${ln.speed}% principal pace): ${Math.round(ln.progress || 0)}% principal repaid, ${f(Math.round(ln.remain || 0))} of ${f(Math.round(ln.principal || 0))} outstanding. Original completion ${ln.originalDue}; scenario completion ${ln.projectedDue} (${shift}). Illustrative principal-only model.`
    sections.push({ key: 'loan', title: 'Loan timeline changes (illustrative)', body })
  }

  const plainText = sections.map(s => `${s.title}: ${s.body}`).join('\n')
  return {
    heading: 'Calculated summary (deterministic fallback)',
    sections,
    plainText
  }
}

export function buildInsightsPrompt(ctx = {}, scope = 'full', formatMoney = money) {
  const summary = buildDeterministicSummary(ctx, formatMoney)
  const focus = scope === 'loan'
    ? 'Highlight the loan timeline change first, then connect it briefly to spending, surplus and goals.'
    : scope === 'monthly'
      ? 'Highlight the monthly spending trend first, then connect it briefly to surplus, goals and loan timeline.'
      : 'Highlight the surplus scenario and goal progress first, then cover spending trends and loan timeline.'
  return [
    'You are MoneyLens AI summarizing calculated personal finance figures.',
    focus,
    'Write up to 4 concise bullet points (one each for Spending trends, Surplus scenario, Goal progress, Loan timeline).',
    'Rules: Use ONLY the exact numbers and dates supplied below. Preserve INR amounts verbatim. Explicitly label scenarios and loan timelines as illustrative. Do not give financial advice, investment recommendations, debt actions, predictions, or invented facts.',
    '',
    'Calculated facts:',
    summary.plainText
  ].join('\n')
}

function sanitizeError(err) {
  const raw = err?.message || err?.name || 'Model error'
  return String(raw).replace(/\s+/g, ' ').trim().slice(0, 140)
}

export async function generateInsights({
  scope = 'full',
  context = {},
  languageModel = globalThis.LanguageModel,
  formatMoney = money
} = {}) {
  const fallback = buildDeterministicSummary(context, formatMoney)
  const prompt = buildInsightsPrompt(context, scope, formatMoney)
  const generatedAt = new Date().toISOString()

  let avail
  try {
    avail = await checkLocalModelAvailability(languageModel)
  } catch (err) {
    return {
      source: 'calculated-fallback',
      badge: 'Calculated summary · Deterministic fallback',
      status: 'error',
      reason: 'Could not check browser-local language model availability. Showing calculated summary instead.',
      error: sanitizeError(err),
      text: fallback.plainText,
      sections: fallback.sections,
      prompt,
      generatedAt
    }
  }

  if (!avail.available) {
    return {
      source: 'calculated-fallback',
      badge: 'Calculated summary · Deterministic fallback',
      status: avail.status,
      reason: `${avail.message} Showing calculated summary fallback.`,
      error: null,
      text: fallback.plainText,
      sections: fallback.sections,
      prompt,
      generatedAt
    }
  }

  let session
  try {
    session = await languageModel.create()
    const raw = await session.prompt(prompt)
    const cleaned = typeof raw === 'string' ? raw.trim() : ''
    if (!cleaned) {
      return {
        source: 'calculated-fallback',
        badge: 'Calculated summary · Deterministic fallback',
        status: 'empty-response',
        reason: 'On-device language model returned an empty response. Showing calculated summary fallback.',
        error: null,
        text: fallback.plainText,
        sections: fallback.sections,
        prompt,
        generatedAt
      }
    }
    return {
      source: 'local-ai',
      badge: 'AI-generated · On-device model',
      status: 'available',
      reason: '',
      error: null,
      text: cleaned,
      sections: fallback.sections,
      prompt,
      generatedAt
    }
  } catch (err) {
    return {
      source: 'calculated-fallback',
      badge: 'Calculated summary · Deterministic fallback',
      status: 'error',
      reason: 'On-device language model encountered an error. Showing calculated summary fallback.',
      error: sanitizeError(err),
      text: fallback.plainText,
      sections: fallback.sections,
      prompt,
      generatedAt
    }
  } finally {
    try {
      session?.destroy?.()
    } catch {}
  }
}

export function renderInsightsLoading(message = 'Generating AI insights on this device…') {
  return `<div class="aiResult aiLoading" role="status" aria-live="polite"><span class="aiSpinner" aria-hidden="true"></span><span>${esc(message)}</span></div>`
}

function renderSectionList(sections = []) {
  if (!sections.length) return '<p>No calculated data available yet.</p>'
  return `<ul class="aiSections">${sections.map(s =>
    `<li><strong>${esc(s.title)}:</strong> ${esc(s.body)}</li>`
  ).join('')}</ul>`
}

export function renderInsightsOutput(result) {
  if (!result) return ''
  const isAI = result.source === 'local-ai'
  const lines = String(result.text || '')
    .split(/\n+/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => `<p>${esc(l)}</p>`)
    .join('')

  if (isAI) {
    return `<div class="aiResult aiGenerated" data-ai-source="local-ai">
      <div class="aiHead">
        <span class="aiBadge aiBadge--ai">✨ ${esc(result.badge || 'AI-generated · On-device model')}</span>
        <small>Verify all figures against the calculated summary below.</small>
      </div>
      <div class="aiBody">${lines}</div>
      <details class="aiDetails">
        <summary>View deterministic calculated figures used</summary>
        ${renderSectionList(result.sections)}
      </details>
    </div>`
  }

  return `<div class="aiResult aiFallback" data-ai-source="calculated-fallback">
    <div class="aiHead">
      <span class="aiBadge aiBadge--fallback">∑ ${esc(result.badge || 'Calculated summary · Deterministic fallback')}</span>
      <small>No AI model text was generated for this summary.</small>
    </div>
    ${result.reason ? `<p class="aiReason">${esc(result.reason)}</p>` : ''}
    ${result.error ? `<p class="aiError">Error details: ${esc(result.error)}</p>` : ''}
    ${renderSectionList(result.sections)}
  </div>`
}
