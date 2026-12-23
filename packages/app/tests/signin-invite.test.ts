import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer, type ViteDevServer } from 'vite';
import type { SessionInfo } from '../shared/types.js';

let server: ViteDevServer, Landing: ComponentType<{ session: SessionInfo; reload: () => void }>;
before(async () => {
  server = await createServer({ configFile: false, root: fileURLToPath(new URL('../', import.meta.url)),
    server: { middlewareMode: true, watch: null }, appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    ssr: { optimizeDeps: { noDiscovery: true, include: [] } } });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('https://pilot.test/') });
  Landing = (await server.ssrLoadModule('/client/Landing.tsx')).default as typeof Landing;
});
after(async () => { await server?.close(); });

test('the sign-in page says that Baited is invite-only while the server says so', () => {
  const page = (inviteOnly?: boolean) => renderToStaticMarkup(createElement(Landing, { reload() {},
    session: { authenticated: false, twitchReady: true, demoAvailable: false, speechReady: true, inviteOnly } }));
  assert.match(page(true), /Open to invited Twitch channels for now\./);
  assert.match(page(), /Connect Twitch/); assert.doesNotMatch(page(), /invit|pilot/i);
});
