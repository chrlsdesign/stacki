// Goal: the style guide shows a site's variables under the right heading, in the theme they belong to, and never as markup
// of their own; only its own frame's messages are read; and the site's buttons are found by name.
// Method: a stylesheet like a Lumos site's read by the real variable reader, through the guide's model and markup; the
// generated page's text; and the whole window in jsdom, with the frame's messages sent by hand.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/style-guide');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'guide.cjs');
buildSync({
  stdin: {
    contents: `
      export { default as StyleGuideWindow } from './src/features/styleGuide/StyleGuideWindow';
      export * from './src/features/styleGuide/styleGuideModel';
      export * from './src/features/styleGuide/styleGuideMarkup';
      export * from './src/features/styleGuide/styleGuideFrame';
      export { useRevealedVariable } from './src/features/variables/useRevealedVariable';
      export { isButton } from './src/app/shell/styleGuideButtons';
      export { parseCSSVariables } from './src/ipc/variablesBridge';
      export { readVariables } from './electron/project/cssVarModel';
    `,
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client', 'typescript', 'electron', 'postcss', '@astrojs/compiler'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});
const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  global[name] = name === 'window' ? dom.window : dom.window[name];
}
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const guide = require(output);

const CSS = `:root {
  /* Swatches */
  --light-100: #ffffff;
  --dark-900: #1f1d1e;
  /* Typography */
  --primary-family: "Inter", sans-serif;
  --letter-spacing-tight: -0.03em;
  --h1: 3rem;
  --h1-line-height: 1.1;
  --h1-font-family: var(--primary-family);
  --h1-margin-top: 2rem;
  /* Spacing */
  --space-1: 0.5rem;
  --radius-main: 1rem;
  --hover-duration: 200ms;
}
:root,
.theme-light {
  --background: var(--light-100);
  --text: var(--dark-900);
}
.theme-dark {
  --background: var(--dark-900);
  --text: var(--light-100);
}
`;

function snapshotOf(files) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-style-guide-'));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(project, name)), { recursive: true });
    fs.writeFileSync(path.join(project, name), text);
  }
  const parsed = guide.parseCSSVariables(JSON.parse(JSON.stringify(guide.readVariables(project))));
  fs.rmSync(project, { recursive: true, force: true });
  assert.ok(parsed.ok);
  return parsed.value;
}
const names = (variables) => variables.map(({ name }) => name);

test('each variable is under the heading it is for', () => {
  const model = guide.styleGuideModel(snapshotOf({ 'src/styles/base.css': CSS }));
  assert.deepEqual(names(model.fonts), ['--primary-family'], 'a text style’s own font is part of that style');
  assert.deepEqual(names(model.spacing), ['--space-1'], 'neither letter spacing nor a text style’s margin');
  assert.deepEqual(names(model.radius), ['--radius-main']);
  assert.deepEqual(
    model.textStyles.map(({ variable, properties }) => [variable.name, properties]),
    [
      [
        '--h1',
        [
          ['line-height', '--h1-line-height'],
          ['font-family', '--h1-font-family'],
        ],
      ],
    ],
  );
  assert.deepEqual(
    model.colors.map(({ theme, sections }) => [theme?.scope.value, sections.map(({ title, variables }) => [title, names(variables)])]),
    [
      [undefined, [['Swatches', ['--light-100', '--dark-900']]]],
      ['theme-light', [[undefined, ['--background', '--text']]]],
      ['theme-dark', [[undefined, ['--background', '--text']]]],
    ],
  );
  assert.deepEqual(
    model.themes.map(({ scope, background, text }) => [scope.value, background, text]),
    [
      ['theme-light', '--background', '--text'],
      ['theme-dark', '--background', '--text'],
    ],
  );
});

test('names with a group in them, `Color/background` and `Type/h1`, are told apart as well', () => {
  const css = `:root { --type--h1: 3rem; --type--h1-line-height: 1.1; --spacing--lg: 2rem; }
.theme-light { --color--background: #fff; --color--text: #000; }
.theme-dark { --color--background: #000; --color--text: #fff; }`;
  const model = guide.styleGuideModel(snapshotOf({ 'src/styles/base.css': css }));
  assert.deepEqual(names(model.spacing), ['--spacing--lg']);
  assert.deepEqual(
    model.textStyles.map(({ variable }) => [variable.name, variable.label]),
    [['--type--h1', 'type / h1']],
  );
  assert.deepEqual(
    model.themes.map(({ background, text }) => [background, text]),
    [
      ['--color--background', '--color--text'],
      ['--color--background', '--color--text'],
    ],
  );
});

test('a theme no class or attribute gives has its values written on the sample', () => {
  const css = ':root { --background: #fff; }\n@media (prefers-color-scheme: dark) { :root { --background: #000; } }\n';
  const { colors } = guide.styleGuideModel(snapshotOf({ 'src/styles/base.css': css }));
  assert.deepEqual(colors.at(-1).theme.scope, { kind: 'values', values: [['--background', '#000']] });
});

test('one page’s own variables are not the site’s', () => {
  const page = '<p>Hi</p>\n<style>\n:root { --mine: #123456; }\n</style>\n';
  const model = guide.styleGuideModel(snapshotOf({ 'src/pages/index.astro': page }));
  assert.deepEqual(model.colors, []);
  assert.match(guide.styleGuideMarkup(model), /No variables yet/);
});

