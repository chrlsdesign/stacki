// The code Stacki writes in an animation script: what an effect changes, whose element it moves and how it is started. Every
// value is a literal in its call, because that is what the Anime.js editor can change and save
// (node_modules/@animatorkit/editor/docs/agents.md in the site).
import ts from 'typescript';
import { err, ok } from '../../../shared/core/result';
import {
  ANIMATE_ATTRIBUTE,
  usualScroll,
  type AnimationEffect,
  type AnimationParts,
  type AnimationResult,
  type AnimationTrigger,
  type ScrollPlay,
  type StaggerOrder,
} from '../../../shared/properties/animations/animationsContract';
import { eolOf, parsed, visit } from './scriptSyntax';

const PACKAGE = 'animejs';
const ANIME_NAMES = ['animate', 'createTimeline', 'onScroll', 'random', 'scrambleText', 'splitText', 'stagger'] as const;
export const SELECTOR = new RegExp(`^\\[${ANIMATE_ATTRIBUTE}="([^"]+)"\\]$`);

// Sped up rather than left out: an element that starts invisible must still end visible.
export const NEW_SCRIPT = `import { engine } from '${PACKAGE}';

// For people who ask their device for less motion, animations jump to their end.
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  engine.speed = 1000;
}
`;

// A setting of a shader: it is there from the first moment and stays. The Anime.js editor changes the end its playhead is
// on, the last one after a play, so two equal ends would become a slide. This has one end, and an ease that is at it at once.
function held(name: string, value: number): string {
  return `'${name}': { to: ${value}, ease: 'out(9999)' }`;
}

