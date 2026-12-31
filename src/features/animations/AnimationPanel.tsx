// The Animation tab of the right panel: the selected element's Anime.js animations, and a short form that adds one by
// when it plays and what it does. Fine-tuning is the Anime.js editor's, on the canvas in Interact mode.
//
// The tab says what it is for even with nothing to animate selected, because an empty tab reads as a broken one.
import { useState, type ReactNode } from 'react';
import {
  ANIMATION_TRIGGERS,
  animationId,
  effectsFor,
  isAnimationScript,
  partsFor,
  SCROLL_PLAYS,
  STAGGER_ORDERS,
  STEP_STARTS,
  stepPartsFor,
  textSplitBy,
  TIMELINE_TRIGGERS,
  timelineName,
  type AnimationChoice,
  type AnimatedElement,
  type AnimationEffect,
  type AnimationParts,
  type AnimationTimeline,
  type AnimationTrigger,
  type ElementAnimation,
  type ScrollPlay,
  type StaggerOrder,
  type StepStart,
} from '../../../shared/properties/animations/animationsContract';
import type { MessageKey } from '../../../shared/properties/i18n/messages/en';
import { useTranslate } from '../../lib/i18n/useTranslate';
import Dropdown from '../../ui/Dropdown';
import { EmptyState } from '../../ui/EmptyState';
import { PlayIcon, TrashIcon } from '../../ui/Icons';
import type { AnimationSubject } from './animationPage';
import { useElementAnimations } from './useElementAnimations';
import { useScrollContainers } from './useScrollContainers';
import './animations.css';

const TRIGGER_KEYS: Readonly<Record<AnimationTrigger, MessageKey>> = {
  load: 'animations.trigger.load',
  view: 'animations.trigger.view',
  hover: 'animations.trigger.hover',
  click: 'animations.trigger.click',
  loop: 'animations.trigger.loop',
};

const EFFECT_KEYS: Readonly<Record<AnimationEffect, MessageKey>> = {
  'fade-in': 'animations.effect.fadeIn',
  'slide-up': 'animations.effect.slideUp',
  'slide-down': 'animations.effect.slideDown',
  'slide-left': 'animations.effect.slideLeft',
  'slide-right': 'animations.effect.slideRight',
  'zoom-in': 'animations.effect.zoomIn',
  'zoom-out': 'animations.effect.zoomOut',
  'pop-in': 'animations.effect.popIn',
  'bounce-in': 'animations.effect.bounceIn',
  'rotate-in': 'animations.effect.rotateIn',
  'flip-in': 'animations.effect.flipIn',
  'blur-in': 'animations.effect.blurIn',
  'mask-up': 'animations.effect.maskUp',
  'scatter-in': 'animations.effect.scatterIn',
  grow: 'animations.effect.grow',
  shrink: 'animations.effect.shrink',
  lift: 'animations.effect.lift',
  nudge: 'animations.effect.nudge',
  tilt: 'animations.effect.tilt',
  spin: 'animations.effect.spin',
  shake: 'animations.effect.shake',
  fade: 'animations.effect.fade',
  float: 'animations.effect.float',
  pulse: 'animations.effect.pulse',
  blink: 'animations.effect.blink',
  wiggle: 'animations.effect.wiggle',
  turn: 'animations.effect.turn',
};

const PARTS_KEYS: Readonly<Record<AnimationParts | 'whole', MessageKey>> = {
  whole: 'animations.parts.whole',
  children: 'animations.parts.children',
  lines: 'animations.parts.lines',
  words: 'animations.parts.words',
  chars: 'animations.parts.chars',
};

const START_KEYS: Readonly<Record<StepStart, MessageKey>> = {
  after: 'animations.start.after',
  overlap: 'animations.start.overlap',
  with: 'animations.start.with',
};

const ORDER_KEYS: Readonly<Record<StaggerOrder, MessageKey>> = {
  first: 'animations.order.first',
  last: 'animations.order.last',
  center: 'animations.order.center',
  random: 'animations.order.random',
};

const SCROLL_KEYS: Readonly<Record<ScrollPlay, MessageKey>> = {
  once: 'animations.scroll.once',
  every: 'animations.scroll.every',
  follow: 'animations.scroll.follow',
};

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
  const { animations, ids, timelines, reload } = useElementAnimations(props);
  const containers = useScrollContainers(props);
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
  const call = (animation: ElementAnimation, next: string) =>
    animation.id === undefined ? props.onName(animation, next) : props.onRename(animation.script, animation.id, next);
  return (
    <div className="panel-section grow">
      <div className="props-title">{props.title}</div>
      <div className="panel-body animations-body">
        {animations.length > 0 && (
          <AnimationRows
            animations={animations}
            busy={busy}
            onRemove={(animation) => void change(() => props.onRemove(animation))}
            onCall={(animation, next) => change(() => call(animation, next))}
          />
        )}
        <AnimationForm
          busy={busy}
          animations={animations}
          parts={subject.parts}
          containers={containers}
          timelines={timelines}
          newTimeline={timelineName(subject.file, new Set([...ids, ...timelines.map(({ id }) => id)]))}
          onRefused={props.onRefused}
          suggestId={(effect, parts) => animationId({ target: subject.target ?? subject.newTarget, effect, parts }, ids)}
          onAdd={(choice) => change(() => props.onAdd(subject.nodeId, choice))}
        />
      </div>
    </div>
  );
}

