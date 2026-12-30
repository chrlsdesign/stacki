// Goal: the Settings group has an ID box between Class and Style. It writes the
// tag's `id`, tidied to a word HTML accepts, takes the attribute out when it is
// emptied, and an id is shown once: in the box, never also as an attribute row.
// A component that declares its own `id` prop keeps it among its props.
// Method: the real PropsPanel is mounted in jsdom over a page parsed by the
// built parser. Every write goes through the app's own gesture (propsGesture)
// and the planner (previewEdits), and the file's bytes are compared exactly;
// the panel is then drawn again from the new bytes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test, afterEach } = require('node:test');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');
const { parsePage } = require('#dist/electron/parse/astroParser.js');
const { parsePageResult } = require('#dist/shared/page/pageNode.js');
const { previewEdits } = require('#dist/electron/documents/editPreview.js');
const { NODE_PROJECTOR } = require('#dist/electron/documents/documentDisk.js');

const directory = repoPath('node_modules/.stacki-test/id-field');
fs.mkdirSync(directory, { recursive: true });
const entry = path.join(directory, 'entry.js');
fs.writeFileSync(
  entry,
  [
    `export { default as PropsPanel } from ${JSON.stringify(repoPath('src/features/props/PropsPanel.tsx'))};`,
    `export { propsGesture } from ${JSON.stringify(repoPath('src/editor/editGestures.ts'))};`,
    `export { nodeRefIn } from ${JSON.stringify(repoPath('src/editor/pageEdits.ts'))};`,
  ].join('\n'),
);
const output = path.join(directory, 'bundle.cjs');
buildSync({
  entryPoints: [entry],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty', '.svg': 'text', '.png': 'file' },
  logLevel: 'silent',
});
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' });
global.window = dom.window;
global.document = dom.window.document;
for (const name of ['Node', 'Element', 'HTMLElement', 'MutationObserver', 'DOMRect', 'Window', 'HTMLInputElement', 'HTMLTextAreaElement']) {
  global[name] = dom.window[name];
}
global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
global.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
global.IS_REACT_ACT_ENVIRONMENT = true;
global.ResizeObserver = dom.window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
dom.window.Range.prototype.getClientRects = () => [];
dom.window.HTMLElement.prototype.scrollIntoView = () => {};
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = React;
const app = require(output);
require('../../helpers/popupDom.js').installPopupDOM(dom.window);

const CLASS = { name: 'class', type: 'string', optional: true };

let mounted;
afterEach(async () => {
  if (mounted) {
    await act(async () => mounted.unmount());
    mounted = undefined;
  }
});

// A page held as bytes, with the panel drawn over its first tag and every write applied to those bytes.
async function openPage(source, options = {}) {
  const page = { source };
  const container = document.getElementById('root');
  container.replaceChildren();
  mounted = createRoot(container);
  const read = () => {
    const parsed = parsePageResult(parsePage(page.source, { locs: true }));
    assert.equal(parsed.editable, true, page.source);
    return parsed.model;
  };
  const tagOf = (model) => model.nodes.find((node) => node.kind === 'component' || node.kind === 'element');
  const write = (patch, placements) => {
    const model = read();
    const gesture = app.propsGesture(tagOf(model).id, patch, { coalesceKey: undefined, urgency: true, placements });
    const bytes = Buffer.from(page.source);
    const origin = { checksum: NODE_PROJECTOR.hash(bytes), source: page.source, model };
    const edits = gesture.request((id) => app.nodeRefIn(origin, id), origin);
    const planned = previewEdits('/site/src/pages/index.astro', bytes, origin.checksum, edits);
    assert.equal(planned.ok, true, JSON.stringify(planned));
    page.source = Buffer.from(planned.value.bytes).toString('utf8');
  };
  const draw = async () => {
    const model = read();
    const context = { frontmatter: model.extraFrontmatter, imports: model.imports, ancestorHeads: [] };
    await act(async () =>
      mounted.render(
        React.createElement(app.PropsPanel, {
          node: tagOf(model),
          schema: options.schema ?? [CLASS],
          allowAttrs: options.allowAttrs ?? true,
          bindContext: context,
          loopContext: context,
          onSetProp: (name, value, _immediate, placements) => write({ [name]: value }, placements),
          onSetProps: (_id, patch, placements) => write(patch, placements),
          onRenameProp: () => {},
          onSetText: () => {},
          onSetContent: () => {},
          onSetInline: () => {},
        }),
      ),
    );
  };
  await draw();
  const labels = () => [...container.querySelectorAll('.prop-label')].map((label) => label.textContent.trim());
  return {
    page,
    draw,
    labels,
    rows: () => [...container.querySelectorAll('.attr-row .attr-name')].map((row) => row.textContent),
    input: () => container.querySelector('[data-prop-name="id"]')?.closest('.props-field')?.querySelector('input'),
    label: () => container.querySelector('[data-prop-name="id"] .prop-label'),
  };
}

