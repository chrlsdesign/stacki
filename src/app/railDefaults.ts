// The rail's default order (railOrder.ts): what a person who has not arranged it sees, and what "reset" returns to.
// Kept apart from LeftRail.tsx so Settings can compare and reset without importing the rail. The ids are the
// rail's panel ids plus the project's Settings and the AI button; LeftRail.tsx draws only the ones its role has.
// The Settings list holds the Settings panel's own views (lib/settingsSections.ts); any of them can be dragged
// out onto the rail, and any movable rail panel dragged in.
// The Git panel ('history') is not here: its button is in the title bar (shell/DesktopGitButton.tsx). An order a person
// stored while it was a rail button still reads; resolveRailOrder drops the id.
//
// The top list is three groups with a line between them: what builds the page, what the page is made of, and the
// tools around it. Properties shows only while a component is open, beside Components.
import type { RailOrder } from './railOrder';

export const DEFAULT_RAIL_ORDER: RailOrder = {
  top: [
    ...['elements', 'pages', 'navigator'],
    'line:content',
    ...['assets', 'cms', 'variables', 'properties', 'components'],
    'line:tools',
    ...['apps', 'code', 'scripts', 'files'],
  ],
  bottom: ['selectors', 'audits', 'projectSettings', 'ai'],
  settings: ['secrets', 'mcp', 'instructions', 'agents', 'robots', 'sitemap', 'fonts', 'redirects', 'packages', 'config'],
};
