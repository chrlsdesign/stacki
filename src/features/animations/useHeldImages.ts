// Which images the selected element holds. The page's source says so for what is written on it; what a component draws is in
// the component's own file, so the canvas is asked, which has the element as it came out.
import { useEffect, useState } from 'react';
import { onCanvasRendered, queryCanvas } from '../../editor/canvasQuery';
import type { AnimationSubject, HeldImages } from './animationPage';

interface Asked {
  readonly subject: AnimationSubject;
  readonly pathFor: (nodeId: string) => string | undefined;
  readonly revision: string;
}

interface Seen {
  readonly path: string;
  readonly images: HeldImages;
}

const IMAGE = 'img';
const AROUND_IMAGES = ':has(img)';

/** `unknown` until the canvas answers, and when it does not: nothing is ruled out then. */
export function useHeldImages({ subject, pathFor, revision }: Asked): HeldImages {
  const written = subject.kind === 'element' ? subject.images : 'none';
  const path = subject.kind === 'element' && written === 'unknown' ? pathFor(subject.nodeId) : undefined;
  const [seen, setSeen] = useState<Seen>();
  useEffect(() => {
    if (path === undefined) {
      return undefined;
    }
    let current = true;
    const read = async (): Promise<void> => {
      const answer = await queryCanvas(path, [IMAGE, AROUND_IMAGES]);
      if (current) {
        setSeen({ path, images: answer === undefined ? 'unknown' : heldIn(answer.matched) });
      }
    };
    void read();
    // A component's props and its own file change what it draws.
    const stop = onCanvasRendered(() => void read());
    return () => {
      current = false;
      stop();
    };
  }, [path, revision]);
  return path !== undefined && seen?.path === path ? seen.images : written;
}

// A selector cannot count, so a component with one image in it passes for one with several.
function heldIn(matched: Readonly<Record<string, boolean | undefined>>): HeldImages {
  if (matched[AROUND_IMAGES] === true) {
    return 'group';
  }
  return matched[IMAGE] === true ? 'one' : 'none';
}
