// The Animation tab of the right panel: the selected element's Anime.js animations, the choices one of them is made of, to
// change, and a short form that adds another. Fine-tuning is the Anime.js editor's, on the canvas in Interact mode.
//
// The tab says what it is for even with nothing to animate selected, because an empty tab reads as a broken one.
import { useState, type ReactNode } from 'react';
import {
  animationId,
  isAnimationScript,
  isShaderEffect,
  timelineName,
  type AnimatedElement,
  type AnimationChoice,
  type AnimationParts,
  type AnimationRevision,
  type ElementAnimation,
} from '../../../shared/properties/animations/animationsContract';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { EmptyState } from '../../ui/EmptyState';
import { CloseIcon, PlayIcon, TrashIcon } from '../../ui/Icons';
import { AnimationEditor } from './AnimationEditor';
import { AnimationForm } from './AnimationForm';
import { PARTS_KEYS, TRIGGER_KEYS } from './animationLabels';
import type { AnimationSubject, HeldImages } from './animationPage';
import type { GuideEntry } from './guide/guideEntries';
import { entryTitle, SELECT_TEXTS } from './guide/guideLabels';
import { setGuidePreset, useGuidePreset } from './guide/guidePreset';
import { filledIn, GUIDE_TEXT } from './guide/guideText';
import { useElementAnimations } from './useElementAnimations';
import { useHeldImages } from './useHeldImages';
import { useScrollContainers } from './useScrollContainers';
import './animations.css';

export interface AnimationPanelProps {
  readonly projectPath: string;
  readonly subject: AnimationSubject;
  /** The selected element as a script's selector can name it, to find the animations written by hand. */
  readonly element: AnimatedElement | undefined;
  /** Where an element is on the canvas, which knows what scrolls and what a selector finds. */
  readonly pathFor: (nodeId: string) => string | undefined;
  /** What is selected, as the Settings tab titles it. */
  readonly title: ReactNode;
  readonly onAdd: (nodeId: string, choice: AnimationChoice) => Promise<'done' | 'refused'>;
  /** Gives an animation other choices, in its own code. */
  readonly onUpdate: (animation: ElementAnimation, revision: AnimationRevision) => Promise<'done' | 'refused'>;
  readonly onRemove: (animation: ElementAnimation) => Promise<void>;
  readonly onRename: (script: string, id: string, next: string) => Promise<'done' | 'refused'>;
  /** Gives an animation its first id. */
  readonly onName: (animation: ElementAnimation, id: string) => Promise<'done' | 'refused'>;
  /** Changes when the page or its history does, so an undo is read back. */
  readonly revision: string;
  readonly onRefused: (message: string) => void;
}

