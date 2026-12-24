// T36 to T38 The bundled sample journey in the panel: the button that opens it (getting-started card, empty Record tab,
// Settings > Help) and the bar above the tabs that says the sample is open and removes it.
import { sampleParts, partsText, listText, lostByOpening, lostByRemoving } from '../../shared/sample.js';
import { h, setChildren, confirmDialog, announce, toast } from './ui.js';
import { state, sendMessage, savePanel, nav } from './store.js';

/** T36 Is any part of the sample open? */
export const sampleOpen = () => sampleParts(state).length > 0;

/** T36, T37 Open the sample, after a question when that loses something. It shows its test cases first; focus goes to the bar that explains it. */
async function open() {
  const lost = lostByOpening(state);
  if (lost.length && !await confirmDialog('Open the sample journey?', `This replaces ${listText(lost)}. It cannot be undone.${state.results && !state.results.sample ? ' Your current test cases stay in Run history.' : ''}`, 'Open the sample')) return;
  const res = await sendMessage({ type: 'sample:open' });
  if (!res.ok) { toast(res.error); return; }
  await savePanel({ selectedCases: res.caseIds });
  renderSampleBar();
  nav.go('results', 'sample-bar');
}

/** T37 Remove what still is the sample. */
async function remove() {
  const lost = lostByRemoving(state);
  if (lost.length && !await confirmDialog('Remove the sample?', `This also deletes ${listText(lost)}. It cannot be undone.`, 'Remove the sample', true)) return;
  const res = await sendMessage({ type: 'sample:remove' });
  if (!res.ok) { toast(res.error); return; }
  if (res.removed.includes('results')) await savePanel({ selectedCases: [] });
  announce('The sample is removed.');
  document.getElementById('tabpanels').focus();
}

/** T36 The button, for every place that offers the sample. */
export function sampleButton() {
  return h('button', { type: 'button', class: 'btn btn-small', icon: 'open', text: 'Open the sample journey', on: { click: open } });
}

let barKey = '';
/** T38 The bar above the tabs. Rebuilt only when it says something else, so its button keeps the focus. */
export function renderSampleBar() {
  const parts = sampleParts(state);
  const key = parts.join();
  if (key === barKey) return;
  barKey = key;
  const bar = document.getElementById('sample-bar');
  bar.hidden = !parts.length;
  setChildren(bar, parts.length ? [
    h('span', { class: 'bar-text' }, h('strong', { text: 'Sample from a demo app: ' }), `${partsText(parts)}.`),
    h('button', { type: 'button', class: 'btn btn-small', text: 'Remove sample', on: { click: remove } }),
  ] : null);
}
