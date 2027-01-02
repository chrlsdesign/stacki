// Desktop's style guide (src/features/styleGuide): its button on the rail opens and closes it, and it is given here what
// other features hold: the variables as the Variables panel reads them, and the site's buttons with the variants the
// component canvas finds for them.
import { useCallback, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defaultsCanvasRoute } from '../../../shared/properties/defaultsCanvas';
import { parseComponentCanvasSource } from '../../../shared/properties/componentCanvas';
import type { CanvasPageContext } from '../../../shared/properties/canvasPageContext';
import { defaultsSnapshot, missingAssetFiles, relativeComponentPath } from '../../features/componentDefaults/defaultsHost';
import { buildCanvasLayout } from '../../features/preview/componentCanvas/canvasModel';
import { looseInstances } from '../../features/preview/componentCanvas/canvasPage';
import { canvasPageFile } from '../../features/preview/componentCanvas/componentCanvasSession';
import { frameLabel, prettyComponentName } from '../../features/preview/componentCanvas/frameLabel';
import { askPreviewContext } from '../../features/preview/previewFrames';
import type { StyleGuidePage } from '../../features/styleGuide/StyleGuideWindow';
import { styleGuidePage } from '../../features/styleGuide/styleGuideFrame';
import { variableCache } from '../../features/variables/variableCache';
import { onVariablesChanged } from '../../ipc/editorEnvironment';
import { createDefaultsCanvas, readMetadata, removeDefaultsCanvas } from '../../ipc/projectMetadataBridge';
import { readCSSVariables, type VariableSelection } from '../../ipc/variablesBridge';
import type { Translator } from '../../lib/i18n/localeContext';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { usePanelData } from '../../lib/usePanelData';
import type { ShellView } from '../App';
import { StyleGuideWindow } from '../appPanels';
import { isButton } from './styleGuideButtons';
import { catalogOf } from '../state/useDesktopComponentCanvas';

export interface StyleGuideButton {
  readonly active: boolean;
  readonly onSelect: () => void;
}

export function useStyleGuideButton(): StyleGuideButton {
  const [active, setActive] = useState(false);
  const onSelect = useCallback(() => setActive((shown) => !shown), []);
  return useMemo(() => ({ active, onSelect }), [active, onSelect]);
}

export function DesktopStyleGuide({ app, onClose }: { readonly app: ShellView; readonly onClose: () => void }) {
  const translate = useTranslate();
  const project = app.project.path;
  const read = useCallback(() => readCSSVariables(project), [project]);
  const { state } = usePanelData(variableCache, project, read, onVariablesChanged);
  const devUrl = app.devStatus === 'on' ? app.devUrl : undefined;
  const shell = useRef(app);
  shell.current = app;
  // The page holds the buttons, so it is made again when what they can be changes, and not for every scan.
  const buttons = JSON.stringify(app.scan.components.filter(isButton).map(({ path, schema, slots }) => ({ path, schema, slots })));
  const openPage = useMemo(
    () => (devUrl === undefined ? undefined : () => writePage(shell.current, { devUrl, translate })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the buttons decide when the page is written again; writePage reads them itself
    [devUrl, translate, project, buttons],
  );
  const { setVarsGroup, setLeftTab } = app;
  const pick = useCallback(
    (selection: VariableSelection) => {
      setVarsGroup(selection);
      setLeftTab('variables');
    },
    [setVarsGroup, setLeftTab],
  );
  return createPortal(<StyleGuideWindow variables={state} openPage={openPage} onPick={pick} onClose={onClose} />, document.body);
}

// A page that is still loading can miss the question, and the guide would be drawn without the page's theme and fonts: ask
// again. Each ask waits 400 ms, so a page that never answers, a broken one, holds the guide up for ten seconds.
const CONTEXT_ASKS_MAX = 25;
async function pageContext(): Promise<CanvasPageContext | undefined> {
  for (let ask = 0; ask < CONTEXT_ASKS_MAX; ask += 1) {
    const context = await askPreviewContext('', undefined);
    if (context !== undefined) {
      return context;
    }
  }
  return undefined;
}

async function writePage(app: ShellView, { devUrl, translate }: { readonly devUrl: string; readonly translate: Translator }): Promise<StyleGuidePage> {
  const project = app.project.path;
  const [components, canvas, context] = await Promise.all([readMetadata(project, 'components'), readMetadata(project, 'componentCanvas'), pageContext()]);
  const found = defaultsSnapshot(components.source, catalogOf(project, app.scan));
  const snapshot = { ...found, missingAssets: await missingAssetFiles(project, found.config) };
  // The variants are those the component's own canvas shows, the person's choice of them included.
  const settings = canvas.source === undefined ? undefined : parseComponentCanvasSource(canvas.source);
  const buttons = app.scan.components.filter(isButton).map((scanned) => {
    const component = { file: relativeComponentPath(project, scanned.path), name: scanned.name, schema: scanned.schema ?? [], rest: scanned.hasRest === true };
    const { frames } = buildCanvasLayout(component, settings?.ok === true ? settings.value.components[component.file] : undefined);
    return {
      component: component.file,
      fallbackText: prettyComponentName(component.name),
      frames: frames.map((frame) => ({ ...frame, label: frameLabel(frame, component, translate) })),
    };
  });
  const { imports, instances } = looseInstances(snapshot, buttons);
  const file = canvasPageFile(crypto.randomUUID());
  await createDefaultsCanvas(project, file, styleGuidePage({ buttons: instances, imports, context }));
  return {
    url: new URL(defaultsCanvasRoute(file), devUrl).href,
    close: () => void removeDefaultsCanvas(project, file).catch((error: unknown) => console.warn('Could not remove the style guide page:', error)),
  };
}
