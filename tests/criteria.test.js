import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStory, traceability, dropUnknownCriteria } from '../shared/criteria.js';

test('GEN-10 story and criteria: AC, Given and numbered lines start criteria; others continue them', () => {
  const p = parseStory([
    'As a sales rep I want to apply discounts',
    'so that I can close deals.',
    '',
    'Given a quote with one line',
    'When I set Additional Disc. to 60',
    'Then an approval is required',
    '2. The net total is recalculated',
    '- after Calculate',
    'AC 7: Discounts above 50% are flagged',
  ].join('\n'));
  assert.equal(p.story, 'As a sales rep I want to apply discounts\nso that I can close deals.');
  assert.deepEqual(p.criteria, [
    { id: 'AC-1', text: 'Given a quote with one line When I set Additional Disc. to 60 Then an approval is required' },
    { id: 'AC-2', text: 'The net total is recalculated after Calculate' },
    { id: 'AC-3', text: 'Discounts above 50% are flagged' },
  ]);
});

test('GEN-10 the user\'s own AC numbers are kept when every criterion has a unique one', () => {
  const p = parseStory('AC1: Save works\nAC-4 Cancel discards\nac 9) Errors show');
  assert.deepEqual(p.criteria.map((c) => c.id), ['AC-1', 'AC-4', 'AC-9']);
  const dup = parseStory('AC1: a\nAC1: b');
  assert.deepEqual(dup.criteria.map((c) => c.id), ['AC-1', 'AC-2']);
  assert.deepEqual(parseStory('').criteria, []);
  assert.equal(parseStory('Acceptance criteria:').criteria.length, 0);
});

test('GEN-10 EXP-06 traceability and GEN-05 unknown criterion ids', () => {
  const criteria = [{ id: 'AC-1', text: 'a' }, { id: 'AC-2', text: 'b' }];
  const cases = [{ id: 'TC-001', acceptanceCriteria: ['AC-1', 'AC-9'] }, { id: 'TC-002', acceptanceCriteria: ['AC-1'] }];
  const t = traceability(criteria, cases);
  assert.deepEqual(t.rows[0].cases, ['TC-001', 'TC-002']);
  assert.deepEqual(t.uncovered, ['AC-2']);
  const d = dropUnknownCriteria(cases, criteria);
  assert.equal(d.removed, 1);
  assert.deepEqual(d.cases[0].acceptanceCriteria, ['AC-1']);
  assert.equal(d.cases[1], cases[1]);
});
