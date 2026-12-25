// Goal: the Scripts panel lists the scripts a person writes, each once and under its own folder, in the order they are
// looked for: folders in `src` first, other folders next, the project's root last.
//
// Method: bundle the real model and give it find answers and paths as main sends them, checking what is left out
// (declarations, data files, hidden, installed and built folders, folders with a script's name) as well as what is kept.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { repoPath } = require('../../helpers/sources.js');

const output = repoPath('node_modules/.stacki-test/scripts-model.cjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
esbuild.buildSync({
  entryPoints: [repoPath('src/features/scripts/scriptsModel.ts')],
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
});
const { SCRIPT_QUERIES, groupScripts, isScriptPath, scriptPathsOf } = require(output);

const shape = (folders) => folders.map((folder) => [folder.label, folder.scripts.map((script) => script.label)]);

test('every script extension is a script, and each is found by one of the queries', () => {
  for (const extension of ['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx']) {
    const name = `x.${extension}`;
    assert.equal(isScriptPath(`src/${name}`), true, name);
    assert.ok(
      SCRIPT_QUERIES.some((query) => name.includes(query)),
      `${name} is found`,
    );
  }
});

test('declarations, other files and hidden, installed or built folders are left out', () => {
  const others = ['src/env.d.ts', 'src/a.d.mts', 'package.json', 'src/notes.md', 'node_modules/a/b.js', '.astro/types.ts', 'src/.cache/a.js', 'dist/a.js'];
  for (const other of others) {
    assert.equal(isScriptPath(other), false, other);
  }
  assert.equal(isScriptPath('src/build/a.ts'), true, 'only a build folder at the root is a tool’s output');
});

test('a script both queries match is listed once, and a folder never is', () => {
  const matches = [
    { path: 'src/js/slots.ts', folder: false },
    { path: 'src/js/slots.ts', folder: false },
    { path: 'src/three.js', folder: true },
  ];
  assert.deepEqual(scriptPathsOf(matches), ['src/js/slots.ts']);
});

test('scripts are grouped by folder: src first, without its prefix, then the rest, the root last', () => {
  const paths = [
    'astro.config.mjs',
    'public/js/vendor.js',
    'src/utils/slots.ts',
    'src/scripts/motion.js',
    'src/scripts/Carousel.js',
    'src/scripts/gl/scene.ts',
  ];
  assert.deepEqual(shape(groupScripts(paths)), [
    ['scripts', ['scripts/Carousel.js', 'scripts/motion.js']],
    ['scripts/gl', ['scripts/gl/scene.ts']],
    ['utils', ['utils/slots.ts']],
    ['public/js', ['public/js/vendor.js']],
    [undefined, ['astro.config.mjs']],
  ]);
});

test('two folders that would read the same keep their whole paths apart', () => {
  assert.deepEqual(shape(groupScripts(['scripts/build.js', 'src/scripts/motion.js'])), [
    ['src/scripts', ['src/scripts/motion.js']],
    ['scripts', ['scripts/build.js']],
  ]);
});

test('no scripts is an empty list', () => {
  assert.deepEqual(groupScripts([]), []);
});
