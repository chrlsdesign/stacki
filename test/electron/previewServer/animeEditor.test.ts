// Goal: a site's script that uses Anime.js loads the Anime.js editor before anything else it does, and no other module
// of the preview is touched (electron/previewServer/animeEditor.ts).
// Method: the pure rule runs on the specifiers people write and on modules it must leave alone; the plugin is asked for
// the virtual module as Vite asks it, and for a server module it must refuse.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MOTION_EDITOR_CANVAS_MODULE, MOTION_EDITOR_MODULE } from '#dist/shared/properties/motionEditor.js';
import { motionEditorAddress } from '#dist/electron/app/motionEditorFrame.js';
import { ANIME_EDITOR_MODULE, animeEditorPlugin, withAnimeEditor } from '#dist/electron/previewServer/animeEditor.js';

const SCRIPT = "import { animate } from 'animejs';\nanimate('.a', { id: 'A', x: 1 });\n";
const LOAD = `import '${ANIME_EDITOR_MODULE}';`;

test('a script that uses Anime.js loads the editor first, and none of its lines move', () => {
  const loaded = withAnimeEditor(SCRIPT, '/site/src/scripts/motion.js');
  assert.equal(loaded, LOAD + SCRIPT);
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
