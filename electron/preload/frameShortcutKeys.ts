// A person's own keyboard shortcuts inside a canvas frame. A click on the page leaves the keyboard in the frame, so
// their keys arrive here and not in the app. The frame asks the app for them as the page starts and is told again when
// they change (src/lib/shortcuts/shortcutKeys.ts), hands a press of one to the app as it was pressed, and does nothing
// with a default key whose shortcut has another one now.
import { toRecord } from '../../shared/core/record';
import { chordOfPress, parseFrameShortcutKeys, type FrameShortcutKeys } from '../../shared/properties/editorShortcuts';

let keys: FrameShortcutKeys = { forward: [], retired: [] };

export function listenForShortcutKeys(): void {
  window.addEventListener('message', (event) => {
    // Only the app's window may say; the page's own scripts post to this window too.
    if (event.source !== window.parent) {
      return;
    }
    const message = toRecord(event.data);
    if (message?.['type'] === 'avb:shortcut-keys') {
      keys = parseFrameShortcutKeys(message['keys']);
    }
  });
  try {
    window.parent.postMessage({ type: 'avb:shortcut-keys-wanted' }, '*');
  } catch {
    /* no parent to ask */
  }
}

/** True when the press was the person's own key, or a default key that no longer does anything: the frame reads it no further. */
export function takeCustomShortcut(event: KeyboardEvent, place: { readonly inField: boolean; readonly selects: boolean }): boolean {
  if (event.isComposing) {
    return false;
  }
  const chord = chordOfPress(event);
  if (chord === undefined) {
    return false;
  }
  const own = keys.forward.find((entry) => entry.chord === chord);
  if (own === undefined) {
    return keys.retired.includes(chord);
  }
  if (place.inField && own.scope !== 'anywhere') {
    return true; // The page's field, or the text being edited, types it.
  }
  if (!place.selects && own.scope !== 'livePreview') {
    return true; // The live preview belongs to the page.
  }
  event.preventDefault();
  const { key, code, metaKey, ctrlKey, altKey, shiftKey } = event;
  try {
    window.parent.postMessage({ type: 'avb:shortcut', name: 'press', press: { key, code, metaKey, ctrlKey, altKey, shiftKey } }, '*');
  } catch {
    /* no parent to tell */
  }
  return true;
}
