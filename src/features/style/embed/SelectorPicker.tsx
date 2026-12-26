import { centralIcon } from '../../../ui/central/CentralIcon';
import type { Translator } from '../../../../shared/properties/i18n/messageRef';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { add as centralAdd } from '../../../ui/central/centralGeometry';
import { ErrorToast } from '../../../ui/ErrorToast';
import Popup from '../../../ui/Popup';
// The selector well: the chips a selection is styled by, picking and adding
// one, and filtering global selectors (EmbedEditor.tsx).

import { comboLastClass, comboTokens, comboWithAdded } from '../model/comboClasses';
import { loadComboClasses, loadSelectorFilters, saveSelectorFilters, saveSeparateClasses, type SelectorFilters } from '../model/toolPreferences';
import { parentClassPrefix } from '../model/classPrefix';
import { findNode, getHost } from '../model/host';
import { typedSelectorText } from '../model/typedSelector';
import { selectedUnwrittenClasses } from '../model/webflowElement';
import { assert } from '../../../../shared/core/assert';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { type SegmentedOption } from '../../../ui/SegmentedControl';
import { useGrowingSlice } from '../../../ui/growingSlice';
import { type MatchedSelector, selectorKey, selectorsMatch } from '../model/resolved';
import { SpinnerIcon } from './EditorBasics';
import { type BoxChip, ClassBoxChips } from './ClassBoxChips';
import { ClassBoxHeader, inheritanceRows } from './InheritanceMenu';
import { classBoxOf, type ClassBox, type ClassBoxInput } from '../model/classBox';
import { selectorLabel, selectorPieces, withoutClass } from '../model/selectorPieces';
import { SelectorStateMenu } from './SelectorStateMenu';
import { Skeleton } from '../../../ui/Skeleton';
import { loneTypedClass, usePseudoTarget } from './editorModel';
import { classRowMatch, classRows, classRowStep, fuzzySegments, isClassName, rankFuzzy, type ClassRow, type ClassRowList } from '../../../lib/fuzzyRank';
import { chipAtCaret, chipPart, createPressWatch, type PressWatch } from '../model/selectorCaret';
import { PLACEMENT_END } from '../../../editor/classAttr';
import {
  type SelectorSuggestion,
  useProjectClasses,
  SUGGESTION_KIND_LABEL_KEY,
  type ClassifiedSelector,
  classifySelector,
  type SelectorPickerProps,
} from './LayoutRows';

export function SelectorPicker({
  selectors,
  suggestions,
  activeSelector,
  activePicked,
  busy,
  loading,
  settled,
  onSelect,
  onDeselect,
  onAdd,
  onVisibleSelectorsChange,
  inline,
}: SelectorPickerProps) {
  const translate = useTranslate();
  // Another element's chips land in stages (the model is blanked, the source-known
  // selectors land, then the canvas's answer). Until its answer has settled the well
  // draws a placeholder in the chips' shape: neither the stages nor the previous
  // element's chips, which would be another element's selectors offered as this one's.
  // An element seen before is settled at once (scanSnapshotCache.ts).
  const pending = settled === false;
  const view = useSelectorView({ selectors, activeSelector, activePicked, onVisibleSelectorsChange });
  const input = classBoxInput(suggestions, activeSelector);
  const box = classBoxOf(input);
  const chips = useMemo(() => boxChips(classBoxOf(classBoxInput(suggestions, activeSelector)), selectors), [suggestions, activeSelector, selectors]);
  const entries = useMemo(() => chips.map((chip) => chip.entry), [chips]);
  const removal = useChipRemoval({ shown: entries, activeSelector, onSelect, onDeselect });
  const visible = chips.filter((chip) => removal.visible.includes(chip.entry));
  const field = useAddSelectorField({
    selectors,
    suggestions,
    busy,
    onAdd,
    shown: removal.visible,
    removeChip: removal.remove,
  });
  const { add, showInput } = field;
  // Always in the list, whatever the filters hide: what is being styled, a default nobody
  // picked included, and the element's own tag, where what it inherits starts.
  const listed = view.classified.filter(
    (entry) => view.shownSelectors.includes(entry) || selectorsMatch(entry.selector.text, activeSelector) || entry.selector.text === input.tag,
  );
  // A tag that nothing styles yet is no answer either while the scan still runs.
  const empty = visible.length === 0 && (box.other === undefined || view.shownSelectors.length === 0);
  const removeChip = (entry: ClassifiedSelector) => {
    removal.remove(entry, 'chip');
  };
  // A ::before or ::after row keeps its pick (useTypedSelector), so it has nothing to leave.
  const showAll = usePseudoTarget() === undefined && activeSelector !== '' ? onDeselect : undefined;

  return (
    <>
      <ClassBoxHeader
        back={pending ? undefined : box.back}
        rows={pending ? [] : inheritanceRows(listed, input)}
        activeSelector={activeSelector}
        busy={busy}
        onSelect={onSelect}
      />
      <div className="embed-editor_selectors" data-active-selector={activeSelector}>
        {/* One grey well wraps the selector tags; clicking empty space puts the caret in
          the add input inline after the last chip (the input has no chrome of its own). A click in a gap
          between two chips is empty space too: the field has no caret between chips,
          because a selector is not a list the person orders (the Settings panel's
          class field is, ClassInput.tsx). */}
        <div className="embed-editor_selector-well" onMouseDown={field.onWellMouseDown}>
          {/* Nothing to show yet and the scan still running: the well would read as
            "this element has no selectors", which is a different (and wrong) answer
            than "not counted yet". A spinner where the first chip will land says
            which one it is, and holds the box's height so nothing jumps when the
            chips arrive. */}
          {pending ? <SelectorChipsPlaceholder label={translate('styleModel.embed.picker.finding')} /> : undefined}
          {!pending && loading && empty ? (
            <div className="embed-editor_selector-loading" aria-live="polite">
              <SpinnerIcon />
              <span className="u-sr-only">{translate('styleModel.embed.picker.finding')}</span>
            </div>
          ) : undefined}
          {/* The add field stays in the chip row whenever the row is drawn, focused or
            not, so focusing and leaving it never changes the well's height: the panel
            under the pointer stays put while a press that blurred it lands. Only while
            the scan runs with nothing to show does the spinner stand alone. */}
          {!pending && (!empty || showInput || inline !== undefined || !loading) ? (
            <ClassBoxChips
              chipsRef={removal.chipsRef}
              chips={visible}
              other={box.other === undefined ? undefined : { selector: box.other, code: selectors.find((entry) => entry.text === box.other)?.display }}
              inline={inline}
              activeSelector={activeSelector}
              busy={busy}
              onSelect={onSelect}
              onShowAll={showAll}
              onRemove={removeChip}
            >
              <SelectorAddField
                add={add}
                inputRef={field.inputRef}
                listRef={field.listRef}
                busy={busy}
                inTabOrder={showInput}
                onFocus={field.onFocus}
                onBlur={field.onBlur}
                apply={field.apply}
                onCaretKey={field.onCaretKey}
              />
            </ClassBoxChips>
          ) : undefined}
        </div>
        <SelectorStateMenu activeSelector={activeSelector} busy={busy} onSelect={onSelect} />
      </div>
      <SelectorFilterToggles view={view} pending={pending} />
      <SeparateClassesToggle />
      <span className="u-sr-only" role="status" aria-live="polite">
        {removal.announcement}
      </span>
    </>
  );
}

