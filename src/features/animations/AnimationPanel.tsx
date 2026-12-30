// The Animation tab of the right panel: the selected element's Anime.js animations, and a short form that adds one by
// when it plays and what it does. Fine-tuning is the Anime.js editor's, on the canvas in Interact mode.
//
// The tab says what it is for even with nothing to animate selected, because an empty tab reads as a broken one.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ANIMATION_TRIGGERS,
  animationId,
  effectsFor,
  type AnimationChoice,
  type AnimationEffect,
  type AnimationEntry,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown from '../../ui/Dropdown';
import { EmptyState } from '../../ui/EmptyState';
import { PlayIcon, TrashIcon } from '../../ui/Icons';
import type { AnimationSubject } from './animationPage';
import { listAnimations } from './animationsBridge';
import './animations.css';

const TRIGGER_KEYS: Readonly<Record<AnimationTrigger, MessageKey>> = {
  load: 'animations.trigger.load',
  view: 'animations.trigger.view',
  hover: 'animations.trigger.hover',
  click: 'animations.trigger.click',
};

const EFFECT_KEYS: Readonly<Record<AnimationEffect, MessageKey>> = {
  'fade-in': 'animations.effect.fadeIn',
  'slide-up': 'animations.effect.slideUp',
  'slide-down': 'animations.effect.slideDown',
  'slide-left': 'animations.effect.slideLeft',
  'slide-right': 'animations.effect.slideRight',
  'zoom-in': 'animations.effect.zoomIn',
  grow: 'animations.effect.grow',
  lift: 'animations.effect.lift',
  tilt: 'animations.effect.tilt',
  fade: 'animations.effect.fade',
};

export interface AnimationPanelProps {
  readonly projectPath: string;
  readonly subject: AnimationSubject;
  /** What is selected, as the Settings tab titles it. */
  readonly title: ReactNode;
  readonly onAdd: (nodeId: string, choice: AnimationChoice) => Promise<'done' | 'refused'>;
  readonly onRemove: (script: string, id: string) => Promise<void>;
  readonly onRename: (script: string, id: string, next: string) => Promise<'done' | 'refused'>;
  /** Changes when the page or its history does, so an undo is read back. */
  readonly revision: string;
  readonly onRefused: (message: string) => void;
}

