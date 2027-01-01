// Animations added to an element in the Animation tab (src/features/animations): what can be picked, where the script
// lives, and what crosses IPC. The page holds a `data-animate` name on the element and one `<script>` that imports the
// file's own animation script; the script holds ordinary Anime.js calls (electron/project/animations/animationScript.ts).
//
// The calls are in a script file and not in the page because the Anime.js editor can only save a script file.
import { assert } from '../../core/assert';
import { boolean, count, list, object, record, text } from '../../core/boundary';
import type { Result } from '../../core/result';

/** The attribute that names an animated element. A class would do, but classes are renamed and combined for styling. */
export const ANIMATE_ATTRIBUTE = 'data-animate';

export const ENTRANCE_EFFECTS = [
  'fade-in',
  'slide-up',
  'slide-down',
  'slide-left',
  'slide-right',
  'zoom-in',
  'zoom-out',
  'pop-in',
  'bounce-in',
  'rotate-in',
  'flip-in',
  'blur-in',
  'unveil',
  'circle-in',
  'skew-up',
  'swing-in',
] as const;
export const REACTION_EFFECTS = ['grow', 'shrink', 'lift', 'nudge', 'tilt', 'spin', 'shake', 'jelly', 'tilt-3d', 'fade'] as const;
/** Entrances of several parts: a mask is cut around each line, word or letter, and what is scattered is each its own way. */
export const PARTS_EFFECTS = ['mask-up', 'scatter-in', 'gather-in', 'drum-in', 'decode'] as const;
export const LOOP_EFFECTS = ['float', 'pulse', 'blink', 'wiggle', 'morph', 'turn'] as const;
/** Effects that draw the element's images anew with a shader (resources/shaders), so they are nothing without an image. */
export const SHADER_EFFECTS = ['liquid', 'ring', 'warp', 'develop', 'globe'] as const;
/** Entrances a shader only cuts the mask of, so they work on text and anything else as well as on images. */
export const MASK_EFFECTS = ['torn'] as const;
export type AnimationEffect =
  | (typeof MASK_EFFECTS)[number]
  | (typeof SHADER_EFFECTS)[number]
  | (typeof ENTRANCE_EFFECTS)[number]
  | (typeof PARTS_EFFECTS)[number]
  | (typeof REACTION_EFFECTS)[number]
  | (typeof LOOP_EFFECTS)[number];

/** When an animation plays. `load` and `view` bring an element in; `hover` and `click` play forwards, then back; `loop` never ends. */
export const ANIMATION_TRIGGERS = ['load', 'view', 'hover', 'click', 'loop'] as const;
export type AnimationTrigger = (typeof ANIMATION_TRIGGERS)[number];

/** What moves, when it is not the element itself: its children, or its text split up, one after another. */
export const ANIMATION_PARTS = ['children', 'lines', 'words', 'chars'] as const;
export type AnimationParts = (typeof ANIMATION_PARTS)[number];

/** Where the parts start from, one after another. */
export const STAGGER_ORDERS = ['first', 'last', 'center', 'random'] as const;
export type StaggerOrder = (typeof STAGGER_ORDERS)[number];

/** What scrolling into view does: plays once, plays again each time, or moves the animation along with the scroll. */
export const SCROLL_PLAYS = ['once', 'every', 'follow'] as const;
export type ScrollPlay = (typeof SCROLL_PLAYS)[number];

/** A timeline ends, and a loop in one would hold it up forever. */
export const TIMELINE_TRIGGERS = ANIMATION_TRIGGERS.filter((trigger) => trigger !== 'loop');

/** What a step of a timeline can move: a timeline keeps its elements, and lines are made anew. */
export function stepPartsFor(trigger: AnimationTrigger): readonly AnimationParts[] {
  return partsFor(trigger).filter((parts) => parts !== 'lines');
}

/**
 * The animation that already splits the element's text, when one with `parts` would split it too. A second split works on
 * the pieces of the first, so the text shows several times over and the first animation moves copies nobody sees.
 */
export function textSplitBy(animations: readonly ElementAnimation[], parts: AnimationParts | undefined): ElementAnimation | undefined {
  return splitsText(parts) ? animations.find((animation) => splitsText(animation.parts)) : undefined;
}

export function splitsText(parts: AnimationParts | undefined): boolean {
  return parts !== undefined && parts !== 'children';
}

