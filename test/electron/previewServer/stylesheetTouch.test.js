// Goal: every stylesheet write the app makes reaches the canvas, however fast the next one follows. The preview
// server's file watcher drops a change that follows another of the same file within 50 ms, so an undo pressed right
// after typing left the canvas on the value just undone. The app therefore announces its stylesheet writes itself,
// as it does its page writes.
// Method: both ends are driven. The app's end (DevServers.touch) is given a running server that records what it is
// asked. The preview's end is the generated config's avb-morph plugin in a temporary project, over a fake Vite server
// whose watcher records the changes Vite would hear. The file on disk is written for real.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { waitFor } = require('../../helpers/waitFor.js');
const { repoPath } = require('../../helpers/sources.js');

// The preview config's plugin over a fake server: `touch` is the route, `watched` the watcher's own report of a
// change, `heard` the changes that got through to Vite.
async function preview(context) {
  const { mainHarness } = await import('../../helpers/mainHarness.ts');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-touch-')));
  fs.mkdirSync(path.join(root, 'src', 'styles'), { recursive: true });
  fs.mkdirSync(path.join(root, 'user'));
  fs.writeFileSync(path.join(root, 'package.json'), '{"dependencies":{"astro":"*"}}');
  const harness = mainHarness(path.join(root, 'user'));
  context.after(() => {
    harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const configPath = harness.call('writeMarkerConfig', root);
  const config = (await import(pathToFileURL(configPath).href)).default;
  const morph = config.vite.plugins.find((plugin) => plugin.name === 'avb-morph');
  const heard = [];
  const watcher = new EventEmitter();
  watcher.on('change', (file) => heard.push(fs.readFileSync(file, 'utf8')));
  const routes = new Map();
  const middlewares = { use: (route, handler) => typeof route === 'string' && routes.set(route, handler) };
  morph.configureServer({ watcher, middlewares, config: { root }, environments: {} });
  const touch = (file) => {
    const response = { statusCode: 0, end: () => {} };
    routes.get('/__avb/touch')({ url: `/?f=${encodeURIComponent(file)}` }, response);
    return response.statusCode;
  };
  return { root, heard, touch, watched: (file) => watcher.emit('change', file) };
}

test('two quick stylesheet writes are both announced, and the late report of the same bytes is dropped', async (context) => {
  const { root, heard, touch, watched } = await preview(context);
  const file = path.join(root, 'src', 'styles', 'site.css');
  fs.writeFileSync(file, '.card { width: 200px; }');
  assert.equal(touch(file), 204);
  fs.writeFileSync(file, '.card { }');
  assert.equal(touch(file), 204);
  assert.deepEqual(heard, ['.card { width: 200px; }', '.card { }']);
  watched(file);
  assert.equal(heard.length, 2, 'the watcher reports what was already announced');
  fs.writeFileSync(file, '.card { color: red; }');
  watched(file);
  assert.equal(heard[2], '.card { color: red; }', 'a change from outside the app still gets through');
});

test('only pages and stylesheets inside the project are announced', async (context) => {
  const { root, heard, touch } = await preview(context);
  for (const name of ['theme.scss', 'theme.sass', 'theme.less', 'index.astro']) {
    const file = path.join(root, 'src', name);
    fs.writeFileSync(file, '');
    assert.equal(touch(file), 204, name);
  }
  const script = path.join(root, 'src', 'main.ts');
  fs.writeFileSync(script, '');
  assert.equal(touch(script), 400, 'a script is left to the watcher');
  const outside = path.join(path.dirname(root), `${path.basename(root)}-outside.css`);
  fs.writeFileSync(outside, '');
  context.after(() => fs.rmSync(outside, { force: true }));
  assert.equal(touch(outside), 400, 'a stylesheet outside the project');
  assert.equal(heard.length, 4);
});

test('the app tells the running server about a stylesheet it wrote', async (context) => {
  const { DevServers } = require(repoPath('dist/electron/handlers/devServers.js'));
  const asked = [];
  const server = http.createServer((request, response) => {
    asked.push(new URL(request.url, 'http://localhost').searchParams.get('f'));
    response.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  context.after(() => server.close());
  const devServers = new DevServers({ send: () => {} });
  const projectPath = path.join(os.tmpdir(), 'stacki-touch-project');
  devServers.server = { url: `http://127.0.0.1:${server.address().port}`, projectPath };
  const stylesheet = path.join(projectPath, 'src', 'styles', 'site.css');
  devServers.touch(path.join(projectPath, 'src', 'main.ts'));
  devServers.touch(stylesheet);
  await waitFor({ what: 'the server is told', read: () => asked.length, until: (count) => count > 0 });
  assert.deepEqual(asked, [path.resolve(stylesheet)]);
});
