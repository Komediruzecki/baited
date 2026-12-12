/**
 * A deploy replaces Studio's hashed chunk files. A tab opened before it then asks for
 * files that are gone, and Vite reports that as `vite:preloadError`. Reload once to fetch
 * the new build, unless the streamer has unsaved work: then the error reaches the part
 * that failed, PartBoundary explains it, and the rest of Studio keeps their work.
 */
export const STALE_BUILD_KEY = 'baited:stale-build-reload';
export const STUDIO_UPDATED = 'Studio was updated while this tab was open. Save your work, then reload the page.';
const RETRY_GAP_MS = 60_000;

let unsavedWork = false;
export function setUnsavedWork(value: boolean) {
  unsavedWork = value;
}

type SessionStore = Pick<Storage, 'getItem' | 'setItem'>;

export function sessionStore(): SessionStore | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function installStaleBuildReload(
  target: EventTarget & { location: { reload(): void } },
  storage: SessionStore | null,
  now: () => number = Date.now,
) {
  target.addEventListener('vite:preloadError', (event) => {
    if (unsavedWork || !storage) return;
    try {
      const last = Number(storage.getItem(STALE_BUILD_KEY) ?? 0);
      // A second failure within a minute of a reload is not a stale build: let it surface.
      if (now() - last < RETRY_GAP_MS) return;
      storage.setItem(STALE_BUILD_KEY, String(now()));
    } catch {
      return;
    }
    event.preventDefault();
    target.location.reload();
  });
}

/** Chrome, Firefox and Safari wording for a module or stylesheet chunk that failed to load. */
export function isChunkLoadError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|Expected the result of a dynamic import/i
    .test(message);
}
