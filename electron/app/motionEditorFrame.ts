// Gives the canvas frame the Anime.js editor (electron/previewServer/animeEditor.ts). The canvas and Preview load the same
// address, and the dev server never sees the `#avb-design` that tells them apart, so the choice is made here, where the
// asking frame is known. Any other frame, a thumbnail, a browser tab and a phone get the module without the editor.
import type { Session } from 'electron';
import { MOTION_EDITOR_CANVAS_MODULE, MOTION_EDITOR_MODULE } from '../../shared/properties/motionEditor';
import { isLoopbackAddress } from './previewFraming';

const CANVAS_HASH_MARK = 'avb-design';

/** Where a request for the editor module goes instead, or undefined to leave it. */
export function motionEditorAddress(url: string, frameURL: string | undefined): string | undefined {
  if (frameURL === undefined || !URL.canParse(frameURL) || !isLoopbackAddress(url)) {
    return undefined;
  }
  if (!new URL(frameURL).hash.includes(CANVAS_HASH_MARK) || !url.includes(MOTION_EDITOR_MODULE)) {
    return undefined;
  }
  return url.replace(MOTION_EDITOR_MODULE, MOTION_EDITOR_CANVAS_MODULE);
}

// Electron keeps one onBeforeRequest listener per session; this is the app's only one, and asks for this module alone.
export function serveMotionEditor(target: Pick<Session, 'webRequest'>): void {
  target.webRequest.onBeforeRequest({ urls: ['http', 'https'].map((scheme) => `${scheme}://*/*${MOTION_EDITOR_MODULE}*`) }, (details, callback) => {
    const redirectURL = motionEditorAddress(details.url, details.frame?.url);
    callback(redirectURL === undefined ? {} : { redirectURL });
  });
}
