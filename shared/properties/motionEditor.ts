// The Anime.js editor's panels inside a page (electron/previewServer/animeEditor.ts). The editor draws them in the
// page's own document, so the places that show the page alone hide them, and the canvas tells a press on them from a
// press on the page.

/** What every panel of the editor matches, itself or through an ancestor. */
export const MOTION_EDITOR_SELECTOR = '.tweaks_scope';

// Hidden, not removed from layout: the editor measures its timeline when it starts, and one that started without a
// size came back empty when it was shown. The children are named too, since a child may set its own visibility.
export const MOTION_EDITOR_HIDDEN_CSS = `${MOTION_EDITOR_SELECTOR}, ${MOTION_EDITOR_SELECTOR} * { visibility: hidden !important; }`;
