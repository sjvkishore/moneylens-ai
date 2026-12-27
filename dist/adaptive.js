// Adaptive income estimation, realistic budget scaling, and salary-vs-spending goal/debt impact engine.
// Pure deterministic client-side math — clearly distinguishes estimates from actual recorded figures.
import { escHtml } from './auth.js'

const roundRupee = n => Math.round(Number(n) || 0)
const roundNice = n => {
  const v = Math.max(0, Number(n) || 0)
  if (v >= 500000) return Math.round(v / 10000) * 10000
  if (v >= 100000) return Math.round(v / 5000) * 5000
  if (v >= 20000) return Math.round(v / 1000) * 1000
  if (v >= 2000) return Math.round(v / 500) * 500
  return Math.max(500, Math.round(v / 100) * 100)
}
const monthsBetween = (fromMonth, toMonth) => {
  if (!/^\d{4}-\d{2}$/.test(fromMonth || '') || !/^\d{4}-\d{2}$/.test(toMonth || '')) return 12
  const a = Number(fromMonth.slice(0, 4)) * 12 + Number(fromMonth.slice(5, 7))
  const b = Number(toMonth.slice(0, 4)) * 12 + Number(toMonth.slice(5, 7))
  return Math.max(1, b - a)
}
const fmtInr = n => '₹' + Math.round(Math.abs(Number(n) || 0)).toLocaleString('en-IN')
const fmtShort = n => {
  const a = Math.abs(Number(n) || 0)
  if (a >= 10000000) return '₹' + (a / 10000000).toFixed(2).replace(/\.00$/, '') + ' Cr'
  if (a >= 100000) return '₹' + (a / 100000).toFixed(a >= 1000000 ? 1 : 2).replace(/\.00?$/, '') + 'L'
  return '₹' + Math.round(a).toLocaleString('en-IN')
}

export function estimateIncomeContext({ all = [], current = [], accounts = [], actualIncome = 0, actualSpending = 0, incomeOverride = null } = {}) {
  if (Number.isFinite(incomeOverride) && incomeOverride > 0) {
    return {
      source: 'user_override',
      isEstimate: false,
      label: 'Your entered monthly income',
      low: roundRupee(incomeOverride),
      mid: roundRupee(incomeOverride),
      high: roundRupee(incomeOverride),
      basis: 'Manually entered for this session — overrides missing/partial statement credits.',
      cardShare: 0
    }
  }

  if (actualIncome > 0) {
    return {
      source: 'recorded',
      isEstimate: false,
      label: 'Actual recorded monthly income',
      low: roundRupee(actualIncome),
      mid: roundRupee(actualIncome),
      high: roundRupee(actualIncome),
      basis: 'Sum of recognised income credits in the selected month.',
      cardShare: 0
    }
  }

  // Fallback: estimate realistic monthly income range from spending behavior when income credits are missing.
  const spendingRows = (current || []).filter(t => t.kind === 'spend' && t.direction === 'debit')
  const refunds = (current || []).filter(t => t.kind === 'refund' && t.direction === 'credit').reduce((s, t) => s + t.amount, 0)
  const netSpend = Math.max(0, actualSpending || (spendingRows.reduce((s, t) => s + t.amount, 0) - refunds))
  if (netSpend <= 0) {
    return {
      source: 'none',
      isEstimate: true,
      label: 'No income or spending recorded',
      low: 0,
      mid: 0,
      high: 0,
      basis: 'Import income credits or spending statements (or enter monthly income) to calculate estimates.',
      cardShare: 0
    }
  }

  const cardIds = new Set((accounts || []).filter(a => a.type === 'credit_card').map(a => a.id))
  const cardSpend = spendingRows.filter(t => cardIds.has(t.accountId)).reduce((s, t) => s + t.amount, 0)
  const totalGross = spendingRows.reduce((s, t) => s + t.amount, 0) || 1
  const cardShare = Math.min(1, cardSpend / totalGross)

  // Card-heavy spend (e.g., ₹4.5L card bill) implies ~1.55x–2.22x income (₹7L–₹10L range).
  // Bank/mixed spend implies tighter ~1.33x–1.67x ratio (60–75% of income spent).
  const lowMult = 1.33 + cardShare * 0.22
  const highMult = 1.67 + cardShare * 0.55
  const low = roundNice(netSpend * lowMult)
  const high = Math.max(low, roundNice(netSpend * highMult))
  const mid = roundRupee((low + high) / 2)
  const modeNote = cardShare >= 0.6
    ? `Card-heavy spending (${Math.round(cardShare * 100)}% on credit cards). Hypothetical card spending at 45%–65% of assumed take-home income; this does not establish actual income.`
    : `No income credits in this month’s records. Hypothetical spending at 60%–75% of assumed take-home income; verify actual income.`

  return {
    source: 'estimated',
    isEstimate: true,
    label: 'Illustrative income scenario (not inferred earnings)',
    low,
    mid,
    high,
    basis: modeNote,
    cardShare: Math.round(cardShare * 100) / 100
  }
}

