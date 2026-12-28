// The Scripts panel's list as values: which of the project's files are scripts, the folder each is listed under, and
// the short name a script is told by ("scripts/motion.js"). Pure, so it is tested without a browser
// (test/renderer/scripts/scriptsModel.test.js).
import { assert } from '../../../shared/core/assert';
import { EXPLORER_ROOT, baseName, parentPath, type ExplorerPath, type FindMatch } from '../../../shared/ipc/fileExplorer';

const SCRIPT_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
// Types only (`env.d.ts`): nothing in it runs, and most are generated.
const DECLARATION_FILE = /\.d\.[cm]?ts$/i;
// Folders whose scripts are made by a tool, at the project's root: a build's output and a test run's report.
const GENERATED_ROOT_FOLDERS: ReadonlySet<string> = new Set(['build', 'coverage', 'dist']);
const SOURCE_PREFIX = 'src/';

/**
 * The names to ask the project-wide find for. Every script extension holds one of the two, so two walks find them all;
 * `isScriptPath` then drops what else they match (`.json`, a folder named `assets`).
 */
export const SCRIPT_QUERIES = ['js', 'ts'] as const;

export interface ScriptFile {
  readonly path: ExplorerPath;
  readonly name: string;
  /** What the closed dropdown shows: the group and the name, "scripts/motion.js"; the name alone at the root. */
  readonly label: string;
}

export interface ScriptFolder {
  /** The folder, project-relative; `''` is the project's root. */
  readonly path: ExplorerPath;
  /** The folder's heading: its path, without a leading `src/`; undefined for the root, which the panel names. */
  readonly label: string | undefined;
  readonly scripts: readonly ScriptFile[];
}

/** Whether `path` is a script a person writes: JavaScript or TypeScript, outside hidden, installed and built folders. */
export function isScriptPath(path: ExplorerPath): boolean {
  const name = baseName(path);
  if (!SCRIPT_FILE.test(name) || DECLARATION_FILE.test(name)) {
    return false;
  }
  const folders = path.split('/').slice(0, -1);
  if (folders.some((folder) => folder.startsWith('.') || folder === 'node_modules')) {
    return false;
  }
  const [first] = folders;
  return first === undefined || !GENERATED_ROOT_FOLDERS.has(first);
}

/** Every script the finds matched, each once. */
export function scriptPathsOf(matches: readonly FindMatch[]): readonly ExplorerPath[] {
  return [...new Set(matches.filter((match) => !match.folder && isScriptPath(match.path)).map((match) => match.path))];
}

/** A script's short name on its own, "scripts/motion.js", as the folders in `paths` tell it. */
export function scriptLabels(paths: readonly ExplorerPath[]): ReadonlyMap<ExplorerPath, string> {
  return new Map(groupScripts(paths).flatMap((folder) => folder.scripts.map((script) => [script.path, script.label] as const)));
}

/**
 * The scripts under their folders. Folders in `src` come first, as that is where a site's own code lives, then the
 * others by name, and the root last: its scripts are mostly tools' configuration.
 */
export function groupScripts(paths: readonly ExplorerPath[]): readonly ScriptFolder[] {
  const byFolder = new Map<ExplorerPath, ExplorerPath[]>();
  for (const path of paths) {
    const folder = parentPath(path) ?? EXPLORER_ROOT;
    const held = byFolder.get(folder);
    if (held === undefined) {
      byFolder.set(folder, [path]);
    } else {
      held.push(path);
    }
  }
  const folders = [...byFolder.keys()].sort((left, right) => folderRank(left) - folderRank(right) || byName(left, right));
  const names = new Set<string>(folders);
  const grouped = folders.map((folder): ScriptFolder => {
    const label = folderLabel(folder, names);
    const scripts = (byFolder.get(folder) ?? []).map((path): ScriptFile => {
      const name = baseName(path);
      return { path, name, label: label === undefined ? name : `${label}/${name}` };
    });
    return { path: folder, label, scripts: scripts.sort((left, right) => byName(left.name, right.name)) };
  });
  assert(grouped.reduce((total, folder) => total + folder.scripts.length, 0) === paths.length, 'groupScripts: every script is listed under one folder');
  return grouped;
}

// `src/scripts` reads as "scripts", unless the project also lists a `scripts` folder beside `src`: two headings with one
// name would not say which is which, so the one in `src` keeps its whole path.
function folderLabel(folder: ExplorerPath, folders: ReadonlySet<string>): string | undefined {
  if (folder === EXPLORER_ROOT) {
    return undefined;
  }
  if (!folder.startsWith(SOURCE_PREFIX)) {
    return folder;
  }
  const short = folder.slice(SOURCE_PREFIX.length);
  return folders.has(short) ? folder : short;
}

function folderRank(folder: ExplorerPath): number {
  if (folder === EXPLORER_ROOT) {
    return 2;
  }
  return folder === 'src' || folder.startsWith(SOURCE_PREFIX) ? 0 : 1;
}

function byName(left: string, right: string): number {
  return left.localeCompare(right, 'en', { numeric: true, sensitivity: 'base' }) || (left < right ? -1 : left > right ? 1 : 0);
}
