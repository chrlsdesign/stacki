// Animations added to an element in the Animation tab (src/features/animations): what can be picked, where the script
// lives, and what crosses IPC. The page holds a `data-animate` name on the element and one `<script>` that imports the
// file's own animation script; the script holds ordinary Anime.js calls (electron/project/animations/animationScript.ts).
//
// The calls are in a script file and not in the page because the Anime.js editor can only save a script file.
import { assert } from '../../core/assert';
import { boolean, list, object, record, text } from '../../core/boundary';
import type { Result } from '../../core/result';

/** The attribute that names an animated element. A class would do, but classes are renamed and combined for styling. */
export const ANIMATE_ATTRIBUTE = 'data-animate';

export const ENTRANCE_EFFECTS = ['fade-in', 'slide-up', 'slide-down', 'slide-left', 'slide-right', 'zoom-in'] as const;
export const REACTION_EFFECTS = ['grow', 'lift', 'tilt', 'fade'] as const;
export type AnimationEffect = (typeof ENTRANCE_EFFECTS)[number] | (typeof REACTION_EFFECTS)[number];

/** When an animation plays. `load` and `view` bring an element in; `hover` and `click` play forwards, then back. */
export const ANIMATION_TRIGGERS = ['load', 'view', 'hover', 'click'] as const;
export type AnimationTrigger = (typeof ANIMATION_TRIGGERS)[number];

export function effectsFor(trigger: AnimationTrigger): readonly AnimationEffect[] {
  switch (trigger) {
    case 'load':
    case 'view':
      return ENTRANCE_EFFECTS;
    case 'hover':
    case 'click':
      return REACTION_EFFECTS;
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
  /** The `id` the person typed; undefined takes one from `animationId`. */
  readonly id: string | undefined;
}

/** What the Animation tab's form asks for. */
export type AnimationChoice = Omit<AnimationDraft, 'target'>;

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
  readonly element: AnimatedElement;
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
  if (specifier === undefined) {
    return undefined;
  }
  const parts = file.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') {
      parts.pop();
    } else if (part !== '.') {
      parts.push(part);
    }
  }
  const script = parts.join('/');
  return isAnimationScript(script) ? script : undefined;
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
export function animationId(target: string, effect: AnimationEffect, taken: ReadonlySet<string>): string {
  const words = `${target} ${effect}`.replaceAll('-', ' ');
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

function slug(word: string): string {
  return word
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, TARGET_WORD_LENGTH_MAX)
    .replace(/^-+|-+$/g, '');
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

function parseEffect(input: unknown, trigger: AnimationTrigger): AnimationEffect {
  const effect = effectsFor(trigger).find((candidate) => candidate === input);
  if (effect === undefined) {
    throw new Error('Animation effect: not one of this trigger’s');
  }
  return effect;
}

export function parseAnimationDraft(input: unknown): AnimationDraft {
  const value = record(input);
  const trigger = parseTrigger(value['trigger']);
  const effect = parseEffect(value['effect'], trigger);
  const id = value['id'] === undefined ? undefined : parseAnimationId(value['id']);
  return { target: parseTarget(value['target']), trigger, effect, id };
}

export function parseAnimationAddition(input: unknown): AnimationAddition {
  const value = record(input);
  const element = record(value['element']);
  const trigger = parseTrigger(value['trigger']);
  const attributes = Object.entries(record(element['attributes'])).map(([name, written]) => [name, text(written)] as const);
  return {
    id: parseAnimationId(value['id']),
    trigger,
    effect: parseEffect(value['effect'], trigger),
    element: {
      tag: element['tag'] === undefined ? undefined : text(element['tag']),
      classes: list(text)(element['classes']),
      attributes: Object.fromEntries(attributes),
    },
  };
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