export function suggestScaledLimits({ labels = [], used = [], incomeMid = 0, spending = 0 } = {}) {
  const count = labels.length
  if (!count) return { limits: [], total: 0, targetSpend: 0 }
  const totalSpent = Math.max(0, spending || used.reduce((a, b) => a + Math.max(0, Number(b) || 0), 0))
  // Target healthy spending ceiling at ~75% of income when income is known/estimated, else actual spend.
  const targetSpend = incomeMid > 0
    ? roundNice(Math.min(Math.max(totalSpent, incomeMid * 0.72), incomeMid * 0.80))
    : roundNice(Math.max(totalSpent, 5000))

  // Split the ceiling proportionally across tracked categories; never exceed it.
  const weights=labels.map((_,i)=>Math.max(0,Number(used[i])||0))
  const weightTotal=weights.reduce((a,b)=>a+b,0)
  const exact=weights.map(w=>targetSpend*(weightTotal?w/weightTotal:1/count))
  const rawLimits=exact.map(Math.floor)
  const remainder=Math.max(0,Math.round(targetSpend)-rawLimits.reduce((a,b)=>a+b,0))
  const ranks=exact.map((v,i)=>({i,fraction:v-rawLimits[i]})).sort((a,b)=>b.fraction-a.fraction||a.i-b.i)
  for(let j=0;j<remainder;j++)rawLimits[ranks[j%count].i]++
  const total=rawLimits.reduce((a,b)=>a+b,0)
  return { limits: rawLimits, total, targetSpend }
}