function classBoxInput(suggestions: readonly SelectorSuggestion[], activeSelector: string): ClassBoxInput {
  const { names, unwritten } = carriedClasses(suggestions);
  const tag = suggestions.find((suggestion) => suggestion.kind === 'tag')?.selector;
  return { names, unwritten, tag, activeSelector, styling: loadComboClasses() ? 'combo' : 'separate' };
}

// Each class with what is known of it: its own rule's chip, else one that names it with others,
// so a component's class stays green before it has a rule of its own.
function boxChips(box: ClassBox, selectors: SelectorPickerProps['selectors']): readonly BoxChip[] {
  return box.chips.map((chip) => {
    const text = `.${chip.name}`;
    const own = selectors.find((entry) => selectorsMatch(entry.text, text));
    const near = own ?? selectors.find((entry) => selectorPieces(entry.text)?.some((piece) => piece.kind === 'class' && piece.text === chip.name) === true);
    // Whose class it is carries over; which rule names it does not.
    const known =
      near === undefined
        ? {}
        : { fromComponent: near.fromComponent, inComponentMarkup: near.inComponentMarkup === true, fromInstance: near.fromInstance === true };
    return { chip, entry: classifySelector({ ...plainClass(text), ...known, key: `class:${chip.name}` }) };
  });
}

function plainClass(text: string): MatchedSelector {
  return { text, specificity: [0, 1, 0], state: '', simple: true, key: text, inContext: true, fromComponent: false };
}

// The chip widths a placeholder row draws: fixed, so the row never changes between renders.
const PLACEHOLDER_CHIP_WIDTHS_REM = ['2.5rem', '4.5rem', '6rem'] as const;

// The well while the selected element's chips are on their way: one row of chip-shaped
// fills, a chip high, so the well keeps its height and nothing below it moves twice.
function SelectorChipsPlaceholder({ label }: { readonly label: string }) {
  return (
    <div className="embed-editor_selector-chips is-placeholder" role="status" aria-busy="true">
      {PLACEHOLDER_CHIP_WIDTHS_REM.map((width) => (
        <Skeleton key={width} width={width} height="var(--embed-editor_chip-h)" />
      ))}
      <span className="u-sr-only">{label}</span>
    </div>
  );
}

// Keep the highlighted row visible while arrowing through a long list.
export function useHighlightInView({ listRef, highlight, showList }: { listRef: React.RefObject<HTMLDivElement>; highlight: number; showList: boolean }) {
  useEffect(() => {
    if (!showList || highlight < 0) {
      return;
    }
    // By option, not by child: a list may stand headings between its rows.
    const element = listRef.current?.querySelectorAll('[role="option"]')[highlight];
    if (element instanceof HTMLElement) {
      element.scrollIntoView({ block: 'nearest' });
    }
  }, [highlight, showList, listRef]);
}

// Who answers a ⌘Enter: the mounted selector field. One at most, the Style panel's.
const selectorFocusListeners = new Set<() => void>();

/** Opens the Style panel's selector field and focuses it. False when no field is mounted yet. */
export function requestSelectorFocus(): boolean {
  for (const listener of selectorFocusListeners) {
    listener();
  }
  return selectorFocusListeners.size > 0;
}

function onSelectorFocusRequest(listener: () => void): () => void {
  selectorFocusListeners.add(listener);
  return () => {
    selectorFocusListeners.delete(listener);
  };
}

// Takes the class or attribute a chip stands for off the element (selectorRemoval.ts
// decides whether that is safe; the host shows a refusal). A tag, a substring
// match like `[class*="text-"]` or a compound is part of a selector, not a thing
// written on the element, so Delete leaves it alone. Returns whether a removal
// was asked for. `outcome.onRequested` runs before the host answers, so the chip
// can go at once; `onRefused` puts it back.
export function removeChipFromElement(
  entry: ClassifiedSelector,
  panel: { readonly activeSelector: string; readonly onDeselect: () => void },
  outcome: ChipRemovalOutcome = {},
): boolean {
  // With combo classes on a combo's chip is the element's last class, as in Webflow, and
  // that class may have no chip of its own to delete.
  const comboClass = loadComboClasses() ? comboLastClass(entry.selector.text) : undefined;
  const part = chipPart(entry.selector.text, loneTypedClass(entry.selector.text) ?? comboClass);
  const host = getHost();
  const request = part.kind === 'class' ? host.removeClass?.(part.name) : part.kind === 'attribute' ? host.removeAttribute?.(part.name) : undefined;
  if (request === undefined) {
    return false;
  }
  // A combo is styled by all of its classes, so any one of them going ends the pick.
  const without = part.kind === 'class' ? withoutClass(panel.activeSelector, part.name) : undefined;
  const wasActive = without !== undefined || selectorsMatch(entry.selector.text, panel.activeSelector);
  outcome.onRequested?.();
  void request.then((answer) => {
    // The removed chip can't stay the edit target: nothing it names is left.
    if (answer.tag === 'refused') {
      outcome.onRefused?.();
      return;
    }
    if (wasActive) {
      panel.onDeselect();
    }
    outcome.onApplied?.({ wasActive, remaining: without === '' ? undefined : without });
  });
  return true;
}

