// Goal: a file of any type that Cloudflare would refuse (over 25 MiB) carries a warning sign with its size in the Assets panel, only
// when the project publishes to Cloudflare: production, a destination such as staging, a custom host known by its name
// or address, or an unsaved project linked by its Wrangler config. Everything else stays unmarked.
// Methodology: bundle Desktop's panel (src/app/shell/DesktopAssets.tsx) with esbuild, render it in jsdom over a preload
// API that serves the two publish settings files and the linked-project discovery, and read which tiles have the sign.
// Every project gets a path of its own, since discovery and the listing are remembered per project.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const LIMIT = 25 * 1024 * 1024;
const file = (name, size) => ({ rel: `src/assets/${name}`, name, parent: 'src/assets', root: 'src', isDir: false, size, abs: `/p/${name}`, modifiedMs: 1 });
const folder = (rel, extra) => ({
  rel,
  name: rel.split('/').at(-1),
  parent: rel.split('/').slice(0, -1).join('/'),
  root: rel.split('/')[0],
  isDir: true,
  ...extra,
});
const LISTING = [
  folder('public', { isRoot: true }),
  folder('src', { isRoot: true }),
  folder('src/assets', {}),
  file('at-limit.mp4', LIMIT),
  file('over-limit.mp4', LIMIT + 1),
  file('photo.png', LIMIT + 1),
  file('small.pdf', 1000),
  file('showreel.webm', 48_200_000),
];

const PUBLISH = { version: 1, githubAccount: '', hosting: { provider: 'none' }, buildScript: 'build', beforePublish: [], afterPublish: [] };
const NETLIFY = { ...PUBLISH, hosting: { provider: 'netlify', siteId: 'site' } };
const WORKERS = { provider: 'cloudflare-workers', accountId: 'account', project: 'ocelot' };
const PAGES = { provider: 'cloudflare', accountId: 'account', project: 'ocelot', branch: 'main', directory: 'dist' };
const staging = (target, extra = {}) => ({
  version: 1,
  destinations: [{ id: 'staging', label: 'Staging', target, buildScript: 'build', beforePublish: [], afterPublish: [], ...extra }],
});

const CASES = [
  { name: 'production on Workers', publish: { ...PUBLISH, hosting: WORKERS }, marked: true },
  { name: 'production on Pages', publish: { ...PUBLISH, hosting: PAGES }, marked: true },
  { name: 'only staging on Cloudflare', publish: NETLIFY, destinations: staging({ kind: 'host', hosting: WORKERS }), marked: true },
  { name: 'staging that Cloudflare builds', publish: NETLIFY, destinations: staging({ kind: 'github-branch', branch: 'staging' }, { siteUrl: 'https://ocelot.pages.dev' }), marked: true }, // prettier-ignore
  { name: 'a custom host named Cloudflare', publish: { ...PUBLISH, customHosting: { deploy: 'github', hostName: 'Cloudflare' } }, marked: true },
  { name: 'nothing saved, linked by Wrangler', linked: [{ name: 'ocelot', hosting: { ...WORKERS, accountId: '' } }], marked: true },
  { name: 'nothing saved, nothing linked', linked: [], marked: false },
  { name: 'nothing saved, linked to Netlify', linked: [{ name: 'ocelot', hosting: NETLIFY.hosting }], marked: false },
  { name: 'production on Netlify beside a leftover Wrangler config', publish: NETLIFY, linked: [{ name: 'ocelot', hosting: WORKERS }], marked: false },
  { name: 'a settings file that cannot be read', publish: { version: 2 }, marked: false },
];

