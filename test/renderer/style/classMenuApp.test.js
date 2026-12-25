// Goal: renaming and duplicating a class from the class menu, in the real App: every file
// changes, the open page shows the new class at once, and undo and redo give back the exact
// bytes. A refused name or a class only code gives writes nothing and says why.
//
// Method: the real App in jsdom over a real document host (test/helpers/appGestures.js) on a
// project on disk, with main's own class edits behind the bridge. The Style panel's callbacks
// are driven as its menu drives them; the menu is selectorBox.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { gesture, mountApp, select, undo } = require('../../helpers/appGestures.js');
const { classSourceFiles } = require('../../../dist/electron/project/classSourceFiles.js');
const { duplicateClass, renameClass } = require('../../../dist/electron/properties/classEdits.js');
const { restoreSelectorFiles } = require('../../../dist/electron/properties/selectorRemoval.js');

const SITE = {
  'src/pages/index.astro': '<div class="card is-dark">x</div>\n<style is:global>.card { gap: 1px; }</style>\n',
  'src/components/Hero.astro': "<p class:list={['card']}>x</p>\n",
  'src/styles/site.css': '.card { color: red; }\n',
};

async function openProject(context, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-class-menu-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  for (const [rel, text] of Object.entries({ 'package.json': '{"dependencies":{"astro":"*"}}', ...files })) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), text);
  }
  const page = path.join(root, 'src', 'pages', 'index.astro');
  const scan = { pages: [{ name: 'index.astro', path: page, route: '/' }], components: [], layouts: [], pageFolders: [] };
  const sources = () => classSourceFiles(root, ['src/styles']);
  const bridge = {
    watchProject: async () => ({ ok: true }),
    renameClass: async ({ from, to }) => renameClass(root, { from, to }, await sources()),
    duplicateClass: async ({ classes, to, filePath }) =>
      duplicateClass(root, { classes, to, openFile: path.relative(root, filePath).split(path.sep).join('/') }, await sources()),
    restoreSelectors: async ({ changes, to }) => restoreSelectorFiles(root, changes, to),
  };
  const app = await mountApp(root, { scan }, 'class-menu', { bridge });
  context.after(app.unmount);
  const read = () => Object.fromEntries(Object.keys(files).map((rel) => [rel, fs.readFileSync(path.join(root, rel), 'utf8')]));
  return { app, read };
}

const shownClass = () => __panels.StructurePanel.pageState.model.nodes.find((node) => node.name === 'div').props.class.value;

async function ask(app, name, ...input) {
  let outcome;
  await gesture(app, async () => {
    outcome = await __panels.StylePanel[name](...input);
  });
  return outcome;
}

async function redo(app) {
  await gesture(app, async () => {
    document.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true }));
  });
}

test('a rename changes every file and the open page, in one undo step', async (context) => {
  const { app, read } = await openProject(context, SITE);
  await select(app, [0]);
  assert.deepEqual(await ask(app, 'onRenameClass', 'card', 'tile'), { tag: 'applied' });
  const renamed = Object.fromEntries(Object.entries(SITE).map(([rel, text]) => [rel, text.replaceAll('card', 'tile')]));
  assert.deepEqual(read(), renamed);
  assert.equal(shownClass(), 'tile is-dark');
  assert.match(document.body.textContent, /Renamed card to tile\. Files changed: 3\./);
  await undo(app);
  assert.deepEqual(read(), SITE);
  assert.equal(shownClass(), 'card is-dark');
  await redo(app);
  assert.deepEqual(read(), renamed);
});

test('a name in use is refused and said, with nothing written', async (context) => {
  const { app, read } = await openProject(context, SITE);
  await select(app, [0]);
  assert.equal((await ask(app, 'onRenameClass', 'card', 'is-dark')).tag, 'refused');
  assert.deepEqual(read(), SITE);
  assert.match(document.querySelector('.toast.error').textContent, /“is-dark” already exists/);
});

test('a duplicate brings its styles and takes the class’s place on the element', async (context) => {
  const { app, read } = await openProject(context, SITE);
  await select(app, [0]);
  const outcome = await ask(app, 'onDuplicateClass', ['card'], __panels.StylePanel.node.id);
  assert.deepEqual(outcome, { tag: 'applied', name: 'card-copy' });
  const after = read();
  assert.equal(after['src/styles/site.css'], '.card { color: red; }\n\n.card-copy { color: red; }\n');
  assert.match(after['src/pages/index.astro'], /class="card-copy is-dark"[\s\S]*\.card-copy \{ gap: 1px; \}/);
  assert.equal(after['src/components/Hero.astro'], SITE['src/components/Hero.astro'], 'only this element takes the copy');
  // Two steps: the copied styles, then the element's class.
  await undo(app);
  assert.equal(read()['src/styles/site.css'], SITE['src/styles/site.css']);
  await undo(app);
  assert.deepEqual(read(), SITE);
  assert.equal(shownClass(), 'card is-dark');
});

test('a class only code gives this element is not duplicated', async (context) => {
  const files = { ...SITE, 'src/pages/index.astro': '---\nconst names = "card";\n---\n<div class={names}>x</div>\n' };
  const { app, read } = await openProject(context, files);
  await select(app, [0]);
  assert.equal((await ask(app, 'onDuplicateClass', ['card'], __panels.StylePanel.node.id)).tag, 'refused');
  assert.deepEqual(read(), files);
});