export interface ChipRemovalOutcome {
  readonly onRequested?: () => void;
  readonly onApplied?: (removed: { readonly wasActive: boolean; readonly remaining: string | undefined }) => void;
  readonly onRefused?: () => void;
}

// What Delete on a chip does around the removal: the chip goes at once (and comes
// back if the host refuses), the neighbouring chip takes the focus and, when the
// removed chip was the edit target, the selection, so the next Delete keeps going;
// and the result is said aloud for a screen reader.
export function useChipRemoval({
  shown,
  activeSelector,
  onSelect,
  onDeselect,
}: {
  readonly shown: readonly ClassifiedSelector[];
  readonly activeSelector: string;
  readonly onSelect: (selector: string) => void;
  readonly onDeselect: () => void;
}) {
  const translate = useTranslate();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [announcement, setAnnouncement] = useState('');
  const chipsRef = useRef<HTMLDivElement>(null);
  // A key the list no longer holds has landed: nothing is left to hide.
  const shownKeys = shown.map((entry) => entry.selector.key).join('\n');
  useEffect(() => {
    const present = new Set(shownKeys.split('\n'));
    setHidden((current) => {
      const kept = [...current].filter((key) => present.has(key));
      return kept.length === current.size ? current : new Set(kept);
    });
  }, [shownKeys]);
  const visible = shown.filter((entry) => !hidden.has(entry.selector.key));
  const remove = (entry: ClassifiedSelector, focus: 'chip' | 'stay') => {
    const at = visible.findIndex((candidate) => candidate.selector.key === entry.selector.key);
    const neighbour = at < 0 ? undefined : (visible[at + 1] ?? visible[at - 1]);
    const key = entry.selector.key;
    return removeChipFromElement(
      entry,
      { activeSelector, onDeselect },
      {
        onRequested: () => {
          // Held until the list the panel is given, which follows the source and the canvas, drops it.
          setHidden((current) => new Set([...current, key]));
        },
        onRefused: () => {
          setHidden((current) => new Set([...current].filter((hiddenKey) => hiddenKey !== key)));
        },
        onApplied: ({ wasActive, remaining }) => {
          setAnnouncement(translate('styleModel.embed.picker.chipRemoved', { name: selectorLabel(entry.selector.text) }));
          if (neighbour === undefined) {
            return;
          }
          if (wasActive) {
            // What is left of the combo is what was being styled, less the class that went.
            onSelect(remaining ?? neighbour.selector.text);
          }
          if (focus === 'chip') {
            focusChip(chipsRef.current ?? undefined, neighbour.selector.key);
          }
        },
      },
    );
  };
  return { visible, remove, announcement, chipsRef };
}

// The chip for `key`, focused so the keyboard stays in the field after its neighbour went.
function focusChip(container: HTMLElement | undefined, key: string): void {
  if (container === undefined) {
    return;
  }
  for (const chip of container.querySelectorAll<HTMLElement>('[data-selector-key]')) {
    if (chip.dataset['selectorKey'] === key) {
      chip.focus();
      return;
    }
  }
}

