import assert from 'node:assert/strict';
import test from 'node:test';
import { installStaleBuildReload, isChunkLoadError, setUnsavedWork, STALE_BUILD_KEY } from '../client/stale-build';

function harness(storage: Map<string, string> | null = new Map()) {
  let clock = 1_000_000, reloads = 0;
  const target = Object.assign(new EventTarget(), { location: { reload: () => { reloads++; } } });
  const store = storage && { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); } };
  installStaleBuildReload(target, store, () => clock);
  const fail = () => { const event = new Event('vite:preloadError', { cancelable: true }); target.dispatchEvent(event); return event.defaultPrevented; };
  return { fail, reloads: () => reloads, advance: (ms: number) => { clock += ms; }, storage };
}

test('a missing chunk after a deploy reloads Studio once, then lets a repeat failure surface', () => {
  setUnsavedWork(false);
  const page = harness();
  assert.equal(page.fail(), true, 'the import error is swallowed because the page reloads');
  assert.equal(page.reloads(), 1);
  assert.ok(page.storage!.get(STALE_BUILD_KEY));
  page.advance(30_000);
  assert.equal(page.fail(), false, 'a second failure within a minute is a real error');
  assert.equal(page.reloads(), 1);
  page.advance(31_000);
  assert.equal(page.fail(), true);
  assert.equal(page.reloads(), 2);
});

test('unsaved card work or blocked storage keeps the page and the error', () => {
  setUnsavedWork(true);
  const dirty = harness();
  assert.equal(dirty.fail(), false);
  assert.equal(dirty.reloads(), 0);
  setUnsavedWork(false);
  const blocked = harness(null);
  assert.equal(blocked.fail(), false);
  assert.equal(blocked.reloads(), 0);
});

test('chunk load errors are told apart from ordinary render errors', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://pilot-baited.maff.app/assets/CardLibrary-abc123.js',
    'error loading dynamically imported module: https://pilot-baited.maff.app/assets/PixelArtEditor-abc123.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/CardLibrary-abc123.css',
  ]) assert.equal(isChunkLoadError(new Error(message)), true, message);
  for (const message of ["Cannot read properties of undefined (reading 'word')", 'Network request failed'])
    assert.equal(isChunkLoadError(new Error(message)), false, message);
});
