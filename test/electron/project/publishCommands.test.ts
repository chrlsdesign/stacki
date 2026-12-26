// Goal: publishing executes installed scripts in order and stops at the first operating failure.
// A file Cloudflare refuses for its size is named, and nothing else the tool printed is repeated.
// Desktop's publishes stay as they were: the shared command adds no telemetry setting of its own.
// Method: run real npm subprocesses in temporary projects; no provider or network is contacted.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runPublishCommand, runPublishScripts, deployHosting } from '#dist/electron/project/publishCommands.js';
import { ERROR_TAIL_CHARS_MAX, errorTail, fileTooLarge } from '#dist/electron/project/publishFileTooLarge.js';
import { DEFAULT_PUBLISH_CONFIG } from '#dist/shared/properties/publishConfig.js';
import { STUDIO_TELEMETRY_DISABLED } from '#dist/shared/properties/studioTelemetry.js';

test('hooks preserve order and stop on failure', async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'stacki-publish-hooks-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({
      scripts: { first: 'node hook.cjs', fail: 'node fail.cjs', last: 'node hook.cjs' },
    }),
  );
  await writeFile(path.join(root, 'hook.cjs'), "require('node:fs').appendFileSync('order.txt', process.env.STACKI_PUBLISH_TARGET + '\\n');");
  await writeFile(path.join(root, 'fail.cjs'), 'process.exit(7);');
  await assert.rejects(runPublishScripts(root, ['first', 'fail', 'last'], { STACKI_PUBLISH_TARGET: 'hosting' }), /npm failed/);
  assert.equal(await readFile(path.join(root, 'order.txt'), 'utf8'), 'hosting\n');
  await assert.rejects(deployHosting(root, DEFAULT_PUBLISH_CONFIG), /Choose a hosting provider/);
});

test("a Desktop publish adds none of Studio's telemetry opt-outs", { skip: process.platform === 'win32' }, async (context) => {
  const names = Object.keys(STUDIO_TELEMETRY_DISABLED);
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const root = await mkdtemp(path.join(tmpdir(), 'stacki-publish-telemetry-'));
  context.after(async () => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
    await rm(root, { recursive: true, force: true });
  });
  for (const name of names) {
    delete process.env[name];
  }
  const wrangler = path.join(root, 'node_modules/.bin/wrangler');
  await mkdir(path.dirname(wrangler), { recursive: true });
  await writeFile(wrangler, `#!${process.execPath}\nrequire('node:fs').writeFileSync('environment.json', JSON.stringify(process.env));\n`);
  await chmod(wrangler, 0o755);
  await runPublishCommand(root, { executable: 'wrangler', arguments: ['deploy'], environment: {} });
  const environment: unknown = JSON.parse(await readFile(path.join(root, 'environment.json'), 'utf8'));
  assert.ok(typeof environment === 'object' && environment !== null);
  for (const name of names) {
    assert.equal(name in environment, false, name);
  }
});

// What Wrangler 4.177 printed for a Workers deploy, colors included, and what its Pages deploy throws.
const WORKERS_ERROR = (file: string) =>
  `\u001b[31m✘ \u001b[41;31m[\u001b[41;97mERROR\u001b[41;31m]\u001b[0m \u001b[1mAsset too large.\u001b[0m\n\n  Cloudflare Workers supports assets with sizes of up to 25 MiB. We found a file ${file} with a size of 27.2 MiB.\n  Ensure all assets in your assets directory "/x/dist" conform with the Workers maximum size requirement.\n`;
const PAGES_ERROR =
  '\u001b[31m✘ \u001b[41;31m[\u001b[41;97mERROR\u001b[41;31m]\u001b[0m \u001b[1mError: Pages only supports files up to 25 MiB in size\u001b[0m\n\n  _astro/show reel.Bx1.mp4 is 27.2 MiB in size\n';

test('the file Cloudflare refused is named from the site folder', () => {
  const named = (root: string, output: string) => fileTooLarge(root, output)?.messageRef?.params;
  assert.deepEqual(named('/tmp/site', WORKERS_ERROR('/tmp/site/dist/_astro/show reel.Bx1.mp4')), { file: 'dist/_astro/show reel.Bx1.mp4' });
  assert.deepEqual(named('C:\\tmp\\site', WORKERS_ERROR('C:\\tmp\\site\\dist\\reel.mp4').replaceAll('\n', '\r\n')), { file: 'dist/reel.mp4' });
  // A folder known by another path (a link, a short Windows name) never shows the whole path.
  assert.deepEqual(named('/other', WORKERS_ERROR('/tmp/site/dist/reel.mp4')), { file: 'reel.mp4' });
  assert.deepEqual(named('/tmp/site', PAGES_ERROR), { file: '_astro/show reel.Bx1.mp4' });
  assert.equal(fileTooLarge('/tmp/site', 'Authentication error [code: 10000]'), undefined);
});

test('kept error output stays bounded and keeps its end', () => {
  const tail = errorTail('start'.repeat(ERROR_TAIL_CHARS_MAX), 'the end');
  assert.equal(tail.length, ERROR_TAIL_CHARS_MAX);
  assert.ok(tail.endsWith('the end'));
});

test('a refused file replaces the general failure, and no other output is repeated', { skip: process.platform === 'win32' }, async (context) => {
  const root = await mkdtemp(path.join(tmpdir(), 'stacki-publish-large-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const wrangler = path.join(root, 'node_modules/.bin/wrangler');
  await mkdir(path.dirname(wrangler), { recursive: true });
  const fail = async (output: string) => {
    await writeFile(wrangler, `#!${process.execPath}\nprocess.stderr.write(${JSON.stringify(output)});\nprocess.exitCode = 1;\n`);
    await chmod(wrangler, 0o755);
    return runPublishCommand(root, { executable: 'wrangler', arguments: ['deploy'], environment: {} });
  };
  await assert.rejects(fail(`token=secret\n${WORKERS_ERROR(`${root}/dist/reel.mp4`)}`), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /^dist\/reel\.mp4 is too big for Cloudflare.*25 MB/);
    assert.doesNotMatch(error.message, /secret/);
    return true;
  });
  await assert.rejects(fail('token=secret\n'), /^Error: wrangler failed \(exit 1\)\. Check its setup\.$/);
});
