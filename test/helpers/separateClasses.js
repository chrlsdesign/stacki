// For a panel test that is not about combo classes: "Separate classes" ticked, so an element of
// several classes starts on its first one (toolPreferences.ts). Required before the panel mounts.
const KEY = 'stacki.styleEditor.separateClasses';
globalThis.localStorage = { getItem: (key) => (key === KEY ? 'on' : undefined), setItem: () => undefined };