// The add-selector field's state: the draft, the suggestion list and its highlight,
// whether the input is revealed, and the selector to restore when the field is left without adding one.
export function useAddSelectorField({
  selectors,
  suggestions,
  busy,
  onAdd,
  shown,
  removeChip,
}: Pick<SelectorPickerProps, 'selectors' | 'suggestions' | 'busy' | 'onAdd'> & {
  readonly shown: readonly ClassifiedSelector[];
  /** Takes a chip off; `stay` keeps the focus where it is (the add field). */
  readonly removeChip: (entry: ClassifiedSelector, focus: 'chip' | 'stay') => boolean;
}) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  // -1 until an arrow or the pointer moves it: the list then says where it rests.
  const [moved, setHighlight] = useState(-1);
  // The text Enter last refused; the refusal shows until the text changes.
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const [inputOpen, setInputOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);
  const pressWatch = useRef<PressWatch | undefined>(undefined);

  useEffect(() => {
    const watch = createPressWatch(window);
    pressWatch.current = watch;
    return watch.dispose;
  }, []);

  // Whether the well has been opened (clicked into, or ⌘Enter). The input is drawn
  // either way, with no chrome and its placeholder hidden until focused, so the well
  // looks the same and holds the same height; this only puts it in the tab order.
  const showInput = inputOpen;
  const filtered = useSelectorSuggestions({ selectors, suggestions, draft });
  const typed = typedDraft(draft, selectedElementTag());
  const list = selectorRows({ typed, filtered, selectors });
  const highlight = classRowStep(moved, list);
  const refusal = refused === draft.trim();
  // The empty box opens its list whatever is in it: it says that typing makes a class.
  const showList = open && (list.rows.length > 0 || draft.trim() === '');

  // Keep the highlighted row visible while arrowing through a long list.
  useHighlightInView({ listRef, highlight, showList });

  // Focus the input once it's revealed by a well click (it may have just mounted).
  useEffect(() => {
    if (showInput && wantFocus.current) {
      wantFocus.current = false;
      inputRef.current?.focus();
    }
  }, [showInput]);

  // ⌘Enter (requestSelectorFocus): open the field and put the caret in it,
  // as clicking the empty well does. The input does not exist until then.
  useEffect(
    () =>
      onSelectorFocusRequest(() => {
        if (busy) {
          return;
        }
        if (inputRef.current) {
          inputRef.current.focus();
          return;
        }
        wantFocus.current = true;
        setInputOpen(true);
      }),
    [busy],
  );

  const onWellMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!wellMouseDown(event, { busy, inputRef })) {
      return;
    }
    const input = inputRef.current;
    if (input) {
      input.focus();
    } else {
      wantFocus.current = true;
      setInputOpen(true);
    }
  };
  const apply = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    // The caret is always after the last chip, so a typed class goes last.
    onAdd(trimmed, PLACEMENT_END);
    setDraft('');
    setOpen(false);
    setHighlight(-1);
  };
  const onFocus = () => {
    pressWatch.current?.cancel();
    setInputOpen(true);
    setOpen(true);
  };
  const onBlur = () => {
    setOpen(false);
    setDraft('');
    setHighlight(-1);
    // The field keeps its place in the chip row, so this moves nothing; it still
    // waits for the click that caused this blur, as any change to the panel under
    // the pointer must (createPressWatch, which also hands a missed click on).
    pressWatch.current?.whenPressEnds(() => setInputOpen(false));
  };
  // Backspace with nothing typed takes off the last chip, the one before the
  // caret. ← and → are left to the input: there is no caret between chips.
  // Returns whether the key was used.
  const onCaretKey = (key: string): boolean => {
    if (draft !== '') {
      return false;
    }
    if (key !== 'Backspace') {
      return false;
    }
    const index = chipAtCaret(shown.length, shown.length, key);
    const entry = index === undefined ? undefined : shown[index];
    if (entry === undefined) {
      return false;
    }
    assert(index === shown.length - 1, 'onCaretKey: Backspace takes the last chip');
    return removeChip(entry, 'stay');
  };
  const carried = carriedClasses(suggestions);
  const add = { draft, setDraft, open, setOpen, highlight, setHighlight, typed, list, carried, refusal, setRefused, showList };
  return { add, showInput, listRef, inputRef, onWellMouseDown, apply, onFocus, onBlur, onCaretKey };
}

// Clicking empty space in the well reveals + focuses the add input; clicks on a chip
// (select/deselect), the input, or the suggestion list are left alone. Returns whether
// the add input should be revealed.
export function wellMouseDown(event: ReactMouseEvent<HTMLDivElement>, well: { busy: boolean; inputRef: React.RefObject<HTMLInputElement> }): boolean {
  if (well.busy) {
    return false;
  }
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.closest('.embed-editor_selector-chip')) {
    return false;
  }
  if (target.closest('.embed-editor_selector-suggest')) {
    return false;
  }
  const input = well.inputRef.current;
  if (input && target === input) {
    return false;
  }
  event.preventDefault(); // keep focus on the input rather than blurring it
  return true;
}

export type SelectorView = ReturnType<typeof useSelectorView>;

// Broad selectors can be folded away behind category toggles (global ones are at first). A selector the user picked
// stays visible so the editor below always has an understandable target. The texts
// shown are reported to `onVisibleSelectorsChange`.
export function useSelectorView({
  selectors,
  activeSelector,
  activePicked,
  onVisibleSelectorsChange,
}: Pick<SelectorPickerProps, 'selectors' | 'activeSelector' | 'activePicked'> & {
  onVisibleSelectorsChange: SelectorPickerProps['onVisibleSelectorsChange'] | undefined;
}) {
  // Kept for the person, across projects and launches (toolPreferences.ts).
  const [filters, setFilters] = useState(loadSelectorFilters);
  const updateFilters = (next: SelectorFilters): void => {
    setFilters(next);
    saveSelectorFilters(next);
  };
  const showGlobals = !filters.hideGlobals;
  const showInherited = !filters.hideInherited;
  const classified = useMemo(() => selectors.map(classifySelector), [selectors]);
  const globals = useMemo(() => classified.filter((entry) => entry.global), [classified]);
  const inherited = useMemo(() => classified.filter((entry) => entry.inherited), [classified]);
  const shownSelectors = useMemo(
    () =>
      classified.filter((entry) => {
        const picked = activePicked && selectorsMatch(entry.selector.text, activeSelector);
        const globalVisible = !entry.global || showGlobals;
        const inheritedVisible = !entry.inherited || showInherited;
        return picked || (globalVisible && inheritedVisible);
      }),
    [classified, showGlobals, showInherited, activeSelector, activePicked],
  );
  const visibleSelectorTexts = useMemo(() => shownSelectors.map((entry) => entry.selector.text), [shownSelectors]);
  useEffect(() => {
    onVisibleSelectorsChange?.(visibleSelectorTexts);
  }, [onVisibleSelectorsChange, visibleSelectorTexts]);
  return {
    globals,
    inherited,
    classified,
    shownSelectors,
    filters,
    setHideGlobals: (hideGlobals: boolean) => updateFilters({ ...filters, hideGlobals }),
    setHideInherited: (hideInherited: boolean) => updateFilters({ ...filters, hideInherited }),
  };
}

// The element's own tokens first — they're what you're usually reaching for — then
// every other class in the project (the Settings panel's list), so a class that exists
// is picked rather than typed again. The two are drawn under headings of their own
// (SelectorSuggestions), which keeps a long project's classes from burying the handful
// that describe this element.
// Selectors already in the well aren't suggestions — picking one would just be the
// chip that's already sitting above the input.
//
// Typed text is matched fuzzily (src/lib/fuzzyRank.ts, shared with the Settings
// panel's class box): `btnprim` finds `.button-primary`. A leading `.` is optional
// on both sides, so `.hero` and `hero` find the same classes.
export function useSelectorSuggestions({
  selectors,
  suggestions,
  draft,
}: Pick<SelectorPickerProps, 'selectors' | 'suggestions'> & { draft: string }): RankedSuggestion[] {
  const projectClasses = useProjectClasses();
  const query = draft.trim();
  const chipKeys = useMemo(() => new Set(selectors.map((entry) => selectorKey(entry.text))), [selectors]);
  return useMemo(() => rankedSuggestions({ query, own: suggestions, projectClasses, chipKeys }), [suggestions, projectClasses, query, chipKeys]);
}

