import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer, type ViteDevServer } from 'vite';
import { fileURLToPath } from 'node:url';
import type { CardArtwork as Artwork } from '../client/CardArtwork';

// The app's own TSX and CSS pipeline, without a listening socket.
let server: ViteDevServer, CardArtwork: typeof Artwork;
before(async () => {
  server = await createServer({ configFile: false, root: fileURLToPath(new URL('../', import.meta.url)),
    server: { middlewareMode: true, watch: null }, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    ssr: { optimizeDeps: { noDiscovery: true, include: [] } } });
  ({ CardArtwork } = await server.ssrLoadModule('/client/CardArtwork.tsx') as { CardArtwork: typeof Artwork });
});
after(async () => { await server?.close(); });

const render = (patch = {}) => renderToStaticMarkup(React.createElement(CardArtwork, { csrf: 'fixture', disabled: false, off: false, onChange() {}, onBusyChange() {}, ...patch }));
const artId = '6f1c1c1e-0000-4000-8000-000000000001';

test('a channel without image rights sees why instead of upload and drawing tools', () => {
  const off = render({ off: true });
  assert.match(off, /Your own images are off for this channel/);
  assert.match(off, /href="mailto:hello@irchiinnuss.com/);
  assert.doesNotMatch(off, /Upload image|Draw pixel art|type="file"|Up to 5 MB/);
  const on = render();
  assert.match(on, /Upload image/); assert.match(on, /Draw pixel art/); assert.doesNotMatch(on, /are off for this channel/);
});

test('an image already on a card can still be removed after image rights end', () => {
  assert.match(render({ off: true, artId }), /Remove from card/);
});
