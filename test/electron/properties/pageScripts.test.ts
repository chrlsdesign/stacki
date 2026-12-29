// Goal: a page's scripts are told from its files as written: what its `<script>` tags load, what its frontmatter
// imports, and the same through its layout and components, the browser's before the build's and the nearest first.
//
// Method: write a small project to a temporary folder, because specifiers are resolved against real files, and ask for
// each page's scripts through a reader of that folder. Comments, packages, missing files, loops between components and
// paths that leave the project are the negative space.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pageScripts } from '#dist/electron/properties/pageScripts.js';

const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-page-scripts-')));
after(() => fs.rmSync(root, { recursive: true, force: true }));

const FILES: Readonly<Record<string, string>> = {
  'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["src/*"] } } }',
  'src/pages/index.astro': [
    '---',
    "import Layout from '../layouts/Base.astro';",
    "import Hero from '@/components/Hero.astro';",
    "import { slots } from '../utils/slots';",
    "// import '../client/unused.js';",
    "import gsap from 'gsap';",
    '---',
    '<Layout><Hero /></Layout>',
    '<!-- <script src="../client/unused.js"></script> -->',
    '<script>',
    "  import '../client/motion.js';",
    "  const later = () => import('@/client/later.ts');",
    '</script>',
  ].join('\n'),
  'src/layouts/Base.astro': '<slot /><script is:inline src="/js/menu.js"></script><script src="../client/site.ts"></script>',
  'src/components/Hero.astro': "---\nimport Loop from './Loop.astro';\n---\n<Loop /><script>import '../client/motion.js';</script>",
  'src/components/Loop.astro': "---\nimport Hero from './Hero.astro';\nimport '../../../outside.js';\nimport './missing';\n---\n",
  'src/utils/slots.ts': "import { helper } from './helper';\nexport const slots = helper;",
  'src/utils/helper.ts': 'export const helper = 1;',
  'src/client/motion.js': "import { helper } from '../utils/helper';\nhelper;",
  'src/client/later.ts': 'export {};',
  'src/client/site.ts': 'export {};',
  'src/client/unused.js': '',
  'public/js/menu.js': '',
  'src/pages/note.md': '---\ntitle: Note\nlayout: ../layouts/Base.astro\n---\nText',
  'src/pages/helpers.astro': "---\nimport { slots } from '../utils/slots';\n---\n<script>import type { Slot } from '../utils/slots';\nconsole.log(1)</script>",
  'src/pages/plain.astro': '<h1>Hello</h1><script>console.log(1)</script>',
};
for (const [file, text] of Object.entries(FILES)) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
}
const read = (file: string): string | undefined => {
  const absolute = path.join(root, file);
  return fs.existsSync(absolute) && fs.statSync(absolute).isFile() ? fs.readFileSync(absolute, 'utf8') : undefined;
};

const usedBy = async (page: string): Promise<readonly string[]> => (await pageScripts(root, page, read)).paths;
const mainOf = async (page: string): Promise<string | undefined> => (await pageScripts(root, page, read)).main;

test('the page’s own script comes first with what it loads, then its layout’s and components’, then what only the build uses', async () => {
  assert.deepEqual(await usedBy('src/pages/index.astro'), [
    'src/client/motion.js',
    'src/client/later.ts',
    'src/utils/helper.ts',
    'public/js/menu.js',
    'src/client/site.ts',
    'src/utils/slots.ts',
  ]);
});

test('a Markdown page uses its layout’s scripts', async () => {
  assert.deepEqual(await usedBy('src/pages/note.md'), ['public/js/menu.js', 'src/client/site.ts']);
});

test('a page whose script is written inside it, and a page that is gone, use no script files', async () => {
  assert.deepEqual(await usedBy('src/pages/plain.astro'), []);
  assert.deepEqual(await usedBy('src/pages/gone.astro'), []);
});

test('the main script is the first that runs in the browser; types and what only the build uses never are', async () => {
  assert.equal(await mainOf('src/pages/index.astro'), 'src/client/motion.js');
  assert.equal(await mainOf('src/pages/note.md'), 'public/js/menu.js', 'the layout’s, when the page has none itself');
  assert.equal(await mainOf('src/pages/plain.astro'), undefined);
  assert.equal(await mainOf('src/pages/helpers.astro'), undefined);
  assert.deepEqual(await usedBy('src/pages/helpers.astro'), ['src/utils/slots.ts', 'src/utils/helper.ts'], 'still listed as used');
});