/** What the text in the add field means, as far as making a class goes. */
export type TypedDraft =
  // One class, named validly: the row and Enter both write `.name`.
  | { readonly kind: 'class'; readonly name: string }
  // One name that cannot be a class: nothing is created from it.
  | { readonly kind: 'invalid' }
  // A tag, a state, a compound, a list, a nested rule, or nothing yet.
  | { readonly kind: 'selector' };

// A word with none of a selector's own punctuation, so bare `1col` is a bad class
// name rather than a selector being written.
const BARE_WORD = /^[^\s.:#[\]>+~,*&(){}|\\@]+$/;

// Read the way Enter reads it (typedSelectorText, then loneTypedClass), so a create
// row appears exactly where Enter would put a class on the element. The class must
// be the whole text: loneTypedClass also finds one inside `.a,.b` or `.a\:b`.
export function typedDraft(draft: string, elementTag: string | undefined): TypedDraft {
  const typed = typedSelectorText(draft, elementTag);
  if (typed.includes('{')) {
    return { kind: 'selector' };
  }
  const lone = loneTypedClass(typed);
  if (lone !== undefined && typed === `.${lone}`) {
    return isClassName(lone) ? { kind: 'class', name: lone } : { kind: 'invalid' };
  }
  if (BARE_WORD.test(typed)) {
    return isClassName(typed) ? { kind: 'selector' } : { kind: 'invalid' };
  }
  return { kind: 'selector' };
}

// The list the add field draws. It rests on no row unless one is the class typed,
// because free text here is usually a selector, which Enter takes as written.
function selectorRows(inputs: {
  readonly typed: TypedDraft;
  readonly filtered: readonly RankedSuggestion[];
  readonly selectors: SelectorPickerProps['selectors'];
}): ClassRowList<RankedSuggestion> {
  const { typed, filtered, selectors } = inputs;
  const name = typed.kind === 'class' ? typed.name : undefined;
  const list = classRows({
    name,
    matches: filtered,
    nameOf: (suggestion) => (suggestion.selector.startsWith('.') ? suggestion.selector.slice(1) : undefined),
    carried: name === undefined ? false : hasClassChip(selectors, name),
    restPlain: -1,
  });
  return { rest: list.rest, rows: bySection(list.rows) };
}

function hasClassChip(selectors: SelectorPickerProps['selectors'], name: string): boolean {
  const key = selectorKey(`.${name}`);
  return selectors.some((entry) => selectorKey(entry.text) === key);
}

/** The element's classes, and those its own source does not name, which join no combo. */
export interface CarriedClasses {
  readonly names: readonly string[];
  readonly unwritten: readonly string[];
}

function carriedClasses(suggestions: readonly SelectorSuggestion[]): CarriedClasses {
  const names = suggestions.filter((suggestion) => suggestion.kind === 'class').map((suggestion) => suggestion.selector.slice(1));
  return { names, unwritten: selectedUnwrittenClasses(names) };
}

/**
 * What a class not in the project yet becomes on this element: a combo class when combo
 * classes are on and the element has a class it is styled together with, as the panel
 * does with it (useTypedSelector). `name` undefined asks before anything is typed.
 */
function newClassKind(name: string | undefined, carried: CarriedClasses): 'class' | 'combo' {
  if (!loadComboClasses()) {
    return 'class';
  }
  const tokens = carried.names.map((carriedName) => ({ name: `class:${carriedName}` }));
  if (name === undefined) {
    return comboTokens(tokens, carried.unwritten).length > 0 ? 'combo' : 'class';
  }
  return comboWithAdded(name, tokens, carried.unwritten) === `.${name}` ? 'class' : 'combo';
}

/** The list's parts, each under a heading of its own, as in Webflow. */
type RowSection = 'new' | 'tag' | 'element' | 'existing';

function sectionOf(row: ClassRow<RankedSuggestion>): RowSection {
  if (row.kind === 'create') {
    return 'new';
  }
  if (row.item.origin === 'project') {
    return 'existing';
  }
  return row.item.kind === 'tag' ? 'tag' : 'element';
}

// Each section's rows together, the sections in the order their first rows came. An exact
// match is pulled to the top of the list (classRows), which would otherwise split its section.
function bySection(rows: readonly ClassRow<RankedSuggestion>[]): readonly ClassRow<RankedSuggestion>[] {
  const order = [...new Set(rows.map(sectionOf))];
  const grouped = order.flatMap((section) => rows.filter((row) => sectionOf(row) === section));
  assert(grouped.length === rows.length, 'bySection: every row is in one section');
  return grouped;
}

/** A suggestion row, with the positions in its shown text (`dotless`) the query matched. */
export type RankedSuggestion = SelectorSuggestion & {
  readonly hits: readonly number[];
  /** The element's own token, or a class found elsewhere in the project. */
  readonly origin: 'element' | 'project';
};

// The suggestion list for a query: pure, so it is tested without React.
export function rankedSuggestions(inputs: {
  readonly query: string;
  readonly own: readonly SelectorSuggestion[];
  readonly projectClasses: readonly string[];
  readonly chipKeys: ReadonlySet<string>;
}): RankedSuggestion[] {
  const { query, chipKeys } = inputs;
  const needle = query.startsWith('.') ? query.slice(1) : query;
  const ownFree = inputs.own.filter((suggestion) => !chipKeys.has(selectorKey(suggestion.selector)));
  const own = needle
    ? rankFuzzy(needle, ownFree, { limit: ownFree.length }, dotless).map(({ item, hit }) => withHits(item, 'element', hit.indexes))
    : ownFree.map((item) => withHits(item, 'element', []));
  const taken = new Set(own.map((suggestion) => suggestion.selector));
  const candidates = inputs.projectClasses.filter((name) => {
    const selector = `.${name}`;
    return !taken.has(selector) && !chipKeys.has(selectorKey(selector));
  });
  const extra = needle
    ? rankFuzzy(needle, candidates, { limit: candidates.length }, (name) => name).map(({ item, hit }) =>
        withHits({ selector: `.${item}`, kind: 'class' }, 'project', hit.indexes),
      )
    : candidates.map((name) => withHits({ selector: `.${name}`, kind: 'class' }, 'project', []));
  return [...own, ...extra];
}

// A selector without its class dot, which the query need not type.
function dotless(suggestion: SelectorSuggestion): string {
  return suggestion.selector.startsWith('.') ? suggestion.selector.slice(1) : suggestion.selector;
}

function withHits(suggestion: SelectorSuggestion, origin: RankedSuggestion['origin'], hits: readonly number[]): RankedSuggestion {
  return { ...suggestion, origin, hits };
}

export interface AddSelectorState {
  draft: string;
  setDraft: (draft: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
  highlight: number;
  setHighlight: (index: number) => void;
  typed: TypedDraft;
  list: ClassRowList<RankedSuggestion>;
  /** The element's classes, which decide whether a new class is a combo. */
  carried: CarriedClasses;
  /** Whether Enter refused the text now in the field. */
  refusal: boolean;
  setRefused: (text: string) => void;
  showList: boolean;
}

// The add input and its suggestion list.
export function SelectorAddField({
  add,
  inputRef,
  listRef,
  busy,
  inTabOrder,
  onFocus,
  onBlur,
  apply,
  onCaretKey,
}: {
  add: AddSelectorState;
  inputRef: React.RefObject<HTMLInputElement>;
  listRef: React.RefObject<HTMLDivElement>;
  busy: boolean;
  /** False until the well is opened: Tab passed over the field when it was not drawn yet, and still does. */
  inTabOrder: boolean;
  onFocus: () => void;
  onBlur: () => void;
  apply: (text: string) => void;
  onCaretKey?: (key: string) => boolean;
}) {
  const translate = useTranslate();
  const { draft, setHighlight, showList } = add;
  return (
    <div className="embed-editor_selector-field">
      <input
        ref={inputRef}
        className="u-input embed-editor_selector-add"
        value={draft}
        placeholder={translate('styleModel.embed.picker.addPlaceholder', { example: 'card:hover' })}
        spellCheck={false}
        disabled={busy}
        tabIndex={inTabOrder ? 0 : -1}
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-invalid={add.refusal || undefined}
        // What is styled stays as it is while a class is typed: leaving without one changes nothing.
        onFocus={onFocus}
        // On blur the half-typed selector is abandoned: clicking away from it is
        // not a way of adding one (Enter and the suggestion list are), and text
        // left sitting in a field without its caret reads as applied, so it is cleared.
        onBlur={onBlur}
        onChange={(event) => {
          add.setDraft(event.target.value);
          add.setOpen(true);
          setHighlight(-1);
        }}
        onKeyDown={(event) => {
          if (onCaretKey?.(event.key) === true) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          selectorKeyDown(event, add, apply);
        }}
        aria-label={translate('styleModel.embed.picker.addLabel')}
      />
      {/* A name that cannot be a class: the field takes the error look and the reason is one toast, never a row in the list. */}
      <ErrorToast message={add.refusal ? translate('styleModel.embed.picker.classRefusal') : undefined} />
      {showList ? <SelectorSuggestions add={add} listRef={listRef} apply={apply} /> : undefined}
    </div>
  );
}

// The add input's keys: ↓/↑ move the highlight (opening the list), Enter adds the
// selected row or the typed text and refuses a name that cannot be a class, Tab
// fills the highlighted (or first) suggestion in to keep editing, Escape closes
// the list, and → in the empty box fills in the start of the parent's class.
export function selectorKeyDown(event: ReactKeyboardEvent<HTMLInputElement>, add: AddSelectorState, apply: (text: string) => void) {
  const { highlight, list, showList } = add;
  if (event.key === 'ArrowRight' && add.draft === '') {
    // → in the empty box starts a class in the parent's naming scheme:
    // `stat_card_` from a parent's `stat_card_title` (classPrefix.ts).
    const host = getHost();
    const prefix = parentClassPrefix(host.nodes, host.selectedId);
    if (prefix !== undefined) {
      event.preventDefault();
      add.setDraft(prefix.replace(/^\./, ''));
      add.setOpen(true);
      add.setHighlight(-1);
    }
  } else if (event.key === 'ArrowDown') {
    event.preventDefault();
    add.setOpen(true);
    add.setHighlight(classRowStep(highlight + 1, list));
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    add.setHighlight(classRowStep(highlight - 1, list));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const row = showList ? list.rows[highlight] : undefined;
    if (row !== undefined) {
      apply(selectorRowText(row));
    } else if (add.typed.kind === 'invalid') {
      add.setRefused(add.draft.trim());
      add.setOpen(true);
    } else {
      // Typed text is read the way people mean it, a bare name as a class
      // (typedSelector.ts).
      apply(typedSelectorText(add.draft, selectedElementTag()));
    }
  } else if (event.key === 'Tab') {
    // Fill the highlighted (or first) suggestion into the input to keep editing.
    const pick = classRowMatch(list, highlight);
    if (showList && pick) {
      event.preventDefault();
      add.setDraft(typedForm(pick.selector));
      add.setHighlight(-1);
    }
  } else if (event.key === 'Escape' && add.open) {
    event.preventDefault();
    add.setOpen(false);
    add.setHighlight(-1);
  }
}

// A suggestion as it would be typed: a class by its name, unless that name would be read as a tag.
function typedForm(selector: string): string {
  const name = selector.replace(/^\./, '');
  return typedSelectorText(name, selectedElementTag()) === selector ? name : selector;
}

// Outside the well's box — a view option, not one of the selectors. Always here, even
// with none to show: appearing when the scan lands moved everything under it down a
// row, so the panel rearranged itself under the pointer just as it became usable.
// It is never disabled: the choice is remembered, so it can be set before there
// is anything to hide, and greyed out it read as broken.
//
// While the chips are pending (`pending`), the counts are not known: a count from the
// previous element would be a wrong number, so each label waits with a fill where its
// count goes and the same label, counted, replaces it.
export function SelectorFilterToggles({ view, pending = false }: { view: SelectorView; pending?: boolean }) {
  const translate = useTranslate();
  const { globals, inherited } = view;
  return (
    <>
      <label className="embed-editor_check embed-editor_selector-filter" data-tooltip={translate('styleModel.embed.picker.hideGlobalsTip')}>
        <input type="checkbox" checked={view.filters.hideGlobals} onChange={(event) => view.setHideGlobals(event.target.checked)} />
        {pending ? (
          <PendingCount label={translate('styleModel.embed.picker.hideGlobalsPending')} />
        ) : (
          <span>{translate('styleModel.embed.picker.hideGlobals', { count: globals.length })}</span>
        )}
      </label>
      <label className="embed-editor_check embed-editor_selector-filter" data-tooltip={translate('styleModel.embed.picker.hideInheritedTip')}>
        <input type="checkbox" checked={view.filters.hideInherited} onChange={(event) => view.setHideInherited(event.target.checked)} />
        {pending ? (
          <PendingCount label={translate('styleModel.embed.picker.hideInheritedPending')} />
        ) : (
          <span>{translate('styleModel.embed.picker.hideInherited', { count: inherited.length })}</span>
        )}
      </label>
    </>
  );
}

// Whether adding a class styles it alone, not with the ones already there (model/comboClasses.ts).
// Read where a class is added and where an element's default is chosen, so turning it
// on leaves the chip now picked alone and takes effect from the next one.
function SeparateClassesToggle() {
  const translate = useTranslate();
  const [on, setOn] = useState(() => !loadComboClasses());
  return (
    <label className="embed-editor_check embed-editor_selector-filter" data-tooltip={translate('styleModel.embed.picker.separateClassesTip')}>
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => {
          setOn(event.target.checked);
          saveSeparateClasses(event.target.checked ? 'on' : 'off');
        }}
      />
      <span>{translate('styleModel.embed.picker.separateClasses')}</span>
    </label>
  );
}

function PendingCount({ label }: { readonly label: string }) {
  return (
    <span className="embed-editor_selector-filter-pending">
      {label} <Skeleton width="1.25rem" />
    </span>
  );
}

// What somebody typed, as a query. A bare condition is the common shorthand and
// means @media — `(width < 40em)` and `width < 40em` both do.
export function asQuery(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('@')) {
    return trimmed;
  }
  return trimmed.startsWith('(') ? `@media ${trimmed}` : `@media (${trimmed})`;
}