// What moves. Every value is one the Anime.js editor can change: a number, a unit string or a list of keyframes.
const EFFECT_LINES: Readonly<Record<AnimationEffect, readonly string[]>> = {
  'fade-in': ['opacity: { from: 0, to: 1 }'],
  'slide-up': ['opacity: { from: 0, to: 1 }', 'y: { from: 40, to: 0 }'],
  'slide-down': ['opacity: { from: 0, to: 1 }', 'y: { from: -40, to: 0 }'],
  'slide-left': ['opacity: { from: 0, to: 1 }', 'x: { from: 40, to: 0 }'],
  'slide-right': ['opacity: { from: 0, to: 1 }', 'x: { from: -40, to: 0 }'],
  'zoom-in': ['opacity: { from: 0, to: 1 }', 'scale: { from: 0.9, to: 1 }'],
  'zoom-out': ['opacity: { from: 0, to: 1 }', 'scale: { from: 1.1, to: 1 }'],
  'pop-in': ['opacity: { from: 0, to: 1 }', 'scale: { from: 0.6, to: 1 }'],
  'bounce-in': ['opacity: { from: 0, to: 1 }', 'y: { from: -60, to: 0 }'],
  'rotate-in': ['opacity: { from: 0, to: 1 }', 'rotate: { from: -8, to: 0 }'],
  // Without a perspective the browser draws the turn flat, as a squash.
  'flip-in': ['opacity: { from: 0, to: 1 }', 'perspective: { from: 800, to: 800 }', 'rotateX: { from: -80, to: 0 }'],
  'blur-in': ['opacity: { from: 0, to: 1 }', "filter: { from: 'blur(12px)', to: 'blur(0px)' }"],
  // Cut a little outside the element in the end, or its shadow and the tails of its letters would stay cut off.
  unveil: ["clipPath: { from: 'inset(120% -20% -20% -20%)', to: 'inset(-20% -20% -20% -20%)' }"],
  'circle-in': ["clipPath: { from: 'circle(0% at 50% 50%)', to: 'circle(100% at 50% 50%)' }"],
  'skew-up': ['opacity: { from: 0, to: 1 }', 'y: { from: 80, to: 0 }', 'skewY: { from: 7, to: 0 }'],
  'swing-in': ['opacity: { from: 0, to: 1 }', 'perspective: { from: 800, to: 800 }', 'x: { from: -80, to: 0 }', 'rotateY: { from: -90, to: 0 }'],
  'mask-up': ["y: { from: '160%', to: 0 }"],
  // The same places every time the page loads, so what the person tunes in the editor is what plays.
  'scatter-in': [
    'opacity: { from: 0, to: 1 }',
    'x: { from: random({ min: -60, max: 60, perTarget: true, seed: 1 }), to: 0 }',
    'y: { from: random({ min: -60, max: 60, perTarget: true, seed: 2 }), to: 0 }',
    'rotate: { from: random({ min: -45, max: 45, perTarget: true, seed: 3 }), to: 0 }',
  ],
  // Spread out from the middle, without a letter spacing that would wrap the text anew.
  'gather-in': ['opacity: { from: 0, to: 1 }', 'x: { from: stagger([-80, 80]), to: 0 }'],
  // The axis starts behind each part, so it comes over the top of a drum where a flip turns on the spot. It ends in the
  // part itself: left behind it, the perspective would keep the part drawn larger than its text.
  'drum-in': [
    'opacity: { from: 0, to: 1 }',
    'perspective: { from: 600, to: 600 }',
    'rotateX: { from: 100, to: 0 }',
    "transformOrigin: { from: '50% 50% -0.8em', to: '50% 50% 0em' }",
  ],
  // Capitals are so much wider than most text that lines would wrap anew while they settle.
  decode: ["innerHTML: scrambleText({ chars: 'a-z0-9', settleDuration: 600, settleRate: 20 })"],
  grow: ['scale: { from: 1, to: 1.05 }'],
  shrink: ['scale: { from: 1, to: 0.95 }'],
  lift: ['y: { from: 0, to: -6 }'],
  nudge: ['x: { from: 0, to: 6 }'],
  tilt: ['rotate: { from: 0, to: 3 }'],
  spin: ['rotate: { from: 0, to: 360 }'],
  shake: ['x: [{ from: 0, to: -6 }, { to: 6 }, { to: -4 }, { to: 0 }]'],
  jelly: ['scaleX: [{ from: 1, to: 1.15 }, { to: 0.92 }, { to: 1.04 }, { to: 1 }]', 'scaleY: [{ from: 1, to: 0.88 }, { to: 1.08 }, { to: 0.98 }, { to: 1 }]'],
  'tilt-3d': ['perspective: { from: 600, to: 600 }', 'rotateX: { from: 0, to: 8 }', 'rotateY: { from: 0, to: -12 }', 'scale: { from: 1, to: 1.04 }'],
  fade: ['opacity: { from: 1, to: 0.7 }'],
  // Custom properties, which the script of the shader reads from the element. The first moves, the others are its settings.
  liquid: ["'--liquid': { from: 0, to: 0.7 }", held('--liquid-size', 0.25), held('--liquid-fringe', 0.1)],
  ring: ["'--ring': { from: 0, to: 1 }", held('--ring-bend', 0.35), held('--ring-blur', 0.5)],
  warp: ["'--warp': { from: 1, to: 0 }", held('--warp-speed', 1), held('--warp-fringe', 0.25)],
  develop: ["'--develop': { from: 0, to: 1 }", held('--develop-size', 0.4), held('--develop-fringe', 0.5)],
  globe: ["'--globe': { from: 0, to: 1 }", held('--globe-tilt', 0.4), held('--globe-speed', 1)],
  torn: ["'--torn': { from: 0, to: 1 }", held('--torn-size', 0.3), held('--torn-spread', 1)],
  float: ['y: { from: 0, to: -12 }'],
  pulse: ['scale: { from: 1, to: 1.05 }'],
  blink: ['opacity: { from: 1, to: 0.4 }'],
  wiggle: ['rotate: { from: -3, to: 3 }'],
  morph: ["borderRadius: { from: '60% 40% 30% 70% / 60% 30% 70% 40%', to: '30% 60% 70% 40% / 50% 60% 30% 60%' }"],
  turn: ['rotate: { from: 0, to: 360 }'],
};

interface Timing {
  readonly duration: number;
  readonly ease: string;
}

const ENTRANCE_TIMING: Timing = { duration: 800, ease: 'out(3)' };
// Slow enough to stay in the background.
const LOOP_TIMING: Timing = { duration: 1500, ease: 'inOut(2)' };
const REACTION_TIMING: Timing = { duration: 250, ease: 'out(2)' };

