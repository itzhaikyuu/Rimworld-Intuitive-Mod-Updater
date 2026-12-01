export interface PageBookmark {
  url: string;
  title: string;
}

export const BOOKMARKS_STORAGE_KEY = 'rimu.downloader.bookmarks';

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase();
}

export function isBookmarked(bookmarks: PageBookmark[], url: string): boolean {
  const key = normalizeUrl(url);
  if (!key) return false;
  return bookmarks.some((bookmark) => normalizeUrl(bookmark.url) === key);
}

/** Adds the page, or removes it when that exact URL is already bookmarked. */
export function toggleBookmark(
  bookmarks: PageBookmark[],
  entry: PageBookmark
): PageBookmark[] {
  const key = normalizeUrl(entry.url);
  if (!key) return bookmarks;
  if (bookmarks.some((bookmark) => normalizeUrl(bookmark.url) === key)) {
    return bookmarks.filter((bookmark) => normalizeUrl(bookmark.url) !== key);
  }
  return [
    ...bookmarks,
    { url: entry.url.trim(), title: entry.title.trim() || entry.url.trim() },
  ];
}

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadBookmarks(storage?: Storage): PageBookmark[] {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (value): value is PageBookmark =>
        Boolean(value) &&
        typeof (value as PageBookmark).url === 'string' &&
        typeof (value as PageBookmark).title === 'string' &&
        (value as PageBookmark).url.startsWith('http')
    );
  } catch {
    return [];
  }
}

export function saveBookmarks(
  bookmarks: PageBookmark[],
  storage?: Storage
): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
  } catch {
    // Storage full or disabled; bookmarks stay in memory for this session.
  }
}
