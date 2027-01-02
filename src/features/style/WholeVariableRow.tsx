// The Variable row of a shadow's or a background layer's editor: the layer taken whole from one variable
// (`--shadow-card: 0 8px 24px rgb(0 0 0 / 0.12)`), rather than one of its parts. The chooser lists the variables the
// property takes whole, so a shadow's offers shadows and a gradient's offers gradients and images. Empty until one is
// picked; emptying it gives the layer its own parts back.
import LiveInput from './components/LiveInput';
import { wholeVariableOf } from './model/wholeVariable';
import { useTranslate } from '../../lib/i18n/useTranslate';

// Not an example `var()`: the field draws a variable in its placeholder as a picked one, and the chooser lists it.
const EMPTY = 'none'; // i18n-ignore: CSS keyword.

/** Props for the row; `value` is the layer's `var()`, or undefined while the layer is written out. */
export interface WholeVariableRowProps {
  readonly value: string | undefined;
  readonly prop: 'background-image' | 'box-shadow' | 'text-shadow';
  readonly busy: boolean;
  readonly onChange: (variable: string | undefined) => void;
}

export function WholeVariableRow({ value, prop, busy, onChange }: WholeVariableRowProps) {
  const translate = useTranslate();
  const label = translate('style.wholeVariable.label');
  // Anything but a lone var() is left alone: it is half typed, or a value for the fields below.
  const commit = (text: string): void => {
    const next = text.trim() === '' ? undefined : wholeVariableOf(text);
    if (next !== value && (next !== undefined || text.trim() === '')) {
      onChange(next);
    }
  };
  return (
    <div className="embed-editor_size-row">
      <span className="embed-editor_size-label embed-editor_bg-caption">{label}</span>
      <LiveInput value={value ?? ''} busy={busy} ariaLabel={label} placeholder={EMPTY} prop={prop} onLive={() => {}} onCommit={commit} />
    </div>
  );
}
