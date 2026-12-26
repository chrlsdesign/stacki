// Whether anything this project publishes to, production or a destination of its own such as staging, is Cloudflare.
// The Assets panel asks, because Cloudflare refuses a whole deployment over one file past its size limit. The answer
// comes from what is saved, or, where nothing says how the site is hosted, from the project's Wrangler config (the link
// Publish itself finds). A failed read answers no: a missing hint is better than a wrong one, and the publish settings
// already report a settings file that cannot be read.
import { useEffect, useState } from 'react';
import { parsePublishSource, type Hosting, type PublishConfig } from '../../../shared/properties/publishConfig';
import { destinationProvider, parseDestinationsSource, type Destination } from '../../../shared/properties/publishDestinations';
import { onMetadataWrite, readMetadata } from '../../ipc/projectMetadataBridge';
import { cachedPublishingDiscovery } from './publishDiscoveryCache';

interface Answer {
  readonly projectPath: string;
  readonly cloudflare: boolean;
}

export function usePublishesToCloudflare(projectPath: string): boolean {
  const [answer, setAnswer] = useState<Answer | undefined>(undefined);
  useEffect(() => {
    let active = true;
    // Two saves close together start two reads; only the newest may answer.
    let newest = 0;
    const read = (): void => {
      newest += 1;
      const mine = newest;
      const report = (next: Answer): void => {
        if (active && mine === newest) {
          setAnswer(next);
        }
      };
      readPublishesToCloudflare(projectPath).then(
        (cloudflare) => report({ projectPath, cloudflare }),
        () => report({ projectPath, cloudflare: false }),
      );
    };
    read();
    const stop = onMetadataWrite(read);
    return () => {
      active = false;
      stop();
    };
  }, [projectPath]);
  // An answer about the project that was open before says nothing about this one.
  return answer?.projectPath === projectPath && answer.cloudflare;
}

export async function readPublishesToCloudflare(projectPath: string): Promise<boolean> {
  const [publish, saved] = await Promise.all([readMetadata(projectPath, 'publish'), readMetadata(projectPath, 'publishDestinations')]);
  const config = parsePublishSource(publish.source);
  if (savedCloudflare(config, parseDestinationsSource(saved.source).destinations)) {
    return true;
  }
  if (config.hosting.provider !== 'none' || config.customHosting !== undefined) {
    return false; // The settings name another host, so a leftover Wrangler config is not where the site goes.
  }
  const discovery = await cachedPublishingDiscovery(projectPath, { provider: 'linked', account: '' }, 'reuse');
  return discovery.kind === 'ready' && discovery.projects.some((project) => isCloudflare(project.hosting.provider));
}

/** What the saved settings alone say. */
export function savedCloudflare(config: Pick<PublishConfig, 'hosting' | 'customHosting'>, destinations: readonly Destination[]): boolean {
  if (isCloudflare(config.hosting.provider) || customCloudflare(config.customHosting)) {
    return true;
  }
  return destinations.some((destination) => isCloudflare(destinationProvider(destination.target)) || customCloudflare(destination));
}

function isCloudflare(provider: Hosting['provider'] | 'custom'): boolean {
  return provider === 'cloudflare' || provider === 'cloudflare-workers';
}

// A site Cloudflare builds from GitHub, or a deploy script or link, is only known by the name and address given for it.
function customCloudflare(host: { readonly hostName?: string; readonly siteUrl?: string } | undefined): boolean {
  if (host === undefined) {
    return false;
  }
  if (/cloudflare/i.test(host.hostName ?? '')) {
    return true;
  }
  return host.siteUrl !== undefined && /\.(?:pages|workers)\.dev$/.test(new URL(host.siteUrl).hostname);
}
