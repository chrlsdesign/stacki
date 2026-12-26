// Goal: the Style panel lists and edits only rules the open page has. It read the global `<style>`
// of every component, so a layout the page does not use offered its `.product-copy` rule: the panel
// showed that rule's width, and an edit changed the layout's file while the canvas stayed as it was.
// Method: the page's own stylesheet elements through the frame's reading (loadedSheetFiles, JSDOM),
// and real stylesheets through the panel's matcher (computeRuleModel) with the files that reading names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test');
fs.mkdirSync(directory, { recursive: true });
const bundle = path.join(directory, 'loaded-sheets.bundle.js');
esbuild.buildSync({
  stdin: {
    contents: [
      "export { parseRegion } from './src/features/style/model/cssRegions';",
      "export { collectRules } from './src/features/style/model/css';",
      "export { computeRuleModel } from './src/features/style/model/cascade';",
      "export { carriersOf, carriedToPage, sameLoadedSheets } from './src/features/style/model/loadedSheets';",
      "export { loadedSheetFiles } from './electron/preload/frameLoadedSheets';",
    ].join('\n'),
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
});
const model = require(bundle);

const PROJECT = '/work/site';
const PAGE_CSS = `${PROJECT}/src/styles/class-box.css`;
const LAYOUT = `${PROJECT}/src/layouts/BaseLayout.astro`;

const filesOf = (head) => model.loadedSheetFiles(new JSDOM(`<head>${head}</head>`, { url: 'http://127.0.0.1:4321/' }).window.document);
const devStyle = (id) => `<style data-vite-dev-id="${id}"></style>`;
const reaches = (sheets, key, loaded, project = PROJECT) => model.carriedToPage(model.carriersOf(sheets, project).get(key), loaded);

test('a rule in a file the page does not load is no rule of the element', async () => {
  const sheets = [
    { key: 'page', path: PAGE_CSS, code: '.product-copy { width: 300px; }' },
    { key: 'layout', path: LAYOUT, code: '.product-copy { width: 500px; }' },
  ];
  const carriers = model.carriersOf(sheets, PROJECT);
  const order = { n: 0 };
  const rules = sheets.flatMap(({ key, code }) =>
    model
      .collectRules(model.parseRegion({ start: 0, end: code.length, css: code, root: undefined }), {
        embedKey: key,
        embedLabel: key,
        fromComponent: false,
        componentName: undefined,
        regionIndex: 0,
        idSeed: key,
        order,
      })
      .map((rule) => ({ ...rule, carriers: carriers.get(key) })),
  );
  const matchedIn = async (loadedSheets) => {
    const target = { rootKey: 'root', view: undefined, domMatched: new Map([['.product-copy', true]]), loadedSheets };
    return (await model.computeRuleModel(rules, target)).base.map((matched) => matched.rule.embedKey);
  };
  assert.deepEqual(await matchedIn([PAGE_CSS]), ['page']);
  assert.deepEqual(await matchedIn([PAGE_CSS, `${LAYOUT}?astro&type=style&index=0&lang.css`]), ['page', 'layout'], 'a page with the layout has both');
  assert.deepEqual(await matchedIn([]), [], 'a page that loads neither has none');
  assert.deepEqual(await matchedIn(undefined), ['page', 'layout'], 'until the page says, nothing is left out');
});

test('a file that arrives inside another one is on the page', () => {
  const sheets = [
    { key: 'site', path: `${PROJECT}/src/styles/site.scss`, code: "@import url('./theme.css') layer(base);\n@use 'parts/buttons';" },
    { key: 'theme', path: `${PROJECT}/src/styles/theme.css`, code: '@import "@/styles/colors.css";\n@import "./theme.css";' },
    { key: 'colors', path: `${PROJECT}/src/styles/colors.css`, code: '/* @import "./unused.css"; */' },
    { key: 'buttons', path: `${PROJECT}/src/styles/parts/_buttons.scss`, code: '' },
    { key: 'unused', path: `${PROJECT}/src/styles/unused.css`, code: '' },
  ];
  const loaded = [`${PROJECT}/src/styles/site.scss`];
  const onPage = sheets.filter((sheet) => reaches(sheets, sheet.key, loaded)).map((sheet) => sheet.key);
  assert.deepEqual(onPage, ['site', 'theme', 'colors', 'buttons']);
});

test('a file that may be on the page unnamed is never left out', () => {
  const inline = { key: 'inline', path: LAYOUT, code: '<style is:global is:inline>\n@import "./deep.css";\n</style>' };
  const open = { key: 'open', path: undefined, code: '@import "../styles/linked.css";' };
  const deep = { key: 'deep', path: `${PROJECT}/src/layouts/deep.css`, code: '' };
  const linked = { key: 'linked', path: `${PROJECT}/src/styles/linked.css`, code: '' };
  for (const key of ['inline', 'open', 'deep', 'linked']) {
    assert.equal(reaches([inline, open, deep, linked], key, []), true, key);
  }
});

test('the page names the file of each stylesheet it holds', () => {
  const head = `${devStyle(PAGE_CSS)}${devStyle(PAGE_CSS)}<style>.x{}</style><link rel="stylesheet" href="/styles/my%20site.css?v=2"><link rel="icon" href="/x.svg">`;
  assert.deepEqual(filesOf(head), [PAGE_CSS, '/styles/my site.css']);
  assert.equal(reaches([{ key: 'public', path: `${PROJECT}/public/styles/my site.css`, code: '' }], 'public', filesOf(head)), true, 'public/ is the site root');
  assert.equal(filesOf('<link rel="stylesheet" href="/_astro/index.abc.css">'), undefined, 'a bundled stylesheet hides its files');
});

test('Windows paths name the same files', () => {
  const sheets = [
    { key: 'page', path: 'F:\\My sites\\one\\src\\styles\\class-box.css', code: '' },
    { key: 'layout', path: 'F:\\My sites\\one\\src\\layouts\\BaseLayout.astro', code: '' },
  ];
  const loaded = ['F:/My sites/one/src/styles/class-box.css'];
  assert.equal(reaches(sheets, 'page', loaded, 'F:\\My sites\\one'), true);
  assert.equal(reaches(sheets, 'layout', loaded, 'F:\\My sites\\one'), false);
});

test('only a different set of files is a change', () => {
  assert.equal(model.sameLoadedSheets(['a', 'b'], ['b', 'a']), true);
  assert.equal(model.sameLoadedSheets(['a'], ['a', 'b']), false);
  assert.equal(model.sameLoadedSheets(undefined, ['a']), false);
  assert.equal(model.sameLoadedSheets(undefined, undefined), true);
});
