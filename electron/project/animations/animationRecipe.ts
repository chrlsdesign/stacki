// What an animation of a script is in the Animation tab's own choices: its effect, the order of its parts, what the scroll
// does. Read from the code and not from a note beside it, so what the person or the Anime.js editor changed since counts.
import ts from 'typescript';
import {
  effectsFor,
  STAGGER_ORDERS,
  type AnimationEffect,
  type AnimationParts,
  type AnimationRecipe,
  type AnimationTrigger,
  type ScrollPlay,
  type StaggerOrder,
  type StepStart,
} from '../../../shared/properties/animations/animationsContract';
import { movesOf, movingTrigger, targetsOf, valueOf, type AnimationTargets, type MovingCall } from './animationCalls';
import { effectMoves, effectTiming, isOwnSelector, statementCode, stepTargets, type TextEdge } from './animationCode';
import { plain } from './animationMerge';

export interface ReadAnimation {
  readonly recipe: AnimationRecipe;
  readonly targets: AnimationTargets;
  readonly edge: TextEdge;
  /** What a change to it rewrites: all that Stacki wrote for it, or the person's statement it is in. */
  readonly statement: ts.Statement;
}

/** Undefined for a call whose element or trigger the code does not say. */
export function readAnimation(call: MovingCall): ReadAnimation | undefined {
  const trigger = movingTrigger(call);
  const targets = targetsOf(call.targets);
  if (trigger === undefined || targets === undefined) {
    return undefined;
  }
  const { parameters, timeline } = call;
  const written = writtenShape(call, targets, trigger);
  const scroll = timeline === undefined && trigger === 'view' ? scrollOptions(parameters) : undefined;
  return {
    recipe: {
      trigger,
      effect: effectOf(parameters, trigger, targets.parts),
      order: targets.parts === undefined ? undefined : orderOf(parameters),
      scroll: scroll === undefined ? undefined : scrollOf(scroll),
      container: scroll === undefined ? undefined : containerOf(scroll),
      start: timeline === undefined ? undefined : startOf(call.call),
      shape: written === undefined ? 'custom' : 'stacki',
    },
    targets,
    edge: written ?? 'plain',
    statement: written !== undefined && timeline === undefined ? topStatement(call.call) : nearestStatement(call.call),
  };
}

/** The object `onScroll()` is given, when that is what starts the animation. */
export function scrollOptions(parameters: ts.ObjectLiteralExpression): ts.ObjectLiteralExpression | undefined {
  const autoplay = valueOf(parameters, 'autoplay');
  const options = autoplay !== undefined && ts.isCallExpression(autoplay) ? autoplay.arguments[0] : undefined;
  return options !== undefined && ts.isObjectLiteralExpression(options) ? options : undefined;
}

/** The `stagger()` that has parts play one after another. */
export function staggerOf(parameters: ts.ObjectLiteralExpression): ts.CallExpression | undefined {
  const delay = valueOf(parameters, 'delay');
  return delay !== undefined && ts.isCallExpression(delay) && delay.expression.getText() === 'stagger' ? delay : undefined;
}

// How the text is cut, when the code around the parameters is what Stacki writes; undefined when it is anything else.
function writtenShape(call: MovingCall, targets: AnimationTargets, trigger: AnimationTrigger): TextEdge | undefined {
  if (!isOwnSelector(targets.selector)) {
    return undefined;
  }
  const edges: readonly TextEdge[] = ['plain', 'mask'];
  if (call.timeline !== undefined) {
    const written = around(call.targets.getText());
    return edges.find((edge) => around(stepTargets({ ...targets, edge })) === written);
  }
  const statement = topStatement(call.call);
  const start = statement.getStart();
  const text = statement.getText();
  const written = around(`${text.slice(0, call.parameters.getStart() - start)}{}${text.slice(call.parameters.end - start)}`);
  return edges.find((edge) => around(statementCode({ ...targets, trigger, edge }, '{}')) === written);
}

// Spaced and quoted any way. The mask's style has changed between versions of Stacki, and any of them is ours.
function around(code: string): string {
  return plain(code)
    .replace(/,(?=\))/g, '')
    .replace(/(<span)style='[^']*'/g, '$1style');
}

function topStatement(node: ts.Node): ts.Statement {
  const file = node.getSourceFile();
  const statement = file.statements.find((candidate) => candidate.pos <= node.pos && node.end <= candidate.end);
  if (statement === undefined) {
    throw new Error('Assertion failed: topStatement: a node of a script is in one of its statements');
  }
  return statement;
}

function nearestStatement(node: ts.Node): ts.Statement {
  let nearest = topStatement(node);
  // Climbs at most as far as the top-level statement.
  for (let parent = node.parent; parent !== nearest; parent = parent.parent) {
    if (ts.isExpressionStatement(parent) || ts.isVariableStatement(parent) || ts.isReturnStatement(parent)) {
      nearest = parent;
      break;
    }
  }
  return nearest;
}

function orderOf(parameters: ts.ObjectLiteralExpression): StaggerOrder | undefined {
  const [, options] = staggerOf(parameters)?.arguments ?? [];
  if (staggerOf(parameters) === undefined) {
    return undefined;
  }
  if (options === undefined) {
    return 'first';
  }
  const from = ts.isObjectLiteralExpression(options) ? valueOf(options, 'from') : options;
  if (from === undefined) {
    return 'first';
  }
  return STAGGER_ORDERS.find((order) => ts.isStringLiteralLike(from) && from.text === order);
}

