// The guide's words for an entry. An effect and a choice are called what the Animation tab calls them, so that what a
// person reads here is what they look for there.
import type { MessageKey } from '../../../../shared/properties/i18n/messages/en';
import { EFFECT_KEYS, ORDER_KEYS, PARTS_KEYS, SCROLL_KEYS, TRIGGER_KEYS, WHOLE } from '../animationLabels';
import type { ExampleStage, GuideEntry } from './guideEntries';

export const SELECT_TEXTS: Readonly<Record<ExampleStage, string>> = {
  any: 'Any element: a section, a card, a heading or an image.',
  blob: 'A div with a background, such as a colored shape.',
  timeline: 'The first element to come in.',
  text: 'A heading or a paragraph.',
  items: 'The div around the items, such as a grid or a list.',
  image: 'An image, or a div with an image in it.',
  images: 'The div around the images, with at least two in it.',
};

export function entryTitle({ shows, choices }: GuideEntry): MessageKey {
  switch (shows) {
    case 'effect':
      return EFFECT_KEYS[choices.effect];
    case 'trigger':
      return TRIGGER_KEYS[choices.trigger];
    case 'parts':
      return PARTS_KEYS[choices.parts ?? WHOLE];
    case 'order':
      return 'animations.order';
    case 'scroll':
      return choices.scroll === undefined ? 'animations.scroll' : SCROLL_KEYS[choices.scroll];
    case 'timeline':
      return 'animations.timeline';
    default: {
      const exhaustive: never = shows;
      return exhaustive;
    }
  }
}

export interface SetupChoice {
  readonly field: MessageKey;
  readonly value: MessageKey;
}

/** The dropdowns of the Animation tab to set, in the order they are in there. */
export function setupChoices({ choices }: GuideEntry): readonly SetupChoice[] {
  const { trigger, effect, parts, order, scroll, timeline } = choices;
  return [
    ...(timeline === 'new' ? [{ field: 'animations.timeline', value: 'animations.timelineNew' } as const] : []),
    { field: 'animations.when', value: TRIGGER_KEYS[trigger] },
    ...(scroll === undefined ? [] : [{ field: 'animations.scroll', value: SCROLL_KEYS[scroll] } as const]),
    ...(parts === undefined ? [] : [{ field: 'animations.parts', value: PARTS_KEYS[parts] } as const]),
    ...(order === undefined ? [] : [{ field: 'animations.order', value: ORDER_KEYS[order] } as const]),
    { field: 'animations.what', value: EFFECT_KEYS[effect] },
  ];
}