/** Lines are split again when the text wraps anew, which would take a pointer's animation out of its hands and start a loop over. */
export function partsFor(trigger: AnimationTrigger): readonly AnimationParts[] {
  const enters = trigger === 'load' || trigger === 'view';
  return enters ? ANIMATION_PARTS : ANIMATION_PARTS.filter((parts) => parts !== 'lines');
}

/** How a scroll moves an effect unless another choice is made: a ring turns, a warped image flattens and a globe rounds with the scroll. */
export function usualScroll(effect: AnimationEffect | undefined): ScrollPlay {
  return effect === 'ring' || effect === 'warp' || effect === 'globe' ? 'follow' : 'once';
}

export function isShaderEffect(effect: AnimationEffect): boolean {
  return SHADER_EFFECTS.some((shader) => shader === effect);
}

// A mask is cut around split text. Decoding writes the text of each part anew, which would drop a link inside a line or a child.
function movesParts(effect: (typeof PARTS_EFFECTS)[number], parts: AnimationParts): boolean {
  switch (effect) {
    case 'mask-up':
      return splitsText(parts);
    case 'decode':
      return parts === 'words' || parts === 'chars';
    case 'scatter-in':
    case 'gather-in':
    case 'drum-in':
      return true;
    default: {
      const exhaustive: never = effect;
      return exhaustive;
    }
  }
}

function entrancesOf(parts: AnimationParts): readonly AnimationEffect[] {
  // Words and letters hold no images, and a mask for each of them would take longer to make than they take to come in.
  const shaded: readonly AnimationEffect[] = splitsText(parts) ? [] : ['torn', 'develop'];
  return [...ENTRANCE_EFFECTS, ...PARTS_EFFECTS.filter((effect) => movesParts(effect, parts)), ...shaded];
}

export function effectsFor(trigger: AnimationTrigger, parts?: AnimationParts | undefined): readonly AnimationEffect[] {
  switch (trigger) {
    case 'view':
      // One ring for all the images of an element, not one for each.
      return parts === undefined ? [...ENTRANCE_EFFECTS, 'torn', 'develop', 'ring', 'globe', 'warp'] : entrancesOf(parts);
    case 'load':
      return parts === undefined ? [...ENTRANCE_EFFECTS, 'torn', 'develop'] : entrancesOf(parts);
    case 'hover':
      // The pointer that stirs an image is over it. Words and letters hold none.
      return splitsText(parts) ? REACTION_EFFECTS : [...REACTION_EFFECTS, 'liquid'];
    case 'click':
      return REACTION_EFFECTS;
    case 'loop':
      return parts === undefined ? [...LOOP_EFFECTS, 'ring'] : LOOP_EFFECTS;
    default: {
      const exhaustive: never = trigger;
      return exhaustive;
    }
  }
}

/** One animation of a script, as its code says: the name the editor lists it by, its element and when it plays. */
export interface AnimationEntry {
  readonly id: string;
  readonly target: string;
  readonly trigger: AnimationTrigger;
}

export interface AnimationDraft {
  readonly target: string;
  readonly trigger: AnimationTrigger;
  readonly effect: AnimationEffect;
  readonly parts: AnimationParts | undefined;
  /** The selector of the element that scrolls, for `view`; undefined for the page. */
  readonly container: string | undefined;
  /** From the first part unless it says otherwise. */
  readonly order?: StaggerOrder | undefined;
  /** For `view`: once unless it says otherwise. */
  readonly scroll?: ScrollPlay | undefined;
  /** The `id` the person typed; undefined takes one from `animationId`. */
  readonly id: string | undefined;
}

/** What the Animation tab's form asks for. */
export interface AnimationChoice extends Omit<AnimationDraft, 'target' | 'container'> {
  /** The element of the page that scrolls. */
  readonly containerId: string | undefined;
  /** Undefined for an animation on its own. */
  readonly timeline: StepTimeline | undefined;
}

/** When a step of a timeline starts, by the step before it. */
export const STEP_STARTS = ['after', 'overlap', 'with'] as const;
export type StepStart = (typeof STEP_STARTS)[number];

/** The timeline a step goes in; a new one starts with it. */
export type StepTimeline =
  { readonly kind: 'new'; readonly id: string } | { readonly kind: 'existing'; readonly id: string; readonly script: string; readonly start: StepStart };

export interface TimelineStep extends AnimationDraft {
  readonly timeline: StepTimeline;
}