export function analyzeCashflowImpact({ incomeCtx, actualSpending = 0, goals = [], month = '2026-12' } = {}) {
  const income = Math.max(0, Number(incomeCtx?.mid) || 0)
  const spend = Math.max(0, Number(actualSpending) || 0)
  const surplus = roundRupee(income - spend)
  const ratio = income > 0 ? spend / income : (spend > 0 ? 1.25 : 0)
  const savingsRate = income > 0 ? Math.round(((income - spend) / income) * 1000) / 10 : 0

  let severity = 'healthy'
  let headline = 'Spending fits within your income pace'
  if (income <= 0 && spend > 0) {
    severity = 'unknown'
    headline = 'Income missing — enter income for exact impact'
  } else if (ratio > 1) {
    severity = 'critical'
    headline = `Deficit alert: spending exceeds ${incomeCtx.isEstimate ? 'estimated ' : ''}income by ${fmtInr(spend - income)}/mo`
  } else if (ratio > 0.9) {
    severity = 'high'
    headline = `Very tight margin: ${Math.round(ratio * 100)}% of ${incomeCtx.isEstimate ? 'estimated ' : ''}income spent`
  } else if (ratio > 0.75) {
    severity = 'moderate'
    headline = `Elevated spending: ${Math.round(ratio * 100)}% of ${incomeCtx.isEstimate ? 'estimated ' : ''}income used`
  }

  const activeGoals = (goals || []).filter(g => ['Build savings', 'Reduce debt'].includes(g.kind) && Number(g.target) > 0)
  const totalGap = activeGoals.reduce((s, g) => s + Math.max(0, g.kind === 'Reduce debt' ? (Number.isFinite(Number(g.done))?Number(g.done):Number(g.target)) : (Number(g.target) - (Number(g.done) || 0))), 0)

  const goalImpacts = activeGoals.map(g => {
    const isDebt = g.kind === 'Reduce debt'
    const remaining = Math.max(0, Math.round(isDebt ? (Number.isFinite(Number(g.done))?Number(g.done):Number(g.target)) : (Number(g.target) - (Number(g.done) || 0))))
    const targetMonths = monthsBetween(month, g.due)
    const requiredPerMonth = remaining > 0 ? Math.ceil(remaining / targetMonths) : 0
    // Proportional share of available surplus if multiple goals compete.
    const shareWeight = totalGap > 0 ? (remaining / totalGap) : (1 / Math.max(1, activeGoals.length))
    const currentPace = surplus > 0 ? Math.max(0, Math.floor(surplus * shareWeight)) : 0
    const monthsAtPace = remaining === 0 ? 0 : (currentPace > 0 ? Math.ceil(remaining / currentPace) : null)
    const delayMonths = monthsAtPace === null ? null : Math.max(0, monthsAtPace - targetMonths)
    const monthlyShortfall = Math.max(0, requiredPerMonth - currentPace)
    const trimPct = spend > 0 ? Math.min(100, Math.round((monthlyShortfall / spend) * 100)) : 0
    const extraIncomeNeeded = monthlyShortfall
    const accelExtra = isDebt && requiredPerMonth > 0 ? roundNice(Math.max(1000, requiredPerMonth * 0.15)) : 0
    const accelMonths = isDebt && accelExtra > 0 ? Math.ceil(remaining / (Math.max(1, currentPace || requiredPerMonth) + accelExtra)) : null

    return {
      name: g.name,
      kind: g.kind,
      isDebt,
      remaining,
      targetMonths,
      due: g.due || '',
      requiredPerMonth,
      currentPace,
      monthsAtPace,
      delayMonths,
      monthlyShortfall,
      trimPct,
      extraIncomeNeeded,
      accelExtra,
      accelMonths,
      status: remaining === 0 ? 'done' : (currentPace <= 0 ? 'stalled' : (delayMonths > 0 ? 'delayed' : 'on_track'))
    }
  })

  const totalRequiredMonthly = goalImpacts.reduce((s, g) => s + g.requiredPerMonth, 0)
  const recommendations = []
  if (ratio > 0.80 && income > 0) {
    const idealSpend = roundNice(income * 0.72)
    const cut = Math.max(0, roundRupee(spend - idealSpend))
    if (cut > 0) {
      recommendations.push(`Rebalance toward 72% spending (~${fmtInr(idealSpend)}/mo): trimming ${fmtInr(cut)}/mo frees ${fmtInr(cut * 12)}/year for goals or loan reduction.`)
    }
  }
  if (totalRequiredMonthly > 0 && surplus < totalRequiredMonthly) {
    const gap = totalRequiredMonthly - Math.max(0, surplus)
    const neededIncome = roundNice(spend + totalRequiredMonthly)
    recommendations.push(`To meet all goal deadlines simultaneously, you need ~${fmtInr(totalRequiredMonthly)}/mo surplus (short by ${fmtInr(gap)}/mo) — via spending cuts, ~${fmtShort(neededIncome)}/mo income, or extending target dates.`)
  }
  const topDebt = goalImpacts.find(g => g.isDebt && g.accelExtra > 0)
  if (topDebt && topDebt.accelMonths && topDebt.monthsAtPace && topDebt.accelMonths < topDebt.monthsAtPace) {
    recommendations.push(`Loan accelerator (${topDebt.name}): adding ${fmtInr(topDebt.accelExtra)}/mo extra principal cuts payoff from ~${topDebt.monthsAtPace} mo to ~${topDebt.accelMonths} mo (principal-only illustration).`)
  }
  if (incomeCtx.isEstimate) {
    recommendations.push(`This is a hypothetical income scenario (${fmtShort(incomeCtx.low)}–${fmtShort(incomeCtx.high)}/mo), enter recorded monthly take-home income for a more useful illustration.`)
  }

  return {
    income,
    spend,
    surplus,
    ratio: Math.round(ratio * 1000) / 1000,
    savingsRate,
    severity,
    headline,
    totalRequiredMonthly,
    goalImpacts,
    recommendations
  }
}