export function AnimationPanel(props: AnimationPanelProps) {
  const translate = useTranslate();
  const { subject } = props;
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Picked>({ kind: 'first' });
  const { animations, ids, timelines, reload } = useElementAnimations(props);
  const containers = useScrollContainers(props);
  const images = useHeldImages(props);
  const preset = useGuidePreset();
  if (subject.kind !== 'element') {
    const closed = preset === undefined ? translate('animations.openComponent') : GUIDE_TEXT.wrap;
    const description = subject.kind === 'component' ? closed : translate('animations.selectElement');
    return (
      <div className="panel-section grow">
        <div className="panel-body">
          {preset !== undefined && <PresetRow preset={preset} />}
          <EmptyState icon={<PlayIcon size={16} />} title={translate('animations.title')} description={description} />
        </div>
      </div>
    );
  }
  // One change at a time: each reads the script, so a second one started meanwhile would be refused as out of date.
  const change = async <T,>(run: () => Promise<T>): Promise<T | undefined> => {
    if (busy) {
      return undefined;
    }
    setBusy(true);
    try {
      return await run();
    } catch (error: unknown) {
      props.onRefused(error instanceof Error ? error.message : String(error));
      return undefined;
    } finally {
      setBusy(false);
      reload();
    }
  };
  const call = (animation: ElementAnimation, next: string) =>
    animation.id === undefined ? props.onName(animation, next) : props.onRename(animation.script, animation.id, next);
  const shown = preset === undefined ? shownOf(animations, picked) : undefined;
  const pick = (next: Picked): void => {
    setGuidePreset(undefined);
    setPicked(next);
  };
  return (
    <div className="panel-section grow">
      <div className="props-title">{props.title}</div>
      <div className="panel-body animations-body">
        {animations.length > 0 && (
          <AnimationRows
            animations={animations}
            shown={shown}
            busy={busy}
            onPick={pick}
            onRemove={(animation) => {
              setPicked({ kind: 'first' });
              void change(() => props.onRemove(animation));
            }}
            onCall={(animation, next) => change(() => call(animation, next))}
          />
        )}
        {preset !== undefined && <PresetRow preset={preset} />}
        {preset !== undefined && !suits(preset, subject.parts, images) ? (
          <EmptyState icon={<PlayIcon size={16} />} title={GUIDE_TEXT.select} description={SELECT_TEXTS[preset.stage]} />
        ) : shown === undefined ? (
          <AnimationForm
            key={preset?.id ?? ''}
            preset={preset?.choices}
            busy={busy}
            animations={animations}
            parts={subject.parts}
            images={images !== 'none'}
            containers={containers}
            timelines={timelines}
            newTimeline={timelineName(subject.file, new Set([...ids, ...timelines.map(({ id }) => id)]))}
            onRefused={props.onRefused}
            suggestId={(effect, parts) => animationId({ target: subject.target ?? subject.newTarget, effect, parts }, ids)}
            onAdd={async (choice) => {
              const known = new Set(animations.map(keyOf));
              const outcome = await change(() => props.onAdd(subject.nodeId, choice));
              if (outcome === 'done') {
                pick({ kind: 'added', id: choice.id, known });
              }
              return outcome;
            }}
          />
        ) : (
          <AnimationEditor
            // Its code read anew is other choices to start from.
            key={`${keyOf(shown)}:${shown.code}`}
            busy={busy}
            animation={shown}
            animations={animations}
            parts={subject.parts}
            images={images !== 'none'}
            containers={containers}
            onRefused={props.onRefused}
            onUpdate={(revision) => change(() => props.onUpdate(shown, revision))}
          />
        )}
      </div>
    </div>
  );
}

// Whether the selected element has what the effect moves: text or children to take one by one, or the images to draw.
function suits({ choices, stage }: GuideEntry, held: readonly AnimationParts[], images: HeldImages): boolean {
  const { parts, effect } = choices;
  if (parts !== undefined && !held.includes(parts)) {
    return false;
  }
  if (!isShaderEffect(effect)) {
    return true;
  }
  // A ring or a globe of one image is none.
  return stage === 'images' ? images === 'group' || images === 'unknown' : images !== 'none';
}

/** Says where the filled in choices below are from, and lets go of them. */
function PresetRow({ preset }: { readonly preset: GuideEntry }) {
  const translate = useTranslate();
  const dismiss = GUIDE_TEXT.dismiss;
  return (
    <div className="props-field">
      <div className="props-label-row animations-head">
        {filledIn(translate(entryTitle(preset)))}
        <button type="button" className="ghost" data-tooltip={dismiss} aria-label={dismiss} onClick={() => setGuidePreset(undefined)}>
          <CloseIcon size={12} />
        </button>
      </div>
    </div>
  );
}

/** Which animation the choices below the list are of. `first` until the person picks one; `added` is one that is still to be listed. */
type Picked =
  | { readonly kind: 'first' }
  | { readonly kind: 'new' }
  | { readonly kind: 'one'; readonly key: string }
  | { readonly kind: 'added'; readonly id: string | undefined; readonly known: ReadonlySet<string> };

// An id can be changed in the list, and an animation need not have one, so it is told by its place.
const keyOf = ({ script, index }: ElementAnimation): string => `${script}:${index}`;