async function type(input, text) {
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

test('the box sits between class and style, empty on an element with no id', async () => {
  const panel = await openPage('<div class="test">Hi</div>\n');
  const settings = panel.labels().filter((label) => ['class', 'id', 'style'].includes(label));
  assert.deepEqual(settings, ['class', 'id', 'style']);
  assert.equal(panel.input().value, '');
  assert.equal(panel.label().classList.contains('set'), false);
});

test('typing writes the id, and emptying the box takes the attribute out', async () => {
  const source = '<div class="test">Hi</div>\n';
  const panel = await openPage(source);
  await type(panel.input(), 'hero');
  assert.equal(panel.page.source, '<div class="test" id="hero">Hi</div>\n');
  await panel.draw();
  assert.equal(panel.input().value, 'hero');
  await type(panel.input(), '');
  assert.equal(panel.page.source, source, 'the file is byte for byte as before');
});

test('a leading # and spaces are tidied into an id HTML accepts', async () => {
  const panel = await openPage('<div>Hi</div>\n');
  await type(panel.input(), '#our work');
  assert.equal(panel.page.source, '<div id="our-work">Hi</div>\n');
  const untouched = await openPage('<div>Hi</div>\n');
  await type(untouched.input(), '#');
  assert.equal(untouched.page.source, '<div>Hi</div>\n', 'a lone # names nothing');
});

test('the box keeps the words as typed until it is left, so its own undo still works', async () => {
  const panel = await openPage('<div>Hi</div>\n');
  const box = panel.input();
  const steps = [
    ['hero', '<div id="hero">Hi</div>\n'],
    ['hero ', '<div id="hero">Hi</div>\n'],
    ['hero b', '<div id="hero-b">Hi</div>\n'],
    ['hero ', '<div id="hero">Hi</div>\n'],
    ['hero b', '<div id="hero-b">Hi</div>\n'],
  ];
  for (const [text, file] of steps) {
    await type(panel.input(), text);
    assert.equal(panel.page.source, file);
    await panel.draw();
    assert.equal(panel.input(), box, 'the same text box');
    assert.equal(box.value, text, 'not rewritten between keys');
  }
  await act(async () => box.blur());
  assert.equal(box.value, 'hero-b', 'left, it shows the id as written');
});

test('an id set from elsewhere while the box has typed words shows at once', async () => {
  const panel = await openPage('<div>Hi</div>\n');
  await type(panel.input(), 'hero b');
  panel.page.source = '<div id="other">Hi</div>\n';
  await panel.draw();
  assert.equal(panel.input().value, 'other');
});

test('an id already in the file shows in the box and not as an attribute row too', async () => {
  const panel = await openPage('<div id="about" data-kind="a">Hi</div>\n');
  assert.equal(panel.input().value, 'about');
  assert.deepEqual(panel.rows(), ['data-kind']);
});

test('an id written as code stays code', async () => {
  const source = '---\nconst slug = "a";\n---\n<div id={slug}>Hi</div>\n';
  const panel = await openPage(source);
  assert.deepEqual(panel.rows(), []);
  assert.equal(panel.input() ?? undefined, undefined, 'no plain text box over code');
  assert.equal(panel.page.source, source);
});

test('beside {...rest} a new id goes before it, so an instance can still set its own', async () => {
  const source = '---\nconst { ...rest } = Astro.props;\n---\n<div {...rest}>Hi</div>\n';
  const panel = await openPage(source);
  await type(panel.input(), 'hero');
  assert.equal(panel.page.source, source.replace('<div {...rest}>', '<div id="hero" {...rest}>'));
});

test('a component gets the box when it passes attributes on, unless it declares id itself', async () => {
  const source = `---\nimport Card from '../components/Card.astro';\n---\n<Card />\n`;
  const passes = await openPage(source);
  await type(passes.input(), 'team');
  assert.equal(passes.page.source, source.replace('<Card />', '<Card id="team" />'));

  const closed = await openPage(source, { allowAttrs: false });
  assert.equal(closed.labels().includes('id'), false, 'the component would ignore it');

  const declares = await openPage(source, { schema: [{ name: 'id', type: 'string', optional: true }, CLASS] });
  const labels = declares.labels();
  assert.equal(labels.filter((label) => label === 'id').length, 1, 'one box, its own prop');
  assert.ok(labels.indexOf('id') < labels.indexOf('class'), 'among the component’s props');
});

test('a slot keeps a hand-written id among its attributes and gets no box', async () => {
  const panel = await openPage('<slot id="x" />\n');
  assert.equal(panel.input() ?? undefined, undefined);
  assert.deepEqual(panel.rows(), ['id']);
});