// The effects that are not themselves at their trigger's own pace: a pop is its overshoot, a bounce its landings.
const EFFECT_TIMING: Readonly<Partial<Record<AnimationEffect, Timing>>> = {
  'pop-in': { duration: 600, ease: 'outBack' },
  'bounce-in': { duration: 1000, ease: 'outBounce' },
  unveil: { duration: 1200, ease: 'inOut(4)' },
  'circle-in': { duration: 1200, ease: 'inOut(3)' },
  'skew-up': { duration: 1000, ease: 'out(4)' },
  'swing-in': { duration: 1100, ease: 'out(4)' },
  'gather-in': { duration: 1200, ease: 'out(4)' },
  'drum-in': { duration: 900, ease: 'out(3)' },
  jelly: { duration: 700, ease: 'inOut(2)' },
  'tilt-3d': { duration: 400, ease: 'out(3)' },
  liquid: { duration: 600, ease: 'out(2)' },
  ring: { duration: 20000, ease: 'linear' }, // Its length only counts in a loop: a scroll moves it at its own pace.
  warp: { duration: 1200, ease: 'out(3)' },
  develop: { duration: 2400, ease: 'inOut(1.5)' }, // Slow: what is seen is how it spreads.
  globe: { duration: 1600, ease: 'inOut(2)' },
  torn: { duration: 1800, ease: 'out(1.5)' },
  morph: { duration: 4000, ease: 'inOut(2)' },
  'mask-up': { duration: 900, ease: 'out(4)' },
  turn: { duration: 8000, ease: 'linear' },
  spin: { duration: 600, ease: 'inOut(2)' },
  shake: { duration: 400, ease: 'inOut(2)' },
};

// How long after one part the next one starts. Close enough that a line of letters is one movement.
const STAGGER_MS: Readonly<Record<AnimationParts, number>> = { children: 100, lines: 100, words: 60, chars: 30 };

// Anime.js lets the animation made last take a property from an earlier one for good, even while it only waits for a
// pointer: a heading that slides up on load and lifts on hover stopped sliding. `none` leaves the earlier one alone.
const COMPOSITION = "composition: 'none'";

const TRIGGER_TIMING: Readonly<Record<AnimationTrigger, Timing>> = {
  load: ENTRANCE_TIMING,
  view: ENTRANCE_TIMING,
  hover: REACTION_TIMING,
  click: REACTION_TIMING,
  loop: LOOP_TIMING,
};

// Back and forth, except for a turn that ends where it starts.
function loopLines(effect: AnimationEffect | undefined): readonly string[] {
  return effect === 'turn' || effect === 'ring' ? ['loop: true', COMPOSITION] : ['loop: true', 'alternate: true', COMPOSITION];
}

/** What an effect writes in an animation, one property each: what moves, then its timing. */
export function animationProperties(trigger: AnimationTrigger, effect: AnimationEffect): readonly string[] {
  return [...effectMoves(effect), ...effectTiming(trigger, effect), ...triggerLines(trigger, effect)];
}

export function effectMoves(effect: AnimationEffect): readonly string[] {
  return EFFECT_LINES[effect];
}

export function effectTiming(trigger: AnimationTrigger, effect: AnimationEffect): readonly string[] {
  if (effect === 'decode') {
    return []; // `scrambleText()` sets its own duration and ease, and these would look tunable without doing anything.
  }
  const { duration, ease } = EFFECT_TIMING[effect] ?? TRIGGER_TIMING[trigger];
  return [`duration: ${duration}`, `ease: '${ease}'`];
}

/** What an animation needs for when it plays, whatever it does. */
export function triggerLines(trigger: AnimationTrigger, effect: AnimationEffect | undefined): readonly string[] {
  if (trigger === 'loop') {
    return loopLines(effect);
  }
  return trigger === 'hover' || trigger === 'click' ? [COMPOSITION] : [];
}

/** Plays what `name` holds as the pointer enters or clicks the element, and back again after. */
export function pointerCode(trigger: 'hover' | 'click', selector: string, name: string): readonly string[] {
  const listeners =
    trigger === 'hover'
      ? [`element.addEventListener('mouseenter', () => ${name}.play());`, `element.addEventListener('mouseleave', () => ${name}.reverse());`]
      : ["element.addEventListener('click', () => {", '  open = !open;', `  open ? ${name}.play() : ${name}.reverse();`, '});'];
  return [
    ...(trigger === 'click' ? ['let open = false;'] : []),
    `for (const element of document.querySelectorAll('${selector}')) {`,
    ...listeners.map((line) => `  ${line}`),
    '}',
  ];
}

export function selectorFor(target: string): string {
  return `[${ANIMATE_ATTRIBUTE}="${target}"]`;
}

/** Whether a selector is one Stacki writes, which names one element of a page and nothing else. */
export function isOwnSelector(selector: string): boolean {
  return SELECTOR.test(selector);
}

