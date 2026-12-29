// The white a browser window has behind a page with no background, put behind that page only
// (shared/properties/pageBackdrop.ts). The mark goes on the frame's own element, beside React's attributes: while a page
// is replaced two frames are drawn, and each keeps its own answer. styles.css `.frame-clip iframe` paints it.
import { useEffect, type RefObject } from 'react';
import { parsePageBackdropMessage } from '../../../shared/properties/pageBackdrop';

/**
 * How long after its `load` a page may still say what it paints before it is taken for one that never will. The page's
 * word and the frame's `load` reach the app by different routes, so either can be first: `load` was seen 2 ms ahead of
 * the word of a dark page, which then flashed white. Generous for a busy computer; only a page with no client waits it out.
 */
export const PAGE_BACKDROP_WAIT_MS = 500;

export function usePageBackdrop(holderRef: RefObject<HTMLElement>): void {
  useEffect(() => {
    const holder = holderRef.current;
    if (holder === null) {
      return undefined;
    }
    const waits = new Map<HTMLIFrameElement, number>();
    const heard = (event: MessageEvent<unknown>): void => {
      const message = parsePageBackdropMessage(event.data);
      if (message === undefined) {
        return;
      }
      const frame = [...holder.querySelectorAll('iframe')].find((candidate) => candidate.contentWindow === event.source);
      if (frame !== undefined) {
        frame.dataset['pageBackdrop'] = message.covered ? 'covered' : 'white';
      }
    };
    // A document with no Stacki client in it (a plain file Studio's site serves) never says: loaded, it is a page like
    // any other, once a page with a client has had its time to say. `load` does not bubble, so it is captured.
    const loaded = (event: Event): void => {
      const frame = event.target;
      if (frame instanceof HTMLIFrameElement) {
        window.clearTimeout(waits.get(frame));
        waits.set(
          frame,
          window.setTimeout(() => {
            waits.delete(frame);
            frame.dataset['pageBackdrop'] ??= 'white';
          }, PAGE_BACKDROP_WAIT_MS),
        );
      }
    };
    window.addEventListener('message', heard);
    holder.addEventListener('load', loaded, true);
    return () => {
      window.removeEventListener('message', heard);
      holder.removeEventListener('load', loaded, true);
      for (const wait of waits.values()) {
        window.clearTimeout(wait);
      }
    };
  }, [holderRef]);
}
