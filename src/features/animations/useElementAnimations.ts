// The animations of the selected element, in any of the site's scripts: the tab's own and the ones written by hand.
import { useCallback, useEffect, useState } from 'react';
import type { AnimatedElement, AnimationTimeline, ElementAnimation } from '../../../shared/properties/animations/animationsContract';
import { queryCanvas } from '../../editor/canvasQuery';
import { onPageMaybeChanged } from '../../ipc/appBridge';
import type { AnimationSubject } from './animationPage';
import { listAnimations, listElementAnimations, listTimelines } from './animationsBridge';

interface Asked {
  readonly projectPath: string;
  readonly subject: AnimationSubject;
  readonly element: AnimatedElement | undefined;
  readonly pathFor: (nodeId: string) => string | undefined;
  readonly revision: string;
}

interface Held {
  readonly animations: readonly ElementAnimation[];
  /** The ids of the page's own animation script, which a suggested one must not repeat. */
  readonly ids: ReadonlySet<string>;
  /** The timelines of the scripts the file loads. */
  readonly timelines: readonly AnimationTimeline[];
}

const NOTHING: Held = { animations: [], ids: new Set(), timelines: [] };

/** A script that cannot be read lists nothing; adding to it says why. */
export function useElementAnimations({ projectPath, subject, element, pathFor, revision }: Asked) {
  const script = subject.kind === 'element' ? subject.script : undefined;
  const scripts = subject.kind === 'element' ? subject.scripts.join('\n') : '';
  const path = subject.kind === 'element' ? pathFor(subject.nodeId) : undefined;
  // By what it says: the element is described anew each time the panel draws.
  const described = element === undefined ? undefined : JSON.stringify(element);
  const [tick, setTick] = useState(0);
  const [held, setHeld] = useState(NOTHING);
  useEffect(() => {
    if (script === undefined || described === undefined || element === undefined) {
      return undefined;
    }
    let current = true;
    const read = async (): Promise<Held> => {
      const [own, found, timelines] = await Promise.all([
        listAnimations(projectPath, script),
        listElementAnimations(projectPath, element),
        listTimelines(projectPath, scripts.split('\n')),
      ]);
      return {
        animations: found.ok ? await seenOnCanvas(found.value, path) : [],
        ids: new Set(own.ok ? own.value.map((entry) => entry.id) : []),
        timelines: timelines.ok ? timelines.value : [],
      };
    };
    read().then(
      (next) => {
        if (current) {
          setHeld(next);
        }
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `described` stands for `element`.
  }, [projectPath, script, scripts, path, described, revision, tick]);
  const reload = useCallback(() => setTick((count) => count + 1), []);
  // The Anime.js editor saves in the script itself, and so do the Files panel and other programs. A change is refused for
  // code that is no longer there, so what is listed has to follow every write.
  useEffect(() => onPageMaybeChanged(reload), [reload]);
  return { ...held, reload };
}

// `.card .title` is judged by its last part in the script, which any title answers to. The canvas has the page around the
// element and says no for the others; with no answer from it, the animation stays listed.
async function seenOnCanvas(animations: readonly ElementAnimation[], path: string | undefined): Promise<readonly ElementAnimation[]> {
  const selectors = [...new Set(animations.filter(({ own, selector }) => !own && /[\s>+~:]/.test(selector)).map(({ selector }) => selector))];
  if (path === undefined || selectors.length === 0) {
    return animations;
  }
  const answer = await queryCanvas(path, selectors);
  return animations.filter(({ selector }) => !selectors.includes(selector) || answer?.matched[selector] !== false);
}
