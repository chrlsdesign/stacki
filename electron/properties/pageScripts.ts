// Which of the project's scripts a page uses: the ones its `<script>` tags load, the ones its frontmatter imports, and
// the same for every layout and component it is built from, however deep. Read from the files as written, never by
// running them, so a path put together at run time (`import(name)`, `import.meta.glob`) is not seen.
import * as path from 'node:path';
import ts from 'typescript';
import { frontmatterOf } from '../parse/astroFence';
import { resolveImportPath } from './importPaths';

const SCRIPT_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const ASTRO_FILE = /\.astro$/i;
const MARKUP_FILE = /\.(?:vue|svelte)$/i;
const MARKDOWN_FILE = /\.mdx?$/i;
const SCRIPT_TAG = /<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script\s*>/gi;
const SCRIPT_SOURCE = /(?:^|\s)src\s*=\s*(?:"([^"]+)"|'([^']+)'|\{\s*["'`]([^"'`$]+)["'`]\s*\})/i;
// Files read before the walk lets the main process answer anything else.
const FILES_PER_SLICE = 50;

/** `browser`: reached through a `<script>`, so it runs on the page. `build`: imported by frontmatter, so it makes it. */
type Side = 'browser' | 'build';

interface Use {
  readonly specifier: string;
  readonly side: Side;
}

/**
 * The scripts `page` uses, project-relative, each once. The ones that run in the browser come first, and in each part the
 * page's own come before its components'. The page's main script is the first that runs in the browser; a page that only
 * imports files to build itself (types, data, helpers) has none. `readText` answers a project file's text, or undefined
 * for one that is not there or not to be read.
 */
export async function pageScripts(
  projectPath: string,
  page: string,
  readText: (file: string) => string | undefined,
): Promise<{ readonly paths: readonly string[]; readonly main: string | undefined }> {
  // Walked in insertion order while it grows; each file enters at most once per side, so the walk ends with the project.
  const queue = new Map<string, { readonly file: string; readonly side: Side }>([[`build:${page}`, { file: page, side: 'build' }]]);
  const found: Record<Side, string[]> = { browser: [], build: [] };
  let read = 0;
  for (const { file, side } of queue.values()) {
    const text = readText(file);
    if (text === undefined) {
      continue;
    }
    read += 1;
    if (read % FILES_PER_SLICE === 0) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    if (SCRIPT_FILE.test(file) && file !== page) {
      found[side].push(file);
    }
    for (const use of usesOf(file, text, side)) {
      const target = resolved(projectPath, file, use.specifier, readText);
      const key = target === undefined ? undefined : `${use.side}:${target}`;
      if (target !== undefined && key !== undefined && !queue.has(key)) {
        queue.set(key, { file: target, side: use.side });
      }
    }
  }
  return { paths: [...new Set([...found.browser, ...found.build])], main: found.browser[0] };
}

function usesOf(file: string, text: string, side: Side): readonly Use[] {
  if (SCRIPT_FILE.test(file)) {
    return imports(text, side);
  }
  if (ASTRO_FILE.test(file)) {
    const fence = frontmatterOf(text);
    return [...scriptTags(text.slice(fence?.length ?? 0), 'browser'), ...imports(fence?.code ?? '', 'build')];
  }
  if (MARKUP_FILE.test(file)) {
    return scriptTags(text, side);
  }
  return MARKDOWN_FILE.test(file) ? markdownUses(text) : [];
}

const TYPES_ONLY = /\b(?:import|export)\s+type\s+(?!from\b)[^'"`;]*$/;

// TypeScript's own reader of a file's imports, which skips comments and strings. An `import type` is gone before the
// browser runs anything, so its file is only ever part of the build.
function imports(text: string, side: Side): readonly Use[] {
  let start = 0;
  return ts.preProcessFile(text, true, true).importedFiles.map((each) => {
    // Only the text since the import before, so a long file is read once.
    const statement = text.slice(start, each.pos);
    start = each.end;
    return { specifier: each.fileName, side: TYPES_ONLY.test(statement) ? 'build' : side };
  });
}

function scriptTags(markup: string, side: Side): readonly Use[] {
  const uses: Use[] = [];
  for (const [, attributes = '', body = ''] of markup.replace(/<!--[\s\S]*?-->/g, '').matchAll(SCRIPT_TAG)) {
    const source = SCRIPT_SOURCE.exec(attributes);
    const specifier = source?.[1] ?? source?.[2] ?? source?.[3];
    if (specifier !== undefined) {
      uses.push({ specifier, side });
    }
    uses.push(...imports(body, side));
  }
  return uses;
}

// A Markdown page's layout, and the components an MDX page imports on lines of their own.
function markdownUses(text: string): readonly Use[] {
  const layout = /^---\r?\n[\s\S]*?^layout:\s*['"]?([^'"\r\n]+?)['"]?\s*$/m.exec(text)?.[1];
  const imported = [...text.matchAll(/^import\s[^\r\n]*?['"]([^'"\r\n]+)['"]/gm)].map((match) => match[1] ?? '');
  return [...(layout === undefined ? [] : [layout]), ...imported].map((specifier) => ({ specifier, side: 'build' }));
}

/** The project file a specifier names, or undefined for a package, an address, or a file outside the project. */
function resolved(projectPath: string, from: string, specifier: string, readText: (file: string) => string | undefined): string | undefined {
  const plain = specifier.replace(/[?#].*$/, '');
  // `src="/js/menu.js"` is served from the public folder.
  if (plain.startsWith('/')) {
    const served = path.posix.normalize(`public${plain}`);
    if (served.startsWith('public/') && readText(served) !== undefined) {
      return served;
    }
  }
  let absolute: string | undefined;
  try {
    absolute = resolveImportPath(projectPath, path.join(projectPath, from), plain);
  } catch {
    // A component package that is not installed, or holds links: its scripts are not told, and the page's others are.
    return undefined;
  }
  if (absolute === undefined) {
    return undefined;
  }
  const relative = path.relative(projectPath, absolute).split(path.sep).join('/');
  return relative === '' || relative.startsWith('../') || path.isAbsolute(relative) ? undefined : relative;
}
