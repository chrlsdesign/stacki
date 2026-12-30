// The Anime.js editor (@animatorkit/editor) on the canvas, for a project that has it installed.
//
// The editor's own Vite plugin puts it in the page through index.html, which Astro does not have: under Astro the plugin
// serves the save routes and the editor itself never loads. So the preview adds what is missing here, and a project
// needs nothing in its own config: every module of the site that uses Anime.js loads the editor first.
//
// Why in each module rather than once per page: the editor lists only the animations made after it loads, and a script in
// a layout's <head> runs before anything Astro adds to the page. A module's imports always run before the module does.
// It also means a page with no animations does not load the editor at all.
//
// The project's build never sees any of this: the plugin is only in the preview's generated config
// (preview/markerConfig.ts). The editor stays the unmodified package from the project's own node_modules, which is
// what its license allows; nothing of it is copied into Stacki.
import { readFileSync } from 'node:fs';
import { assert } from '../../shared/core/assert';
import { MOTION_EDITOR_CANVAS_MODULE, MOTION_EDITOR_MODULE, MOTION_EDITOR_SELECTOR } from '../../shared/properties/motionEditor';

export const ANIME_EDITOR_MODULE = MOTION_EDITOR_MODULE;

// An import of the package or one of its parts, static or dynamic, as a quoted specifier.
const ANIME_IMPORT = /(?:\bfrom|\bimport|\bimport\s*\()\s*(['"])animejs(?:\/[^'"\n]*)?\1/;
// The package itself, whose functions the module below hands on. A part of it (`animejs/utils`) is left as written.
const ANIME_PACKAGE_IMPORT = /(\bfrom\s*|\bimport\s*|\bimport\s*\(\s*)(['"])animejs\2/g;
const SCRIPT_FILE = /\.(?:js|mjs|ts|mts|jsx|tsx)$/i;
// A <script> of an .astro file, which Astro serves as a module of its own.
const ASTRO_SCRIPT = /(?:^|&)astro(?:=[^&]*)?&type=script(?:&|$)/;

const RELOAD_EVENT = 'stacki:anime-script';
// The whole path: `/__docked__/saves`, which only lists what was saved, writes nothing.
const SAVE_ROUTE = '/__docked__/save';
/** How long after a save from the editor a changed script is that save's own; a save is on disk within milliseconds. */
const SAVE_ECHO_MS = 1_500;

// A script changed by an agent or in the Scripts panel runs again, by loading the page again: the canvas otherwise
// patches the page's HTML and keeps the animations it has (electron/previewClient/morphClient.ts), so a new one never
// appeared. What the editor saved is already playing, so its own save reloads nothing.
const RELOAD_SOURCE = `import.meta.hot?.on(${JSON.stringify(RELOAD_EVENT)}, () => location.reload());\n`;

// Two modules, because the editor takes over playback as soon as it loads, seen or not: an animation it has selected
// follows its playhead and its loop button, so a looping one stood still in Preview. Every page is served the first,
// which has no editor; Stacki asks for the second in its place in the canvas frame alone (electron/app/motionEditorFrame.ts).
// Not a condition in one module: waiting for an import there would run the site's scripts after DOMContentLoaded.
// It also hands the site its Anime.js (`export *`), so the canvas's one can keep the animations the page starts.
// The editor holds the animation open in it at its playhead, also while its panels are hidden: with the playhead at the
// start, an element that fades in was invisible in select mode, with nothing on screen to say why. While the panels
// are hidden, the ones that should have played are put at their end, through Anime.js's own `seek`. Left alone:
// - one without an id, which the editor cannot hold;
// - one the page itself keeps waiting (`autoplay: false`, or paused as it was made), such as a closed menu;
// - one that waits to be scrolled into view, until it has been;
// - an endless loop, which has no end, and one tied to the scroll position, which the next scroll sets.
const HELD_CHECK_MS = 500;
const CANVAS_SOURCE = `import '@animatorkit/editor';
import { animate as startAnimation, createTimeline as startTimeline } from 'animejs';
export * from 'animejs';
const playing = new Map();
function keep(animation, parameters) {
  const id = parameters?.id;
  const autoplay = parameters?.autoplay;
  if (typeof id !== 'string' || autoplay === false || autoplay?.syncSmooth || autoplay?.syncEase) return animation;
  queueMicrotask(() => {
    if (typeof autoplay === 'object' || !animation.paused || animation.completed) playing.set(id, { animation, scroll: typeof autoplay === 'object' ? autoplay : undefined });
  });
  return animation;
}
export const animate = (targets, parameters) => keep(startAnimation(targets, parameters), parameters);
export const createTimeline = (parameters) => keep(startTimeline(parameters), parameters);
setInterval(() => {
  const panel = document.querySelector(${JSON.stringify(MOTION_EDITOR_SELECTOR)});
  if (panel === null || getComputedStyle(panel).visibility !== 'hidden') return;
  for (const { animation, scroll } of playing.values()) {
    if (scroll?.began === false) continue;
    const endless = animation.duration >= 1e12;
    if (animation.paused && !animation.completed && !endless) animation.seek(animation.duration, true);
  }
}, ${String(HELD_CHECK_MS)});
`;

const MODULE_SOURCES: Readonly<Record<string, string>> = {
  [`\0${MOTION_EDITOR_MODULE}`]: `export * from 'animejs';\n${RELOAD_SOURCE}`,
  [`\0${MOTION_EDITOR_CANVAS_MODULE}`]: `${CANVAS_SOURCE}${RELOAD_SOURCE}`,
};

interface HotUpdate {
  readonly file: string;
  readonly server: { readonly ws: { readonly send: (payload: { readonly type: 'custom'; readonly event: string }) => void } };
}

type Middleware = (request: { readonly url?: string | undefined }, response: unknown, next: () => void) => void;

/** The shape of the Vite plugin, structurally: the preview config is plain JavaScript. */
export interface AnimeEditorPlugin {
  readonly name: 'avb-anime-editor';
  readonly enforce: 'pre';
  readonly apply: 'serve';
  readonly config: () => { readonly optimizeDeps: { readonly include: readonly string[] } };
  readonly resolveId: (id: string) => string | undefined;
  readonly load: (id: string) => string | undefined;
  readonly configureServer: (server: { readonly middlewares: { readonly use: (middleware: Middleware) => unknown } }) => void;
  readonly handleHotUpdate: (update: HotUpdate) => void;
  readonly transform: (code: string, id: string, options?: { readonly ssr?: boolean }) => string | undefined;
}

export function animeEditorPlugin(now: () => number = Date.now): AnimeEditorPlugin {
  let savedAtMs = Number.NEGATIVE_INFINITY;
  return {
    name: 'avb-anime-editor',
    enforce: 'pre',
    apply: 'serve',
    // Bundled before any page asks. Found only when the site's first animation is added, Vite would bundle again and load
    // the page a second time, with the scripts of the first load refused.
    // The editor needs the package, so a project that gets this plugin has it.
    config: () => ({ optimizeDeps: { include: ['animejs'] } }),
    resolveId: (id) => (id === ANIME_EDITOR_MODULE ? `\0${id}` : undefined),
    load: (id) => MODULE_SOURCES[id],
    configureServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (request.url?.split('?')[0] === SAVE_ROUTE) {
          savedAtMs = now();
        }
        next();
      });
    },
    handleHotUpdate({ file, server }) {
      if (now() - savedAtMs < SAVE_ECHO_MS) {
        return;
      }
      if (withAnimeEditor(textOf(file), file) !== undefined) {
        server.ws.send({ type: 'custom', event: RELOAD_EVENT });
      }
    },
    transform(code, id, options) {
      if (options?.ssr === true) {
        return undefined; // The editor is a page's: a component's server code has no window.
      }
      // A plain string: Vite's dev server reads a transform with no map as moving nothing, and no line moves here.
      return withAnimeEditor(code, id);
    },
  };
}

/** The module with the editor loaded ahead of it, or undefined for one that is not the site's or has no Anime.js. */
export function withAnimeEditor(code: string, id: string): string | undefined {
  if (id.startsWith('\0') || id.includes('/node_modules/')) {
    return undefined;
  }
  const queryAt = id.indexOf('?');
  const file = queryAt < 0 ? id : id.slice(0, queryAt);
  const query = queryAt < 0 ? '' : id.slice(queryAt + 1);
  if (!SCRIPT_FILE.test(file) && !ASTRO_SCRIPT.test(query)) {
    return undefined;
  }
  if (!ANIME_IMPORT.test(code)) {
    return undefined;
  }
  // On the module's own first line, so no line of it moves.
  const loaded = `import '${ANIME_EDITOR_MODULE}';${code.replace(ANIME_PACKAGE_IMPORT, `$1$2${ANIME_EDITOR_MODULE}$2`)}`;
  assert(loaded.split('\n').length === code.split('\n').length, 'withAnimeEditor: no line of the module moves');
  return loaded;
}

function textOf(file: string): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return ''; // Deleted, or replaced as it is read: the page that loaded it changes too, and says so itself.
  }
}
