// The Animations section for the selection, given to the Settings panel (elementPanelEnd.ts).
import type { ReactNode } from 'react';
import { animationSubject } from '../../features/animations/animationPage';
import { AnimationsSection } from '../../features/animations/AnimationsSection';
import { projectRelativePath } from '../../lib/projectPath';
import type { ShellView } from '../App';

export function animationsSection(app: ShellView): ReactNode {
  const filePath = app.openEditableFile?.path;
  if (filePath === undefined || app.model === undefined) {
    return undefined;
  }
  const file = projectRelativePath(app.project.path, filePath, window.avb.platform);
  const subject = animationSubject(app.selectedNode?.kind === 'frontmatter' ? undefined : app.selectedNode, app.model.nodes, file, app.selectedComponent);
  return (
    <AnimationsSection
      key={`${file}:${app.selectedId ?? ''}`}
      projectPath={app.project.path}
      subject={subject}
      revision={`${app.historyTick}:${app.refreshKey}`}
      onAdd={(nodeId, choice) => app.animateElement(nodeId, choice, filePath)}
      onRemove={app.removeElementAnimation}
      onRefused={(message) => app.showToast(message, 'error')}
    />
  );
}