// Sentinel option value for the "Add query" row in the context dropdown — a real
// context key is '' or an `@…` / `bp:…` string, so this can't collide.
export const ADD_QUERY = '\0add-query';

export const PlusIcon = centralIcon(centralAdd, 12);

export const queryModes = (translate: Translator): SegmentedOption<'wrap' | 'nest'>[] => [
  {
    value: 'wrap',
    label: translate('styleModel.embed.query.wrap'),
    tooltip: translate('styleModel.embed.query.wrapTip', { code: '@query { selector { … } }' }),
  },
  {
    value: 'nest',
    label: translate('styleModel.embed.query.nest'),
    tooltip: translate('styleModel.embed.query.nestTip', { code: 'selector { @query { … } }' }),
  },
];

export type QuerySuggestion = { query: string; kind: string };

// Common queries offered after any already used in the project — user-preference,
// interaction, orientation/aspect-ratio, container, and feature queries.
export const COMMON_QUERIES: QuerySuggestion[] = [
  { query: '@media (hover: hover)', kind: 'hover' },
  { query: '@media (pointer: coarse)', kind: 'touch' },
  { query: '@media (pointer: fine)', kind: 'pointer' },
  { query: '@media (prefers-color-scheme: dark)', kind: 'dark mode' },
  { query: '@media (prefers-color-scheme: light)', kind: 'light mode' },
  { query: '@media (prefers-reduced-motion: reduce)', kind: 'reduced motion' },
  { query: '@media (prefers-contrast: more)', kind: 'contrast' },
  { query: '@media (orientation: landscape)', kind: 'orientation' },
  { query: '@media (orientation: portrait)', kind: 'orientation' },
  { query: '@media (min-aspect-ratio: 16 / 9)', kind: 'aspect ratio' },
  { query: '@container (width < 50em)', kind: 'container' },
  { query: '@container (width > 30em)', kind: 'container' },
  { query: '@media (min-width: 48em)', kind: 'width' },
  { query: '@media (max-width: 47.99em)', kind: 'width' },
  { query: '@supports (display: grid)', kind: 'supports' },
];