function targetsCode(selector: string, parts: AnimationParts | undefined): string {
  switch (parts) {
    case undefined:
      return `'${selector}'`;
    case 'children':
      return `'${selector} > *'`;
    case 'lines':
    case 'words':
    case 'chars':
      return `text.${parts}`;
    default: {
      const exhaustive: never = parts;
      return exhaustive;
    }
  }
}

/** What a scroll animation waits for. `watched` is the element, where that is not simply what moves. */
export interface ScrollStart {
  readonly container: string | undefined;
  readonly watched: string | undefined;
  readonly play: ScrollPlay | undefined;
  readonly effect: AnimationEffect | undefined;
}

// As soon as its top edge enters: a later point is never reached by an element at the very end of the page. One that
// follows the scroll is done at the middle of the screen, or where the page ends for an element that never gets there. It
// follows exactly: smoothed (`sync: 0.9`), one jump down the page could leave it short of where the scroll is.
const SCROLL_CODE: Readonly<Record<ScrollPlay, readonly string[]>> = {
  once: ["enter: 'end start'", "leave: 'start end'", "sync: 'play none'", 'repeat: false'],
  every: ["enter: 'end start'", "leave: 'start end'", "sync: 'restart none'", 'repeat: true'],
  follow: ["enter: 'end start'", "leave: 'min+=50% center'", 'sync: true'],
};

const RING_FOLLOWS = ["enter: 'end start'", "leave: 'start end'", 'sync: true'];

export function scrollLine({ container, watched, effect, play = usualScroll(effect) }: ScrollStart): string {
  return `autoplay: onScroll({ ${[...scrollPlace({ container, watched }), ...scrollPlay(play, effect)].join(', ')} })`;
}

export function scrollPlace({ container, watched }: Pick<ScrollStart, 'container' | 'watched'>): readonly string[] {
  return [...(container === undefined ? [] : [`container: ${quoted(container)}`]), ...(watched === undefined ? [] : [`target: ${quoted(watched)}`])];
}

/** What of `onScroll()` says how an animation goes along with the scroll. */
export function scrollPlay(play: ScrollPlay, effect: AnimationEffect | undefined): readonly string[] {
  // A ring turns for as long as it is seen; everything else has arrived by the middle of the screen.
  return effect === 'ring' && play === 'follow' ? RING_FOLLOWS : SCROLL_CODE[play];
}

const ORDER_CODE: Readonly<Record<StaggerOrder, string>> = {
  first: '',
  last: ", { from: 'last' }",
  center: ", { from: 'center' }",
  random: ", { from: 'random', seed: 1 }",
};

/** The delay that has parts of an element play one after another; nothing for the element itself. `between` is another time than ours. */
export function staggerLines(parts: AnimationParts | undefined, order: StaggerOrder = 'first', between?: string): readonly string[] {
  return parts === undefined ? [] : [`delay: stagger(${between ?? STAGGER_MS[parts]}${ORDER_CODE[order]})`];
}

/** Whether split text is cut off around each part, which only a rising text is. */
export type TextEdge = 'mask' | 'plain';

export function edgeOf(effect: AnimationEffect | undefined): TextEdge {
  return effect === 'mask-up' ? 'mask' : 'plain';
}

const SPLIT_NAMES = { lines: 'line', words: 'word', chars: 'char' } as const;

/**
 * How `splitText()` is to split. Text that rises from a mask gets one around each part, a little larger than its line:
 * where lines are set close together, an exact one cuts the tail off g and the accent off É for good. A clip path is
 * larger without room of its own, so the text keeps the height it has. The part starts far enough down to be past it.
 */
function splitOptions(parts: 'lines' | 'words' | 'chars', edge: TextEdge): string {
  const mask = `'<span style="clip-path: inset(-0.2em -0.1em)"><span data-${SPLIT_NAMES[parts]}="{i}">{value}</span></span>'`;
  const words = parts === 'lines' ? ', words: false' : '';
  return `{ ${parts}: ${edge === 'mask' ? mask : 'true'}${words} }`;
}

/** Runs a block unless the person asked their device for less motion: a loop has no end to jump to. */
function unlessReduced(code: string): string {
  return `if (!matchMedia('(prefers-reduced-motion: reduce)').matches) ${code}`;
}

/** `call(targets, { … })` with one parameter on each line, and what follows them. */
export function callCode(call: string, targets: string, lines: readonly string[], position = ''): string {
  return `${call}(${targets}, ${objectCode(lines)}${position})`;
}

