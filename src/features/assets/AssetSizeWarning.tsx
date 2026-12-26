// The warning sign on a video that Cloudflare would refuse. One file past the limit fails the whole deployment, and the
// error does not reach the person in words that name the file, so the panel says it before they publish.
import { useFormat, useTranslate } from '../../lib/i18n/useTranslate';
import { WarningTriangleIcon } from '../../ui/Icons';
import { assetKind } from './AssetItemParts';
import type { AssetFile } from './assetPaths';

/**
 * The largest file Cloudflare serves from a site: 25 MiB, for Workers static assets on every plan and for Pages
 * (developers.cloudflare.com/workers/platform/limits, developers.cloudflare.com/pages/platform/limits, December 2026).
 */
export const CLOUDFLARE_FILE_BYTES_MAX = 25 * 1024 * 1024;

export function tooBigForCloudflare(file: Pick<AssetFile, 'name' | 'size'>): boolean {
  return assetKind(file.name) === 'video' && file.size > CLOUDFLARE_FILE_BYTES_MAX;
}

export function AssetSizeWarning({ file }: { readonly file: AssetFile }) {
  const translate = useTranslate();
  const format = useFormat();
  const text = translate('assets.tile.tooBigForCloudflare', { size: format.formatBytes(file.size) });
  return (
    <span className="asset-size-warning" role="img" aria-label={text} data-tooltip={text}>
      <WarningTriangleIcon size={12} />
    </span>
  );
}
