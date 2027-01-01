// What the person chose in the guide, on its way to the Animation tab: the guide is in the left panel and the tab in the
// right one, and the element to animate is often selected in between. It waits until it is added or dismissed.
import { useSyncExternalStore } from 'react';
import type { GuideEntry } from './guideEntries';

let chosen: GuideEntry | undefined;
const listeners = new Set<() => void>();

export function setGuidePreset(entry: GuideEntry | undefined): void {
  chosen = entry;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGuidePreset(): GuideEntry | undefined {
  return useSyncExternalStore(subscribe, () => chosen);
}
