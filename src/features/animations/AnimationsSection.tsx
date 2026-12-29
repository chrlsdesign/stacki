// The Animations section of the Settings panel: the selected element's Anime.js animations, and a short form that adds
// one by when it plays and what it does. Fine-tuning is the Anime.js editor's, on the canvas in Interact mode.
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ANIMATION_TRIGGERS,
  effectsFor,
  type AnimationEffect,
  type AnimationEntry,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown from '../../ui/Dropdown';
import { PlayIcon, PlusIcon, TrashIcon } from '../../ui/Icons';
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

export interface AnimationsSectionProps {
  readonly projectPath: string;
  readonly subject: AnimationSubject;
  readonly onAdd: (nodeId: string, choice: { readonly trigger: AnimationTrigger; readonly effect: AnimationEffect }) => Promise<void>;
  readonly onRemove: (script: string, id: string) => Promise<void>;
  /** Changes when the page or its history does, so an undo is read back. */
  readonly revision: string;
  readonly onRefused: (message: string) => void;
}

export function AnimationsSection(props: AnimationsSectionProps) {
  const translate = useTranslate();
  const { subject } = props;
  const [form, setForm] = useState<'closed' | 'open' | 'busy'>('closed');
  const [trigger, setTrigger] = useState<AnimationTrigger>('load');
  const [effect, setEffect] = useState<AnimationEffect>('slide-up');
  const { entries, reload } = useElementAnimations(props);
  // The section is last in the panel, so its form opens below the fold.
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (form === 'open') {
      formRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [form]);
  if (subject.kind === 'none') {
    return undefined;
  }
  const toggle = (): void => {
    if (subject.kind === 'component') {
      props.onRefused(translate('animations.openComponent'));
      return;
    }
    setForm((shown) => (shown === 'closed' ? 'open' : 'closed'));
  };
  const chooseTrigger = (next: AnimationTrigger): void => {
    setTrigger(next);
    const [first] = effectsFor(next);
    if (!effectsFor(next).includes(effect) && first !== undefined) {
      setEffect(first);
    }
  };
  const add = async (): Promise<void> => {
    if (subject.kind !== 'element' || form === 'busy') {
      return;
    }
    setForm('busy');
    try {
      await props.onAdd(subject.nodeId, { trigger, effect });
    } catch (error: unknown) {
      props.onRefused(error instanceof Error ? error.message : String(error));
    } finally {
      setForm('closed');
      reload();
    }
  };
  const remove = async (id: string): Promise<void> => {
    if (subject.kind === 'element') {
      await props.onRemove(subject.script, id).catch((error: unknown) => props.onRefused(error instanceof Error ? error.message : String(error)));
      reload();
    }
  };
  return (
    <div className="props-field animations-section">
      <div className="props-label-row attrs-label-row">
        <span className="prop-label">
          <PlayIcon size={12} className="prop-label-icon" />
          {translate('animations.title')}
        </span>
        <button
          type="button"
          className="ghost"
          data-tooltip={translate('animations.add')}
          aria-label={translate('animations.add')}
          aria-expanded={form !== 'closed'}
          onClick={toggle}
        >
          <PlusIcon size={12} />
        </button>
      </div>
      {entries.length > 0 && (
        <div className="attrs-list">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="attr-row animation-row"
              data-tooltip={translate('animations.tune', { interact: translate('preview.interact.label') })}
            >
              <span className="attr-value">{entry.id}</span>
              <span className="attr-name">{translate(TRIGGER_KEYS[entry.trigger])}</span>
              <button
                type="button"
                className="row-action"
                data-tooltip={translate('animations.remove')}
                aria-label={translate('animations.remove')}
                onClick={() => void remove(entry.id)}
              >
                <TrashIcon size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {form !== 'closed' && subject.kind === 'element' && (
        <div className="animations-form" ref={formRef}>
          <Dropdown
            ariaLabel={translate('animations.when')}
            value={trigger}
            options={ANIMATION_TRIGGERS.map((value) => ({ value, label: translate(TRIGGER_KEYS[value]) }))}
            onChange={chooseTrigger}
          />
          <Dropdown
            ariaLabel={translate('animations.what')}
            value={effect}
            options={effectsFor(trigger).map((value) => ({ value, label: translate(EFFECT_KEYS[value]) }))}
            onChange={setEffect}
          />
          <button type="button" className="primary" disabled={form === 'busy'} onClick={() => void add()}>
            {translate('animations.add')}
          </button>
        </div>
      )}
    </div>
  );
}

const NO_ENTRIES: readonly AnimationEntry[] = [];

// The script's animations of this element. A script that cannot be read lists nothing; adding to it says why.
function useElementAnimations({ projectPath, subject, revision }: Pick<AnimationsSectionProps, 'projectPath' | 'subject' | 'revision'>) {
  const target = subject.kind === 'element' ? subject.target : undefined;
  const script = subject.kind === 'element' ? subject.script : undefined;
  const [tick, setTick] = useState(0);
  const [held, setHeld] = useState<{ readonly script: string; readonly entries: readonly AnimationEntry[] }>();
  useEffect(() => {
    if (script === undefined || target === undefined) {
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
  }, [projectPath, script, target, revision, tick]);
  const reload = useCallback(() => setTick((count) => count + 1), []);
  const entries = held !== undefined && held.script === script ? held.entries.filter((entry) => entry.target === target) : NO_ENTRIES;
  return { entries, reload };
}
