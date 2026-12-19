#!/usr/bin/env node
// i18n-extract: pulls every user-visible English phrase out of the source: JSX text, UI attributes, string
// literals that read like prose, and template literals (as "text {0} text" patterns).
const fs = require('fs'), path = require('path');
const parser = require('@babel/parser');
const ROOT = path.resolve(__dirname, '..', '..');
// Client source plus the server code whose messages reach the screen
const roots = ['client/src', 'server/routes', 'server/modules', 'server/shared', 'server/socket', 'server/services', 'server/middleware'].map((r) => path.join(ROOT, r));
const PHRASES = path.join(ROOT, 'client/src/i18n/hi-phrases.json');
const SKIP_ATTR = new Set(['className', 'style', 'href', 'src', 'to', 'id', 'key', 'type', 'name', 'value', 'role', 'htmlFor', 'rel', 'target', 'method', 'autoComplete', 'inputMode', 'd', 'viewBox', 'fill', 'stroke', 'path', 'accept', 'layoutId', 'variant', 'size', 'color', 'icon', 'level', 'padding', 'width', 'height', 'position', 'transform', 'xmlns', 'url', 'attribution', 'mode', 'as', 'lang', 'dir', 'tabIndex', 'pattern', 'form', 'cellPadding']);
const SKIP_CALLEE = /^(console\.|logger\.|log\.|debug|warn|require|import|api\.|axios\.|fetch|.*\.(get|post|put|patch|delete|getItem|setItem|removeItem|querySelector|querySelectorAll|addEventListener|removeEventListener|includes|startsWith|endsWith|split|join|replace|match|test|toLocaleString|toLocaleDateString|toLocaleTimeString|emit|on|off|createElement|getContext|setAttribute|matchMedia|open)$|t$|getTranslation$|classNames?|clsx|cn)$/;
const out = new Map();
const add = (s, file, jsx = false) => {
  if (typeof s !== 'string') return;
  const v = s.replace(/\s+/g, ' ').trim();
  if (v.length < 2 || !/[A-Za-z]{2}/.test(v)) return;
  if (/[\u0900-\u097F]/.test(v)) return;                   // already Hindi
  if (/^(https?:|\/|\.\/|#|rgba?\(|var\(|[a-z0-9]+(-[a-z0-9\/.:\[\]%]+)+(\s+[a-z0-9:\/\[\].%-]+)*$)/.test(v)) return; // urls, paths, css classes
  if (/^[a-z_]+(\.[a-z_]+)+$/.test(v)) return;            // i18n keys like nav.dashboard
  if (!jsx && /^[a-z][a-zA-Z0-9]*$/.test(v) && !/\s/.test(v)) return; // camelCase identifiers (plain words in JSX text are UI)
  if (/^[A-Z0-9_]+$/.test(v) && v.length > 1 && v.includes('_')) return; // CONSTANTS
  if (/^\d/.test(v) && !/[a-z]{3}/i.test(v)) return;
  if (/^(px|em|rem|ms|s|deg)$/.test(v)) return;
  if (!out.has(v)) out.set(v, new Set());
  out.get(v).add(file);
};
function calleeName(n) {
  if (!n) return '';
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'MemberExpression') return calleeName(n.object) + '.' + (n.property.name || n.property.value || '');
  return '';
}
function walk(node, file, parent, parentKey) {
  if (!node || typeof node.type !== 'string') return;
  switch (node.type) {
    case 'ImportDeclaration': case 'ExportAllDeclaration': return;
    case 'JSXText': add(node.value, file, true); break;
    case 'JSXAttribute': {
      const name = node.name && (node.name.name || '');
      if (SKIP_ATTR.has(name) || /^on[A-Z]|^data-|Class(Name)?$|Style$|^aria-(hidden|expanded|controls|selected|live|modal|current|activedescendant|labelledby|describedby)$/.test(name)) return;
      break;
    }
    case 'CallExpression': {
      const c = calleeName(node.callee);
      if (SKIP_CALLEE.test(c)) {
        // still collect fallback (3rd arg) of t(key, params, 'Fallback')
        if (/(^|\.)t$|getTranslation$/.test(c) && node.arguments[2] && node.arguments[2].type === 'StringLiteral') add(node.arguments[2].value, file);
        return;
      }
      break;
    }
    case 'ObjectProperty':
      // keys are code; only values can be text
      walk(node.value, file, node, 'value');
      return;
    case 'StringLiteral': {
      if (parent && parent.type === 'JSXAttribute') { add(node.value, file); break; }
      const v = node.value;
      if (/\s/.test(v) || /^[A-Z][a-z]/.test(v)) add(v, file);
      break;
    }
    case 'TemplateLiteral': {
      if (parent && parent.type === 'TaggedTemplateExpression') return;
      const parts = node.quasis.map((q) => q.value.cooked);
      if (parts.join('').match(/\bclass(Name)?\b|\d(px|rem)\b|\b(px|rem)\b|\bbg-|\btext-|<\w|:\s*\d|\/api\//)) { node.expressions.forEach((e) => walk(e, file, node)); return; }
      const tpl = parts.reduce((acc, p, i) => acc + p + (i < node.expressions.length ? `{${i}}` : ''), '');
      if (/[A-Za-z]{3}/.test(parts.join(''))) add(tpl, file);
      node.expressions.forEach((e) => walk(e, file, node));
      return;
    }
  }
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'leadingComments' || k === 'trailingComments') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, file, node, k));
    else if (v && typeof v.type === 'string') walk(v, file, node, k);
  }
}
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return /node_modules|test|prisma|lib\/hydro/.test(p) ? [] : files(p);
    return /\.(jsx?|cjs)$/.test(d.name) ? [p] : [];
  });
}
for (const r of roots) for (const f of (fs.statSync(r).isDirectory() ? files(r) : [r])) {
  try {
    const ast = parser.parse(fs.readFileSync(f, 'utf8'), { sourceType: 'unambiguous', plugins: ['jsx'], errorRecovery: true });
    walk(ast.program, path.relative(ROOT, f));
  } catch (e) { console.error('skip', f, e.message); }
}
// Code, log lines and data-source names are not UI text
const css = /\b\d+(px|rem|em|ms)\b|rgba?\(|\bsolid\b|var\(--|^\(|\?[a-zA-Z_]+=|%5B|\{\d\}\/[a-z{]|\{\d\}[?&]|\{\d\}:[\w{]|\{\d\}\.[a-z]|\{\d\}[a-z_]+$|\[role=|button:not|sans-serif|^[\d\s.,:]+(AM|PM)?\s*IST$|^\d{2} [A-Z][a-z]{2} \d{4}|^[\d.]+\s*(m\/s|m|mm|km|min|%)?$|^[\w-]+\.(csv|ascii|json)$|\{\d\}\.(ascii|csv)|^\{\d\}\/|^\[[\w ]+\]/;
const noisy = (s) => css.test(s) || /(;\s*[{}]|=>|\bfunction\b|uniform |gl_|void main|^\[[A-Za-z]+\]|SELECT |prisma|https?:\/\/|\.(js|jsx|json|png|svg|css)\b|process\.env|^[A-Z_]{3,}=|\$\{|\bnull\b|\bundefined\b|^[\w.]+\(\)|<\/?\w+[^>]*>|^\W+$|^[a-z]+:[a-z]|::)/.test(s) || s.length > 1500;
const list = [...out.keys()].filter((s) => !noisy(s)).sort();
const existing = fs.existsSync(PHRASES) ? JSON.parse(fs.readFileSync(PHRASES, 'utf8')) : {};
const missing = list.filter((s) => !(s in existing));
if (process.argv.includes('--write')) {
  // Add new phrases with an empty Hindi value, keep everything already translated
  // and drop phrases that no longer appear anywhere in the source.
  const inSource = new Set(list);
  const merged = Object.fromEntries(Object.entries(existing).filter(([k]) => inSource.has(k)));
  for (const s of missing) merged[s] = '';
  fs.writeFileSync(PHRASES, JSON.stringify(Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b))), null, 1) + '\n');
}
const untranslated = Object.entries(existing).filter(([, v]) => v === '').length;
const stale = Object.keys(existing).filter((k) => !list.includes(k)).length;
console.log(`${list.length} phrases in the source; ${missing.length} not in hi-phrases.json; ${untranslated} still without Hindi; ${stale} no longer used.`);
if (process.argv.includes('--list')) missing.forEach((s) => console.log('  ' + s));
// CI: fail when new English text has no Hindi line yet
if (process.argv.includes('--strict') && (missing.length || untranslated)) {
  console.error('Run `npm run i18n:update`, then fill in the Hindi for the new lines in client/src/i18n/hi-phrases.json.');
  process.exit(1);
}
