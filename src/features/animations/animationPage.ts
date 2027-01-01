// What an animation needs of the open page or component, read from its tree: the name the element already has, the
// script the file already loads, and what to call an element that has no name yet.
import type { EditorNode } from '../../editor/pageView';
import {
  ANIMATE_ATTRIBUTE,
  ANIMATION_PARTS,
  animationScriptFor,
  animationScriptIn,
  containerSelector,
  isAnimationTarget,
  isPlainId,
  newTarget,
  siteScriptsIn,
  type AnimatedElement,
  type AnimationParts,
} from '../../../shared/properties/animations/animationsContract';

export interface AnimationPlace {
  readonly script: string;
  /** `missing`: the file has no `<script>` that loads it yet. */
  readonly tag: 'present' | 'missing';
}

/**
 * What can be done with the selection. A component that takes any HTML attribute (most of a Lumos site) hands the name to
 * its element, so this one use of it is animated. It says so in the type of its props or by passing on the rest of them,
 * which is also what the Settings tab offers its Attributes by; `component` is one that does not, and is opened to animate inside it.
 */
export type AnimationSubject =
  | { readonly kind: 'none' }
  | { readonly kind: 'component' }
  /** `target` is the name it has, `newTarget` the one it would get. */
  | {
      readonly kind: 'element';
      readonly nodeId: string;
      readonly target: string | undefined;
      readonly newTarget: string;
      readonly script: string;
      /** That one and the others the file loads, whose timelines play on it. */
      readonly scripts: readonly string[];
      /** The page or component it is in. */
      readonly file: string;
      /** What can move besides the element itself. */
      readonly parts: readonly AnimationParts[];
      /** What it is or holds, as far as the page says. */
      readonly images: HeldImages;
      /** The elements around it, nearest first: one of them may be what scrolls. */
      readonly around: readonly AnimationSurrounding[];
    };

/** The images an effect can draw. `one` is an image or has a single one in it; `unknown` is up to what a component draws. */
export type HeldImages = 'none' | 'one' | 'group' | 'unknown';

export interface AnimationSurrounding {
  readonly nodeId: string;
  /** As the Navigator names it: its tag and first class. */
  readonly label: string;
  /** What a script finds it by, once it has an id or a name of Stacki's. */
  readonly selector: string | undefined;
}

// They have no box of their own on the page, or are the page itself.
const UNSUITED_TAGS: ReadonlySet<string> = new Set(['html', 'head', 'body', 'slot', 'template', 'meta', 'link', 'title', 'Fragment', '']);

export function animationSubject(
  node: EditorNode | undefined,
  nodes: readonly EditorNode[],
  file: string | undefined,
  component: { readonly extendsTag?: string | undefined; readonly hasRest?: boolean | undefined } | undefined,
): AnimationSubject {
  if (node === undefined || file?.endsWith('.astro') !== true || node.id === 'layout') {
    return { kind: 'none' };
  }
  if (node.kind === 'component') {
    if (node.name === 'Fragment') {
      return { kind: 'none' };
    }
    // Astro's own Image and Picture, and a tag kept in a variable, put every attribute on their element.
    const passesOn = component !== undefined && (component.extendsTag !== undefined || component.hasRest === true);
    if (node.astroAsset !== true && !node.dynamicTag && !passesOn) {
      return { kind: 'component' };
    }
  } else if (node.kind !== 'element' || UNSUITED_TAGS.has(String(node.name))) {
    return { kind: 'none' };
  }
  const { script } = animationPlace(nodes, file);
  const named = node.props?.[ANIMATE_ATTRIBUTE];
  if (named !== undefined && (named.type !== 'string' || !isAnimationTarget(named.value))) {
    return { kind: 'none' }; // Written by hand as code: its name is not known here.
  }
  return {
    kind: 'element',
    nodeId: node.id,
    target: named?.value,
    newTarget: newTarget(file, animationNoun(String(node.name)), animationTargets(nodes)),
    script,
    scripts: [...new Set([script, ...loadedScripts(nodes, file)])],
    file,
    parts: animationParts(node),
    images: heldImages(node),
    around: surroundings(nodes, node.id),
  };
}

// What a component holds is its own file's, so nothing is ruled out for one.
function animationParts(node: EditorNode): readonly AnimationParts[] {
  const inside = everyNode(node.children ?? []);
  const texts = node.kind === 'component' || inside.some((child) => child.kind !== 'element' && child.kind !== 'raw');
  const children = (node.children ?? []).some((child) => child.kind !== 'text' && child.kind !== 'raw');
  return ANIMATION_PARTS.filter((parts) => (parts === 'children' ? children : texts));
}

