// Goal: a dark page never gets white behind it because its frame's `load` reached the app before the page's own word on
// its background; the two travel by different routes, so either can be first. A page that never says still gets white.
// Method: the real usePageBackdrop, bundled with esbuild, on a holder with one iframe in jsdom. The two events are sent
// in each order, and the window's timers are a manual queue, so the wait is ended by hand. What is painted is held by
// pageBackdropChromium.test.js, which met the wrong order only once in many runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/page-backdrop-order');
fs.mkdirSync(directory, { recursive: true });
esbuild.buildSync({
  stdin: {
    contents: "export { usePageBackdrop, PAGE_BACKDROP_WAIT_MS } from './src/features/preview/usePageBackdrop.ts';",
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: path.join(directory, 'backdrop.js'),
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['react'],
  logLevel: 'silent',
});

async function mount(context) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  const { window } = dom;
  global.window = window;
  global.document = window.document;
  global.HTMLIFrameElement = window.HTMLIFrameElement;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const timers = new Map();
  let nextTimer = 0;
  window.setTimeout = (run, delayMs) => {
    nextTimer += 1;
    timers.set(nextTimer, { run, delayMs });
    return nextTimer;
  };
  window.clearTimeout = (id) => timers.delete(id);
  const React = require('react');
  const { act } = React;
  const { createRoot } = require('react-dom/client');
  const { usePageBackdrop, PAGE_BACKDROP_WAIT_MS } = require(path.join(directory, 'backdrop.js'));
  function Holder() {
    const holder = React.useRef(null);
    usePageBackdrop(holder);
    return React.createElement('div', { ref: holder }, React.createElement('iframe'));
  }
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(React.createElement(Holder)));
  const frame = document.querySelector('iframe');
  // The frame's own first `load` (its empty page) is not the page under test.
  timers.clear();
  delete frame.dataset.pageBackdrop;
  let mounted = true;
  const unmount = async () => {
    if (mounted) {
      mounted = false;
      await act(async () => root.unmount());
    }
  };
  context.after(async () => {
    await unmount();
    window.close();
  });
  return {
    timers,
    unmount,
    backdrop: () => frame.dataset.pageBackdrop,
    load: () => frame.dispatchEvent(new window.Event('load')),
    says: (covered) => window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'avb:page-backdrop', covered }, source: frame.contentWindow })),
    endWait: () => {
      const due = [...timers].filter(([, timer]) => timer.delayMs === PAGE_BACKDROP_WAIT_MS);
      assert.equal(due.length, 1, 'one wait is running');
      timers.delete(due[0][0]);
      due[0][1].run();
    },
  };
}

test('a dark page whose load arrives before its word is never white', async (context) => {
  const page = await mount(context);
  page.load();
  assert.equal(page.backdrop(), undefined, 'nothing is known yet, so no white');
  page.says(true);
  assert.equal(page.backdrop(), 'covered');
  page.endWait();
  assert.equal(page.backdrop(), 'covered', 'the end of the wait keeps what the page said');
});

test('a dark page whose word arrives before its load stays covered', async (context) => {
  const page = await mount(context);
  page.says(true);
  page.load();
  page.endWait();
  assert.equal(page.backdrop(), 'covered');
});

test('a page with no background is white as soon as it says so', async (context) => {
  const page = await mount(context);
  page.load();
  page.says(false);
  assert.equal(page.backdrop(), 'white');
});

test('a page that never says is white once the wait ends, and a second load starts the wait again', async (context) => {
  const page = await mount(context);
  page.load();
  page.load();
  assert.equal(page.backdrop(), undefined);
  page.endWait();
  assert.equal(page.backdrop(), 'white');
});

test('leaving the canvas ends the wait', async (context) => {
  const page = await mount(context);
  page.load();
  assert.equal(page.timers.size, 1);
  await page.unmount();
  assert.equal(page.timers.size, 0);
});