export function AnimationPanel(props: AnimationPanelProps) {
  const translate = useTranslate();
  const { subject } = props;
  const [busy, setBusy] = useState(false);
  const { entries, ids, reload } = useElementAnimations(props);
  if (subject.kind !== 'element') {
    const description = translate(subject.kind === 'component' ? 'animations.openComponent' : 'animations.selectElement');
    return (
      <div className="panel-section grow">
        <div className="panel-body">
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
  return (
    <div className="panel-section grow">
      <div className="props-title">{props.title}</div>
      <div className="panel-body animations-body">
        {entries.length > 0 && (
          <AnimationRows
            entries={entries}
            busy={busy}
            onRemove={(id) => void change(() => props.onRemove(subject.script, id))}
            onRename={(id, next) => change(() => props.onRename(subject.script, id, next))}
          />
        )}
        <AnimationForm
          busy={busy}
          suggestId={(effect) => animationId(subject.target ?? subject.newTarget, effect, ids)}
          onAdd={(choice) => change(() => props.onAdd(subject.nodeId, choice))}
        />
      </div>
    </div>
  );
}

interface AnimationRowsProps {
  readonly entries: readonly AnimationEntry[];
  readonly busy: boolean;
  readonly onRemove: (id: string) => void;
  readonly onRename: (id: string, next: string) => Promise<unknown>;
}

function AnimationRows({ entries, busy, onRemove, onRename }: AnimationRowsProps) {
  const translate = useTranslate();
  return (
    <div className="props-field">
      <div className="props-label-row">{translate('animations.title')}</div>
      <div>
        {entries.map((entry) => (
          <div key={entry.id} className="animation-row">
            <AnimationIdField id={entry.id} onRename={(next) => onRename(entry.id, next)} />
            <span className="animation-when">{translate(TRIGGER_KEYS[entry.trigger])}</span>
            <button
              type="button"
              className="ghost"
              data-tooltip={translate('animations.remove')}
              aria-label={translate('animations.remove')}
              disabled={busy}
              onClick={() => onRemove(entry.id)}
            >
              <TrashIcon size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Written when the field is left or Enter is pressed, not on each letter: every write reloads the page. An emptied field
// and a refused id go back to the one in the script, since an animation without an id is not in the editor.
function AnimationIdField({ id, onRename }: { readonly id: string; readonly onRename: (next: string) => Promise<unknown> }) {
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
      spellCheck={false}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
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

interface AnimationFormProps {
  readonly busy: boolean;
  readonly suggestId: (effect: AnimationEffect) => string;
  readonly onAdd: (choice: AnimationChoice) => Promise<'done' | 'refused' | undefined>;
}

function AnimationForm({ busy, suggestId, onAdd }: AnimationFormProps) {
  const translate = useTranslate();
  const [trigger, setTrigger] = useState<AnimationTrigger>('load');
  const [effect, setEffect] = useState<AnimationEffect>('slide-up');
  // Undefined until the person types: the suggested id then follows the effect.
  const [typedId, setTypedId] = useState<string>();
  const suggested = suggestId(effect);
  const add = async (): Promise<void> => {
    const id = typedId?.trim();
    if ((await onAdd({ trigger, effect, id: id === '' ? undefined : id })) === 'done') {
      setTypedId(undefined);
    }
  };
  const chooseTrigger = (next: AnimationTrigger): void => {
    setTrigger(next);
    const [first] = effectsFor(next);
    if (!effectsFor(next).includes(effect) && first !== undefined) {
      setEffect(first);
    }
  };
  return (
    <>
      <div className="props-field">
        <div className="props-label-row">{translate('animations.when')}</div>
        <Dropdown
          ariaLabel={translate('animations.when')}
          value={trigger}
          options={ANIMATION_TRIGGERS.map((value) => ({ value, label: translate(TRIGGER_KEYS[value]) }))}
          onChange={chooseTrigger}
        />
      </div>
      <div className="props-field">
        <div className="props-label-row">{translate('animations.what')}</div>
        <Dropdown
          ariaLabel={translate('animations.what')}
          value={effect}
          options={effectsFor(trigger).map((value) => ({ value, label: translate(EFFECT_KEYS[value]) }))}
          onChange={setEffect}
        />
      </div>
      <div className="props-field">
        <div className="props-label-row">{translate('animations.id')}</div>
        <input
          type="text"
          aria-label={translate('animations.id')}
          data-tooltip={translate('animations.idTip')}
          spellCheck={false}
          placeholder={suggested}
          value={typedId ?? suggested}
          onChange={(event) => setTypedId(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              void add();
            }
          }}
        />
      </div>
      <div className="props-field">
        <button type="button" className="primary animations-add" disabled={busy} onClick={() => void add()}>
          {translate('animations.add')}
        </button>
      </div>
    </>
  );
}

const NO_ENTRIES: readonly AnimationEntry[] = [];

// The script's animations of this element. A script that cannot be read lists nothing; adding to it says why.
function useElementAnimations({ projectPath, subject, revision }: Pick<AnimationPanelProps, 'projectPath' | 'subject' | 'revision'>) {
  const target = subject.kind === 'element' ? subject.target : undefined;
  const script = subject.kind === 'element' ? subject.script : undefined;
  const [tick, setTick] = useState(0);
  const [held, setHeld] = useState<{ readonly script: string; readonly entries: readonly AnimationEntry[] }>();
  useEffect(() => {
    if (script === undefined) {
      return undefined;
    }
    let current = true;
    listAnimations(projectPath, script).then(
      (result) => {
        if (current) {
          setHeld({ script, entries: result.ok ? result.value : NO_ENTRIES });
        }
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [projectPath, script, revision, tick]);
  const reload = useCallback(() => setTick((count) => count + 1), []);
  const all = held !== undefined && held.script === script ? held.entries : NO_ENTRIES;
  return { entries: all.filter((entry) => entry.target === target), ids: new Set(all.map((entry) => entry.id)), reload };
}
