// Math typed into the panel's fields.
//
//   node test/renderer/style/sizeMathFields.test.js
//
// Goal: `190/16rem` and Enter writes `11.875rem`, shows it, and keeps the focus with the
// caret at the end; leaving the field does the same; the half-typed math is never written.
//
// Method: the real Size section and a bare field in jsdom. Size is typed into through its token
// editor, the field a person types in; the other through its plain input, the other kind of
// field. What setProp receives is what would reach the file. The math itself is pinned in
// sizeMath.test.ts.

const fs = require('fs');
const path = require('path');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const failures = [];
let checked = 0;
const check = (what, actual, expected) => {
  checked++;
  if (actual !== expected) {
    failures.push(`  ${what}\n    expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
};

(async () => {
  const esbuild = require('esbuild');
  const buildDirectory = repoPath('node_modules/.stacki-test');
  fs.mkdirSync(buildDirectory, { recursive: true });
  const bundlePath = path.join(buildDirectory, 'size-math-fields.bundle.js');
  await esbuild.build({
    stdin: {
      contents: `
        export { default as SizeSection } from './src/features/style/SizeSection'
        export { default as VariableConnect } from './src/features/style/VariableConnect'
        export { commitInPlace } from './src/features/style/model/commitStyleInPlace'
      `,
      resolveDir: ROOT,
      loader: 'tsx',
    },
    outfile: bundlePath,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });

  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><div id="size"></div><div id="bare"></div>', { pretendToBeVisual: true });
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  for (const name of ['Node', 'Element', 'HTMLElement', 'HTMLInputElement', 'MutationObserver', 'InputEvent']) {
    global[name] = dom.window[name];
  }
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  dom.window.avb = { listAssets: async () => ({ entries: [] }), onCssChanged: () => () => {}, listCssVars: async () => [] };

  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const { SizeSection, VariableConnect, commitInPlace } = require(bundlePath);

  const committed = [];
  const last = () => committed[committed.length - 1];
  await act(async () => {
    createRoot(document.getElementById('size')).render(
      React.createElement(SizeSection, {
        read: () => undefined, // Nothing set: every field starts empty.
        busy: false,
        setProp: (prop, value) => committed.push(`${prop}=${value}`),
        clearProp: (prop) => committed.push(`${prop}=cleared`),
        liveSetProp: () => {},
        onProvenance: () => {},
        onSelectSelector: () => {},
      }),
    );
  });

  // The token editor, which stands over the input in nearly every field.
  const input = document.querySelector('input[data-prop="max-width"]');
  const editor = input.closest('.embed-editor_varconnect').querySelector('.embed-editor_varconnect-editor');
  const typeInEditor = async (text) => {
    await act(async () => {
      editor.focus();
      editor.textContent = text;
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      editor.dispatchEvent(new dom.window.InputEvent('input', { bubbles: true }));
    });
  };
  const enter = async (element) => {
    await act(async () => {
      element.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    });
  };

  await typeInEditor('190/16rem');
  check('typing alone writes nothing', committed.length, 0);
  await enter(editor);
  check('Enter writes the answer', last(), 'max-width=11.875rem');
  check('and only the answer', committed.length, 1);
  check('the field shows it', editor.textContent, '11.875rem');
  check('and keeps the focus', document.activeElement === editor, true);

  await typeInEditor('100/3%');
  await enter(editor);
  check('an answer longer than what was typed is written', last(), 'max-width=33.33333%');
  // Typing at the caret shows where it is: after the whole answer.
  const caret = window.getSelection().getRangeAt(0);
  const beforeCaret = document.createRange();
  beforeCaret.selectNodeContents(editor);
  beforeCaret.setEnd(caret.startContainer, caret.startOffset);
  check('and the caret stays at the end', beforeCaret.toString(), '33.33333%');

  await typeInEditor('10/0px');
  await enter(editor);
  check('a division by zero writes the earlier value', last(), 'max-width=33.33333%');
  check('and shows it', editor.textContent, '33.33333%');

  await typeInEditor('calc(190 / 16 * 1rem)');
  await enter(editor);
  check('calc() is written as typed', last(), 'max-width=calc(190 / 16 * 1rem)');

  await typeInEditor('32/16rem');
  await act(async () => editor.blur());
  check('leaving the field works the math out too', last(), 'max-width=2rem');

  // A bare input, for the fields that are not code.
  const bareCommitted = [];
  function BareField() {
    const [draft, setDraft] = React.useState('');
    return React.createElement(
      VariableConnect,
      { prop: 'opacity', onPick: () => {} },
      React.createElement('input', {
        value: draft,
        onChange: (event) => setDraft(event.target.value),
        onBlur: () => bareCommitted.push(draft),
        onKeyDown: (event) => event.key === 'Enter' && commitInPlace(event.currentTarget),
      }),
    );
  }
  await act(async () => {
    createRoot(document.getElementById('bare')).render(React.createElement(BareField));
  });
  const bare = document.querySelector('#bare input');
  await act(async () => {
    bare.focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(bare, '1/3');
    bare.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  await enter(bare);
  check('a bare input commits the answer, once', bareCommitted.join(), '0.33333');
  check('and shows it', bare.value, '0.33333');
  check('with the caret at its end', bare.selectionStart, '0.33333'.length);
  check('and the focus kept', document.activeElement === bare, true);

  if (failures.length) {
    console.error(`size-math-fields: ${failures.length} of ${checked} failed\n${failures.join('\n')}`);
    process.exit(1);
  }
  console.log(`size-math-fields: ${checked} passed`);
  process.exit(0);
})();
