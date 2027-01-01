// What the animation guide shows: each thing the Animation tab can do, as the choices that make it and the element to
// make it on. The example of each is the very code Stacki writes for those choices (scripts/build/animationExamples.mts
// makes it when the app is built), so the guide cannot show an effect other than the one a person gets.
import type { MessageKey } from '../../../../shared/properties/i18n/messages/en';
import {
  ENTRANCE_EFFECTS,
  LOOP_EFFECTS,
  MASK_EFFECTS,
  PARTS_EFFECTS,
  REACTION_EFFECTS,
  SHADER_EFFECTS,
  usualScroll,
  type AnimationEffect,
  type AnimationParts,
  type AnimationTrigger,
  type ScrollPlay,
  type StaggerOrder,
  type StepStart,
} from '../../../../shared/properties/animations/animationsContract';
import { GUIDE_TEXT } from './guideText';

const TIPS = {
  load: 'For the top of a page, which is in view as soon as the page opens.',
  view: 'For everything further down the page. It waits until the element scrolls into view.',
  hover: 'Plays when the pointer enters, and back when it leaves.',
  click: 'Plays on a click, and back on the next one.',
  loop: 'It never stops, so keep it to small details.',
  children: 'The items inside the element come in one after another, like a stagger in Webflow. Select the div around the items, not an item.',
  split: 'Stacki splits the text for you, and the pieces come in one after another. The text in the Navigator stays in one piece.',
  order: 'Which piece goes first: the first, the last, the one in the middle, or a random one.',
  once: 'Plays the first time the element comes into view, and then stays.',
  every: 'Plays again each time the element comes back into view.',
  follow: 'Moves along with the scrollbar, forwards and back, like “While scrolling in view” in Webflow.',
  timeline:
    'Plays several elements one after another. Add the first one with “New timeline”. Then select the next element, pick that timeline, and choose whether it starts after, overlapping or together with the one before.',
  maskUp: 'Each piece rises from behind an edge. It works on split text only.',
  decode: 'It works by words or by characters. Use it on short text: a long line can wrap differently while it settles.',
  tilt3d: 'It always leans the same way. It does not follow the pointer.',
  morph: 'It moves the corners of the element, so give the element a background color or image.',
  liquid: 'The image moves like water under the pointer. On a phone, where there is no pointer, it stays a normal image.',
  ring: 'Put the images in one div and select that div. Give it a height: the ring is as high as the div.',
  warp: 'The image comes in curved and flattens as you scroll. Scrolling fast bends it again.',
  develop: 'The image spreads into view like ink in water.',
  globe: 'Put the images in one div, such as a grid, and select that div. They roll over a globe as you scroll.',
  torn: 'It works on text and on images. The pieces appear from the middle outwards.',
} as const;

/** What the example is made on, which is also what to select on a page. */
export type ExampleStage = 'any' | 'text' | 'items' | 'image' | 'images' | 'blob' | 'timeline';

/** The choices of the Animation tab, as the form there has them. */
export interface GuideChoices {
  readonly trigger: AnimationTrigger;
  readonly effect: AnimationEffect;
  readonly parts: AnimationParts | undefined;
  readonly order: StaggerOrder | undefined;
  readonly scroll: ScrollPlay | undefined;
  readonly timeline: 'none' | 'new';
}

export interface GuideEntry {
  readonly id: string;
  /** Named by one of its choices: an effect by the effect, a way to play by its trigger. */
  readonly shows: 'effect' | 'trigger' | 'parts' | 'order' | 'scroll' | 'timeline';
  readonly stage: ExampleStage;
  readonly choices: GuideChoices;
  /** What its settings do not say. */
  readonly tip: string | undefined;
}

export interface GuideGroup {
  /** A field of the tab by its own name, or the guide's word for a kind of effect. */
  readonly title: { readonly key: MessageKey } | { readonly text: string };
  readonly entries: readonly GuideEntry[];
}

const PLAIN: GuideChoices = { trigger: 'load', effect: 'slide-up', parts: undefined, order: undefined, scroll: undefined, timeline: 'none' };

interface EntryDraft extends Pick<GuideEntry, 'shows' | 'stage'> {
  readonly tip?: string;
  /** The choices that are not the plain ones. */
  readonly choices: {
    readonly trigger?: AnimationTrigger;
    readonly effect?: AnimationEffect;
    readonly parts?: AnimationParts;
    readonly order?: StaggerOrder;
    readonly scroll?: ScrollPlay;
    readonly timeline?: 'new';
  };
}

function entry(id: string, more: EntryDraft): GuideEntry {
  const choices = { ...PLAIN, ...more.choices };
  const scroll = choices.trigger === 'view' ? (choices.scroll ?? usualScroll(choices.effect)) : undefined;
  const order = choices.parts === undefined ? undefined : (choices.order ?? 'first');
  return { id, shows: more.shows, stage: more.stage, tip: more.tip, choices: { ...choices, scroll, order } };
}

const TRIGGERS: readonly GuideEntry[] = [
  entry('when-load', { shows: 'trigger', stage: 'any', tip: TIPS.load, choices: {} }),
  entry('when-view', { shows: 'trigger', stage: 'any', tip: TIPS.view, choices: { trigger: 'view' } }),
  entry('when-hover', { shows: 'trigger', stage: 'any', tip: TIPS.hover, choices: { trigger: 'hover', effect: 'lift' } }),
  entry('when-click', { shows: 'trigger', stage: 'any', tip: TIPS.click, choices: { trigger: 'click', effect: 'spin' } }),
  entry('when-loop', { shows: 'trigger', stage: 'any', tip: TIPS.loop, choices: { trigger: 'loop', effect: 'float' } }),
];