// A query field: type anything, with every query in the project (and a curated set
// of common ones) offered underneath. Free text is the point — the list is a
// shortcut, never a menu of the only allowed answers — so submitting takes what
// is typed unless a suggestion is explicitly highlighted.
export interface QueryComboProps {
  draft: string;
  setDraft: (next: string) => void;
  onSubmit: (query: string) => void;
  onCancel: () => void;
  suggestions: QuerySuggestion[];
  ariaLabel: string;
  /** The query the field opened on, if it opened on one — a whole query rather
   *  than the start of one being typed. */
  initial?: string;
  /** Select the whole value on mount (editing) instead of parking the caret at
   *  the end of it (adding, where the value so far is just `@`). */
  selectOnFocus?: boolean;
}

function SelectorSuggestions({
  add,
  listRef,
  apply,
}: {
  readonly add: AddSelectorState;
  readonly listRef: React.RefObject<HTMLDivElement>;
  readonly apply: (text: string) => void;
}) {
  const translate = useTranslate();
  const { list, highlight, setHighlight } = add;
  // A project holds any number of classes, so the rows are drawn a batch at a time as the list is scrolled.
  // The arrows walk the whole list; the highlighted row is drawn in the same render that highlights it.
  const slice = useGrowingSlice(add.draft, list.rows.length, SUGGESTIONS_BATCH);
  const { rootRef, reveal } = slice;
  const shown = Math.min(list.rows.length, Math.max(slice.shown, highlight + 1));
  useEffect(() => rootRef(listRef.current), [rootRef, listRef]);
  useEffect(() => reveal(shown), [reveal, shown]);
  return (
    <Popup
      mode="popover"
      portal={false}
      // The field closes its list when it loses the caret, and Escape is its own. A press
      // elsewhere must reach what it is on: swallowed, it left the caret here and the
      // class that was picked before still dropped.
      dismissible={false}
      onClose={() => add.setOpen(false)}
      className="embed-editor_selector-suggest"
      ref={listRef}
      role="listbox"
      label={translate('styleModel.embed.picker.suggestions')}
    >
      {add.draft.trim() === '' ? <NewClassHint kind={newClassKind(undefined, add.carried)} /> : undefined}
      {list.rows.slice(0, shown).map((row, i) => (
        <Fragment key={row.kind === 'create' ? `create:${row.name}` : `${row.item.kind}:${row.item.selector}`}>
          {startsSection(list.rows, i) ? <SuggestionHeading row={row} carried={add.carried} /> : undefined}
          <button
            type="button"
            role="option"
            aria-selected={i === highlight}
            className={`embed-editor_suggest-item ${i === highlight ? 'is-active' : ''}`}
            // Keep the input focused so its blur doesn't close the list before the click.
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setHighlight(i)}
            onClick={() => apply(selectorRowText(row))}
          >
            <SelectorRowLabel row={row} carried={add.carried} />
          </button>
        </Fragment>
      ))}
      {shown < list.rows.length ? <div ref={slice.sentinelRef} aria-hidden="true" /> : undefined}
    </Popup>
  );
}

