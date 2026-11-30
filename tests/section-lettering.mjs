import assert from 'node:assert/strict';
import {readFileSync, existsSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ts = require('typescript'), React = require('react');
const {renderToStaticMarkup} = require('react-dom/server');
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const exports = {}; cache.set(file, exports);
  vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText, {exports, require: name => {
    if (!name.startsWith('.')) return require(name);
    const base = path.resolve(path.dirname(file), name);
    return load(['', '.tsx', '.ts'].map(ext => base + ext).find(existsSync));
  }});
  return exports;
}
const {SectionLettering} = load(path.resolve('app/section-lettering.tsx'));
const seen = new Set();
for (const section of ['flash', 'custom', 'merch']) {
  const html = renderToStaticMarkup(React.createElement(SectionLettering, {section}));
  assert.doesNotMatch(html, /<text|<image|<foreignObject|https?:/);
  assert.match(html, /viewBox="0 0 \d+ 130"/);
  assert.match(html, /aria-hidden="true"/);
  const glyphs = [...html.matchAll(/data-letter="([A-Z])" d="([^"]+)"/g)];
  assert.equal(glyphs.map(g => g[1]).join(''), section.toUpperCase());
  for (const [, , drawing] of glyphs) {
    assert.ok(!seen.has(drawing), 'Every letter occurrence must have an original outline');
    seen.add(drawing);
  }
  if (process.env.QA_SVG_DIR) writeFileSync(path.join(process.env.QA_SVG_DIR, `${section}.svg`), html.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="548" height="130" style="color:#26251e" '));
}
const {Entry} = load(path.resolve('app/entry.tsx'));
const selected = [], tree = Entry({onChoose: section => selected.push(section)});
for (const button of tree.props.children) button.props.onClick();
assert.deepEqual(selected, ['flash', 'custom', 'merch']);
const html = renderToStaticMarkup(tree);
for (const section of selected) assert.match(html, new RegExp(`<strong class="sr-only">${section.toUpperCase()}</strong>`));
assert.equal([...html.matchAll(/class="section-lettering /g)].length, 3);
const css = readFileSync('app/globals.css', 'utf8');
assert.match(css, /\.entry-title\{[^}]*min-width:0/);
assert.match(css, /\.section-lettering\{[^}]*max-width:100%/);
assert.match(css, /@media\(max-width:700px\)\{\.entry-title \.section-lettering\{width:100%;height:auto/);
console.log('PASS 16 original vector glyphs, accessible labels, three navigation actions, responsive sizing rules; component checks, not browser QA');
