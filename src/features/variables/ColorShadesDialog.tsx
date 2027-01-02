// The Color shades dialog: a color, a name and a number of steps become that many variables in one go. The scale is
// drawn as it is typed, under the names it will be saved with, so nothing is written to find out what it looks like.
// The scale itself is colorShades.ts; the file is written by the sheet (useVariableShades in VariablesView.tsx).
import { useId, useMemo, useState, type ReactNode } from 'react';
import { LIMITS } from '../../../shared/core/limits';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { reportErrorToast } from '../../ui/errorNotices';
import Popup from '../../ui/Popup';
import SegmentedControl from '../../ui/SegmentedControl';
import ColorSwatch from '../style/components/ColorSwatch';
import {
  colorShades,
  parseShadeSteps,
  SHADE_NUMBERINGS,
  SHADE_STEPS_DEFAULT,
  SHADE_STEPS_MAX,
  SHADE_STEPS_MIN,
  type ColorShade,
  type ShadeNumbering,
} from './colorShades';
import './colorShades.css';

export interface ShadesStart {
  readonly color: string;
  /** The name before the numbers, as it is typed in the panel: `Color/brand`. */
  readonly name: string;
}
export interface ShadesRequest {
  readonly name: string;
  readonly shades: readonly ColorShade[];
}
interface ShadesDialogProps {
  readonly start: ShadesStart;
  readonly onClose: () => void;
  /** Writes the variables; true when they were written and the dialog may close. */
  readonly onCreate: (request: ShadesRequest) => Promise<boolean>;
}

const NUMBERING_LABELS: Readonly<Record<ShadeNumbering, string>> = { hundreds: '100, 200, 300', ones: '1, 2, 3' };

function useShadesDialog({ start, onCreate }: ShadesDialogProps) {
  const translate = useTranslate();
  const [color, setColor] = useState(start.color);
  const [name, setName] = useState(start.name);
  const [stepsText, setStepsText] = useState(String(SHADE_STEPS_DEFAULT));
  const [numbering, setNumbering] = useState<ShadeNumbering>('hundreds');
  const [busy, setBusy] = useState(false);
  const steps = parseShadeSteps(stepsText);
  const shades = useMemo(() => (steps === undefined ? undefined : colorShades(color, { steps, numbering })), [color, steps, numbering]);

  const create = async (close: () => void): Promise<void> => {
    if (busy) {
      return;
    }
    if (steps === undefined) {
      reportErrorToast(translate('variables.shades.badSteps', { min: SHADE_STEPS_MIN, max: SHADE_STEPS_MAX }));
      return;
    }
    if (shades === undefined) {
      reportErrorToast(translate('variables.shades.badColor', { value: color }));
      return;
    }
    setBusy(true);
    try {
      if (await onCreate({ name: name.trim(), shades })) {
        close();
      }
    } finally {
      setBusy(false);
    }
  };
  return { color, setColor, name, setName, stepsText, setStepsText, numbering, setNumbering, steps, shades, busy, create };
}

export default function ColorShadesDialog(props: ShadesDialogProps) {
  const translate = useTranslate();
  const state = useShadesDialog(props);
  const title = translate('variables.shades.title');
  return (
    <Popup className="modal shades-dialog" label={title} onClose={props.onClose}>
      {({ close }) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void state.create(close);
          }}
        >
          <div className="modal-header">{title}</div>
          <div className="modal-body shades-body">
            <ShadesFields state={state} />
            <ShadesPreview shades={state.shades} name={state.name.trim()} />
          </div>
          <div className="modal-footer">
            <button type="button" onClick={close}>
              {translate('ui.cancel')}
            </button>
            <button type="submit" className="primary" disabled={state.busy || state.name.trim() === ''}>
              {state.steps === undefined ? title : translate('variables.shades.add', { count: state.steps })}
            </button>
          </div>
        </form>
      )}
    </Popup>
  );
}

function ShadesFields({ state }: { readonly state: ReturnType<typeof useShadesDialog> }) {
  const translate = useTranslate();
  const ids = useId();
  return (
    <>
      <ShadesField id={`${ids}-color`} label={translate('variables.type.color')}>
        <span className="shades-color">
          <ColorSwatch value={state.color} onChange={state.setColor} ariaLabel={translate('variables.cell.chooseColor', { name: state.name })} />
          <input
            id={`${ids}-color`}
            autoFocus
            maxLength={LIMITS.attrCharsMax}
            value={state.color}
            spellCheck={false}
            onChange={(event) => state.setColor(event.target.value)}
          />
        </span>
      </ShadesField>
      <ShadesField id={`${ids}-name`} label={translate('variables.head.name')}>
        <input
          id={`${ids}-name`}
          maxLength={LIMITS.attrCharsMax}
          value={state.name}
          spellCheck={false}
          onChange={(event) => state.setName(event.target.value)}
        />
      </ShadesField>
      <ShadesField id={`${ids}-steps`} label={translate('variables.shades.steps')}>
        <input
          id={`${ids}-steps`}
          type="number"
          min={SHADE_STEPS_MIN}
          max={SHADE_STEPS_MAX}
          step={1}
          value={state.stepsText}
          onChange={(event) => state.setStepsText(event.target.value)}
        />
      </ShadesField>
      <ShadesField label={translate('variables.shades.numbers')}>
        <SegmentedControl
          ariaLabel={translate('variables.shades.numbers')}
          options={SHADE_NUMBERINGS.map((value) => ({ value, label: NUMBERING_LABELS[value] }))}
          value={state.numbering}
          onChange={state.setNumbering}
        />
      </ShadesField>
    </>
  );
}

function ShadesField({ id, label, children }: { readonly id?: string; readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="shades-field">
      {id === undefined ? <span className="shades-label">{label}</span> : <label htmlFor={id}>{label}</label>}
      {children}
    </div>
  );
}

function ShadesPreview({ shades, name }: { readonly shades: readonly ColorShade[] | undefined; readonly name: string }) {
  const translate = useTranslate();
  return (
    <div className="shades-preview">
      {shades?.map((shade) => (
        <div
          key={shade.number}
          className="shades-step"
          data-tooltip={`${name}-${shade.number}: ${shade.value}${shade.picked ? ` (${translate('variables.shades.picked')})` : ''}`}
        >
          <span className="shades-chip" data-picked={shade.picked ? '' : undefined} style={{ background: shade.value }} />
          <span className="shades-number">{shade.number}</span>
        </div>
      ))}
    </div>
  );
}
