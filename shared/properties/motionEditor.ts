// The Anime.js editor's panels inside a page (electron/previewServer/animeEditor.ts). The editor draws them in the
// page's own document, so the canvas tells a press on them from a press on the page, and hides them in select mode.
// Every other view of the page does not load the editor at all.

/** What a site's script loads first: nothing but a reload listener, so a page plays as its visitors see it. */
export const MOTION_EDITOR_MODULE = 'virtual:stacki-anime-editor';
/** The same with the editor, for the canvas frame (electron/app/motionEditorFrame.ts). */
export const MOTION_EDITOR_CANVAS_MODULE = 'virtual:stacki-anime-canvas-editor';

/** What every panel of the editor matches, itself or through an ancestor. */
export const MOTION_EDITOR_SELECTOR = '.tweaks_scope';

// Hidden, not removed from layout: the editor measures its timeline when it starts, and one that started without a
// size came back empty when it was shown. The children are named too, since a child may set its own visibility.
export const MOTION_EDITOR_HIDDEN_CSS = `${MOTION_EDITOR_SELECTOR}, ${MOTION_EDITOR_SELECTOR} * { visibility: hidden !important; }`;
