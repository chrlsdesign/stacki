// What a host adds under an element's fields in the Settings panel: Desktop's Animations section
// (src/app/shell/desktopAnimations.tsx). A context, because the panel is drawn from data alone (lib/memoPanel.tsx) and
// no feature may import another; a host that provides none has the panel as it was.
import { createContext, type ReactNode } from 'react';

export const ElementPanelEndContext = createContext<ReactNode>(undefined);
