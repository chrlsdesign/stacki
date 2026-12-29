// The scripts last found, per project and per page, kept while the app runs because only the open left panel is mounted
// (AppShell.tsx, LeftPanel): the panel opens on the lists it showed last and reads them again behind it.
import { useSyncExternalStore } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ExplorerPath, PageScripts } from '../../../shared/ipc/fileExplorer';

/** A project's own list has no main script: only a page has one. */
export type ScriptsList = { readonly kind: 'loading' } | { readonly kind: 'failed' } | ({ readonly kind: 'ready' } & PageScripts);

/** Finds the scripts of a project or a page, or undefined when they could not be read. */
export type ScriptsReader = () => Promise<PageScripts | undefined>;

// Lists held, a project's and its pages' alike; the one that changed longest ago goes first, and is only read again.
const LISTS_MAX = 64;
const LOADING: ScriptsList = { kind: 'loading' };

const lists = new Map<string, ScriptsList>();
const listeners = new Set<() => void>();
// The script the panel opened by itself for each project, until the person picks another.
const followed = new Map<string, ExplorerPath>();
// The latest read of each project, so an older answer arriving late never replaces a newer one.
const reads = new Map<string, number>();

/** The key a page's own list is held under, beside its project's, which is held under the project's path. */
export function pageListKey(projectPath: string, page: ExplorerPath | undefined): string {
  return `${projectPath}\n${page ?? ''}`;
}

export function useScriptsList(key: string): ScriptsList {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => lists.get(key) ?? LOADING,
  );
}

/** Reads a list again. A list already held stays when the read fails: it is still the best answer. */
export async function refreshScripts(key: string, read: ScriptsReader): Promise<void> {
  assert(key.length > 0, 'refreshScripts: a list is named');
  const serial = (reads.get(key) ?? 0) + 1;
  reads.set(key, serial);
  const found = await read().catch(() => undefined);
  if (reads.get(key) !== serial) {
    return;
  }
  const held = lists.get(key);
  if (found === undefined) {
    if (held?.kind !== 'ready') {
      store(key, { kind: 'failed' });
    }
    return;
  }
  if (held?.kind === 'ready' && held.main === found.main && samePaths(held.paths, found.paths)) {
    return; // Nothing new, so nothing is drawn again.
  }
  store(key, { kind: 'ready', ...found });
}

function store(key: string, list: ScriptsList): void {
  lists.delete(key);
  lists.set(key, list);
  for (const stale of [...lists.keys()].slice(0, Math.max(0, lists.size - LISTS_MAX))) {
    lists.delete(stale);
    reads.delete(stale);
  }
  for (const listener of [...listeners]) {
    listener();
  }
}

function samePaths(left: readonly ExplorerPath[], right: readonly ExplorerPath[]): boolean {
  return left.length === right.length && left.every((path, index) => path === right[index]);
}

/** What the panel does by itself with the script on show. */
export type ScriptsFollow = { readonly kind: 'keep' } | { readonly kind: 'open'; readonly path: ExplorerPath } | { readonly kind: 'close' };

const KEEP: ScriptsFollow = { kind: 'keep' };

/**
 * What to show without being asked: the page's main script, or nothing for a page that has none. It gives way to
 * anything the person did. A script they picked stays when the page changes, one the new page uses too stays, and a file
 * with unsaved text is never put away for it.
 */
export function scriptToFollow(input: {
  readonly projectPath: string;
  /** The page's scripts, as last read. */
  readonly page: ScriptsList;
  /** The script on show, if any. */
  readonly shown: ExplorerPath | undefined;
  /** Whether the open file, a script or not, has unsaved text. */
  readonly unsaved: boolean;
}): ScriptsFollow {
  const { projectPath, page, shown, unsaved } = input;
  if (page.kind !== 'ready' || unsaved) {
    return KEEP;
  }
  if (shown !== undefined) {
    if (shown !== followed.get(projectPath) || page.paths.includes(shown)) {
      return KEEP;
    }
  }
  if (page.main !== undefined) {
    return { kind: 'open', path: page.main };
  }
  return shown === undefined ? KEEP : { kind: 'close' };
}

/** Records who chose the script on show: `script` was opened by the panel itself, or, undefined, the person picked one. */
export function noteFollowed(projectPath: string, script: ExplorerPath | undefined): void {
  if (script === undefined) {
    followed.delete(projectPath);
  } else {
    followed.set(projectPath, script);
  }
}
