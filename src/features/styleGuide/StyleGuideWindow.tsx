// The style guide: one page with the site's colors, fonts, text styles, buttons and spacing, in a window over the canvas.
// It is drawn by the site's own dev server (styleGuideFrame.ts) from the variables as they are now, so it has nothing to
// keep up to date. Pressing a sample shows its variable in the Variables panel.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VariableSelection, VariablesSnapshot } from '../../ipc/variablesBridge';
import type { PanelData } from '../../lib/usePanelData';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { cleanError } from '../../lib/cleanError';
import DockableWindow from '../../ui/DockableWindow';
import { CloseIcon } from '../../ui/Icons';
import { frameMessage, showMessage } from './styleGuideFrame';
import { styleGuideMarkup } from './styleGuideMarkup';
import { styleGuideModel } from './styleGuideModel';
import { STYLE_GUIDE_TEXT } from './styleGuideText';
import './styleGuide.css';

const WINDOW_SIZE = { width: 1100, height: 760 } as const;
const WINDOW_SIZE_MIN = { width: 360, height: 320 } as const;

/** The guide's page on the dev server. `close` takes it away again. */
export interface StyleGuidePage {
  readonly url: string;
  readonly close: () => void;
}

export interface StyleGuideWindowProps {
  readonly variables: PanelData<VariablesSnapshot>;
  /** Makes the guide's page; a new function means the page is out of date. Undefined while the preview is off. */
  readonly openPage: (() => Promise<StyleGuidePage>) | undefined;
  readonly onPick: (selection: VariableSelection) => void;
  readonly onClose: () => void;
}

export default function StyleGuideWindow({ variables, openPage, onPick, onClose }: StyleGuideWindowProps) {
  const translate = useTranslate();
  const page = usePage(openPage);
  const html = useMemo(() => (variables.kind === 'ready' ? styleGuideMarkup(styleGuideModel(variables.value)) : undefined), [variables]);
  const pick = useCallback(
    (selection: VariableSelection) => {
      // What is on show can be a moment older than the variables: a group that has just gone has nothing to open.
      const files = variables.kind === 'ready' ? variables.value.files : [];
      if (files.find(({ rel }) => rel === selection.file)?.groups[selection.index] !== undefined) {
        onPick(selection);
      }
    },
    [variables, onPick],
  );
  const frame = useGuideFrame(html, { pick, close: onClose });
  const failure = variables.kind === 'error' ? variables.message : page.kind === 'failed' ? page.message : undefined;
  const waiting = failure ?? (page.kind === 'off' ? STYLE_GUIDE_TEXT.previewOff : page.kind === 'opening' ? STYLE_GUIDE_TEXT.opening : undefined);
  return (
    <DockableWindow
      mode="floating"
      onModeChange={onClose}
      dockToggle="none"
      label={STYLE_GUIDE_TEXT.title}
      className="style-guide-window"
      minimumSize={WINDOW_SIZE_MIN}
      initialSize={WINDOW_SIZE}
      storageKey="stacki.window.styleGuide"
      header={<h2>{STYLE_GUIDE_TEXT.title}</h2>}
      trailing={
        <button type="button" className="ghost" data-tooltip={translate('ui.close')} aria-label={translate('ui.close')} onClick={onClose}>
          <CloseIcon size={13} />
        </button>
      }
    >
      {/* What the window holds while it has no page to show: one line in the page's place. */}
      {waiting !== undefined && <p role="status">{waiting}</p>}
      {waiting === undefined && page.kind === 'open' && <iframe key={page.url} ref={frame} title={STYLE_GUIDE_TEXT.title} src={page.url} />}
    </DockableWindow>
  );
}

type PageState =
  | { readonly kind: 'off' }
  | { readonly kind: 'opening' }
  | { readonly kind: 'open'; readonly url: string }
  | { readonly kind: 'failed'; readonly message: string };

function usePage(openPage: StyleGuideWindowProps['openPage']): PageState {
  const [state, setState] = useState<PageState>({ kind: 'opening' });
  useEffect(() => {
    if (openPage === undefined) {
      setState({ kind: 'off' });
      return undefined;
    }
    let wanted = true;
    let close: (() => void) | undefined;
    openPage().then(
      (page) => {
        if (wanted) {
          close = page.close;
          setState({ kind: 'open', url: page.url });
        } else {
          page.close(); // The window closed, or another page took over, before this one was there.
        }
      },
      (error: unknown) => {
        if (wanted) {
          setState({ kind: 'failed', message: cleanError(error) });
        }
      },
    );
    return () => {
      wanted = false;
      close?.();
    };
  }, [openPage]);
  return state;
}

interface FrameActions {
  readonly pick: (selection: VariableSelection) => void;
  readonly close: () => void;
}

/** The frame, sent the guide's HTML when it says it is ready and whenever the HTML changes. */
function useGuideFrame(html: string | undefined, actions: FrameActions) {
  const frame = useRef<HTMLIFrameElement>(null);
  const shown = useRef({ html, actions });
  const show = useCallback((): void => {
    if (shown.current.html !== undefined) {
      frame.current?.contentWindow?.postMessage(showMessage(shown.current.html), '*');
    }
  }, []);
  useEffect(() => {
    shown.current = { html, actions };
  });
  useEffect(show, [show, html]);
  useEffect(() => {
    const receive = (event: MessageEvent<unknown>): void => {
      const message = event.source === frame.current?.contentWindow ? frameMessage(event.data) : undefined;
      if (message?.kind === 'ready') {
        show();
      } else if (message?.kind === 'close') {
        shown.current.actions.close();
      } else if (message?.kind === 'pick') {
        shown.current.actions.pick({ file: message.file, index: message.group, name: message.name });
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [show]);
  return frame;
}
