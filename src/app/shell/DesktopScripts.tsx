// The Scripts panel in Desktop: the panel (features/scripts) wired to the Files feature's find and editor. Composed
// here, in the app layer, because features do not import each other (eslint `stacki/source-layers`).
//
// Picking a script opens it in the one file editor the app has, which then draws itself in this panel instead of over
// the canvas (FileEditorPlace.tsx), so the page stays in view beside the code. Whatever the editor held before is
// settled first: unsaved text is never dropped without asking.
import { useCallback, type RefCallback } from 'react';
import type { ExplorerPath } from '../../../shared/ipc/fileExplorer';
import { findFiles } from '../../features/files/filesBridge';
import { openInEditor } from '../../features/files/fileEditorControl';
import { setFileEditorSlot } from '../../features/files/FileEditorPlace';
import { useFilesView } from '../../features/files/filesState';
import ScriptsPanel from '../../features/scripts/ScriptsPanel';
import { SCRIPT_QUERIES, scriptPathsOf } from '../../features/scripts/scriptsModel';
import type { ShellView } from '../App';

// Outside the component, so React calls it only when the place itself comes or goes.
const placeEditor: RefCallback<HTMLElement> = (element) => setFileEditorSlot(element ?? undefined);

export function ScriptsTab({ app }: { readonly app: ShellView }) {
  const projectPath = app.project.path;
  const openPath = useFilesView(projectPath).editor?.path;
  const readScripts = useCallback(() => findScripts(projectPath), [projectPath]);
  return (
    <ScriptsPanel
      projectPath={projectPath}
      readScripts={readScripts}
      openPath={openPath}
      onPick={(path) => void openInEditor(projectPath, path)}
      editorRef={placeEditor}
    />
  );
}

async function findScripts(projectPath: string): Promise<readonly ExplorerPath[] | undefined> {
  const answers = await Promise.all(SCRIPT_QUERIES.map((query) => findFiles(projectPath, query)));
  const matches = answers.flatMap((answer) => (answer.ok ? answer.value.matches : []));
  return answers.every((answer) => answer.ok) ? scriptPathsOf(matches) : undefined;
}