function heldImages(node: EditorNode): HeldImages {
  const all = [node, ...everyNode(node.children ?? [])];
  const count = all.filter(isImage).length;
  const repeated = all.some((each) => each.kind === 'map' && everyNode(each.children ?? []).some(isImage));
  if (count > 1 || repeated) {
    return 'group';
  }
  // Any component may hold one: what is in it is its own file's.
  if (all.some((each) => each.kind === 'component' && each.name !== 'Fragment' && !isImage(each))) {
    return 'unknown';
  }
  return count === 1 ? 'one' : 'none';
}

function isImage(node: EditorNode): boolean {
  return node.kind === 'component' ? node.astroAsset === true : node.kind === 'element' && node.name === 'img';
}

function surroundings(nodes: readonly EditorNode[], nodeId: string): readonly AnimationSurrounding[] {
  const parents = new Map<string, EditorNode>();
  for (const node of everyNode(nodes)) {
    for (const child of node.children ?? []) {
      parents.set(child.id, node);
    }
  }
  const around: AnimationSurrounding[] = [];
  // At most every node once: a tree has no way back down.
  for (let parent = parents.get(nodeId); parent !== undefined; parent = parents.get(parent.id)) {
    if ((parent.kind === 'element' || parent.kind === 'component') && !UNSUITED_TAGS.has(String(parent.name)) && parent.id !== 'layout') {
      const { attributes, classes } = animatedElement(parent, []);
      const label = classes[0] === undefined ? String(parent.name) : `${parent.name}.${classes[0]}`;
      around.push({ nodeId: parent.id, label, selector: selectorOf(attributes['id'], attributes[ANIMATE_ATTRIBUTE]) });
    }
  }
  return around;
}

function selectorOf(id: string | undefined, target: string | undefined): string | undefined {
  return (id !== undefined && isPlainId(id)) || target !== undefined ? containerSelector({ id, target: target ?? '' }) : undefined;
}

/** The element as a selector in a script can name it: what is written on it, and the classes it has on the canvas. */
export function animatedElement(node: EditorNode, renderedClasses: readonly string[]): AnimatedElement {
  const attributes: Record<string, string> = {};
  for (const [name, prop] of Object.entries(node.props ?? {})) {
    if (prop.type === 'string') {
      attributes[name] = prop.value;
    }
  }
  const written = (attributes['class'] ?? '').split(/\s+/).filter((name) => name !== '');
  return {
    tag: node.kind === 'element' ? node.name : attributes['tag'],
    classes: [...new Set([...written, ...renderedClasses])],
    attributes,
  };
}

export function animationPlace(nodes: readonly EditorNode[], file: string): AnimationPlace {
  for (const node of everyNode(nodes)) {
    const script = node.kind === 'raw' && node.name === 'script' ? animationScriptIn(node.inner ?? '', file) : undefined;
    if (script !== undefined) {
      return { script, tag: 'present' };
    }
  }
  return { script: animationScriptFor(file), tag: 'missing' };
}

function loadedScripts(nodes: readonly EditorNode[], file: string): readonly string[] {
  return everyNode(nodes).flatMap((node) => (node.kind === 'raw' && node.name === 'script' ? siteScriptsIn(node.inner ?? '', file) : []));
}

export function animationTargets(nodes: readonly EditorNode[]): ReadonlySet<string> {
  const targets = new Set<string>();
  for (const node of everyNode(nodes)) {
    const named = node.props?.[ANIMATE_ATTRIBUTE];
    if (named?.type === 'string') {
      targets.add(named.value);
    }
  }
  return targets;
}

/** The word for a tag in an animation's name, which the editor lists: `h1` says less than `heading`. */
export function animationNoun(tag: string): string {
  if (/^h[1-6]$/.test(tag)) {
    return 'heading';
  }
  const words: Readonly<Record<string, string>> = { a: 'link', img: 'image', li: 'item', p: 'text', ul: 'list', ol: 'list' };
  return words[tag.toLowerCase()] ?? tag;
}

function everyNode(nodes: readonly EditorNode[]): readonly EditorNode[] {
  const all: EditorNode[] = [...nodes];
  // Grows as it is walked: each node of the page is added once, by its parent.
  for (const node of all) {
    all.push(...(node.children ?? []));
  }
  return all;
}
