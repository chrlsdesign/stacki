// Makes a person's own keys work (shared/properties/editorShortcuts.ts says why it is done here and not in each listener).
// One listener on the document, added before any of the app's (main.tsx), so it is the first of the document's and the
// window's bubbling listeners to hear a key:
// - The person's own key for a shortcut is replaced by the press the app's listeners know, its default key.
// - A default key whose shortcut has another key now goes no further.
// - Anything else is left alone.
//
// It listens on the way up, not down, so a field, a menu or a list that answered a key itself keeps it, exactly as it
// keeps a default key. A shortcut the application menu runs is not replayed: the menu holds the person's key as its accelerator.
import {
  defaultPress,
  editorShortcut,
  frameShortcutKeys,
  pressMeaning,
  type CustomShortcuts,
  type EditorShortcutId,
} from '../../../shared/properties/editorShortcuts';
import { toRecord } from '../../../shared/core/record';
import { currentDesktopPlatform } from '../shortcutLabel';
import { customShortcuts, subscribeShortcuts } from './shortcutStore';

const FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

// The replayed press, while it is being heard: it is a default key, and must not be held back as a retired one.
let replaying: Event | undefined = undefined;

/** Starts translating key presses, and telling the canvas frames which keys to hand over. Returns the stop. */
export function installShortcutKeys(): () => void {
  const onKeyDown = (event: KeyboardEvent): void => translatePress(event, customShortcuts());
  document.addEventListener('keydown', onKeyDown);
  // A frame asks as its page starts (electron/preload/frameShortcutKeys.ts); every frame is told again at a change.
  const onMessage = (event: MessageEvent<unknown>): void => {
    if (toRecord(event.data)?.['type'] !== 'avb:shortcut-keys-wanted') {
      return;
    }
    const frame = [...document.querySelectorAll('iframe')].find((element) => element.contentWindow === event.source);
    if (frame !== undefined) {
      tellFrame(frame);
    }
  };
  window.addEventListener('message', onMessage);
  const unsubscribe = subscribeShortcuts(() => document.querySelectorAll('iframe').forEach(tellFrame));
  return () => {
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('message', onMessage);
    unsubscribe();
  };
}

function tellFrame(frame: HTMLIFrameElement): void {
  frame.contentWindow?.postMessage({ type: 'avb:shortcut-keys', keys: frameShortcutKeys(customShortcuts()) }, '*');
}

function translatePress(event: KeyboardEvent, custom: CustomShortcuts): void {
  if (event === replaying || event.isComposing) {
    return;
  }
  const meaning = pressMeaning(event, custom);
  if (meaning.kind === 'ordinary') {
    return;
  }
  // Whatever it is now, it is not the default key the app's own listeners would read it as.
  event.stopImmediatePropagation();
  if (meaning.kind === 'custom' && !event.defaultPrevented && editorShortcut(meaning.id).run === 'page') {
    replay(event, meaning.id);
  }
}

function replay(event: KeyboardEvent, id: EditorShortcutId): void {
  const target = event.target;
  const inField = target instanceof HTMLElement && (target.closest(FIELD) !== null || target.isContentEditable);
  if (inField) {
    // AltGr types a character and reads as Ctrl+Alt on Windows; in a field it is typing.
    if (editorShortcut(id).scope === 'outsideFields' || event.getModifierState('AltGraph')) {
      return;
    }
  }
  const press = defaultPress(id, currentDesktopPlatform());
  const replayed = new KeyboardEvent('keydown', { ...press, repeat: event.repeat, bubbles: true, cancelable: true });
  replaying = replayed;
  try {
    (aimsAtTarget(id, { inField }) ? (target ?? document) : document).dispatchEvent(replayed);
  } finally {
    replaying = undefined;
  }
  // Used by the app: the browser must not also act on the key the person pressed.
  if (replayed.defaultPrevented) {
    event.preventDefault();
  }
}

// Where the replayed press lands. Outside fields it is the same element, so a listener's own checks (a dialog keeps
// Delete) see what they would have seen. In a field it is the document: the default key may mean something else to
// that field. Two exceptions: "Add to chat" in a code editor is the editor's to answer, with its selected lines; and
// Enter on a focused button would read as pressing the button, which the person's own key for "Edit code" does not.
function aimsAtTarget(id: EditorShortcutId, place: { readonly inField: boolean }): boolean {
  if (id === 'edit.openCode') {
    return false;
  }
  return !place.inField || id === 'ai.addToChat';
}
