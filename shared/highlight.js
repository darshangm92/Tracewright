// T42 Splits source code into colored parts for the code blocks. Display only: the parts joined are the text again.

const words = (s) => new Set(s.split(' '));
const KEYWORDS = words('abstract as assert async await bool boolean break byte case catch char class const continue decimal def default del do double elif else enum except export extends False final finally float for foreach from function if implements import in int interface internal is lambda let long namespace new None not null or and pass private protected public raise readonly return static string String super switch this throw throws True true false try type typeof undefined using var void while with yield self');

const NUMBER = String.raw`\b\d[\d_]*(?:\.\d+)?\b`;
const WORD = String.raw`[A-Za-z_$][\w$]*`;
const QUOTED = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'`;
const C_LIKE = new RegExp(String.raw`(?<comment>\/\*[\s\S]*?\*\/|\/\/[^\n]*)|(?<string>"""[\s\S]*?"""|${QUOTED}|${'`'}(?:\\.|[^${'`'}\\])*${'`'})|(?<number>${NUMBER})|(?<word>${WORD})`, 'g');
const PYTHON = new RegExp(String.raw`(?<comment>#[^\n]*)|(?<string>"""[\s\S]*?"""|'''[\s\S]*?'''|${QUOTED})|(?<number>${NUMBER})|(?<word>${WORD})`, 'g');
const RULES = { TypeScript: C_LIKE, JavaScript: C_LIKE, Java: C_LIKE, 'C#': C_LIKE, JSON: C_LIKE, Python: PYTHON };

/** Longer files stay plain: thousands of elements would slow the panel down. */
export const HIGHLIGHT_MAX = 100_000;

/**
 * @param {string} text
 * @param {string} language a name of LANGUAGE_INFO, or 'JSON'; anything else stays plain
 * @returns {{text:string, kind:''|'comment'|'string'|'number'|'keyword'|'name'}[]} `name`: a function that is called, or a JSON key
 */
export function codeParts(text, language) {
  const rule = RULES[language];
  if (!rule || text.length > HIGHLIGHT_MAX) return [{ text, kind: '' }];
  const out = [];
  const add = (t, kind) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += t;
    else out.push({ text: t, kind });
  };
  let at = 0;
  for (const m of text.matchAll(rule)) {
    add(text.slice(at, m.index), '');
    at = m.index + m[0].length;
    const g = m.groups;
    let kind = '';
    if (g.comment) kind = 'comment';
    else if (g.string) kind = language === 'JSON' && /^\s*:/.test(text.slice(at, at + 20)) ? 'name' : 'string';
    else if (g.number) kind = 'number';
    else if (KEYWORDS.has(m[0])) kind = 'keyword';
    else if (text[at] === '(') kind = 'name';
    add(m[0], kind);
  }
  add(text.slice(at), '');
  return out;
}