function scrollOf(options: ts.ObjectLiteralExpression): ScrollPlay | undefined {
  const sync = valueOf(options, 'sync');
  if (sync === undefined) {
    return undefined;
  }
  if (ts.isStringLiteralLike(sync)) {
    return sync.text === 'play none' ? 'once' : sync.text === 'restart none' ? 'every' : undefined;
  }
  return sync.kind === ts.SyntaxKind.TrueKeyword || ts.isNumericLiteral(sync) ? 'follow' : undefined;
}

function containerOf(options: ts.ObjectLiteralExpression): string | undefined {
  const container = valueOf(options, 'container');
  return container !== undefined && ts.isStringLiteralLike(container) ? container.text : container?.getText();
}

function startOf(call: ts.CallExpression): StepStart | undefined {
  const position = call.arguments[2];
  if (position === undefined) {
    return 'after';
  }
  const text = ts.isStringLiteralLike(position) ? position.text : undefined;
  // How much two steps overlap is for the editor to tune.
  return text === '<<' ? 'with' : text !== undefined && /^<-=\d/.test(text) ? 'overlap' : undefined;
}

/**
 * The effect whose properties these are and that moves each the same way, the nearest one where several do: a slide of 60
 * pixels is still a slide. Undefined for anything else, such as a property more.
 */
function effectOf(parameters: ts.ObjectLiteralExpression, trigger: AnimationTrigger, parts: AnimationParts | undefined): AnimationEffect | undefined {
  const moves = new Set(movesOf(parameters));
  if (valueOf(parameters, 'keyframes') !== undefined) {
    return undefined;
  }
  let nearest: { readonly effect: AnimationEffect; readonly distance: number } | undefined;
  for (const effect of effectsFor(trigger, parts)) {
    const model = objectOf([...effectMoves(effect), ...effectTiming(trigger, effect)]);
    const names = movesOf(model);
    const same = names.length === moves.size && names.every((name) => moves.has(name));
    if (same && names.some((name) => name.startsWith('--'))) {
      return effect; // No other effect has the properties of a shader, so it is this one however it was tuned.
    }
    const distance = same ? distanceOf(parameters, model, names) : undefined;
    if (distance !== undefined && (nearest === undefined || distance < nearest.distance)) {
      nearest = { effect, distance };
    }
  }
  return nearest?.effect;
}

function objectOf(lines: readonly string[]): ts.ObjectLiteralExpression {
  const file = ts.createSourceFile('effect.js', `({ ${lines.join(', ')} });`, ts.ScriptTarget.Latest, true);
  const [statement] = file.statements;
  const wrapped = statement !== undefined && ts.isExpressionStatement(statement) ? statement.expression : undefined;
  if (wrapped === undefined || !ts.isParenthesizedExpression(wrapped) || !ts.isObjectLiteralExpression(wrapped.expression)) {
    throw new Error('Assertion failed: objectOf: the lines are the properties of an object');
  }
  return wrapped.expression;
}

// How far an animation is from an effect: undefined when one of its properties goes another way.
function distanceOf(parameters: ts.ObjectLiteralExpression, model: ts.ObjectLiteralExpression, names: readonly string[]): number | undefined {
  let distance = 0;
  for (const name of names) {
    const [value, expected] = [valueOf(parameters, name), valueOf(model, name)];
    if (value === undefined || expected === undefined) {
      return undefined;
    }
    if (plain(value.getText()) !== plain(expected.getText())) {
      if (isSameCall(value, expected)) {
        distance += 0.1; // Tuned inside `random()`, `stagger()` or `scrambleText()`.
        continue;
      }
      const [change, asked] = [changeOf(value), changeOf(expected)];
      if (change === undefined || asked === undefined || Math.sign(change) !== Math.sign(asked)) {
        return undefined;
      }
      distance += change === 0 ? 0 : Math.abs(Math.log(change / asked));
    }
  }
  // Two effects can differ in their pace alone: a bounce is a slide down with another ease.
  for (const name of ['ease', 'duration']) {
    distance += plain(valueOf(parameters, name)?.getText() ?? '') === plain(valueOf(model, name)?.getText() ?? '') ? 0 : 1;
  }
  return distance;
}

// Whether both are worked out by the same function of Anime.js, all of the value or where it starts.
function isSameCall(value: ts.Expression, expected: ts.Expression): boolean {
  const called = (written: ts.Expression): string | undefined => {
    const start = ts.isObjectLiteralExpression(written) ? valueOf(written, 'from') : written;
    return start !== undefined && ts.isCallExpression(start) ? start.expression.getText() : undefined;
  };
  return called(expected) !== undefined && called(value) === called(expected);
}

// How much a value goes up or down from its start to its end; undefined when the code does not say.
function changeOf(value: ts.Expression): number | undefined {
  const items = ts.isArrayLiteralExpression(value) ? value.elements : [value];
  const [first, last] = [items[0], items.at(-1)];
  if (first === undefined || last === undefined) {
    return undefined;
  }
  const from = ts.isObjectLiteralExpression(first) ? valueOf(first, 'from') : items.length > 1 ? first : undefined;
  const to = ts.isObjectLiteralExpression(last) ? valueOf(last, 'to') : last;
  const [start, end] = [numberIn(from), numberIn(to)];
  return start === undefined || end === undefined ? undefined : end - start;
}

// `40`, `-40`, `'160%'`, and the number of `'blur(12px)'`.
function numberIn(value: ts.Expression | undefined): number | undefined {
  if (value === undefined || (!ts.isStringLiteralLike(value) && !ts.isNumericLiteral(value) && !ts.isPrefixUnaryExpression(value))) {
    return undefined;
  }
  const found = /-?\d*\.?\d+/.exec(ts.isStringLiteralLike(value) ? value.text : value.getText())?.[0];
  return found === undefined ? undefined : Number(found);
}