/** A timeline of a script that a step can be added to. */
export interface AnimationTimeline {
  readonly id: string;
  readonly script: string;
  readonly trigger: AnimationTrigger;
}

/** The selected element, as far as a selector in a script can name it. `tag` is undefined for a component's own. */
export interface AnimatedElement {
  readonly tag: string | undefined;
  readonly classes: readonly string[];
  readonly attributes: Readonly<Record<string, string>>;
}

/** An effect for the animation that has this `id`, wherever in the site's scripts it is. */
export interface AnimationAddition {
  readonly id: string;
  readonly trigger: AnimationTrigger;
  readonly effect: AnimationEffect;
  readonly parts: AnimationParts | undefined;
  readonly element: AnimatedElement;
}

/** An animation the element has in one of the site's scripts, whoever wrote it, as its code says. */
export interface ElementAnimation {
  readonly script: string;
  /** Which `animate()` call of the script it is, which is all that tells one without an id from another. */
  readonly index: number;
  readonly id: string | undefined;
  /** Its parameters as written. */
  readonly code: string;
  readonly selector: string;
  readonly parts: AnimationParts | undefined;
  /** Undefined for one that something else starts. */
  readonly trigger: AnimationTrigger | undefined;
  /** The timeline it is a step of. */
  readonly timeline: string | undefined;
  /** The properties it changes, by their Anime.js names. */
  readonly moves: readonly string[];
  /** Added in the Animation tab, so it can be taken out there. */
  readonly own: boolean;
  /** What the tab's choices are for it; undefined for one that the tab cannot say when it plays. */
  readonly recipe: AnimationRecipe | undefined;
}

/** What an animation is made of, in the tab's own choices. A choice is undefined where the code is none of them. */
export interface AnimationRecipe {
  readonly trigger: AnimationTrigger;
  readonly effect: AnimationEffect | undefined;
  readonly order: StaggerOrder | undefined;
  readonly scroll: ScrollPlay | undefined;
  /** The selector of the element that scrolls, or the code that finds it; undefined for the page. */
  readonly container: string | undefined;
  /** When a step of a timeline starts. */
  readonly start: StepStart | undefined;
  /** Whether the code around its parameters is Stacki's own. Where it is the person's, only what is inside them can change. */
  readonly shape: 'stacki' | 'custom';
}

/** The element that scrolls, in a change to an animation. */
export type ContainerChange = { readonly kind: 'same' } | { readonly kind: 'page' } | { readonly kind: 'element'; readonly selector: string };

/** Other choices for the animation at `index`, as long as its parameters are still `code`. An undefined choice stays as it is. */
export interface AnimationChange {
  readonly index: number;
  readonly code: string;
  readonly trigger: AnimationTrigger;
  readonly effect: AnimationEffect | undefined;
  readonly parts: AnimationParts | undefined;
  readonly order: StaggerOrder | undefined;
  readonly scroll: ScrollPlay | undefined;
  readonly container: ContainerChange;
  readonly start: StepStart | undefined;
}

/** A change as the tab asks for it: the element that scrolls is still one of the page's. */
export interface AnimationRevision extends Omit<AnimationChange, 'index' | 'code' | 'container'> {
  readonly container: Exclude<ContainerChange, { readonly kind: 'element' }> | { readonly kind: 'element'; readonly nodeId: string };
}

type Changeable = Pick<ElementAnimation, 'parts' | 'timeline'> & { readonly recipe: Pick<AnimationRecipe, 'trigger' | 'shape'> };

/** When an animation can be made to play: a step plays with its timeline, and a pointer needs code around the parameters. */
export function triggersToChange({ recipe, timeline }: Changeable): readonly AnimationTrigger[] {
  if (timeline !== undefined) {
    return [recipe.trigger];
  }
  if (recipe.shape === 'stacki') {
    return ANIMATION_TRIGGERS;
  }
  return recipe.trigger === 'load' || recipe.trigger === 'view' ? ['load', 'view'] : [recipe.trigger];
}

/** What an animation can be made to move, undefined being the element itself. */
export function partsToChange({ parts, recipe, timeline }: Changeable, trigger: AnimationTrigger): readonly (AnimationParts | undefined)[] {
  if (recipe.shape === 'custom') {
    return [parts];
  }
  return [undefined, ...(timeline === undefined ? partsFor(trigger) : stepPartsFor(trigger))];
}