function startsSection(rows: readonly ClassRow<RankedSuggestion>[], index: number): boolean {
  const row = rows[index];
  const previous = rows[index - 1];
  assert(row !== undefined, 'startsSection: a drawn row is in the list');
  return previous === undefined || sectionOf(previous) !== sectionOf(row);
}

const NEW_CLASS_HEADING_KEY = {
  class: 'styleModel.embed.picker.section.newClass',
  combo: 'styleModel.embed.picker.section.newCombo',
} as const;

const SECTION_HEADING_KEY = {
  tag: 'styleModel.embed.picker.section.tag',
  element: 'styleModel.embed.picker.section.element',
  existing: 'styleModel.embed.picker.section.existing',
} as const;

function SuggestionHeading({ row, carried }: { readonly row: ClassRow<RankedSuggestion>; readonly carried: CarriedClasses }) {
  const translate = useTranslate();
  const section = sectionOf(row);
  const key = section === 'new' ? NEW_CLASS_HEADING_KEY[newClassKind(row.kind === 'create' ? row.name : undefined, carried)] : SECTION_HEADING_KEY[section];
  // Not an option: the arrows walk past it.
  return (
    <div className="embed-editor_suggest-heading" role="presentation">
      {translate(key)}
    </div>
  );
}

// The empty box, opened by a click on the well's empty space: what typing here makes.
function NewClassHint({ kind }: { readonly kind: 'class' | 'combo' }) {
  const translate = useTranslate();
  return (
    <div role="presentation">
      <div className="embed-editor_suggest-heading">{translate(NEW_CLASS_HEADING_KEY[kind])}</div>
      <div className="embed-editor_suggest-hint">
        {translate(kind === 'combo' ? 'styleModel.embed.picker.typeToCreateCombo' : 'styleModel.embed.picker.typeToCreate')}
      </div>
    </div>
  );
}

// Suggestion rows drawn at a time.
const SUGGESTIONS_BATCH = 100;

// A suggestion row is the exact selector it shows; a create row is the class it names.
function selectorRowText(row: ClassRow<RankedSuggestion>): string {
  return row.kind === 'create' ? `.${row.name}` : row.item.selector;
}

function SelectorRowLabel({ row, carried }: { readonly row: ClassRow<RankedSuggestion>; readonly carried: CarriedClasses }) {
  const translate = useTranslate();
  if (row.kind === 'create') {
    return (
      <>
        <span className="embed-editor_suggest-sel">{translate('styleModel.embed.picker.create', { name: row.name })}</span>
        <span className="embed-editor_suggest-kind">{translate(SUGGESTION_KIND_LABEL_KEY[newClassKind(row.name, carried)])}</span>
      </>
    );
  }
  const suggestion = row.item;
  return (
    <>
      <span className={`embed-editor_suggest-sel is-${suggestion.kind}`}>
        {fuzzySegments(dotless(suggestion), suggestion.hits).map((segment, index) =>
          segment.hit ? (
            <mark key={index} className="embed-editor_suggest-hit">
              {segment.text}
            </mark>
          ) : (
            segment.text
          ),
        )}
      </span>
      <span className="embed-editor_suggest-kind">{translate(SUGGESTION_KIND_LABEL_KEY[suggestion.kind])}</span>
    </>
  );
}

// The selected element's tag, so typing its own name (a custom element's
// included) still means the tag rather than a class.
function selectedElementTag(): string | undefined {
  const host = getHost();
  if (host.selectedId === undefined) {
    return undefined;
  }
  const node = findNode(host.nodes, host.selectedId);
  return node?.kind === 'element' ? node.name : undefined;
}
