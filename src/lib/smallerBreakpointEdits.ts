// Where a style edit goes while the canvas is on a breakpoint narrower than Desktop.
//
//   'file'      the file's own queries decide: in a mobile-first one (`width >= X`) Phone is Base, so the
//               edit reaches every size (features/style/embed/followBreakpoint.ts);
//   'only-down' always that breakpoint's `width < X` query, so an edit on Phone never reaches a larger size,
//               as in Webflow. The default: an edit made on a small canvas should not change Desktop unasked.
//
// It is how a person likes to work, not part of a site, so it is kept in this app's local storage for every
// project. It is not in `.stacki/breakpoints.json` either: that file refuses fields it does not know, so an
// app without this setting could not read a project that had it.
import { useSyncExternalStore } from 'react';

export const SMALLER_BREAKPOINT_EDITS = ['file', 'only-down'] as const;
export type SmallerBreakpointEdits = (typeof SMALLER_BREAKPOINT_EDITS)[number];

const STORAGE_KEY = 'stacki.breakpoints.smallerEdits';
const listeners = new Set<() => void>();
// Read once; undefined until then. Held here too, so the choice works for the session where storage is blocked.
let current: SmallerBreakpointEdits | undefined;

export function smallerBreakpointEdits(): SmallerBreakpointEdits {
  current ??= readStored();
  return current;
}

export function setSmallerBreakpointEdits(next: SmallerBreakpointEdits): void {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage is blocked: the choice lasts until the app closes.
  }
  for (const listener of listeners) {
    listener();
  }
}

export function useSmallerBreakpointEdits(): SmallerBreakpointEdits {
  return useSyncExternalStore(subscribe, smallerBreakpointEdits, smallerBreakpointEdits);
}

function readStored(): SmallerBreakpointEdits {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return SMALLER_BREAKPOINT_EDITS.find((choice) => choice === stored) ?? 'only-down';
  } catch {
    return 'only-down';
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
