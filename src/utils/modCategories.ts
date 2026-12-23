/**
 * Automatic categories for installed mods.
 *
 * About.xml has no category field RimWorld reads, so the category is guessed
 * from the mod's own name and description. The guess is only used for a
 * filter, never to change anything, and a mod whose text says nothing useful
 * lands in "Other".
 */

export const MOD_CATEGORY_IDS = [
  'framework',
  'translations',
  'textures',
  'patches',
  'factions',
  'world',
  'ui',
  'gameplay',
  'other',
] as const;

export type ModCategoryId = (typeof MOD_CATEGORY_IDS)[number];

interface CategoryRule {
  id: ModCategoryId;
  pattern: RegExp;
}

/** First match wins, so narrow categories come before broad ones. */
const RULES: CategoryRule[] = [
  {
    id: 'framework',
    pattern:
      /\b(framework|library|harmony|prepatcher|core|api|dependency|dependencies|moddependencies)\b/i,
  },
  {
    id: 'translations',
    pattern:
      /\b(translation|translations|language|localization|localisation|汉化|русский|deutsch|español|français|日本語)\b/i,
  },
  {
    id: 'textures',
    pattern:
      /\b(texture|textures|retexture|retextures|graphics|art style|sprite|sprites|shader|visual)\b/i,
  },
  {
    id: 'patches',
    pattern: /\b(patch|patches|compat|compatibility|fix|fixes|bugfix)\b/i,
  },
  {
    id: 'factions',
    pattern:
      /\b(faction|factions|race|races|xenotype|xenotypes|gene|genes|gear|weapon|weapons|apparel|armor|armour|armoury|armory)\b/i,
  },
  {
    id: 'world',
    pattern:
      /\b(biome|biomes|terrain|animal|animals|farming|farm|plants|trees|weather|map|world|planet|event|events)\b/i,
  },
  {
    id: 'ui',
    pattern: /\b(ui|interface|hud|menu|menus|window|windows|toolbar|icons|font)\b/i,
  },
  {
    id: 'gameplay',
    pattern:
      /\b(gameplay|mechanic|mechanics|trait|traits|quest|quests|research|combat|storage|economy|expansion)\b/i,
  },
];

export interface CategorizableMod {
  name: string;
  description?: string;
  packageId?: string;
}

export function categorizeMod(mod: CategorizableMod): ModCategoryId {
  const text = `${mod.name ?? ''} ${mod.description ?? ''}`.trim();
  if (!text) return 'other';
  for (const rule of RULES) {
    if (rule.pattern.test(text)) return rule.id;
  }
  return 'other';
}

/** Lowercase packageId key for a saved/bookmarked mod tag. */
export const SAVED_TAG = 'saved';

export function isSavedMod(
  meta: { tags?: readonly string[] } | undefined
): boolean {
  return Boolean(
    meta?.tags?.some((tag) => tag.trim().toLowerCase() === SAVED_TAG)
  );
}
