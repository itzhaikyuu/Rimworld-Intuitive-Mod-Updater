export type InstallKind = 'setup' | 'portable';

export interface ReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

/**
 * A portable build must be updated with the portable executable and an
 * installed build with the NSIS setup, otherwise the user silently switches
 * installation style (portable users would end up installed, or a setup user
 * could be handed the portable single-file build).
 */
export function pickReleaseAsset(
  assets: ReleaseAsset[],
  kind: InstallKind
): ReleaseAsset | null {
  const exes = assets.filter(
    (asset) =>
      asset.browser_download_url &&
      asset.name?.toLowerCase().endsWith('.exe')
  );

  if (kind === 'portable') {
    return (
      exes.find((asset) =>
        asset.name?.toLowerCase().includes('portable')
      ) ?? null
    );
  }

  const setup = exes.find((asset) =>
    asset.name?.toLowerCase().includes('setup')
  );
  if (setup) return setup;
  // Older releases may only publish a single non-portable executable.
  return (
    exes.find((asset) => !asset.name?.toLowerCase().includes('portable')) ??
    null
  );
}

/**
 * The Linux release asset is the AppImage. `.zsync` side files are skipped:
 * they describe an AppImage, they are not one.
 */
export function pickLinuxReleaseAsset(assets: ReleaseAsset[]): ReleaseAsset | null {
  const images = assets.filter(
    (asset) =>
      asset.browser_download_url &&
      /\.appimage$/i.test(asset.name ?? '')
  );
  return (
    images.find((asset) => /rimu/i.test(asset.name ?? '')) ?? images[0] ?? null
  );
}
