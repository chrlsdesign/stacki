// Where the file editor is drawn: over the canvas for the Files panel, or in another panel that asks for it (Scripts).
// There is one editor however it is shown, because it owns the open file's unsaved text, its undo history and the
// questions asked before that text is dropped (fileEditorControl.ts). A second editor of the same file would be a second
// writer. So the editor is drawn into an element of its own, and that element is moved: React keeps the same editor
// mounted throughout.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let slot: HTMLElement | undefined;
const listeners = new Set<() => void>();

/** Asks for the editor to be drawn in `element`; `undefined` sends it back to the canvas. */
export function setFileEditorSlot(next: HTMLElement | undefined): void {
  if (slot === next) {
    return;
  }
  slot = next;
  for (const listener of [...listeners]) {
    listener();
  }
}

/** The element another panel wants the editor in, if one does. */
export function useFileEditorSlot(): HTMLElement | undefined {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => slot,
  );
}

export function FileEditorPlace({ children }: { readonly children: ReactNode }) {
  const wanted = useFileEditorSlot();
  const home = useRef<HTMLDivElement>(null);
  const [holder] = useState(() => {
    const element = document.createElement('div');
    // Layout sees through it, so the editor covers the place it is in rather than this element.
    element.style.display = 'contents';
    return element;
  });
  // An element taken out of the page loses its scroll offset, so the code's is kept here and put back after a move.
  const scrollTop = useRef(0);
  useLayoutEffect(() => {
    const onScroll = (event: Event): void => {
      if (event.target instanceof HTMLElement && event.target.classList.contains('cm-scroller')) {
        scrollTop.current = event.target.scrollTop;
      }
    };
    // Scrolling does not bubble, so it is heard on the way down.
    holder.addEventListener('scroll', onScroll, true);
    return () => holder.removeEventListener('scroll', onScroll, true);
  }, [holder]);
  useLayoutEffect(() => {
    const place = wanted ?? home.current;
    if (place === null || holder.parentElement === place) {
      return;
    }
    place.append(holder);
    const scroller = holder.querySelector('.cm-scroller');
    if (scroller !== null) {
      scroller.scrollTop = scrollTop.current;
    }
  }, [holder, wanted]);
  return (
    <>
      <div ref={home} style={{ display: 'contents' }} />
      {createPortal(children, holder)}
    </>
  );
}
