// The button at the end of a color's value, beside the eye, that opens the Color shades dialog for that color.
import type { VariableCell } from '../../ipc/variablesBridge';
import { useTranslate } from '../../lib/i18n/useTranslate';
import { centralIcon } from '../../ui/central/CentralIcon';
import { droplet } from '../../ui/central/centralGeometry';
import './colorShades.css';

export const ShadesIcon = centralIcon(droplet);

/** Whether the cell holds a color whose text says what it is; one that leads outside the file has nothing to shade yet. */
export function isShadeable(cell: VariableCell): boolean {
  return cell.color !== undefined && cell.color !== '';
}

export function ShadesButton({ cell, onShades }: { readonly cell: VariableCell; readonly onShades: (cell: VariableCell) => void }) {
  const translate = useTranslate();
  const label = translate('variables.shades.title');
  return (
    <button
      type="button"
      className="vars-shades"
      data-tooltip={label}
      aria-label={label}
      onClick={(event) => {
        // The row underneath renames or drags; this button only opens the dialog.
        event.stopPropagation();
        onShades(cell);
      }}
    >
      <ShadesIcon size={12} />
    </button>
  );
}