test('names and values are text, never markup, and a site without text styles shows its headings', () => {
  const variable = { name: '--a', label: '<img src=x>', reference: undefined, file: '"><b>', group: 0 };
  const none = { colors: [], themes: [], textStyles: [], fonts: [], spacing: [], radius: [], shadows: [], gradients: [] };
  const theme = { label: 'T', scope: { kind: 'values', values: [['--a', 'url("x")']] }, background: undefined, text: undefined };
  const html = guide.styleGuideMarkup({ ...none, colors: [{ theme, sections: [{ title: '</sg-heading>', variables: [variable] }] }] });
  const page = new JSDOM(html).window.document;
  assert.equal(page.querySelectorAll('img, b').length, 0);
  assert.equal(page.querySelector('sg-theme').style.getPropertyValue('--a'), 'url("x")');
  assert.equal(page.querySelector('[data-sg-file]').getAttribute('data-sg-file'), '"><b>');
  assert.deepEqual(
    ['h1', 'p'].map((tag) => page.querySelectorAll(tag).length),
    [1, 1],
  );
});

test('only the guide’s own messages are read', () => {
  const type = 'stacki:style-guide-pick';
  assert.deepEqual(guide.frameMessage({ type, file: 'a.css', group: 1, name: '--a' }), { kind: 'pick', file: 'a.css', group: 1, name: '--a' });
  for (const other of [
    undefined,
    'x',
    { type: 'avb:select' },
    { type },
    { type, file: 1, group: 1 },
    { type, file: 'a.css', group: -1 },
    { type, file: 'a.css', group: NaN },
  ]) {
    assert.equal(guide.frameMessage(other), undefined);
  }
});

test('buttons are found by name, and what goes around them is not one', () => {
  const found = ['Button', 'CtaButton', 'Btn', 'ButtonWrapper', 'ButtonGroup', 'Card'].filter((name) => guide.isButton({ name }));
  assert.deepEqual(found, ['Button', 'CtaButton', 'Btn']);
  assert.equal(guide.isButton({ name: 'Button', origin: { kind: 'package', importPath: 'kit/Button.astro' } }), false);
});

test('the Variables sheet scrolls to the picked variable, once for each press', async () => {
  const shown = [];
  let searches = 0;
  const clear = () => (searches += 1);
  dom.window.Element.prototype.scrollIntoView = function () {
    shown.push(this.id);
  };
  dom.window.Element.prototype.animate = () => undefined;
  dom.window.document.elementFromPoint = () => document.getElementById(shown.at(-1));
  const Panel = ({ selected, names: listed }) => {
    guide.useRevealedVariable(selected, clear);
    const rows = listed.map((name) =>
      React.createElement('div', { key: name, id: name, className: 'vars-cell-host' }, React.createElement('i', { 'data-variable': name })),
    );
    return React.createElement('div', { className: 'vars-view' }, rows);
  };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const render = (selected, listed) => act(async () => root.render(React.createElement(Panel, { selected, names: listed })));
  const pick = { file: 'a.css', index: 0, name: '--b' };
  await render(pick, ['--a']);
  assert.deepEqual(shown, [], 'its row is not there yet');
  await render(pick, ['--a', '--b']);
  await render(pick, ['--a', '--b', '--c']);
  assert.deepEqual(shown, ['--b'], 'a later read does not pull the sheet back');
  await render({ ...pick }, ['--a', '--b']);
  await render({ file: 'a.css', index: 0 }, ['--a', '--b']);
  assert.deepEqual(shown, ['--b', '--b']);
  assert.equal(searches, 2, 'a search that could hide it is cleared');
  await act(async () => root.unmount());
  host.remove();
});

test('the window sends the guide when its page is ready, again when a variable is added, and takes its page away', async () => {
  const root = createRoot(document.getElementById('root'));
  const before = snapshotOf({ 'src/styles/base.css': CSS });
  const after = snapshotOf({ 'src/styles/base.css': CSS.replace('--dark-900: #1f1d1e;', '--dark-900: #1f1d1e;\n  --accent: #0044cc;') });
  const calls = [];
  const openPage = async () => ({ url: 'http://localhost/guide', close: () => calls.push('page closed') });
  const render = (value, { open } = { open: openPage }) =>
    act(async () =>
      root.render(
        React.createElement(guide.StyleGuideWindow, {
          variables: { kind: 'ready', value },
          openPage: open,
          onPick: (selection) => calls.push(selection),
          onClose: () => calls.push('closed'),
        }),
      ),
    );
  await render(before);
  const frame = document.querySelector('.style-guide-window iframe').contentWindow;
  const sent = [];
  frame.postMessage = (message) => sent.push(message.html);
  const say = (data, source = frame) => act(async () => window.dispatchEvent(new dom.window.MessageEvent('message', { data, source })));
  await say({ type: 'stacki:style-guide-ready' });
  assert.match(sent.at(-1), /--dark-900/);
  await render(after);
  assert.match(sent.at(-1), /--accent/);
  await say({ type: 'stacki:style-guide-pick', file: 'src/styles/base.css', group: 0, name: '--accent' });
  await say({ type: 'stacki:style-guide-pick', file: 'src/styles/gone.css', group: 0, name: '--accent' });
  await say({ type: 'stacki:style-guide-close' }, window);
  assert.deepEqual(calls, [{ file: 'src/styles/base.css', index: 0, name: '--accent' }]);
  await say({ type: 'stacki:style-guide-close' });
  assert.equal(calls.at(-1), 'closed');
  await render(after, { open: undefined });
  assert.equal(calls.at(-1), 'page closed');
  assert.match(document.querySelector('.style-guide-window').textContent, /Start the preview/);
  await act(async () => root.unmount());
});
