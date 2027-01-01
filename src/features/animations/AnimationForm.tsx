// The form that adds an animation: when it plays, what of the element moves and what it does.
import { useState } from 'react';
import {
  ANIMATION_TRIGGERS,
  effectsFor,
  isShaderEffect,
  usualScroll,
  partsFor,
  SCROLL_PLAYS,
  STAGGER_ORDERS,
  STEP_STARTS,
  stepPartsFor,
  textSplitBy,
  TIMELINE_TRIGGERS,
  type AnimationChoice,
  type AnimationEffect,
  type AnimationParts,
  type AnimationTimeline,
  type AnimationTrigger,
  type ElementAnimation,
  type ScrollPlay,
  type StaggerOrder,
  type StepStart,
} from '../../../shared/properties/animations/animationsContract';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { ChoiceField, useChoices } from './AnimationFields';
import { EFFECT_KEYS, ORDER_KEYS, PARTS_KEYS, SCROLL_KEYS, START_KEYS, TRIGGER_KEYS, WHOLE } from './animationLabels';
import type { GuideChoices } from './guide/guideEntries';

interface AnimationFormProps {
  readonly busy: boolean;
  readonly animations: readonly ElementAnimation[];
  readonly parts: readonly AnimationParts[];
  readonly images: boolean;
  readonly containers: readonly { readonly nodeId: string; readonly label: string }[];
  readonly timelines: readonly AnimationTimeline[];
  /** What a new timeline is called unless the person types a name. */
  readonly newTimeline: string;
  /** What it is filled in with, chosen in the guide. */
  readonly preset: GuideChoices | undefined;
  readonly onRefused: (message: string) => void;
  readonly suggestId: (effect: AnimationEffect, parts: AnimationParts | undefined) => string;
  readonly onAdd: (choice: AnimationChoice) => Promise<'done' | 'refused' | undefined>;
}

const PAGE = 'page';
const ALONE = 'alone';
const NEW = 'new';

const timelineKey = ({ script, id }: AnimationTimeline): string => `${script}\n${id}`;

export function AnimationForm({
  busy,
  animations,
  parts: possible,
  images,
  containers,
  timelines,
  newTimeline,
  preset,
  onRefused,
  suggestId,
  onAdd,
}: AnimationFormProps) {
  const translate = useTranslate();
  const choices = useChoices();
  const [chosenTimeline, setTimeline] = useState(preset?.timeline === 'new' ? NEW : ALONE);
  const [typedTimeline, setTypedTimeline] = useState<string>();
  const [order, setOrder] = useState<StaggerOrder>(preset?.order ?? 'first');
  // Undefined until the person picks: how a scroll usually moves the effect.
  const [chosenScroll, setScroll] = useState<ScrollPlay | undefined>(preset?.scroll);
  const [start, setStart] = useState<StepStart>('after');
  const [chosenTrigger, setTrigger] = useState<AnimationTrigger>(preset?.trigger ?? 'load');
  const [chosenEffect, setEffect] = useState<AnimationEffect>(preset?.effect ?? 'slide-up');
  const [chosenParts, setChosenParts] = useState<AnimationParts | typeof WHOLE>(preset?.parts ?? WHOLE);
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
  const effects = effectsFor(trigger, parts)
    .filter((candidate) => joined === undefined || candidate !== 'mask-up')
    .filter((candidate) => images || !isShaderEffect(candidate));
  const effect = effects.find((candidate) => candidate === chosenEffect) ?? effects[0] ?? chosenEffect;
  const scroll = chosenScroll ?? usualScroll(effect);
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
      <ChoiceField
        label="animations.timeline"
        tip="animations.timelineTip"
        value={alone ? ALONE : chosenTimeline}
        options={[
          { value: ALONE, label: translate('animations.timelineNone') },
          ...timelines.map((candidate) => ({ value: timelineKey(candidate), label: candidate.id })),
          { value: NEW, label: translate('animations.timelineNew') },
        ]}
        onChange={setTimeline}
      />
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
        <ChoiceField label="animations.when" value={trigger} options={choices(triggers, TRIGGER_KEYS)} onChange={setTrigger} />
      ) : (
        <ChoiceField label="animations.start" value={start} options={choices(STEP_STARTS, START_KEYS)} onChange={setStart} />
      )}
      {picksScroll && (
        <ChoiceField
          label="animations.container"
          tip="animations.containerTip"
          value={container?.nodeId ?? PAGE}
          options={[{ value: PAGE, label: translate('animations.containerPage') }, ...containers.map(({ nodeId, label }) => ({ value: nodeId, label }))]}
          onChange={setContainer}
        />
      )}
      {picksScroll && <ChoiceField label="animations.scroll" value={scroll} options={choices(SCROLL_PLAYS, SCROLL_KEYS)} onChange={setScroll} />}
      {offered.length > 0 && (
        <ChoiceField label="animations.parts" value={parts ?? WHOLE} options={choices([WHOLE, ...offered], PARTS_KEYS)} onChange={setChosenParts} />
      )}
      {picksOrder && <ChoiceField label="animations.order" value={order} options={choices(STAGGER_ORDERS, ORDER_KEYS)} onChange={setOrder} />}
      <ChoiceField label="animations.what" value={effect} options={choices(effects, EFFECT_KEYS)} onChange={setEffect} />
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