interface AnimationRowsProps {
  readonly animations: readonly ElementAnimation[];
  readonly busy: boolean;
  readonly onRemove: (animation: ElementAnimation) => void;
  readonly onCall: (animation: ElementAnimation, id: string) => Promise<unknown>;
}

function AnimationRows({ animations, busy, onRemove, onCall }: AnimationRowsProps) {
  const translate = useTranslate();
  return (
    <div className="props-field">
      <div className="props-label-row">{translate('animations.title')}</div>
      <div>
        {animations.map((animation) => {
          const { id, own, script } = animation;
          return (
            <div key={`${script}:${animation.index}:${id ?? ''}`} className="animation-row">
              <AnimationIdField id={id ?? ''} onRename={(next) => onCall(animation, next)} />
              <span className="animation-when">{describe(animation, translate).join(' · ')}</span>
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
      placeholder={id === '' ? translate('animations.needsId') : undefined}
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
  readonly animations: readonly ElementAnimation[];
  readonly parts: readonly AnimationParts[];
  readonly containers: readonly { readonly nodeId: string; readonly label: string }[];
  readonly timelines: readonly AnimationTimeline[];
  /** What a new timeline is called unless the person types a name. */
  readonly newTimeline: string;
  readonly onRefused: (message: string) => void;
  readonly suggestId: (effect: AnimationEffect, parts: AnimationParts | undefined) => string;
  readonly onAdd: (choice: AnimationChoice) => Promise<'done' | 'refused' | undefined>;
}

const PAGE = 'page';
const WHOLE = 'whole' as const;
const ALONE = 'alone';
const NEW = 'new';

const timelineKey = ({ script, id }: AnimationTimeline): string => `${script}\n${id}`;

function AnimationForm({ busy, animations, parts: possible, containers, timelines, newTimeline, onRefused, suggestId, onAdd }: AnimationFormProps) {
  const translate = useTranslate();
  const [chosenTimeline, setTimeline] = useState(ALONE);
  const [typedTimeline, setTypedTimeline] = useState<string>();
  const [order, setOrder] = useState<StaggerOrder>('first');
  const [scroll, setScroll] = useState<ScrollPlay>('once');
  const [start, setStart] = useState<StepStart>('after');
  const [chosenTrigger, setTrigger] = useState<AnimationTrigger>('load');
  const [chosenEffect, setEffect] = useState<AnimationEffect>('slide-up');
  const [chosenParts, setChosenParts] = useState<AnimationParts | typeof WHOLE>(WHOLE);
  const [chosenContainer, setContainer] = useState(PAGE);
  // Undefined until the person types: the suggested id then follows the effect.
  const [typedId, setTypedId] = useState<string>();
  const timeline = timelines.find((candidate) => timelineKey(candidate) === chosenTimeline);
  const alone = timeline === undefined && chosenTimeline !== NEW;
  // Every step of a timeline plays when the timeline does.
  const triggers = alone ? ANIMATION_TRIGGERS : TIMELINE_TRIGGERS;
  const trigger = timeline?.trigger ?? triggers.find((candidate) => candidate === chosenTrigger) ?? 'load';
  const offered = (alone ? partsFor(trigger) : stepPartsFor(trigger)).filter((candidate) => possible.includes(candidate));
  const parts = offered.find((candidate) => candidate === chosenParts);
  // An effect that plays when one of the element's animations does belongs in that one, so its id is not asked again.
  // Two loops keep their own pace, so one never joins the other.
  const joinable = alone && trigger !== 'loop' ? animations.filter((animation) => animation.id !== undefined && animation.timeline === undefined) : [];
  const joined = joinable.find((animation) => animation.trigger === trigger && animation.parts === parts)?.id;
  // The mask of a rising text is cut where the text is split, so it cannot be added to a split that is there.
  const effects = effectsFor(trigger, parts).filter((candidate) => joined === undefined || candidate !== 'mask-up');
  const effect = effects.find((candidate) => candidate === chosenEffect) ?? effects[0] ?? chosenEffect;
  const asksId = animations.every((animation) => animation.id === undefined);
  const picksOrder = parts !== undefined && joined === undefined;
  const picksScroll = trigger === 'view' && timeline === undefined && joined === undefined;
  const container = picksScroll ? containers.find((candidate) => candidate.nodeId === chosenContainer) : undefined;
  const suggested = suggestId(effect, parts);
  const add = async (): Promise<void> => {
    // An effect that joins the animation uses the split that is there.
    const split = joined === undefined ? textSplitBy(animations, parts) : undefined;
    if (split !== undefined) {
      onRefused(translate('animations.problem.split', { name: split.id ?? split.script }));
      return;
    }
    const typed = asksId ? typedId?.trim() : undefined;
    const id = joined ?? (typed === '' ? undefined : typed);
    const name = typedTimeline?.trim();
    const created = { kind: 'new', id: name === undefined || name === '' ? newTimeline : name } as const;
    const joins = timeline === undefined ? created : ({ kind: 'existing', id: timeline.id, script: timeline.script, start } as const);
    const options = { order: picksOrder ? order : undefined, scroll: picksScroll ? scroll : undefined };
    if ((await onAdd({ ...options, trigger, effect, parts, containerId: container?.nodeId, id, timeline: alone ? undefined : joins })) === 'done') {
      setTypedId(undefined);
      setTypedTimeline(undefined);
      setTimeline(ALONE);
    }
  };
  return (
    <>
      <div className="props-field">
        <div className="props-label-row" data-tooltip={translate('animations.timelineTip')}>
          {translate('animations.timeline')}
        </div>
        <Dropdown
          ariaLabel={translate('animations.timeline')}
          value={alone ? ALONE : chosenTimeline}
          options={[
            { value: ALONE, label: translate('animations.timelineNone') },
            ...timelines.map((candidate) => ({ value: timelineKey(candidate), label: candidate.id })),
            { value: NEW, label: translate('animations.timelineNew') },
          ]}
          onChange={setTimeline}
        />
      </div>
      {chosenTimeline === NEW && (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.timelineName')}</div>
          <input
            type="text"
            aria-label={translate('animations.timelineName')}
            spellCheck={false}
            placeholder={newTimeline}
            value={typedTimeline ?? newTimeline}
            onChange={(event) => setTypedTimeline(event.target.value)}
          />
        </div>
      )}
      {timeline === undefined ? (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.when')}</div>
          <Dropdown
            ariaLabel={translate('animations.when')}
            value={trigger}
            options={triggers.map((value) => ({ value, label: translate(TRIGGER_KEYS[value]) }))}
            onChange={setTrigger}
          />
        </div>
      ) : (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.start')}</div>
          <Dropdown
            ariaLabel={translate('animations.start')}
            value={start}
            options={STEP_STARTS.map((value) => ({ value, label: translate(START_KEYS[value]) }))}
            onChange={setStart}
          />
        </div>
      )}
      {picksScroll && (
        <div className="props-field">
          <div className="props-label-row" data-tooltip={translate('animations.containerTip')}>
            {translate('animations.container')}
          </div>
          <Dropdown
            ariaLabel={translate('animations.container')}
            value={container?.nodeId ?? PAGE}
            options={[{ value: PAGE, label: translate('animations.containerPage') }, ...containers.map(({ nodeId, label }) => ({ value: nodeId, label }))]}
            onChange={setContainer}
          />
        </div>
      )}
      {picksScroll && (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.scroll')}</div>
          <Dropdown
            ariaLabel={translate('animations.scroll')}
            value={scroll}
            options={SCROLL_PLAYS.map((value) => ({ value, label: translate(SCROLL_KEYS[value]) }))}
            onChange={setScroll}
          />
        </div>
      )}
      {offered.length > 0 && (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.parts')}</div>
          <Dropdown
            ariaLabel={translate('animations.parts')}
            value={parts ?? WHOLE}
            options={[WHOLE, ...offered].map((value) => ({ value, label: translate(PARTS_KEYS[value]) }))}
            onChange={setChosenParts}
          />
        </div>
      )}
      {picksOrder && (
        <div className="props-field">
          <div className="props-label-row">{translate('animations.order')}</div>
          <Dropdown
            ariaLabel={translate('animations.order')}
            value={order}
            options={STAGGER_ORDERS.map((value) => ({ value, label: translate(ORDER_KEYS[value]) }))}
            onChange={setOrder}
          />
        </div>
      )}
      <div className="props-field">
        <div className="props-label-row">{translate('animations.what')}</div>
        <Dropdown
          ariaLabel={translate('animations.what')}
          value={effect}
          options={effects.map((value) => ({ value, label: translate(EFFECT_KEYS[value]) }))}
          onChange={setEffect}
        />
      </div>
      {asksId && (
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
      )}
      <div className="props-field">
        <button type="button" className="primary animations-add" disabled={busy} onClick={() => void add()}>
          {joined === undefined ? translate('animations.add') : translate('animations.addTo', { name: joined })}
        </button>
      </div>
    </>
  );
}
