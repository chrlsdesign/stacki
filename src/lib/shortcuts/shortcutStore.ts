// The person's own keyboard shortcuts, kept for the app as a whole in localStorage beside the other per-person
// preferences (railOrderStore.ts). A second project window picks a change up through the `storage` event. The main
// process is told the same keys for its menu (src/ipc/shortcutsBridge.ts).
//
// Best-effort: missing, blocked or corrupt storage means the default keys, never a window that does not open.
import { useSyncExternalStore } from 'react';
import {
  chordLabel,
  EDITOR_SHORTCUTS,
  keysInUse,
  parseCustomShortcuts,
  type CustomShortcuts,
  type EditorShortcutId,
} from '../../../shared/properties/editorShortcuts';
import { assert } from '../../../shared/core/assert';

export const SHORTCUTS_KEY = 'stacki.shortcuts';

// The stored text the parsed keys came from, so reading them on every key press and every tooltip parses once.
let memoryRaw = '';
let cached: { readonly raw: string; readonly custom: CustomShortcuts } = { raw: '', custom: {} };
const listeners = new Set<() => void>();
let watchingStorage = false;

function readRaw(): string {
  try {
    return localStorage.getItem(SHORTCUTS_KEY) ?? '';
  } catch {
    return memoryRaw;
  }
}

function parseRaw(raw: string): CustomShortcuts {
  if (raw === '') {
    return {};
  }
  try {
    const value: unknown = JSON.parse(raw);
    return parseCustomShortcuts(value);
  } catch {
    return {};
  }
}

/** The keys in force now. The same object until they change, so it can be a store snapshot. */
export function customShortcuts(): CustomShortcuts {
  const raw = readRaw();
  if (raw !== cached.raw) {
    cached = { raw, custom: parseRaw(raw) };
  }
  return cached.custom;
}

export function subscribeShortcuts(listener: () => void): () => void {
  listeners.add(listener);
  if (!watchingStorage) {
    watchingStorage = true;
    window.addEventListener('storage', (event: StorageEvent) => {
      // A null key is `localStorage.clear()`.
      if (event.key === SHORTCUTS_KEY || event.key === null) {
        notify();
      }
    });
  }
  return () => listeners.delete(listener);
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function useCustomShortcuts(): CustomShortcuts {
  return useSyncExternalStore(subscribeShortcuts, customShortcuts, customShortcuts);
}

/** Gives a shortcut the person's own key, or its defaults back for `undefined`. */
export function setCustomShortcut(id: EditorShortcutId, chord: string | undefined): void {
  const others = Object.fromEntries(Object.entries(customShortcuts()).filter(([held]) => held !== id));
  write(chord === undefined ? others : { ...others, [id]: chord });
}

/** Every shortcut back to its default keys. */
export function resetCustomShortcuts(): void {
  write({});
}

function write(custom: CustomShortcuts): void {
  const parsed = parseCustomShortcuts(custom);
  assert(Object.keys(parsed).length === Object.keys(custom).length, 'A chosen key was checked before it is kept');
  memoryRaw = Object.keys(parsed).length === 0 ? '' : JSON.stringify(parsed);
  try {
    if (memoryRaw === '') {
      localStorage.removeItem(SHORTCUTS_KEY);
    } else {
      localStorage.setItem(SHORTCUTS_KEY, memoryRaw);
    }
  } catch {
    /* noop: an unsaved key only means the default is back next time */
  }
  notify();
}

/** The label for a default key as it is now: the person's own key when its shortcut has one. */
export function currentChordLabel(defaultChord: string, platform: NodeJS.Platform): string {
  // Only a shortcut's first key names it: ⌘F is also the chat's find, which is not the insert palette's to rename.
  const shortcut = EDITOR_SHORTCUTS.find((entry) => entry.keys[0] === defaultChord);
  const chord = shortcut === undefined ? defaultChord : (keysInUse(shortcut.id, customShortcuts())[0] ?? defaultChord);
  return chordLabel(chord, platform);
}