/** The effects an animation can be given. Text rises from a mask that is cut where it is split, which is code around the parameters. */
export function effectsToChange({ recipe }: Changeable, trigger: AnimationTrigger, parts: AnimationParts | undefined): readonly AnimationEffect[] {
  return effectsFor(trigger, parts).filter((effect) => effect !== 'mask-up' || recipe.shape === 'stacki');
}

/** An `id` for the animation at `index`, as long as its parameters are still `code`. */
export interface AnimationNaming {
  readonly index: number;
  readonly code: string;
  readonly id: string;
}

/** `unused`: no animation has the id. `before` and `after` are its parameters as written, for undo and redo. */
export type AnimationMerge =
  { readonly kind: 'unused' } | { readonly kind: 'merged'; readonly script: string; readonly before: string; readonly after: string };

/**
 * `no-package`: the site has no Anime.js. `id-taken`: another animation of the site has that `id`. The other `id-`
 * problems are why an effect cannot be added to the animation that has it: it is another element's, it plays at another
 * time, it has all of the effect already, or its code is not a plain `animate()` call. `script-code`: the script is written in a way Stacki does not change. */
export const ANIMATION_PROBLEMS = [
  'no-package',
  'id-taken',
  'id-element',
  'id-trigger',
  'id-same',
  'id-code',
  'script-code',
  'changed',
  'filesystem',
  'missing',
] as const;
export type AnimationProblem = (typeof ANIMATION_PROBLEMS)[number];

export type AnimationResult<T> = Result<T, AnimationProblem>;

const SCRIPT_FOLDER = 'src/scripts/animations/';
// The path a script of ours can have: under the folder, plain segments, never a way out of it.
const SCRIPT_PATH = /^src\/scripts\/animations\/(?:[^/\\]+\/)*[^/\\]+\.js$/;
const SITE_SCRIPT_PATH = /^src\/scripts\/(?:[^/\\]+\/)*[^/\\]+\.[jt]sx?$/;
const TARGET = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// An id a selector can hold with nothing escaped.
const PLAIN_ID = /^[A-Za-z_][\w-]*$/;
const CONTAINER_NAME = new RegExp(`^\\[${ANIMATE_ATTRIBUTE}="([^"]+)"\\]$`);
const TARGET_WORD_LENGTH_MAX = 24;

export function isAnimationScript(file: string): boolean {
  return SCRIPT_PATH.test(file) && !file.split('/').some((part) => part === '..' || part === '.');
}

export function isSiteScript(file: string): boolean {
  return SITE_SCRIPT_PATH.test(file) && !file.split('/').some((part) => part === '..' || part === '.');
}

/** The script a page or component's animations go in when it has none yet: `src/pages/index.astro` → `…/pages/index.js`. */
export function animationScriptFor(file: string): string {
  assert(file.endsWith('.astro'), 'animationScriptFor: only an .astro file holds a script tag');
  const inside = file.startsWith('src/') ? file.slice('src/'.length) : file;
  // `[slug]` is a route's name, and brackets in an import are easily misread as one; a quote would end the import.
  const script = `${SCRIPT_FOLDER}${inside.slice(0, -'.astro'.length).replace(/[[\]'"]/g, '')}.js`;
  assert(isAnimationScript(script), 'animationScriptFor: the script is in the animations folder');
  return script;
}

/** What the `<script>` tag of `file` holds to load `script`. */
export function animationImport(file: string, script: string): string {
  const from = file.split('/').slice(0, -1);
  const to = script.split('/');
  let shared = 0;
  while (shared < from.length && from[shared] === to[shared]) {
    shared += 1;
  }
  const up = from.length - shared;
  const path = [...Array<string>(up).fill('..'), ...to.slice(shared)].join('/');
  return `\n  import '${up === 0 ? './' : ''}${path}';\n`;
}