export function objectCode(lines: readonly string[]): string {
  return `{\n${lines.map((line) => `  ${line},\n`).join('')}}`;
}

/** What an animation on its own is around its parameters. */
export interface AnimationShape {
  readonly selector: string;
  readonly trigger: AnimationTrigger;
  readonly parts: AnimationParts | undefined;
  readonly edge: TextEdge;
}

/** The statement that is one animation, around `parameters`: an object literal with nothing before its lines. */
export function statementCode({ selector, trigger, parts, edge }: AnimationShape, parameters: string): string {
  const call = `animate(${targetsCode(selector, parts)}, ${parameters})`;
  if (parts === 'lines') {
    // Its lines are other elements each time the text wraps anew, so the split makes the animation, again for each.
    return `splitText('${selector}', ${splitOptions(parts, edge)}).addEffect((text) =>\n${call.replace(/^/gm, '  ')},\n);`;
  }
  const split = parts === 'words' || parts === 'chars' ? [`const text = splitText('${selector}', ${splitOptions(parts, edge)});`] : [];
  switch (trigger) {
    case 'load':
    case 'view':
      return split.length === 0 ? `${call};` : block([...split, `${call};`]);
    case 'loop':
      return unlessReduced(block([...split, `${call};`]));
    case 'hover':
    case 'click':
      return block([...split, `const animation = ${call};`, ...pointerCode(trigger, selector, 'animation')]);
    default: {
      const exhaustive: never = trigger;
      return exhaustive;
    }
  }
}

/** What a step of a timeline moves, split where it is used: a timeline has no constant of its own for it. */
export function stepTargets({ selector, parts, edge }: Omit<AnimationShape, 'trigger'>): string {
  return parts === 'words' || parts === 'chars' ? `splitText('${selector}', ${splitOptions(parts, edge)}).${parts}` : targetsCode(selector, parts);
}

// In a block of its own, so its names never meet another animation's.
export function block(lines: readonly string[]): string {
  return `{\n${lines.join('\n').replace(/^/gm, '  ')}\n}`;
}

// A person's own words as a string: single quotes as in the rest of the script, double ones around an apostrophe.
export function quoted(id: string): string {
  if (id.includes("'") && !/["\\]/.test(id)) {
    return `"${id}"`;
  }
  return `'${id.replace(/[\\']/g, '\\$&')}'`;
}

/** The script with a statement more at its end. */
export function appended(source: string, code: string): string {
  const eol = eolOf(source);
  const body = source.trimEnd();
  return `${body}${body === '' ? '' : eol + eol}${code.replace(/\r?\n/g, eol)}${eol}`;
}

// Each Anime.js function `code` calls is imported from the package under its own name, added to the first import that can take it.
export function withImports(source: string, code: string): AnimationResult<string> {
  const names = ANIME_NAMES.filter((name) => new RegExp(`(?<![.\\w])${name}\\(`).test(code));
  const file = parsed(source);
  if (file === undefined) {
    return err('script-code');
  }
  const present = new Set<string>();
  let bindings: ts.NamedImports | undefined;
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== PACKAGE) {
      continue;
    }
    const named = statement.importClause?.namedBindings;
    if (named !== undefined && ts.isNamedImports(named)) {
      bindings ??= named;
      for (const element of named.elements) {
        if (element.propertyName === undefined) {
          present.add(element.name.text);
        }
      }
    }
  }
  const missing = names.filter((name) => !present.has(name));
  if (missing.length === 0) {
    return ok(source);
  }
  if (missing.some((name) => declares(file, name))) {
    return err('script-code'); // The name means something else here.
  }
  if (bindings === undefined) {
    return ok(`import { ${missing.join(', ')} } from '${PACKAGE}';${eolOf(source)}${source}`);
  }
  const all = [...missing, ...bindings.elements.map((element) => element.getText(file))].sort((left, right) => left.localeCompare(right));
  return ok(`${source.slice(0, bindings.getStart(file))}{ ${all.join(', ')} }${source.slice(bindings.end)}`);
}

function declares(file: ts.SourceFile, name: string): boolean {
  let found = false;
  visit(file, (node) => {
    const declared = ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isImportSpecifier(node) || ts.isImportClause(node);
    if (declared && node.name !== undefined && ts.isIdentifier(node.name) && node.name.text === name) {
      found = true;
    }
  });
  return found;
}