const PARTS: readonly GuideEntry[] = [
  entry('parts-children', { shows: 'parts', stage: 'items', tip: TIPS.children, choices: { parts: 'children' } }),
  entry('parts-lines', { shows: 'parts', stage: 'text', tip: TIPS.split, choices: { parts: 'lines' } }),
  entry('parts-words', { shows: 'parts', stage: 'text', tip: TIPS.split, choices: { parts: 'words' } }),
  entry('parts-chars', { shows: 'parts', stage: 'text', tip: TIPS.split, choices: { parts: 'chars' } }),
  entry('order-center', { shows: 'order', stage: 'items', tip: TIPS.order, choices: { parts: 'children', order: 'center' } }),
];

const SCROLLS: readonly GuideEntry[] = [
  entry('scroll-once', { shows: 'scroll', stage: 'any', tip: TIPS.once, choices: { trigger: 'view', scroll: 'once' } }),
  entry('scroll-every', { shows: 'scroll', stage: 'any', tip: TIPS.every, choices: { trigger: 'view', scroll: 'every' } }),
  entry('scroll-follow', { shows: 'scroll', stage: 'any', tip: TIPS.follow, choices: { trigger: 'view', scroll: 'follow' } }),
];

const TIMELINES: readonly GuideEntry[] = [entry('timeline', { shows: 'timeline', stage: 'timeline', tip: TIPS.timeline, choices: { timeline: 'new' } })];

const ENTRANCES = ENTRANCE_EFFECTS.map((effect) => entry(effect, { shows: 'effect', stage: 'any', choices: { effect } }));

const PART_TIPS: Readonly<Partial<Record<AnimationEffect, string>>> = {
  'mask-up': TIPS.maskUp,
  decode: TIPS.decode,
};
const TEXTS = PARTS_EFFECTS.map((effect) => {
  const tip = PART_TIPS[effect];
  const parts = effect === 'mask-up' || effect === 'drum-in' ? 'words' : 'chars';
  return entry(effect, { shows: 'effect', stage: 'text', choices: { effect, parts }, ...(tip === undefined ? {} : { tip }) });
});

// A spin is a whole turn, which is asked for with a click rather than met by a passing pointer.
const REACTIONS = REACTION_EFFECTS.map((effect) =>
  entry(effect, {
    shows: 'effect',
    stage: 'any',
    choices: { trigger: effect === 'spin' ? 'click' : 'hover', effect },
    ...(effect === 'tilt-3d' ? { tip: TIPS.tilt3d } : {}),
  }),
);

const LOOPS = LOOP_EFFECTS.map((effect) =>
  entry(effect, {
    shows: 'effect',
    stage: effect === 'morph' ? 'blob' : 'any',
    choices: { trigger: 'loop', effect },
    ...(effect === 'morph' ? { tip: TIPS.morph } : {}),
  }),
);

interface ShaderPlace {
  readonly trigger: AnimationTrigger;
  readonly stage: ExampleStage;
  readonly tip: string;
}
const SHADER_PLACES: Readonly<Record<(typeof SHADER_EFFECTS)[number] | (typeof MASK_EFFECTS)[number], ShaderPlace>> = {
  liquid: { trigger: 'hover', stage: 'image', tip: TIPS.liquid },
  ring: { trigger: 'view', stage: 'images', tip: TIPS.ring },
  warp: { trigger: 'view', stage: 'image', tip: TIPS.warp },
  develop: { trigger: 'load', stage: 'image', tip: TIPS.develop },
  globe: { trigger: 'view', stage: 'images', tip: TIPS.globe },
  torn: { trigger: 'load', stage: 'text', tip: TIPS.torn },
};
const SHADERS = [...SHADER_EFFECTS, ...MASK_EFFECTS].map((effect) => {
  const { trigger, stage, tip } = SHADER_PLACES[effect];
  return entry(effect, { shows: 'effect', stage, tip, choices: { trigger, effect } });
});

export const GUIDE_GROUPS: readonly GuideGroup[] = [
  { title: { key: 'animations.when' }, entries: TRIGGERS },
  { title: { key: 'animations.parts' }, entries: PARTS },
  { title: { key: 'animations.scroll' }, entries: SCROLLS },
  { title: { key: 'animations.timeline' }, entries: TIMELINES },
  { title: { text: GUIDE_TEXT.entrances }, entries: ENTRANCES },
  { title: { text: GUIDE_TEXT.textEffects }, entries: TEXTS },
  { title: { text: GUIDE_TEXT.reactions }, entries: REACTIONS },
  { title: { text: GUIDE_TEXT.loops }, entries: LOOPS },
  { title: { text: GUIDE_TEXT.shaders }, entries: SHADERS },
];

export const GUIDE_ENTRIES: readonly GuideEntry[] = GUIDE_GROUPS.flatMap(({ entries }) => entries);

/** The names the example's elements have for a script to find them by; only a timeline has more than the first. */
export const EXAMPLE_TARGETS = ['example', 'example-text', 'example-button'] as const;
/** The timeline's steps after its first, each on the next element. */
export const EXAMPLE_STEPS: readonly StepStart[] = ['overlap', 'after'];
