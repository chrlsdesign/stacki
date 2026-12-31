// The right panel's Animation tab for the selection (src/features/animations), and its button in the tab strip.
import { animatedElement, animationSubject } from '../../features/animations/animationPage';
import { AnimationPanel } from '../../features/animations/AnimationPanel';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { projectRelativePath } from '../../lib/projectPath';
import { ComponentIcon, elementIcon } from '../../ui/Icons';
import type { ShellView } from '../App';

interface AnimationTabProps {
  readonly app: ShellView;
  /** Undefined also for a selection that is not a node of the open file, such as a component canvas's frame. */
  readonly node: ShellView['selectedNode'];
}

export function AnimationTab({ app, node: selected }: AnimationTabProps) {
  const node = selected?.kind === 'frontmatter' ? undefined : selected;
  const filePath = app.openEditableFile?.path;
  const file = filePath === undefined ? undefined : projectRelativePath(app.project.path, filePath, window.avb.platform);
  const subject = animationSubject(node, app.model?.nodes ?? [], file, app.selectedComponent);
  return (
    <AnimationPanel
      key={`${file ?? ''}:${node?.id ?? ''}`}
      projectPath={app.project.path}
      subject={subject}
      element={node === undefined ? undefined : animatedElement(node, app.classesForRef.current === node.id ? app.selectedClasses : [])}
      pathFor={app.pathFor}
      title={
        <>
          {node?.kind === 'element' ? elementIcon(node.name, 16, 'props-title-icon') : <ComponentIcon size={16} className="props-title-icon" />}
          {node?.name}
        </>
      }
      revision={`${app.historyTick}:${app.refreshKey}`}
      onAdd={async (nodeId, choice) => {
        if (filePath === undefined) {
          return 'refused';
        }
        const { timeline } = choice;
        return timeline === undefined ? app.animateElement(nodeId, choice, filePath) : app.addTimelineStep(nodeId, { ...choice, timeline }, filePath);
      }}
      onUpdate={async (animation, revision) => (filePath === undefined ? 'refused' : app.updateElementAnimation(animation, revision, filePath))}
      onRename={app.renameElementAnimation}
      onName={app.nameElementAnimation}
      onRemove={async (animation) => {
        if (animation.timeline !== undefined) {
          await app.removeTimelineStep(animation);
        } else if (animation.id !== undefined) {
          await app.removeElementAnimation(animation.script, animation.id);
        }
      }}
      onRefused={(message) => app.showToast(message, 'error')}
    />
  );
}

/** Not an InspectorTabButton: that one is shared with Studio, which has no animations, and its tip names the tab's key. */
export function AnimationTabButton({ active, select }: { readonly active: boolean; readonly select: () => void }) {
  const translate = useTranslate();
  return (
    <button type="button" data-right-tab="animation" className={active ? 'on' : ''} onClick={select}>
      {translate('animations.tab')}
    </button>
  );
}
