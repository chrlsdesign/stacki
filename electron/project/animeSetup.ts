// Anime.js and its editor in every new site, so a site starts ready to animate instead of being set up by hand each time.
//
// What a site gets: the `animejs` package it ships, the editor as a development package, the editor's own settings file,
// and a note for coding agents. Nothing goes in the Astro config: Stacki's preview loads the editor on the canvas by
// itself (electron/previewServer/animeEditor.ts), and a published site never holds it.
//
// Editor Kit, the paid edition, is per computer: its key is saved there once by the editor's own command, and never
// passes through Stacki or into a project. After the install the same command is run with no key typed, which adds the Kit
// when this computer has one saved and fails when it does not; the free editor stays either way.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';
import { toRecord } from '../../shared/core/record';
import { runCreateCommand } from './starter';

// i18n-ignore: product names.
export const ANIME_SETUP_LABEL = 'Anime.js and its editor';

/** Ranges the two packages accept together: the editor 1.x needs Anime.js 5.1 or a later 5. */
const ANIME_PACKAGE = { name: 'animejs', range: '^5.1.0' } as const;
const EDITOR_PACKAGE = { name: '@animatorkit/editor', range: '^1.2.0' } as const;
const EDITOR_CONFIG_FILE = 'editor.config.json';
const AGENTS_FILE = 'AGENTS.md';
const AGENTS_HEADING = '## Animations (Anime.js)';
const KIT_TIMEOUT_MS = 3 * 60 * 1000;

// Only the site's own sources: a build's copy of a script repeats its animations' ids, and the editor refuses to save
// an animation it finds twice.
const EDITOR_CONFIG = {
  $schema: './node_modules/@animatorkit/editor/editor.config.schema.json',
  scan: { roots: ['src'], exclude: ['dist'] },
} as const;

const AGENTS_NOTE = `${AGENTS_HEADING}

Animations use Anime.js, imported from \`animejs\`, and are tuned in the Anime.js editor on Stacki's canvas.
Before writing one, read \`node_modules/@animatorkit/editor/docs/agents.md\`. In this project also:

- Write animations in script files under \`src/scripts/\`, and load them from the page or component with
  \`<script>import '../scripts/name.js';</script>\`. The editor cannot save an animation written inside an \`.astro\` file.
- Give every animation its own \`id\`. The editor lists only those that have one.
- Do not add the editor to \`astro.config\` or import it: Stacki loads it.
`;

export type AnimeSetup = { readonly kind: 'added' } | { readonly kind: 'left'; readonly reason: string };

/** Adds the setup to the site in `directory`, before its install. A site already on another Anime.js is left alone. */
export function writeAnimeSetup(directory: string): AnimeSetup {
  assert(path.isAbsolute(directory), 'writeAnimeSetup: the project folder is absolute');
  const manifestFile = path.join(directory, 'package.json');
  const manifest = readManifest(manifestFile);
  if (manifest === undefined) {
    return { kind: 'left', reason: `package.json could not be read, so ${ANIME_SETUP_LABEL} was not added.` };
  }
  const dependencies = toRecord(manifest['dependencies']) ?? {};
  const development = toRecord(manifest['devDependencies']) ?? {};
  const present = dependencies[ANIME_PACKAGE.name] ?? development[ANIME_PACKAGE.name];
  if (present !== undefined && !editorAccepts(present)) {
    // The editor beside an older Anime.js is an install that fails.
    return { kind: 'left', reason: `This site has its own version of Anime.js (${String(present)}), so the editor was not added.` };
  }
  const next = {
    ...manifest,
    dependencies: present === undefined ? { ...dependencies, [ANIME_PACKAGE.name]: ANIME_PACKAGE.range } : dependencies,
    devDependencies: {
      ...development,
      ...(dependencies[EDITOR_PACKAGE.name] === undefined && development[EDITOR_PACKAGE.name] === undefined
        ? { [EDITOR_PACKAGE.name]: EDITOR_PACKAGE.range }
        : {}),
    },
  };
  fs.writeFileSync(manifestFile, `${JSON.stringify(next, undefined, 2)}\n`, 'utf8');
  const configFile = path.join(directory, EDITOR_CONFIG_FILE);
  if (!fs.existsSync(configFile)) {
    fs.writeFileSync(configFile, `${JSON.stringify(EDITOR_CONFIG, undefined, 2)}\n`, 'utf8');
  }
  addAgentsNote(path.join(directory, AGENTS_FILE));
  return { kind: 'added' };
}

/**
 * Adds Editor Kit to an installed site when this computer has its key saved, and says in one line which editor the site
 * has. The command's own output is never passed on: it is about a license key, and the wizard's log is easily shared.
 */
export async function connectEditorKit(directory: string, run: typeof runCreateCommand = runCreateCommand): Promise<string> {
  const free = 'Anime.js editor: free version. For Editor Kit, run this in the project once: npx @animatorkit/editor kit';
  const command = path.join(directory, 'node_modules', '@animatorkit', 'editor', 'cli.js');
  if (!fs.existsSync(command)) {
    return free;
  }
  try {
    // An empty line answers "paste your key, or press Enter if you saved one before".
    await run('node', [command, 'kit'], directory, undefined, { input: '\n', timeoutMs: KIT_TIMEOUT_MS });
  } catch {
    return free;
  }
  return 'Anime.js editor: Editor Kit, with the key saved on this computer';
}

function readManifest(file: string): Readonly<Record<string, unknown>> | undefined {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return toRecord(raw);
  } catch {
    return undefined;
  }
}

function editorAccepts(range: unknown): boolean {
  return typeof range === 'string' && /^[\^~]?5(?:\.|$)/.test(range);
}

function addAgentsNote(file: string): void {
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (existing.includes(AGENTS_HEADING)) {
    return;
  }
  const before = existing.trimEnd();
  fs.writeFileSync(file, before === '' ? AGENTS_NOTE : `${before}\n\n${AGENTS_NOTE}`, 'utf8');
}
