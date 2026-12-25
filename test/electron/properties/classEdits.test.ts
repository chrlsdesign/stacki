// Goal: renaming a class changes every file that uses it or none, never merges two classes, and
// undoes byte for byte; duplicating copies the class's own rules and no combo's or other file's.
// Method: a small Astro project on disk per case, edited by the real code.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { classSourceFiles } from '#dist/electron/project/classSourceFiles.js';
import { duplicateClass, renameClass } from '#dist/electron/properties/classEdits.js';
import { restoreSelectorFiles } from '#dist/electron/properties/selectorRemoval.js';

const filesOf = (root: string) => classSourceFiles(root, ['src/styles']);

type Files = Readonly<Record<string, string>>;

const SITE: Files = {
  'src/pages/index.astro': '<div class="card is-dark">Hi</div>\n<style>.card { margin: 0; }</style>',
  'src/components/Hero.astro': '<div class="card"></div>\n<style>.card { padding: 0; }</style>',
  'src/styles/site.css': '.card, .hero { color: red; }\n\n.card.is-dark { color: blue; }\n\n@media (hover: hover) {\n  .card:hover { color: green; }\n}\n',
  'src/scripts/menu.ts': "gsap.to('.card', {});\ndocument.querySelector('.card');\n",
  'README.md': '<div class="card"></div>',
};

async function inProject(files: Files, run: (root: string, read: (rel: string) => string) => Promise<void>): Promise<void> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-class-edits-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    }
    await run(root, (rel) => fs.readFileSync(path.join(root, rel), 'utf8'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('a rename reaches pages, components, stylesheets and scripts, says what it left, and undoes', async () => {
  await inProject(SITE, async (root, read) => {
    const result = await renameClass(root, { from: 'card', to: 'tile' }, await filesOf(root));
    assert.ok(result.ok);
    assert.equal(result.value.changes.length, 4);
    assert.match(read('src/pages/index.astro'), /class="tile is-dark"[\s\S]*\.tile \{ margin/);
    assert.match(read('src/components/Hero.astro'), /class="tile"[\s\S]*\.tile \{ padding/);
    assert.match(read('src/styles/site.css'), /^\.tile, \.hero[\s\S]*\.tile\.is-dark[\s\S]*\.tile:hover/);
    assert.match(read('src/scripts/menu.ts'), /gsap\.to\('\.card'[\s\S]*querySelector\('\.tile'\)/);
    assert.deepEqual(result.value.mentions, ['src/scripts/menu.ts'], 'the string nothing says is a class');
    assert.equal(read('README.md'), SITE['README.md'], 'the site’s source only');
    assert.ok(restoreSelectorFiles(root, result.value.changes, 'before').ok);
    for (const rel of Object.keys(SITE)) {
      assert.equal(read(rel), SITE[rel], rel);
    }
  });
});

test('a taken name or one that is no class name is refused, with nothing written', async () => {
  await inProject(SITE, async (root, read) => {
    for (const [to, code] of [
      ['hero', 'taken'],
      ['is-dark', 'taken'],
      ['1col', 'bad-name'],
      ['a b', 'bad-name'],
    ] as const) {
      const result = await renameClass(root, { from: 'card', to }, await filesOf(root));
      assert.ok(!result.ok);
      assert.equal(result.error.code, code);
    }
    for (const rel of Object.keys(SITE)) {
      assert.equal(read(rel), SITE[rel], rel);
    }
  });
});

test('a duplicate copies the class’s own rules, states and queries, beside the originals', async () => {
  await inProject(SITE, async (root, read) => {
    const result = await duplicateClass(root, { classes: ['card'], to: 'card-copy', openFile: 'src/pages/index.astro' }, await filesOf(root));
    assert.ok(result.ok);
    assert.equal(
      read('src/styles/site.css'),
      '.card, .hero { color: red; }\n\n.card-copy { color: red; }\n\n.card.is-dark { color: blue; }\n\n@media (hover: hover) {\n  .card:hover { color: green; }\n  .card-copy:hover { color: green; }\n}\n',
    );
    assert.match(read('src/pages/index.astro'), /\.card \{ margin: 0; \}\n\n\.card-copy \{ margin: 0; \}/, 'the open file’s scoped styles');
    assert.equal(read('src/components/Hero.astro'), SITE['src/components/Hero.astro'], 'another file’s scoped styles are not this class’s');
  });
});

test('a combo’s duplicate copies the combo, under a new last class', async () => {
  await inProject(SITE, async (root, read) => {
    const result = await duplicateClass(root, { classes: ['card', 'is-dark'], to: 'is-dark-copy', openFile: undefined }, await filesOf(root));
    assert.ok(result.ok);
    assert.equal(result.value.changes.length, 1);
    assert.match(read('src/styles/site.css'), /\.card\.is-dark \{ color: blue; \}\n\n\.card\.is-dark-copy \{ color: blue; \}/);
  });
});
