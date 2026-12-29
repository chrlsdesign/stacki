// The Scripts panel in Desktop: the panel (features/scripts) wired to the Files feature's find and editor. Composed
// here, in the app layer, because features do not import each other (eslint `stacki/source-layers`).
//
// Picking a script opens it in the one file editor the app has, which then draws itself in this panel instead of over
// the canvas (FileEditorPlace.tsx), so the page stays in view beside the code. Whatever the editor held before is
// settled first: unsaved text is never dropped without asking.
import { useCallback, type RefCallback } from 'react';
import type { ExplorerPath, PageScripts } from '../../../shared/ipc/fileExplorer';
import { findFiles, readPageScripts } from '../../features/files/filesBridge';
import { closeEditor, openInEditor } from '../../features/files/fileEditorControl';
import { setFileEditorSlot } from '../../features/files/FileEditorPlace';
import { useFilesView } from '../../features/files/filesState';
import ScriptsPanel from '../../features/scripts/ScriptsPanel';
import { SCRIPT_QUERIES, scriptPathsOf } from '../../features/scripts/scriptsModel';
import type { ShellView } from '../App';
import { projectFileOf, variablePlace } from './AppShell';

// Outside the component, so React calls it only when the place itself comes or goes.
const placeEditor: RefCallback<HTMLElement> = (element) => setFileEditorSlot(element ?? undefined);

export function ScriptsTab({ app }: { readonly app: ShellView }) {
  const projectPath = app.project.path;
  const editor = useFilesView(projectPath).editor;
  // A component drilled into is seen on its page, so the scripts are still that page's.
  const place = variablePlace(app);
  const page = projectFileOf(place.contextPage ?? place.openFile);
  const readScripts = useCallback(() => findScripts(projectPath), [projectPath]);
  const readUsed = useCallback(() => usedBy(projectPath, page), [projectPath, page]);
  const open = useCallback((path: ExplorerPath) => void openInEditor(projectPath, path), [projectPath]);
  const close = useCallback(() => void closeEditor(projectPath), [projectPath]);
  return (
    <ScriptsPanel
      projectPath={projectPath}
      readScripts={readScripts}
      page={page}
      readPageScripts={readUsed}
      openPath={editor?.path}
      unsaved={editor?.dirty === true}
      onPick={open}
      onClose={close}
      editorRef={placeEditor}
    />
  );
}

async function usedBy(projectPath: string, page: ExplorerPath | undefined): Promise<PageScripts | undefined> {
  if (page === undefined) {
    return { paths: [] };
  }
  const answer = await readPageScripts(projectPath, page);
  return answer.ok ? answer.value : undefined;
}

async function findScripts(projectPath: string): Promise<PageScripts | undefined> {
  const answers = await Promise.all(SCRIPT_QUERIES.map((query) => findFiles(projectPath, query)));
  const matches = answers.flatMap((answer) => (answer.ok ? answer.value.matches : []));
  return answers.every((answer) => answer.ok) ? { paths: scriptPathsOf(matches) } : undefined;
}