// Undefined is a new one. One that other code starts has no choices to show.
function shownOf(animations: readonly ElementAnimation[], picked: Picked): ElementAnimation | undefined {
  const editable = animations.filter((animation) => animation.recipe !== undefined);
  switch (picked.kind) {
    case 'new':
      return undefined;
    case 'first':
      return editable[0];
    case 'one':
      return editable.find((animation) => keyOf(animation) === picked.key) ?? editable[0];
    case 'added': {
      const named = picked.id === undefined ? undefined : editable.find((animation) => animation.id === picked.id);
      return named ?? editable.find((animation) => !picked.known.has(keyOf(animation))) ?? editable[0];
    }
    default: {
      const exhaustive: never = picked;
      return exhaustive;
    }
  }
}

interface AnimationRowsProps {
  readonly animations: readonly ElementAnimation[];
  /** The one whose choices are below the list; undefined while a new one is made. */
  readonly shown: ElementAnimation | undefined;
  readonly onPick: (picked: Picked) => void;
  readonly busy: boolean;
  readonly onRemove: (animation: ElementAnimation) => void;
  readonly onCall: (animation: ElementAnimation, id: string) => Promise<unknown>;
}

function AnimationRows({ animations, shown, busy, onPick, onRemove, onCall }: AnimationRowsProps) {
  const translate = useTranslate();
  return (
    <div className="props-field">
      <div className="props-label-row animations-head">
        {translate('animations.title')}
        <button type="button" className="ghost" aria-pressed={shown === undefined} onClick={() => onPick({ kind: 'new' })}>
          {translate('animations.new')}
        </button>
      </div>
      <div>
        {animations.map((animation) => {
          const { id, own, script, recipe } = animation;
          const pick = () => onPick({ kind: 'one', key: keyOf(animation) });
          return (
            <div key={`${script}:${animation.index}:${id ?? ''}`} className={shown === animation ? 'animation-row on' : 'animation-row'}>
              <AnimationIdField id={id ?? ''} onFocus={pick} onRename={(next) => onCall(animation, next)} />
              <button type="button" className="animation-when" aria-pressed={shown === animation} disabled={recipe === undefined} onClick={pick}>
                {describe(animation, translate).join(' · ')}
              </button>
              {own && id !== undefined && (
                <button
                  type="button"
                  className="ghost"
                  data-tooltip={translate('animations.remove')}
                  aria-label={translate('animations.remove')}
                  disabled={busy}
                  onClick={() => onRemove(animation)}
                >
                  <TrashIcon size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// When it plays, what of the element moves and how, and the file of one the person wrote themselves.
function describe({ trigger, timeline, parts, moves, own, script }: ElementAnimation, translate: ReturnType<typeof useTranslate>): readonly string[] {
  return [
    translate(trigger === undefined ? 'animations.trigger.code' : TRIGGER_KEYS[trigger]),
    ...(timeline === undefined ? [] : [timeline]),
    ...(parts === undefined ? [] : [translate(PARTS_KEYS[parts])]),
    ...(moves.length === 0 ? [] : [moves.join(', ')]),
    ...(own && isAnimationScript(script) ? [] : [script.slice('src/scripts/'.length)]),
  ];
}

// Written when the field is left or Enter is pressed, not on each letter: every write reloads the page. An emptied field
// and a refused id go back to the one in the script, since an animation without an id is not in the editor.
interface AnimationIdFieldProps {
  readonly id: string;
  readonly onFocus: () => void;
  readonly onRename: (next: string) => Promise<unknown>;
}

function AnimationIdField({ id, onFocus, onRename }: AnimationIdFieldProps) {
  const translate = useTranslate();
  const [typed, setTyped] = useState(id);
  const leave = async (): Promise<void> => {
    const next = typed.trim();
    if (next !== '' && next !== id) {
      await onRename(next);
    }
    setTyped(id); // A renamed animation is drawn as a new row, with its new id.
  };
  return (
    <input
      type="text"
      className="animation-id"
      aria-label={translate('animations.id')}
      data-tooltip={translate('animations.tune', { interact: translate('preview.interact.label') })}
      placeholder={id === '' ? translate('animations.needsId') : undefined}
      spellCheck={false}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      onFocus={onFocus}
      onBlur={() => void leave()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.stopPropagation();
          setTyped(id);
        }
      }}
    />
  );
}
