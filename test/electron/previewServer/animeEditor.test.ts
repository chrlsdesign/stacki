// Goal: a site's script that uses Anime.js loads the Anime.js editor before anything else it does, and no other module
// of the preview is touched (electron/previewServer/animeEditor.ts).
// Method: the pure rule runs on the specifiers people write and on modules it must leave alone; the plugin is asked for
// the virtual module as Vite asks it, and for a server module it must refuse.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { MOTION_EDITOR_CANVAS_MODULE, MOTION_EDITOR_MODULE } from '#dist/shared/properties/motionEditor.js';
import { motionEditorAddress } from '#dist/electron/app/motionEditorFrame.js';
import { ANIME_EDITOR_MODULE, animeEditorPlugin, withAnimeEditor } from '#dist/electron/previewServer/animeEditor.js';

const SCRIPT = "import { animate } from 'animejs';\nanimate('.a', { id: 'A', x: 1 });\n";
const LOAD = `import '${ANIME_EDITOR_MODULE}';`;

test('a script that uses Anime.js loads the editor first, and none of its lines move', () => {
  const loaded = withAnimeEditor(SCRIPT, '/site/src/scripts/motion.js');
  assert.equal(loaded, LOAD + SCRIPT.replace("'animejs'", `'${ANIME_EDITOR_MODULE}'`));
  assert.equal(loaded?.split('\n').length, SCRIPT.split('\n').length);
});

test('every way of importing the package counts', () => {
  const forms = [
    'import * as anime from "animejs"',
    "import 'animejs/adapters/three'",
    "const { animate } = await import('animejs')",
    "export { stagger } from 'animejs/utils'",
    "import {\n  animate,\n  stagger,\n} from 'animejs';",
  ];
  for (const code of forms) {
    assert.ok(withAnimeEditor(code, '/site/src/a.ts')?.startsWith(LOAD), code);
  }
});

test('the package comes through the editor module; a part of it, and the word elsewhere, stay as written', () => {
  const through = (code: string) => withAnimeEditor(code, '/site/src/a.js')?.slice(LOAD.length);
  assert.equal(through('import * as anime from "animejs";'), `import * as anime from "${ANIME_EDITOR_MODULE}";`);
  assert.equal(through("await import('animejs')"), `await import('${ANIME_EDITOR_MODULE}')`);
  const kept = "import { stagger } from 'animejs/utils';\nconst name = 'animejs';";
  assert.equal(through(kept), kept);
});

// The module as the page runs it, with its imports handed in.
function runCanvasModule(panel: 'hidden' | 'visible') {
  const source = animeEditorPlugin().load(`\0${MOTION_EDITOR_CANVAS_MODULE}`) ?? '';
  const body = source
    .replace(/^import .*$/gm, '')
    .replace(/^export \* .*$/gm, '')
    .replace(/^import\.meta.*$/gm, '')
    .replace(/^export /gm, '');
  let check: unknown;
  const animations: Record<string, unknown>[] = [];
  const start = (state: object) => {
    const animation: Record<string, unknown> = { paused: true, completed: false, duration: 800, ...state };
    animation['seek'] = (soughtTo: number, ...rest: readonly unknown[]) => Object.assign(animation, { soughtTo, muted: rest[0] });
    animations.push(animation);
    return animation;
  };
  const page = vm.createContext({
    queueMicrotask,
    startAnimation: start,
    startTimeline: start,
    setInterval: (callback: unknown) => {
      check = callback;
    },
    document: { querySelector: () => ({}) },
    getComputedStyle: () => ({ visibility: panel }),
  });
  vm.runInContext(body, page);
  return {
    animate: (state: object, parameters: object): Record<string, unknown> => {
      Object.assign(page, { state, parameters });
      vm.runInContext('animate(state, parameters)', page);
      return animations.at(-1) ?? {};
    },
    check: () => {
      Object.assign(page, { check });
      vm.runInContext('check()', page);
    },
  };
}

test('in select mode an animation the editor holds is put at its end, without its callbacks', async () => {
  for (const [panel, soughtTo] of [
    ['hidden', 800],
    ['visible', undefined],
  ] as const) {
    const page = runCanvasModule(panel);
    const held = page.animate({ paused: false }, { id: 'Rise' });
    await Promise.resolve();
    held['paused'] = true;
    page.check();
    assert.equal(held['soughtTo'], soughtTo, panel);
    assert.equal(held['muted'], panel === 'hidden' ? true : undefined, panel);
  }
});

test('an animation the page keeps waiting, a loop and a scroll-linked one are left alone', async () => {
  const page = runCanvasModule('hidden');
  const left = [
    page.animate({}, { id: 'Menu', autoplay: false }),
    page.animate({}, { id: 'Paused by the page' }),
    page.animate({}, { id: 'Scrubbed', autoplay: { sync: true, syncSmooth: 0.9, began: true } }),
    page.animate({ paused: false }, {}),
    page.animate({ paused: false, duration: 1e12 }, { id: 'Loop' }),
  ];
  // What `sync: 'play none'` makes: Anime.js calls that `sync: true` too.
  const scroll = { sync: true, syncSmooth: undefined, began: false };
  const waitsForView = page.animate({}, { id: 'View', autoplay: scroll });
  await Promise.resolve();
  left.forEach((animation) => Object.assign(animation, { paused: true }));
  page.check();
  assert.deepEqual(
    left.map((animation) => animation['soughtTo']),
    [undefined, undefined, undefined, undefined, undefined],
  );
  assert.equal(waitsForView['soughtTo'], undefined, 'not scrolled into view yet');
  scroll.began = true;
  page.check();
  assert.equal(waitsForView['soughtTo'], 800);
});

