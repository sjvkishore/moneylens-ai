// Reusable accessible slider, smart suggestion pill, and live Before vs. After comparison components.
// Pure HTML render helpers — zero external dependencies, XSS-safe.
import { escHtml } from './auth.js'

export function renderSlider({
  id,
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  valueText = '',
  minLabel = '',
  maxLabel = '',
  hint = '',
  suggestedValue = null,
  suggestedLabel = '',
  ariaLabel = ''
} = {}) {
  const numVal = Number(value)
  const safeVal = Number.isFinite(numVal) ? Math.min(max, Math.max(min, numVal)) : min
  const pct = max > min ? ((safeVal - min) / (max - min)) * 100 : 0
  const hasSuggestion = suggestedValue !== null && suggestedValue !== undefined && Number.isFinite(Number(suggestedValue))
  const clampedSug = hasSuggestion ? Math.min(max, Math.max(min, Number(suggestedValue))) : null
  const showSugBtn = hasSuggestion && Math.abs(clampedSug - safeVal) >= step

  return `<div class="mlSliderField">
    <div class="mlSliderHead">
      <label for="${escHtml(id)}">${escHtml(label)}</label>
      <output id="${escHtml(id)}Out" for="${escHtml(id)}" class="mlSliderVal">${escHtml(valueText || String(safeVal))}</output>
    </div>
    <input
      type="range"
      id="${escHtml(id)}"
      class="mlSlider"
      min="${min}"
      max="${max}"
      step="${step}"
      value="${safeVal}"
      aria-label="${escHtml(ariaLabel || label)}"
      style="--fill:${pct.toFixed(1)}%"
    >
    <div class="mlSliderScale"><span>${escHtml(minLabel || String(min))}</span><span>${escHtml(maxLabel || String(max))}</span></div>
    ${hint ? `<small class="mlSliderHint">${escHtml(hint)}</small>` : ''}
    ${showSugBtn ? `<div class="mlSliderSug">
      <small>Suggested: <b>${escHtml(suggestedLabel || String(clampedSug))}</b></small>
      <button type="button" class="mlSugBtn" data-slider-target="${escHtml(id)}" data-slider-value="${clampedSug}">Try suggestion</button>
    </div>` : ''}
  </div>`
}

export function renderBeforeAfter({ title = 'Before vs. after', subtitle = '', items = [] } = {}) {
  if (!items.length) return ''
  return `<div class="mlCompareBox" role="status" aria-live="polite">
    <div class="bar"><b>${escHtml(title)}</b>${subtitle ? `<small>${escHtml(subtitle)}</small>` : ''}</div>
    <div class="mlCompareGrid">
      ${items.map(it => `<div class="mlCompareItem ${it.tone ? 'tone-' + escHtml(it.tone) : ''}">
        <small>${escHtml(it.label)}</small>
        <div class="mlComparePair">
          ${it.before !== undefined && it.before !== '' ? `<span class="mlBefore">${escHtml(it.before)}</span><span class="mlArrow" aria-hidden="true">→</span>` : ''}
          <strong>${escHtml(it.after)}</strong>
        </div>
        ${it.delta ? `<span class="mlDelta ${it.deltaTone === 'good' ? 'green' : it.deltaTone === 'bad' ? 'budgetBad' : ''}">${escHtml(it.delta)}</span>` : ''}
      </div>`).join('')}
    </div>
  </div>`
}
