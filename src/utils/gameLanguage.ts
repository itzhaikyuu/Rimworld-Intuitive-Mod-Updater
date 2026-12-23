/**
 * Which RimWorld language folder matches the app's own language.
 *
 * The translation finder opens on the player's language, so a German UI shows
 * German mod coverage first. Kept free of filesystem imports so the renderer
 * can use it as well as the tests.
 */
export function gameLanguageForAppLanguage(appLanguage?: string): string {
  switch ((appLanguage ?? '').toLowerCase()) {
    case 'zh':
      return 'ChineseSimplified';
    case 'ru':
      return 'Russian';
    case 'es':
      return 'Spanish';
    case 'de':
      return 'German';
    case 'ja':
      return 'Japanese';
    default:
      return 'English';
  }
}
