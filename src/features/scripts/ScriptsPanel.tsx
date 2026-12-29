// The Scripts panel: a dropdown of the project's scripts, the ones the open page uses on top and then every folder over
// the scripts in it, and under it the code of the one on show. It opens on the page's main script by itself. The editor is not this feature's: the app hands in what fills the place under the dropdown
// (src/app/shell/DesktopScripts.tsx), which is the Files panel's own editor, so a script has one writer and its unsaved
// text one owner whichever panel it is seen in.
import { useCallback, useEffect, useMemo, type ReactNode, type RefCallback } from 'react';
import { EXPLORER_ROOT, baseName, type ExplorerPath } from '../../../shared/ipc/fileExplorer';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown, { type DropdownOption } from '../../ui/Dropdown';
import { FileTypeIcon } from '../../ui/ElementIcons';
import { EmptyState } from '../../ui/EmptyState';
import { BracesIcon, PreviewIcon, RefreshIcon } from '../../ui/Icons';
import { PanelHeader } from '../../ui/PanelHeader';
import { groupScripts, isScriptPath, scriptLabels } from './scriptsModel';
import { noteFollowed, pageListKey, refreshScripts, scriptToFollow, useScriptsList, type ScriptsReader } from './scriptsState';
import './scripts.css';

export interface ScriptsPanelProps {
  readonly projectPath: string;
  readonly readScripts: ScriptsReader;
  /** The page the canvas shows, whose scripts are listed first; undefined when it shows none of the project's. */
  readonly page: ExplorerPath | undefined;
  /** Finds the scripts that page uses, its main one first. */
  readonly readPageScripts: ScriptsReader;
  /** The file the editor has open, a script or not; undefined when it has none. */
  readonly openPath: ExplorerPath | undefined;
  /** Whether that file has unsaved text. */
  readonly unsaved: boolean;
  readonly onPick: (path: ExplorerPath) => void;
  /** Closes the script on show, which has nothing unsaved. */
  readonly onClose: () => void;
  /** The place the editor is drawn in while a script is open. */
  readonly editorRef: RefCallback<HTMLElement>;
}

export default function ScriptsPanel(props: ScriptsPanelProps) {
  const { projectPath, readScripts, page, readPageScripts, openPath, unsaved, onPick, onClose, editorRef } = props;
  const translate = useTranslate();
  const list = useScriptsList(projectPath);
  const pageKey = pageListKey(projectPath, page);
  const pageList = useScriptsList(pageKey);
  const refresh = useCallback((): void => {
    void refreshScripts(projectPath, readScripts);
    void refreshScripts(pageKey, readPageScripts);
  }, [projectPath, readScripts, pageKey, readPageScripts]);
  // Read again when the panel opens, when the page or the open file changes (the file may have just been renamed or deleted) and when the
  // person comes back to the window, where another editor may have added a script.
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh, openPath]);
  const shown = openPath !== undefined && isScriptPath(openPath) ? openPath : undefined;
  const used = useMemo(() => (pageList.kind === 'ready' ? pageList.paths.filter(isScriptPath) : []), [pageList]);
  useEffect(() => {
    const follow = scriptToFollow({ projectPath, page: pageList, shown, unsaved });
    if (follow.kind === 'open') {
      noteFollowed(projectPath, follow.path);
      onPick(follow.path);
    } else if (follow.kind === 'close') {
      noteFollowed(projectPath, undefined);
      onClose();
    }
  }, [projectPath, pageList, shown, unsaved, onPick, onClose]);
  const root = translate('workspace.scripts.root');
  const usedByPage = translate('workspace.scripts.usedByPage');
  const editing = translate('workspace.scripts.editing');
  const options = useMemo((): readonly DropdownOption<ExplorerPath>[] => {
    const paths = list.kind === 'ready' ? list.paths : [];
    // The open script is listed even before the first read answers, so the closed dropdown always names it.
    const listed = shown === undefined || paths.includes(shown) ? paths : [...paths, shown];
    const labels = scriptLabels(listed);
    const option = (path: ExplorerPath, label: string, group: string): DropdownOption<ExplorerPath> => {
      const icon = <FileTypeIcon name={baseName(path)} size={13} />;
      return {
        value: path,
        label,
        triggerLabel: labels.get(path) ?? label,
        group,
        keywords: path,
        icon,
        ...(path === shown ? { rowView: <OpenScriptRow icon={icon} label={label} note={editing} /> } : {}),
      };
    };
    return [
      // Listed again under their folders below, so the folders stay whole; here each is told by folder and name.
      ...used.map((path) => option(path, labels.get(path) ?? path, usedByPage)),
      ...groupScripts(listed).flatMap((folder) => folder.scripts.map((script) => option(script.path, script.name, folder.label ?? root))),
    ];
  }, [list, shown, used, root, usedByPage, editing]);
  const onChange = (path: ExplorerPath): void => {
    noteFollowed(projectPath, undefined);
    onPick(path);
  };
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
          onChange={onChange}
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
      ) : pageList.kind === 'ready' && used.length === 0 ? (
        <EmptyState icon={<BracesIcon size={20} />} title={translate('workspace.scripts.pageNone')} description={translate('workspace.scripts.hint')} />
      ) : pageList.kind === 'failed' || unsaved || (pageList.kind === 'ready' && pageList.main === undefined) ? (
        // Nothing opens by itself here: the page's scripts are not known, none of them runs in the browser, or a file with
        // unsaved text is open elsewhere.
        <EmptyState icon={<BracesIcon size={20} />} title={translate('workspace.scripts.hint')} />
      ) : // The page's main script is about to open, so nothing is said for the moment it takes.
      undefined}
    </section>
  );
}

// The script on show, told apart in the menu by an eye and a word at the end of its row.
function OpenScriptRow(props: { readonly icon: ReactNode; readonly label: string; readonly note: string }) {
  return (
    <span className="scripts-open-row">
      <span className="dd-icon">{props.icon}</span>
      <span className="scripts-open-name">{props.label}</span>
      <span className="scripts-open-note">
        <PreviewIcon size={12} />
        {props.note}
      </span>
    </span>
  );
}
