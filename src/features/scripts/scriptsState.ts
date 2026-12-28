// The scripts last found, per project and per page, kept while the app runs because only the open left panel is mounted
// (AppShell.tsx, LeftPanel): the panel opens on the lists it showed last and reads them again behind it.
import { useSyncExternalStore } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ExplorerPath } from '../../../shared/ipc/fileExplorer';

export type ScriptsList = { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly paths: readonly ExplorerPath[] };

/** Finds the scripts of a project or a page, or undefined when they could not be read. */
export type ScriptsReader = () => Promise<readonly ExplorerPath[] | undefined>;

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
  const paths = await read().catch(() => undefined);
  if (reads.get(key) !== serial) {
    return;
  }
  const held = lists.get(key);
  if (paths === undefined) {
    if (held?.kind !== 'ready') {
      store(key, { kind: 'failed' });
    }
    return;
  }
  if (held?.kind === 'ready' && samePaths(held.paths, paths)) {
    return; // Nothing new, so nothing is drawn again.
  }
  store(key, { kind: 'ready', paths });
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

/**
 * The script to open without being asked, so the panel is not empty: the page's main one. It gives way to anything the
 * person did. A script they picked stays when the page changes, one the new page uses too stays, and a file with
 * unsaved text is never put away for it.
 */
export function scriptToFollow(input: {
  readonly projectPath: string;
  /** The page's scripts, the main one first. */
  readonly used: readonly ExplorerPath[];
  /** The script on show, if any. */
  readonly shown: ExplorerPath | undefined;
  /** Whether the open file, a script or not, has unsaved text. */
  readonly unsaved: boolean;
}): ExplorerPath | undefined {
  const { projectPath, used, shown, unsaved } = input;
  const [main] = used;
  if (main === undefined || unsaved) {
    return undefined;
  }
  if (shown === undefined) {
    return main;
  }
  return shown === followed.get(projectPath) && !used.includes(shown) ? main : undefined;
}

/** Records who chose the script on show: `script` was opened by the panel itself, or, undefined, the person picked one. */
export function noteFollowed(projectPath: string, script: ExplorerPath | undefined): void {
  if (script === undefined) {
    followed.delete(projectPath);
  } else {
    followed.set(projectPath, script);
  }
}
