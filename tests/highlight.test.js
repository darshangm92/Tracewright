// T42 The colored parts of a code block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { codeParts, HIGHLIGHT_MAX } from '../shared/highlight.js';

const kindOf = (text, language, piece) => (codeParts(text, language).find((p) => p.text === piece) || {}).kind;

test('T42 the parts joined are the text again, in every language', () => {
  const samples = {
    TypeScript: "import { test } from '@playwright/test';\n// note: it's \"open\"\nconst u = 'http://x/y'; /* a\nb */ `t ${u}` + 12.5\n'unclosed\n",
    Python: 'def test_x(page):\n    """Doc\'s text."""\n    page.goto("http://x/#y")  # why\n',
    Java: '@Test void a() { String s = "x\\"y"; }\n', 'C#': 'var a = $"x{b}";\n', JSON: '{"a": [1, true, "b: c"]}', CSV: 'a,b\n1,"2"\n', '': 'plain',
  };
  for (const [lang, text] of Object.entries(samples)) assert.equal(codeParts(text, lang).map((p) => p.text).join(''), text, lang);
});

test('T42 comments, strings, keywords, numbers and calls get their kind', () => {
  const ts = "const a = open('http://x/y', 12); // const";
  assert.equal(kindOf(ts, 'TypeScript', 'const'), 'keyword');
  assert.equal(kindOf(ts, 'TypeScript', 'open'), 'name');
  assert.equal(kindOf(ts, 'TypeScript', "'http://x/y'"), 'string', 'an address is not a comment');
  assert.equal(kindOf(ts, 'TypeScript', '12'), 'number');
  assert.equal(kindOf(ts, 'TypeScript', '// const'), 'comment');
  assert.equal(kindOf('x = "#1"  # one', 'Python', '# one'), 'comment');
  assert.equal(kindOf('{"a": "b"}', 'JSON', '"a"'), 'name');
  assert.equal(kindOf('{"a": "b"}', 'JSON', '"b"'), 'string');
});

test('T42 an unknown language and a very long file stay plain', () => {
  assert.deepEqual(codeParts('if a', 'CSV'), [{ text: 'if a', kind: '' }]);
  assert.equal(codeParts('if '.repeat(HIGHLIGHT_MAX), 'Java').length, 1);
});
