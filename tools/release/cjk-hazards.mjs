// Code that decides with Chinese text: a Chinese literal used for part of a string (includes,
// startsWith, split, indexOf, replace, match ...), joined with + , as a template with ${} that is
// compared or looked up, a Chinese name of a property, a Chinese regular expression, or a whole
// Chinese literal compared with === / switch / used as a key. The game's logic is to use English ids;
// Chinese belongs in the word table (src/i18n/zh.ts) and on screens and tools for developers.
// tests/cjk-hazards.test.ts lists what it finds against its allowed list.
//
//   node tools/release/cjk-hazards.mjs [--json]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst, transformWithOxc } from 'vite';

const CJK = /[\u3400-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/;
const PARTIAL = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'lastIndexOf', 'split', 'replace', 'replaceAll', 'match', 'matchAll', 'search', 'slice', 'substring', 'substr', 'charAt', 'charCodeAt', 'codePointAt', 'at', 'padStart', 'padEnd', 'localeCompare', 'normalize']);
const isCjkLit = (n) => n && ((n.type === 'Literal' && typeof n.value === 'string' && CJK.test(n.value)) || (n.type === 'TemplateLiteral' && n.quasis.some((q) => CJK.test(q.value.cooked ?? q.value.raw))));

function walk(node, visit, parent = null) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const c of node) walk(c, visit, parent);
    return;
  }
  if (typeof node.type === 'string') {
    node.parent = parent;
    visit(node);
  }
  for (const k in node) if (k !== 'parent' && node[k] && typeof node[k] === 'object') walk(node[k], visit, typeof node.type === 'string' ? node : parent);
}

/** What one source file (TS or JS) has: [{ kind, text, line, ctx }]. */
export async function scanCode(src, file = '') {
  let js = src;
  if (/\.tsx?$/.test(file)) {
    try {
      js = (await transformWithOxc(src, file, { lang: 'ts', sourcemap: false })).code;
    } catch (e) {
      return [{ kind: 'parse-error', text: String(e).slice(0, 80), line: 0, ctx: '' }];
    }
  }
  let ast;
  try {
    ast = parseAst(js);
  } catch (e) {
    return [{ kind: 'parse-error', text: String(e).slice(0, 80), line: 0, ctx: '' }];
  }
  const out = [];
  const lineOf = (pos) => js.slice(0, pos).split('\n').length;
  const ctxOf = (n) => js.slice(n.start, n.end).replace(/\s+/g, ' ').slice(0, 140);
  const textOf = (n) => (n.type === 'Literal' ? n.value : n.quasis.map((q) => q.value.cooked ?? q.value.raw).join('${}'));
  // (lines as in the source: the types taken out move them; the first place the text is in)
  const srcLine = (t, fallback) => {
    const i = src.indexOf(t.slice(0, 12));
    return i >= 0 ? src.slice(0, i).split('\n').length : fallback;
  };
  const add = (kind, lit, around) => {
    const text = textOf(lit);
    out.push({ kind, text: text.slice(0, 60), line: srcLine(text, lineOf(lit.start)), ctx: ctxOf(around) });
  };
  const keyUse = (p, n) => p?.type === 'CallExpression' && p.callee?.type === 'MemberExpression' && /^(get|has|set|delete)$/.test(p.callee.property?.name ?? '') && p.arguments[0] === n;
  walk(ast, (n) => {
    if (n.type === 'Literal' && n.regex && CJK.test(n.regex.pattern)) out.push({ kind: 'regex', text: n.regex.pattern.slice(0, 60), line: lineOf(n.start), ctx: ctxOf(n.parent ?? n) });
    if ((n.type === 'Property' && !n.computed && n.key?.type === 'Identifier' && CJK.test(n.key.name)) || (n.type === 'MemberExpression' && !n.computed && n.property?.type === 'Identifier' && CJK.test(n.property.name))) {
      const id = n.type === 'Property' ? n.key : n.property;
      out.push({ kind: 'identkey', text: id.name, line: lineOf(id.start), ctx: ctxOf(n) });
    }
    if (!isCjkLit(n)) return;
    const p = n.parent;
    // the literal as the thing worked on: '中文'.includes(x), '中文'.length, '中文'[0]
    if (p?.type === 'MemberExpression' && p.object === n) {
      const name = p.computed ? '[]' : p.property?.name;
      if (p.computed || name === 'length' || PARTIAL.has(name)) {
        add('partial', n, p.parent ?? p);
        return;
      }
    }
    // as the argument: x.includes('中文'), x.split('、')
    if (p?.type === 'CallExpression' && p.arguments.includes(n) && p.callee?.type === 'MemberExpression' && !p.callee.computed && PARTIAL.has(p.callee.property?.name)) {
      add('partial', n, p);
      return;
    }
    // in an array that is gone through with .some / .find (x => s.includes(x)) later in the file
    if (p?.type === 'ArrayExpression') {
      const decl = p.parent?.type === 'VariableDeclarator' ? p.parent.id?.name : p.parent?.type === 'NewExpression' && p.parent.parent?.type === 'VariableDeclarator' ? p.parent.parent.id?.name : null;
      if (decl && new RegExp(`\\b${decl}\\s*\\.\\s*(some|every|find|filter|findIndex)\\s*\\([^;]*?=>[^;]*\\.(${[...PARTIAL].join('|')})\\(`).test(js)) {
        add('partial', n, p.parent);
        return;
      }
    }
    if (p?.type === 'BinaryExpression' && p.operator === '+') {
      add('concat', n, p);
      return;
    }
    // a whole Chinese literal compared or used as a key
    if (n.type === 'Literal' && ((p?.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)) || p?.type === 'SwitchCase' || keyUse(p, n) || (p?.type === 'MemberExpression' && p.computed && p.property === n))) {
      add('eq', n, p);
      return;
    }
    if (n.type === 'TemplateLiteral' && n.expressions.length) {
      const use = (p?.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)) || (p?.type === 'MemberExpression' && p.computed && p.property === n) || p?.type === 'SwitchCase' || keyUse(p, n) ? p : null;
      if (use) add('template', n, use);
    }
  });
  return out;
}

/** Every file under src/ with Chinese in it, but the word table. */
export async function scanSrc(root) {
  const res = [];
  const go = async (dir) => {
    for (const n of readdirSync(dir)) {
      const f = join(dir, n);
      if (statSync(f).isDirectory()) {
        await go(f);
        continue;
      }
      const rel = relative(root, f).split('\\').join('/');
      if (!/\.(ts|js|mjs)$/.test(n) || /\.d\.ts$/.test(n) || rel === 'src/i18n/zh.ts') continue;
      const src = readFileSync(f, 'utf8');
      if (!CJK.test(src)) continue;
      for (const h of await scanCode(src, f)) res.push({ file: rel, ...h });
    }
  };
  await go(join(root, 'src'));
  return res;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await scanSrc(resolve(fileURLToPath(import.meta.url), '../../..'));
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else for (const h of r) console.log(`${h.kind}\t${h.file}:${h.line}\t${JSON.stringify(h.text)}\t${h.ctx}`);
  console.error(`${r.length} found`);
}
