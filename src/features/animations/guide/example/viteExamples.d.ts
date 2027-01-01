// The module scripts/build/animationExamples.mts makes when the app is built: each example by its guide entry's id.
declare module 'virtual:animation-examples' {
  export const examples: Readonly<
    Record<
      string,
      {
        /** Runs its script. */
        readonly start: () => Promise<unknown>;
        readonly code: string;
        readonly values: readonly { readonly name: string; readonly value: string }[];
      }
    >
  >;
}
