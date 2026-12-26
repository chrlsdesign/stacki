// A selector drawn as Webflow draws one: a chip per class, without the dot. One that names
// cannot say (selectorPieces.ts) is drawn as its code.
import type { ReactNode } from 'react';
import { ChevronRightIcon } from '../../../ui/Icons';
import { useTranslate } from '../../../lib/i18n/useTranslate';
import { selectorPieces } from '../model/selectorPieces';

export function SelectorPieces({
  selector,
  code,
  className = '',
}: {
  readonly selector: string;
  readonly code?: string | undefined;
  readonly className?: string;
}): ReactNode {
  const translate = useTranslate();
  const pieces = selectorPieces(selector);
  if (pieces === undefined) {
    return (
      <span className={`embed-editor_pieces ${className}`} data-selector={selector}>
        <span className="embed-editor_piece is-code">{code ?? selector}</span>
      </span>
    );
  }
  const only = pieces.length === 1 ? pieces[0] : undefined;
  return (
    <span className={`embed-editor_pieces ${className}`} data-selector={selector}>
      {pieces.map((piece, index) =>
        piece.kind === 'inside' ? (
          <ChevronRightIcon key={index} size={10} />
        ) : (
          <span key={index} className={`embed-editor_piece is-${piece.kind}`}>
            {/* A rule for a tag alone styles every one of them, so it says so. */}
            {only?.kind === 'tag' ? translate('styleModel.embed.picker.allTag', { tag: piece.text }) : piece.text}
          </span>
        ),
      )}
    </span>
  );
}
