// The elements around the selected one that scroll, as the canvas draws them. Only those are offered as what an animation
// waits for: watching an element that never scrolls would play it as the page loads.
import { useEffect, useState } from 'react';
import { queryCanvas } from '../../editor/canvasQuery';
import type { AnimationSubject, AnimationSurrounding } from './animationPage';

interface Asked {
  readonly subject: AnimationSubject;
  readonly pathFor: (nodeId: string) => string | undefined;
  readonly revision: string;
}

const NONE: readonly AnimationSurrounding[] = [];
const SCROLLING: ReadonlySet<string> = new Set(['auto', 'scroll', 'overlay']);
const OVERFLOW = ['overflow-x', 'overflow-y'];

export function useScrollContainers({ subject, pathFor, revision }: Asked): readonly AnimationSurrounding[] {
  const around = subject.kind === 'element' ? subject.around : NONE;
  const placed = around.flatMap((element) => {
    const path = pathFor(element.nodeId);
    return path === undefined ? [] : [{ element, path }];
  });
  const key = JSON.stringify(placed);
  const [scrolling, setScrolling] = useState(NONE);
  useEffect(() => {
    let current = true;
    const read = async (): Promise<readonly AnimationSurrounding[]> => {
      const answers = await Promise.all(placed.map(({ path }) => queryCanvas(path, [], [], OVERFLOW)));
      return placed.filter((_, index) => OVERFLOW.some((side) => SCROLLING.has(answers[index]?.computedProps[side] ?? ''))).map(({ element }) => element);
    };
    void read().then((next) => {
      if (current) {
        setScrolling(next);
      }
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `placed`, which is made anew each draw.
  }, [key, revision]);
  return scrolling;
}
