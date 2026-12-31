// What an animation needs written on the page: the name its script finds the element by, a name for what scrolls, and the
// tag that loads the script. One gesture together, so undo takes them back in one step.
import { ANIMATE_ATTRIBUTE, containerSelector, isPlainId, newTarget } from '../../../shared/properties/animations/animationsContract';
import { insertGesture, propsGesture, sequence, type InsertPlace } from '../../editor/editGestures';
import type { EditGesture } from '../../editor/pageEdits';
import { findEditorNodeById } from '../../editor/pageState';
import type { EditorModel } from '../../editor/pageView';
import { animationNoun } from '../../features/animations/animationPage';
import { scriptNode } from '../model/pageGestures';
import { newId } from '../model/nodeFactory';

const STEP = { coalesceKey: undefined, urgency: true } as const;

export function namingGesture(nodeId: string, target: string): EditGesture {
  return propsGesture(nodeId, { [ANIMATE_ATTRIBUTE]: { type: 'string', value: target } }, STEP);
}

export function together(gestures: readonly (EditGesture | undefined)[]): EditGesture | undefined {
  return gestures.reduce((all, next) => (all !== undefined && next !== undefined ? sequence(all, next) : (all ?? next)), undefined);
}

// How the script finds the element that scrolls: by its own id, or by a name it gets as the animated element does.
export function scrollerOf(model: EditorModel, nodeId: string, file: string, taken: ReadonlySet<string>) {
  const node = findEditorNodeById(model.nodes, nodeId);
  if (node === undefined) {
    return undefined;
  }
  const id = node.props?.['id'];
  const named = node.props?.[ANIMATE_ATTRIBUTE];
  const own = id?.type === 'string' && isPlainId(id.value) ? id.value : undefined;
  const target = named?.type === 'string' ? named.value : newTarget(file, animationNoun(String(node.name)), taken);
  const naming = own === undefined && named === undefined ? namingGesture(nodeId, target) : undefined;
  return { selector: containerSelector({ id: own, target }), naming };
}

// The script goes last inside the layout, or last in the file when there is none.
export function loadingGesture(model: EditorModel, inner: string) {
  const layout = findEditorNodeById(model.nodes, 'layout');
  const place: InsertPlace | undefined = layout?.children === undefined ? undefined : { parentId: layout.id, index: layout.children.length };
  return insertGesture(model, { ...scriptNode(newId()), inner }, place, { urgency: true });
}
