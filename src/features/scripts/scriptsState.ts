// The scripts last found per project, kept while the app runs because only the open left panel is mounted
// (AppShell.tsx, LeftPanel): the panel opens on the list it showed last and reads it again behind it.
import { useSyncExternalStore } from 'react';
import { assert } from '../../../shared/core/assert';
import type { ExplorerPath } from '../../../shared/ipc/fileExplorer';

export type ScriptsList = { readonly kind: 'loading' } | { readonly kind: 'failed' } | { readonly kind: 'ready'; readonly paths: readonly ExplorerPath[] };

/** Finds the project's scripts, or undefined when the project could not be read. */
export type ScriptsReader = () => Promise<readonly ExplorerPath[] | undefined>;

// Projects whose list is held; the one opened longest ago goes first.
const PROJECTS_MAX = 8;
const LOADING: ScriptsList = { kind: 'loading' };

const lists = new Map<string, ScriptsList>();
const listeners = new Set<() => void>();
// The latest read of each project, so an older answer arriving late never replaces a newer one.
const reads = new Map<string, number>();

export function useScriptsList(projectPath: string): ScriptsList {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => lists.get(projectPath) ?? LOADING,
  );
}

/** Reads the project's scripts again. A list already held stays when the read fails: it is still the best answer. */
export async function refreshScripts(projectPath: string, read: ScriptsReader): Promise<void> {
  assert(projectPath.length > 0, 'refreshScripts: a project is named');
  const serial = (reads.get(projectPath) ?? 0) + 1;
  reads.set(projectPath, serial);
  const paths = await read().catch(() => undefined);
  if (reads.get(projectPath) !== serial) {
    return;
  }
  const held = lists.get(projectPath);
  if (paths === undefined) {
    if (held?.kind !== 'ready') {
      store(projectPath, { kind: 'failed' });
    }
    return;
  }
  if (held?.kind === 'ready' && samePaths(held.paths, paths)) {
    return; // Nothing new, so nothing is drawn again.
  }
  store(projectPath, { kind: 'ready', paths });
}

function store(projectPath: string, list: ScriptsList): void {
  lists.delete(projectPath);
  lists.set(projectPath, list);
  for (const key of [...lists.keys()].slice(0, Math.max(0, lists.size - PROJECTS_MAX))) {
    lists.delete(key);
    reads.delete(key);
  }
  for (const listener of [...listeners]) {
    listener();
  }
}

function samePaths(left: readonly ExplorerPath[], right: readonly ExplorerPath[]): boolean {
  return left.length === right.length && left.every((path, index) => path === right[index]);
}