async function mount() {
  const directory = repoPath('node_modules/.stacki-test/asset-size-warning');
  fs.mkdirSync(directory, { recursive: true });
  const entryFile = path.join(directory, 'entry.jsx');
  fs.writeFileSync(
    entryFile,
    `export { DesktopAssetsPanel } from ${JSON.stringify(repoPath('src/app/shell/DesktopAssets.tsx'))};\n` +
      `export { writeMetadata } from ${JSON.stringify(repoPath('src/ipc/projectMetadataBridge.ts'))};\n`,
  );
  const bundle = path.join(directory, 'bundle.js');
  await esbuild.build({
    entryPoints: [entryFile],
    outfile: bundle,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' });
  require('../../helpers/popupDom').installPopupDOM(dom.window);
  for (const key of ['document', 'navigator', 'Element', 'HTMLElement', 'HTMLInputElement', 'Node', 'localStorage']) {
    global[key] = dom.window[key];
  }
  global.window = dom.window;
  global.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  global.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const files = new Map();
  const source = (value) => (value === undefined ? {} : { source: JSON.stringify(value) });
  dom.window.avb = {
    listAssets: async () => ({ entries: LISTING, missing: false }),
    onAssetsChanged: () => () => {},
    mediaConnections: async () => ({ encryption: 'available', connections: [] }),
    projectMetadata: async ({ projectPath, kind }) => ({ ok: true, value: source(files.get(projectPath)?.[kind]) }),
    writeProjectMetadata: async ({ projectPath, write }) => {
      files.set(projectPath, { ...files.get(projectPath), [write.kind]: JSON.parse(write.source) });
      return { ok: true, value: { source: write.source } };
    },
    discoverPublishing: async ({ projectPath }) => ({ kind: 'ready', accounts: [], projects: files.get(projectPath)?.linked ?? [] }),
  };
  const React = require('react');
  const root = require('react-dom/client').createRoot(document.getElementById('root'));
  const { DesktopAssetsPanel, writeMetadata } = require(bundle);
  // The stubbed bridge answers in microtasks, so a few task boundaries land every read and render.
  const run = (work) =>
    React.act(async () => {
      await work();
      for (let turn = 0; turn < 5; turn += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    });
  const open = (projectPath, saved) => {
    files.set(projectPath, saved);
    return run(() => root.render(React.createElement(DesktopAssetsPanel, { project: { path: projectPath }, showToast: () => {} })));
  };
  const tiles = () => [...document.querySelectorAll('.asset-tile')];
  const marked = () => tiles().flatMap((tile) => (tile.querySelector('.asset-size-warning') ? [tile.querySelector('.asset-name').textContent] : []));
  return { open, tiles, marked, run, writeMetadata, close: () => run(() => root.unmount()) };
}

test('only files over Cloudflare’s limit are marked, and only when the site goes there', async (context) => {
  const panel = await mount();
  for (const [index, entry] of CASES.entries()) {
    await context.test(entry.name, async () => {
      await panel.open(`/project-${index}`, { publish: entry.publish, publishDestinations: entry.destinations, linked: entry.linked });
      assert.equal(panel.tiles().length, 5, 'every file is drawn');
      assert.deepEqual(panel.marked().sort(), entry.marked ? ['over-limit.mp4', 'photo.png', 'showreel.webm'] : []);
    });
  }
  await context.test('the sign says the size and the limit', async () => {
    await panel.open('/words', { publish: { ...PUBLISH, hosting: WORKERS } });
    const tile = panel.tiles().find((entry) => entry.textContent.includes('showreel.webm'));
    const sign = tile.querySelector('.asset-size-warning');
    assert.match(sign.dataset.tooltip, /48\.2 MB.*Cloudflare.*25 MB/);
    assert.equal(sign.getAttribute('aria-label'), sign.dataset.tooltip);
  });
  await context.test('saving a Cloudflare destination marks them while the panel is open', async () => {
    await panel.open('/live', { publish: NETLIFY });
    assert.deepEqual(panel.marked(), []);
    const source = JSON.stringify(staging({ kind: 'host', hosting: PAGES }));
    await panel.run(() => panel.writeMetadata('/live', { kind: 'publishDestinations', source }));
    assert.equal(panel.marked().length, 3);
  });
  await panel.close();
});