/** The animation script a `<script>` tag of `file` loads, or undefined for any other script. */
export function animationScriptIn(inner: string, file: string): string | undefined {
  const specifier = /^\s*import\s*(['"])(\.{1,2}\/[^'"\n]+)\1;?\s*$/.exec(inner)?.[2];
  const script = specifier === undefined ? undefined : pathFrom(file, specifier);
  return script !== undefined && isAnimationScript(script) ? script : undefined;
}

/** Every script of the site's own that a `<script>` tag of `file` loads by its path. */
export function siteScriptsIn(inner: string, file: string): readonly string[] {
  return [...inner.matchAll(/^\s*import\s*(['"])(\.{1,2}\/[^'"\n]+)\1/gm)].map((match) => pathFrom(file, match[2] ?? '')).filter(isSiteScript);
}

function pathFrom(file: string, specifier: string): string {
  const parts = file.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '.') {
      parts.push(part);
    }
  }
  return parts.join('/');
}

/** A name for an element not named yet: its file and what it is, `home-heading`, numbered when that is taken. */
export function newTarget(file: string, noun: string, taken: ReadonlySet<string>): string {
  const names = file.split('/');
  const base = (names.at(-1) ?? '').replace(/\.astro$/, '');
  const stem = base === 'index' ? (names.at(-2) ?? '') : base;
  const words = [stem === 'pages' || stem === '' ? 'home' : stem, noun].map(slug).filter((word) => word !== '');
  const name = words.length === 0 ? 'element' : words.join('-');
  // One more try than there are names taken always finds a free one.
  for (let number = 1; number <= taken.size + 1; number += 1) {
    const candidate = number === 1 ? name : `${name}-${number}`;
    if (!taken.has(candidate)) {
      assert(TARGET.test(candidate), 'newTarget: the name is safe in a selector');
      return candidate;
    }
  }
  throw new Error('Assertion failed: newTarget: a free name exists');
}

/**
 * The `id` an animation gets when the person types none. The Anime.js editor lists animations by it and refuses to save one
 * it finds twice, so it reads as a title and is numbered when taken: `home-heading` sliding up is "Home heading slide up".
 */
export function animationId(draft: Pick<AnimationDraft, 'target' | 'effect' | 'parts'>, taken: ReadonlySet<string>): string {
  const words = [draft.target, draft.parts ?? [], draft.effect].flat().join(' ').replaceAll('-', ' ');
  const name = words.charAt(0).toUpperCase() + words.slice(1);
  // One more try than there are ids taken always finds a free one.
  for (let number = 1; number <= taken.size + 1; number += 1) {
    const candidate = number === 1 ? name : `${name} ${number}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Assertion failed: animationId: a free id exists');
}

/** The `id` a new timeline gets when the person types none: `src/pages/index.astro` → "Home timeline". */
export function timelineName(file: string, taken: ReadonlySet<string>): string {
  const words = newTarget(file, 'timeline', new Set()).replaceAll('-', ' ');
  const name = words.charAt(0).toUpperCase() + words.slice(1);
  let number = 1;
  // One more try than there are ids taken always finds a free one.
  while (number <= taken.size && taken.has(number === 1 ? name : `${name} ${number}`)) {
    number += 1;
  }
  return number === 1 ? name : `${name} ${number}`;
}

function slug(word: string): string {
  return word
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, TARGET_WORD_LENGTH_MAX)
    .replace(/^-+|-+$/g, '');
}

/** The selector of an element that scrolls: its own id, or the name Stacki gave it. */
export function containerSelector(named: { readonly id: string | undefined; readonly target: string }): string {
  const { id } = named;
  return id !== undefined && PLAIN_ID.test(id) ? `#${id}` : `[${ANIMATE_ATTRIBUTE}="${named.target}"]`;
}

function parseContainer(input: unknown): string {
  const selector = text(input);
  const target = CONTAINER_NAME.exec(selector)?.[1];
  if (selector.startsWith('#') ? !PLAIN_ID.test(selector.slice(1)) : target === undefined || !isAnimationTarget(target)) {
    throw new Error('Animation container: expected the selector of one element');
  }
  return selector;
}

/** Whether `containerSelector` names an element by this id, so it needs no name of Stacki's. */
export function isPlainId(id: string): boolean {
  return PLAIN_ID.test(id);
}

/** A `data-animate` value Stacki can write in a selector as it is. */
export function isAnimationTarget(value: string): boolean {
  return TARGET.test(value);
}

export function parseAnimationScriptPath(input: unknown): string {
  const file = text(input);
  if (!isAnimationScript(file)) {
    throw new Error('Animation script: expected a file in src/scripts/animations');
  }
  return file;
}

function parseTarget(input: unknown): string {
  const target = text(input);
  if (!isAnimationTarget(target)) {
    throw new Error('Animation target: expected a plain name');
  }
  return target;
}

function parseTrigger(input: unknown): AnimationTrigger {
  const trigger = ANIMATION_TRIGGERS.find((candidate) => candidate === input);
  if (trigger === undefined) {
    throw new Error('Animation trigger: unknown value');
  }
  return trigger;
}

/** An `id` a person typed: any words on one line, since it is written in the script as one string. */
export function parseAnimationId(input: unknown): string {
  const id = text(input).trim();
  if (id === '' || /[\p{Cc}\u2028\u2029]/u.test(id)) {
    throw new Error('Animation id: expected words on one line');
  }
  return id;
}

function parseEffect(input: unknown, trigger: AnimationTrigger, parts: AnimationParts | undefined): AnimationEffect {
  const effect = effectsFor(trigger, parts).find((candidate) => candidate === input);
  if (effect === undefined) {
    throw new Error('Animation effect: not one of this trigger’s');
  }
  return effect;
}

function parseParts(input: unknown, trigger: AnimationTrigger): AnimationParts | undefined {
  if (input === undefined) {
    return undefined;
  }
  const parts = partsFor(trigger).find((candidate) => candidate === input);
  if (parts === undefined) {
    throw new Error('Animation parts: not some that this trigger can move');
  }
  return parts;
}

export function parseAnimationDraft(input: unknown): AnimationDraft {
  const value = record(input);
  const trigger = parseTrigger(value['trigger']);
  const parts = parseParts(value['parts'], trigger);
  const effect = parseEffect(value['effect'], trigger, parts);
  const order = parseOption(value['order'], STAGGER_ORDERS);
  const scroll = parseOption(value['scroll'], SCROLL_PLAYS);
  const id = value['id'] === undefined ? undefined : parseAnimationId(value['id']);
  const container = value['container'] === undefined ? undefined : parseContainer(value['container']);
  if (container !== undefined && trigger !== 'view') {
    throw new Error('Animation container: only for scrolling into view');
  }
  return { target: parseTarget(value['target']), trigger, effect, parts, container, order, scroll, id };
}

function parseOption<T extends string>(input: unknown, options: readonly T[]): T | undefined {
  const option = options.find((candidate) => candidate === input);
  if (input !== undefined && option === undefined) {
    throw new Error('Animation option: unknown value');
  }
  return option;
}

export function parseTimelineStep(input: unknown): TimelineStep {
  const draft = parseAnimationDraft(input);
  if (draft.parts === 'lines') {
    throw new Error('Animation parts: a timeline cannot hold lines');
  }
  if (draft.trigger === 'loop') {
    throw new Error('Animation trigger: a timeline cannot hold a loop');
  }
  const timeline = record(record(input)['timeline']);
  const id = parseAnimationId(timeline['id']);
  if (timeline['kind'] === 'new') {
    return { ...draft, timeline: { kind: 'new', id } };
  }
  const start = STEP_STARTS.find((candidate) => candidate === timeline['start']);
  if (timeline['kind'] !== 'existing' || start === undefined) {
    throw new Error('Animation timeline: unknown kind or start');
  }
  return { ...draft, timeline: { kind: 'existing', id, script: parseSiteScriptPath(timeline['script']), start } };
}

export function parseStepAdded(input: unknown): { readonly id: string; readonly before: string; readonly after: string } {
  return object({ id: text, before: text, after: text })(input);
}

export function parseAnimationTimelines(input: unknown): readonly AnimationTimeline[] {
  return list(object({ id: text, script: parseSiteScriptPath, trigger: parseTrigger }))(input);
}

export function parseAnimationAddition(input: unknown): AnimationAddition {
  const value = record(input);
  const trigger = parseTrigger(value['trigger']);
  const parts = parseParts(value['parts'], trigger);
  return {
    id: parseAnimationId(value['id']),
    trigger,
    effect: parseEffect(value['effect'], trigger, parts),
    parts,
    element: parseAnimatedElement(value['element']),
  };
}

export function parseAnimatedElement(input: unknown): AnimatedElement {
  const element = record(input);
  const attributes = Object.entries(record(element['attributes'])).map(([name, written]) => [name, text(written)] as const);
  return {
    tag: element['tag'] === undefined ? undefined : text(element['tag']),
    classes: list(text)(element['classes']),
    attributes: Object.fromEntries(attributes),
  };
}

export function parseAnimationNaming(input: unknown): AnimationNaming {
  const value = record(input);
  return { index: count(value['index']), code: text(value['code']), id: parseAnimationId(value['id']) };
}

/** The parameters of an animation before and after a change, which undo and redo swap. */
export function parseAnimationNamed(input: unknown): { readonly before: string; readonly after: string } {
  return object({ before: text, after: text })(input);
}

export function parseElementAnimations(input: unknown): readonly ElementAnimation[] {
  return list(parseElementAnimation)(input);
}

function parseElementAnimation(input: unknown): ElementAnimation {
  const value = record(input);
  const parts = ANIMATION_PARTS.find((candidate) => candidate === value['parts']);
  if (parts !== value['parts']) {
    throw new Error('Animation parts: unknown value');
  }
  return {
    script: parseSiteScriptPath(value['script']),
    index: count(value['index']),
    id: value['id'] === undefined ? undefined : text(value['id']),
    code: text(value['code']),
    selector: text(value['selector']),
    parts,
    trigger: value['trigger'] === undefined ? undefined : parseTrigger(value['trigger']),
    timeline: value['timeline'] === undefined ? undefined : text(value['timeline']),
    moves: list(text)(value['moves']),
    own: boolean(value['own']),
    recipe: value['recipe'] === undefined ? undefined : parseRecipe(value['recipe'], parts),
  };
}

function parseRecipe(input: unknown, parts: AnimationParts | undefined): AnimationRecipe {
  const value = record(input);
  const trigger = parseTrigger(value['trigger']);
  const shape = value['shape'];
  if (shape !== 'stacki' && shape !== 'custom') {
    throw new Error('Animation shape: unknown value');
  }
  return {
    trigger,
    effect: value['effect'] === undefined ? undefined : parseEffect(value['effect'], trigger, parts),
    order: parseOption(value['order'], STAGGER_ORDERS),
    scroll: parseOption(value['scroll'], SCROLL_PLAYS),
    container: value['container'] === undefined ? undefined : text(value['container']),
    start: parseOption(value['start'], STEP_STARTS),
    shape,
  };
}

export function parseAnimationChange(input: unknown): AnimationChange {
  const value = record(input);
  const trigger = parseTrigger(value['trigger']);
  // Parts a person's own code moves can be ones the tab does not offer for this trigger; the script says whether they are there.
  const parts = parseOption(value['parts'], ANIMATION_PARTS);
  return {
    index: count(value['index']),
    code: text(value['code']),
    trigger,
    parts,
    effect: value['effect'] === undefined ? undefined : parseEffect(value['effect'], trigger, parts),
    order: parseOption(value['order'], STAGGER_ORDERS),
    scroll: parseOption(value['scroll'], SCROLL_PLAYS),
    container: parseContainerChange(value['container']),
    start: parseOption(value['start'], STEP_STARTS),
  };
}

function parseContainerChange(input: unknown): ContainerChange {
  const value = record(input);
  switch (value['kind']) {
    case 'same':
    case 'page':
      return { kind: value['kind'] };
    case 'element':
      return { kind: 'element', selector: parseContainer(value['selector']) };
    default:
      throw new Error('Animation container: unknown change');
  }
}

/** Any script of the site's, for an animation the person wrote themselves. */
export function parseSiteScriptPath(input: unknown): string {
  const file = text(input);
  if (!isSiteScript(file)) {
    throw new Error('Site script: expected a script in src/scripts');
  }
  return file;
}

export function parseAnimationMerge(input: unknown): AnimationMerge {
  const value = record(input);
  if (value['kind'] === 'unused') {
    return { kind: 'unused' };
  }
  if (value['kind'] !== 'merged') {
    throw new Error('Animation merge: unknown kind');
  }
  return { kind: 'merged', script: parseSiteScriptPath(value['script']), before: text(value['before']), after: text(value['after']) };
}

const parseEntry = object({ id: text, target: text, trigger: parseTrigger });

export function parseAnimationEntries(input: unknown): readonly AnimationEntry[] {
  return list(parseEntry)(input);
}

export function parseAnimationAdded(input: unknown): { readonly id: string } {
  return object({ id: text })(input);
}

/** The code taken out, which puts it back on undo. */
export function parseAnimationRemoved(input: unknown): { readonly code: string } {
  return object({ code: text })(input);
}

export function parseAnimationResult<T>(input: unknown, parseValue: (value: unknown) => T): AnimationResult<T> {
  const value = record(input);
  if (boolean(value['ok'])) {
    return { ok: true, value: parseValue(value['value']) };
  }
  const error = ANIMATION_PROBLEMS.find((candidate) => candidate === value['error']);
  if (error === undefined) {
    throw new Error('Animation problem: unknown value');
  }
  return { ok: false, error };
}
