// T24 "Cost on other models", shown under a run's cost (Results) and under the estimate (Generate).
import { costOnOtherModels, formatUsdFine } from '../../background/llm/usage.js';
import { modelLabel } from '../../shared/local-model.js';
import { h, help } from './ui.js';
import { state } from './store.js';

/** Which of the two lists the user opened: both tabs draw again on every change. */
const open = { run: false, estimate: false };

/**
 * T24 The list, or null when nothing can be compared. An estimate passes one entry per planned call, so a price that
 * depends on the prompt length is applied per call.
 * @param {{where:'run'|'estimate', calls:{inputTokens:number, outputTokens:number}[], model:string, costUsd:number|null}} p
 */
export function costComparison(p) {
  const list = costOnOtherModels(p.calls, state.settings.pricing, p.model);
  if (!list.length) return null;
  const what = p.where === 'run' ? 'this run' : 'this estimate';
  const ratio = (cost) => { const r = cost / p.costUsd; return `${r.toFixed(r < 0.1 ? 2 : 1)}x`; };
  const known = p.costUsd > 0;
  const row = (m) => h('tr', {},
    h('th', { scope: 'row', text: modelLabel(m.model) }),
    h('td', { class: 'num', text: `${formatUsdFine(m.costUsd)}${m.verified ? '' : ' *'}` }),
    known ? h('td', { class: 'num', text: ratio(m.costUsd) }) : null);
  const own = known ? h('tr', { class: 'cost-own' },
    h('th', { scope: 'row', text: `${modelLabel(p.model)}, ${what}` }), h('td', { class: 'num', text: formatUsdFine(p.costUsd) }), h('td', { class: 'num', text: '1x' })) : null;
  return h('details', { class: 'cost-compare', open: open[p.where], on: { toggle: (e) => { open[p.where] = e.target.open; } } },
    h('summary', { text: `Cost on other models (${list.length})` }),
    help(`The tokens of ${what} at each model's price.`, 'How this is calculated', "Prices come from Settings > Advanced limits and pricing. A real run differs: models count the same text differently, and some write or think more. Models without a price are not listed."),
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Cost on other models' },
      h('table', { class: 'data-table' },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col', text: 'Model' }),
          h('th', { scope: 'col', class: 'num', text: 'Cost' }),
          known ? h('th', { scope: 'col', class: 'num', text: 'Compared' }) : null)),
        h('tbody', {}, own, list.map(row)))),
    list.some((m) => !m.verified) ? h('p', { class: 'hint', text: '* Check the price: its row is not marked Verified.' }) : null);
}