test('a script written in an .astro file counts; the component around it does not', () => {
  assert.ok(withAnimeEditor(SCRIPT, '/site/src/pages/index.astro?astro&type=script&index=0&lang.ts')?.startsWith(LOAD));
  assert.equal(withAnimeEditor(SCRIPT, '/site/src/pages/index.astro'), undefined);
  assert.equal(withAnimeEditor(SCRIPT, '/site/src/pages/index.astro?astro&type=style&index=0&lang.css'), undefined);
});

test('modules without Anime.js, packages and virtual modules are left alone', () => {
  assert.equal(withAnimeEditor("import gsap from 'gsap';", '/site/src/a.js'), undefined);
  assert.equal(withAnimeEditor("import x from 'animejs-extra';", '/site/src/a.js'), undefined);
  assert.equal(withAnimeEditor("const name = 'animejs';", '/site/src/a.js'), undefined);
  assert.equal(withAnimeEditor(SCRIPT, '/site/node_modules/@animatorkit/editor/editor.js'), undefined);
  assert.equal(withAnimeEditor(SCRIPT, '\0virtual:something.js'), undefined);
});

test('the plugin serves the editor module to the page and nothing to the server', () => {
  const plugin = animeEditorPlugin();
  assert.deepEqual(plugin.config().optimizeDeps.include, ['animejs'], 'the first animation finds the package ready');
  const resolved = plugin.resolveId(ANIME_EDITOR_MODULE);
  assert.ok(resolved !== undefined);
  assert.doesNotMatch(plugin.load(resolved) ?? '', /@animatorkit/, 'Preview, a browser tab and a phone play the page without the editor');
  assert.match(plugin.load(`\0${MOTION_EDITOR_CANVAS_MODULE}`) ?? '', /^import '@animatorkit\/editor';/);
  assert.equal(plugin.resolveId('animejs'), undefined);
  assert.equal(plugin.load('/site/src/a.js'), undefined);
  assert.equal(plugin.transform(SCRIPT, '/site/src/a.js', { ssr: true }), undefined);
  assert.ok(plugin.transform(SCRIPT, '/site/src/a.js', { ssr: false })?.startsWith(LOAD));
});

test("a script changed by anything but the editor plays again; the editor's own save does not reload the page", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-anime-editor-'));
  const motion = path.join(directory, 'motion.js');
  const other = path.join(directory, 'other.js');
  fs.writeFileSync(motion, SCRIPT);
  fs.writeFileSync(other, 'export {};');
  let nowMs = 10_000;
  const plugin = animeEditorPlugin(() => nowMs);
  const sent: string[] = [];
  const server = { ws: { send: (payload: { readonly event: string }) => void sent.push(payload.event) } };
  let request: (url: string) => void = () => assert.fail('the plugin listens for saves');
  plugin.configureServer({ middlewares: { use: (middleware) => (request = (url) => middleware({ url }, undefined, () => undefined)) } });

  plugin.handleHotUpdate({ file: motion, server });
  assert.equal(sent.length, 1);
  plugin.handleHotUpdate({ file: other, server });
  plugin.handleHotUpdate({ file: path.join(directory, 'gone.js'), server });
  assert.equal(sent.length, 1);

  request('/__docked__/ping');
  request('/__docked__/saves');
  plugin.handleHotUpdate({ file: motion, server });
  assert.equal(sent.length, 2, 'listing the saves is not a save');
  sent.length = 1;
  request('/__docked__/save');
  nowMs += 200;
  plugin.handleHotUpdate({ file: motion, server });
  assert.equal(sent.length, 1);
  nowMs += 5_000;
  plugin.handleHotUpdate({ file: motion, server });
  assert.equal(sent.length, 2);
});

test('only the canvas frame is sent the editor', () => {
  const asked = `http://127.0.0.1:4321/@id/__x00__${MOTION_EDITOR_MODULE}`;
  const canvas = `http://127.0.0.1:4321/@id/__x00__${MOTION_EDITOR_CANVAS_MODULE}`;
  assert.equal(motionEditorAddress(asked, 'http://127.0.0.1:4321/about#avb-design'), canvas);
  assert.equal(motionEditorAddress(asked, 'http://127.0.0.1:4321/about'), undefined);
  assert.equal(motionEditorAddress(asked, undefined), undefined);
  assert.equal(motionEditorAddress(canvas, 'http://127.0.0.1:4321/#avb-design'), undefined, 'the redirect is not redirected again');
  assert.equal(motionEditorAddress(asked.replace('127.0.0.1', 'example.com'), 'http://127.0.0.1:4321/#avb-design'), undefined);
});
