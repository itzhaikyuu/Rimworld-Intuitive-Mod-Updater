/**
 * Addresses used by the shared modpack registry.
 *
 * The rules live in `src/utils/registryLinks.ts` so the renderer can build a
 * submission link without a preload call; this module keeps the main process's
 * existing import path.
 */

export * from '../src/utils/registryLinks';