export function renderAdaptiveCard({ incomeCtx, scaling, impact, incomeOverride = null, showScaleBtn = true, context = 'overview' } = {}) {
  const isEst = incomeCtx.isEstimate
  const rangeText = incomeCtx.low === incomeCtx.high
    ? fmtInr(incomeCtx.mid)
    : `${fmtShort(incomeCtx.low)} – ${fmtShort(incomeCtx.high)}`
  const sevClass = impact.severity === 'critical' || impact.severity === 'high' ? 'adpBad'
    : impact.severity === 'moderate' ? 'adpWarn'
    : impact.severity === 'healthy' ? 'adpGood' : 'adpMuted'

  const ratioPct = Math.min(100, Math.max(0, Math.round(impact.ratio * 100)))
  const goalRows = impact.goalImpacts.length ? `<div class="adpGoals">${impact.goalImpacts.map(g => {
    const paceText = g.status === 'done'
      ? 'Already reached'
      : g.status === 'stalled'
        ? 'Stalled (₹0 surplus available)'
        : g.status === 'delayed'
          ? `~${g.monthsAtPace} mo (${g.delayMonths} mo late vs ${g.due || g.targetMonths + ' mo'})`
          : `On track (~${g.monthsAtPace} mo)`
    const tip = g.monthlyShortfall > 0
      ? `Needs ${fmtInr(g.requiredPerMonth)}/mo · Gap ${fmtInr(g.monthlyShortfall)}/mo (trim spend ~${g.trimPct}% OR earn +${fmtInr(g.extraIncomeNeeded)}/mo)`
      : `Current pace (${fmtInr(g.currentPace)}/mo) covers target (${fmtInr(g.requiredPerMonth)}/mo)`
    return `<div class="adpGoalRow">
      <div class="bar"><b>${g.isDebt ? '🔓' : '🎯'} ${escHtml(g.name)}</b><span class="${g.status === 'on_track' || g.status === 'done' ? 'green' : 'budgetBad'}">${escHtml(paceText)}</span></div>
      <small>${escHtml(tip)} · Remaining ${fmtShort(g.remaining)}</small>
    </div>`
  }).join('')}</div>` : `<small>Add a savings or loan goal in Goals to model a conditional timeline.</small>`

  const recsHtml = impact.recommendations.length
    ? `<ul class="adpRecs">${impact.recommendations.map(r => `<li>${escHtml(r)}</li>`).join('')}</ul>`
    : ''

  return `<article class="adaptiveCard" aria-label="Dynamic budget and goal impact">
    <div class="bar">
      <div>
        <h2>Adaptive budget &amp; goal impact</h2>
        <small>${isEst ? '<span class="adpEstBadge">ESTIMATE · INCOME MISSING</span> ' : '<span class="adpActBadge">ACTUAL INCOME</span> '}${escHtml(incomeCtx.basis)}</small>
      </div>
      ${showScaleBtn && !isEst && scaling?.total > 0 ? `<button type="button" id="applyScaledBudgets" class="primary">Apply scaled budget (${fmtShort(scaling.total)})</button>` : ''}
    </div>

    <div class="adpStats">
      <div><small>${escHtml(incomeCtx.label)}</small><strong>${escHtml(rangeText)}</strong></div>
      <div><small>Net monthly spending</small><strong>${fmtInr(impact.spend)}</strong></div>
      <div><small>Estimated surplus / deficit</small><strong class="${impact.surplus < 0 ? 'budgetBad' : 'green'}">${impact.surplus < 0 ? '−' : ''}${fmtInr(impact.surplus)}</strong></div>
      <div><small>Savings rate</small><strong class="${impact.savingsRate < 10 ? 'budgetBad' : 'green'}">${impact.income > 0 ? impact.savingsRate + '%' : '—'}</strong></div>
    </div>

    <div class="adpStatus ${sevClass}">
      <b>${escHtml(impact.headline)}</b>
      <div class="hbar" role="progressbar" aria-label="Spending to income ratio" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${ratioPct}" aria-valuetext="${ratioPct}% of ${isEst ? 'estimated ' : ''}income spent">
        <i style="width:${ratioPct}%;background:${impact.ratio > 0.9 ? '#ee9170' : impact.ratio > 0.75 ? '#e9b355' : 'var(--accent)'}"></i>
      </div>
    </div>

    <div class="adpOverrideRow">
      <label for="adpIncomeInput">Monthly take-home income ₹ (optional override)</label>
      <div class="adpOverrideBtns">
        <input id="adpIncomeInput" type="number" min="1" max="99999999" step="500" value="${incomeOverride ? escHtml(incomeOverride) : ''}" placeholder="${incomeCtx.mid ? Math.round(incomeCtx.mid) : 'e.g. 150000'}">
        <button type="button" id="adpApplyIncome">Set</button>
        ${incomeOverride ? '<button type="button" id="adpClearIncome">Auto</button>' : ''}
      </div>
    </div>

    ${isEst?'<small>Illustration only. Enter recorded income before applying a budget; no earnings are predicted from spending.</small>':''}
    ${context !== 'spending' ? goalRows : ''}
    ${recsHtml}
    <small>Estimates use spending-to-income heuristics and principal-only timelines (no interest/returns assumed). Always verify against real payslips and lender statements.</small>
  </article>`
}
