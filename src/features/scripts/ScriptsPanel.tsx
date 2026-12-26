// The Scripts panel: a dropdown of the project's scripts, each folder a heading over the scripts in it, and under it the
// code of the one picked. The editor is not this feature's: the app hands in what fills the place under the dropdown
// (src/app/shell/DesktopScripts.tsx), which is the Files panel's own editor, so a script has one writer and its unsaved
// text one owner whichever panel it is seen in.
import { useEffect, useMemo, type RefCallback } from 'react';
import { EXPLORER_ROOT, type ExplorerPath } from '../../../shared/ipc/fileExplorer';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown, { type DropdownOption } from '../../ui/Dropdown';
import { FileTypeIcon } from '../../ui/ElementIcons';
import { EmptyState } from '../../ui/EmptyState';
import { BracesIcon, RefreshIcon } from '../../ui/Icons';
import { PanelHeader } from '../../ui/PanelHeader';
import { groupScripts, isScriptPath } from './scriptsModel';
import { refreshScripts, useScriptsList, type ScriptsReader } from './scriptsState';
import './scripts.css';

export interface ScriptsPanelProps {
  readonly projectPath: string;
  readonly readScripts: ScriptsReader;
  /** The file the editor has open, a script or not; undefined when it has none. */
  readonly openPath: ExplorerPath | undefined;
  readonly onPick: (path: ExplorerPath) => void;
  /** The place the editor is drawn in while a script is open. */
  readonly editorRef: RefCallback<HTMLElement>;
}

export default function ScriptsPanel({ projectPath, readScripts, openPath, onPick, editorRef }: ScriptsPanelProps) {
  const translate = useTranslate();
  const list = useScriptsList(projectPath);
  const refresh = (): void => void refreshScripts(projectPath, readScripts);
  // Read again when the panel opens, when the open file changes (it may have just been renamed or deleted) and when the
  // person comes back to the window, where another editor may have added a script.
  useEffect(() => {
    const read = (): void => void refreshScripts(projectPath, readScripts);
    read();
    window.addEventListener('focus', read);
    return () => window.removeEventListener('focus', read);
  }, [projectPath, readScripts, openPath]);
  const shown = openPath !== undefined && isScriptPath(openPath) ? openPath : undefined;
  const root = translate('workspace.scripts.root');
  const options = useMemo((): readonly DropdownOption<ExplorerPath>[] => {
    const paths = list.kind === 'ready' ? list.paths : [];
    // The open script is listed even before the first read answers, so the closed dropdown always names it.
    const listed = shown === undefined || paths.includes(shown) ? paths : [...paths, shown];
    return groupScripts(listed).flatMap((folder) =>
      folder.scripts.map((script): DropdownOption<ExplorerPath> => ({
        value: script.path,
        label: script.name,
        triggerLabel: script.label,
        group: folder.label ?? root,
        keywords: script.path,
        icon: <FileTypeIcon name={script.name} size={13} />,
      })),
    );
  }, [list, shown, root]);
  return (
    <section className="scripts-panel">
      <PanelHeader title={translate('rail.scripts')} />
      <div className="scripts-picker">
        <Dropdown
          ariaLabel={translate('workspace.scripts.choose')}
          placeholder={translate('workspace.scripts.choose')}
          // The root is a folder, so it stands for no script chosen.
          value={shown ?? EXPLORER_ROOT}
          options={options}
          onChange={onPick}
          onOpen={refresh}
          loading={list.kind === 'loading'}
          disabled={list.kind !== 'loading' && options.length === 0}
          searchable
          searchPlaceholder={translate('workspace.scripts.find')}
          menuClassName="scripts-menu"
        />
      </div>
      {shown !== undefined ? (
        <div className="scripts-editor" ref={editorRef} />
      ) : list.kind === 'failed' ? (
        <EmptyState
          icon={<BracesIcon size={20} />}
          title={translate('workspace.scripts.failed')}
          action={
            <button type="button" onClick={refresh}>
              <RefreshIcon size={13} />
              {translate('workspace.files.refresh')}
            </button>
          }
        />
      ) : list.kind === 'ready' && options.length === 0 ? (
        <EmptyState icon={<BracesIcon size={20} />} title={translate('workspace.scripts.empty')} description={translate('workspace.scripts.emptyHint')} />
      ) : (
        <EmptyState icon={<BracesIcon size={20} />} title={translate('workspace.scripts.hint')} />
      )}
    </section>
  );
}
