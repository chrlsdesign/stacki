// The Anime.js editor on the canvas (electron/previewServer/animeEditor.ts): its panels are elements of the page, so
// without this a click on its timeline selected whatever the panel covers, a double click opened that component, and
// Delete on a keyframe deleted the selected element. A press on the editor is the editor's, and so are the keys that
// follow it, until the next press on the page.
//
// Shown in the canvas's interact mode only. Select mode keeps every press from the page (frameInteraction.ts), so the
// panels could not be used there and would only cover the page; the live preview shows the page as visitors see it.
import { MOTION_EDITOR_SELECTOR } from '../../shared/properties/motionEditor';

let keysOwner: 'canvas' | 'editor' = 'canvas';

/** Every frame but the canvas: `stacki-preview` is the class markFrameMode gives those. */
export const MOTION_EDITOR_PREVIEW_CSS = `html.stacki-preview :is(${MOTION_EDITOR_SELECTOR}, ${MOTION_EDITOR_SELECTOR} *) { visibility: hidden !important; }`;

/** Whether a pointer event landed on the editor's panels. */
export function onMotionEditor(event: Event): boolean {
  return event.target instanceof Element && event.target.closest(MOTION_EDITOR_SELECTOR) !== null;
}

/** Whether keys are the editor's now: the last press was on it. */
export function motionEditorHasKeys(): boolean {
  return keysOwner === 'editor';
}

/** Follows who the keys belong to. Before every other listener, so each reads the press it is answering. */
export function trackMotionEditor(): void {
  window.addEventListener(
    'pointerdown',
    (event) => {
      keysOwner = onMotionEditor(event) ? 'editor' : 'canvas';
    },
    true,
  );
}
