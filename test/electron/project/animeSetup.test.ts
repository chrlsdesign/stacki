// Goal: every new site gets Anime.js and its editor, a site that already chose another Anime.js is left alone, and
// adding Editor Kit never fails a new site or shows what the license command said (electron/project/animeSetup.ts).
// Method: real folders under the OS temp directory, and a stand-in for the command runner that records what it was asked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { connectEditorKit, writeAnimeSetup } from '#dist/electron/project/animeSetup.js';

const site = (manifest: unknown): string => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-anime-setup-'));
  fs.writeFileSync(path.join(directory, 'package.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  return directory;
};
const read = (directory: string, name: string): string => fs.readFileSync(path.join(directory, name), 'utf8');

test('a new site ships Anime.js and has the editor for development only', () => {
  const directory = site({ name: 'a', dependencies: { astro: '^7.0.0' }, devDependencies: { prettier: '^3.0.0' } });
  assert.deepEqual(writeAnimeSetup(directory), { kind: 'added' });
  const manifest: unknown = JSON.parse(read(directory, 'package.json'));
  assert.deepEqual(manifest, {
    name: 'a',
    dependencies: { astro: '^7.0.0', animejs: '^5.1.0' },
    devDependencies: { prettier: '^3.0.0', '@animatorkit/editor': '^1.2.0' },
  });
  assert.match(read(directory, 'editor.config.json'), /"exclude": \[\s*"dist"\s*\]/);
  assert.match(read(directory, 'AGENTS.md'), /^## Animations \(Anime\.js\)/);
});

test('what the site already has is kept, and a second run adds nothing', () => {
  const directory = site({ dependencies: { animejs: '~5.2.0' } });
  fs.writeFileSync(path.join(directory, 'AGENTS.md'), '# My rules\n');
  fs.writeFileSync(path.join(directory, 'editor.config.json'), '{}');
  writeAnimeSetup(directory);
  const first = read(directory, 'AGENTS.md');
  assert.match(first, /^# My rules\n\n## Animations/);
  assert.match(read(directory, 'package.json'), /"animejs": "~5\.2\.0"/);
  assert.equal(read(directory, 'editor.config.json'), '{}');
  writeAnimeSetup(directory);
  assert.equal(read(directory, 'AGENTS.md'), first);
});

test('a site on another Anime.js, or with a manifest nobody can read, is left as it is', () => {
  for (const manifest of [JSON.stringify({ dependencies: { animejs: '^4.0.0' } }), JSON.stringify({ devDependencies: { animejs: 'latest' } }), '{ not json']) {
    const directory = site(manifest);
    assert.equal(writeAnimeSetup(directory).kind, 'left');
    assert.equal(read(directory, 'package.json'), manifest);
    assert.equal(fs.existsSync(path.join(directory, 'AGENTS.md')), false);
  }
});

test('Editor Kit is asked for with an empty answer, and its words never reach the log', async () => {
  const directory = site({});
  assert.match(await connectEditorKit(directory), /free version/);
  const command = path.join(directory, 'node_modules', '@animatorkit', 'editor', 'cli.js');
  fs.mkdirSync(path.dirname(command), { recursive: true });
  fs.writeFileSync(command, '');
  const asked: unknown[] = [];
  const added = await connectEditorKit(directory, (program, args, cwd, onLog, options) => {
    asked.push(program, args, cwd, onLog, options?.input);
    return Promise.resolve('key ABC');
  });
  assert.deepEqual(asked, ['node', [command, 'kit'], directory, undefined, '\n']);
  assert.match(added, /Editor Kit/);
  assert.doesNotMatch(added, /ABC/);
  const refused = await connectEditorKit(directory, () => Promise.reject(new Error('key ABC was refused')));
  assert.match(refused, /free version/);
  assert.doesNotMatch(refused, /ABC/);
});

test('a real command that asks something reads the empty answer instead of waiting', async () => {
  const directory = site({});
  const command = path.join(directory, 'node_modules', '@animatorkit', 'editor', 'cli.js');
  fs.mkdirSync(path.dirname(command), { recursive: true });
  fs.writeFileSync(command, "process.stdin.once('data', (text) => process.exit(String(text) === '\\n' ? 0 : 1));");
  assert.match(await connectEditorKit(directory), /Editor Kit, with the key/);
});
