import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';

// Exercise the production gateway with local, deterministic binding failures.
// No Twitch or Cloudflare account is contacted and no Durable Object is created remotely.
const source = `
import gateway from './src/index.ts';
export default { async fetch(request) {
  const url = new URL(request.url);
  const env = {
    EDGE_PILOT_ENABLED: 'true', EDGE_ALLOWED_HOSTS: url.host,
    EDGE_CHANNEL_LOGIN_ALLOWLIST: 'fixture_channel',
    PILOT_INGRESS_LIMITER: { limit: async () => ({ success: true }) },
    PILOT_OAUTH_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: { fetch: async (asset) => {
      if (request.headers.get('x-fixture-outage') === '1') throw new Error('private asset details');
      if (new URL(asset.url).pathname.endsWith('.js')) return new Response('// fixture', { headers: { 'content-type': 'text/javascript' } });
      return new URL(asset.url).pathname === '/index.html'
        ? new Response('<h1>Studio fixture</h1>', { headers: { 'content-type': 'text/html' } })
        : new Response('Raw asset miss', { status: 404 });
    } },
    CONTROL: { idFromName: () => 'fixture', get: () => ({ fetch: async () =>
      new Response(JSON.stringify({ error: 'private provider details' }), { status: 503,
        headers: { 'content-type': 'application/json', 'set-cookie': 'pending=; Max-Age=0; HttpOnly' } })
    }) },
  };
  return gateway.fetch(request, env);
} };
`;

test('pilot gateway brands navigation errors, preserves API JSON, and safely recovers OAuth', { timeout: 20_000 }, async () => {
  const result = await build({ stdin: { contents: source, resolveDir: new URL('..', import.meta.url).pathname, sourcefile: 'error-gateway-fixture.ts', loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', external: ['cloudflare:workers'], logLevel: 'silent' });
  const runtime = new Miniflare(convertV4MiniflareOptions({ name: 'error-gateway-fixture', modules: true, script: result.outputFiles[0]!.text,
    host: '127.0.0.1', port: 0, compatibilityDate: '2026-09-07', cf: false, cacheAPI: false,
    telemetry: { enabled: false }, unsafeRegisterWorker: false, unsafeLocalExplorer: false, unsafeObservability: false,
    outboundService: async () => { throw new Error('Error-page checks must not make external network requests.'); },
  } as any));
  try {
    const origin = (await runtime.ready).origin;
    const get = (path: string, extra: Record<string, string> = {}, method = 'GET') => runtime.dispatchFetch(origin + path, {
      method, headers: { accept: 'text/html', 'cf-connecting-ip': '127.0.0.1', ...extra },
    });
    const studio = await get('/studio');
    assert.equal(studio.status, 200);
    assert.equal(await studio.text(), '<h1>Studio fixture</h1>');
    assert.equal(studio.headers.get('cache-control'), 'private, no-store, no-transform');
    const speechLab = await get('/speech-lab');
    assert.equal(speechLab.status, 200);
    for (const path of ['/assets/whisper-worker-Fixture123.js', '/moonshine-worker.js', '/assets/studio.js']) {
      const script = await get(path);
      assert.equal(script.status, 200);
      const csp = script.headers.get('content-security-policy')!;
      const directives = new Map(csp.split(';').map((item) => { const [key, ...values] = item.trim().split(/\s+/); return [key, values]; }));
      assert.deepEqual(directives.get('connect-src'), path.includes('whisper-worker-') ? ["'self'"] : ["'self'", 'https://download.moonshine.ai']);
      assert.equal(directives.get('script-src')?.includes("'unsafe-eval'"), path === '/moonshine-worker.js');
      await script.arrayBuffer();
    }
    for (const path of ['/mistyped', '/studio/mistyped']) {
      const missing = await get(path);
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('cache-control'), 'no-store, no-transform', 'Cloudflare adds its analytics script to a page without no-transform');
      assert.match(await missing.text(), /That link was a decoy/);
    }
    const unavailable = await get('/studio', { 'x-fixture-outage': '1' });
    assert.equal(unavailable.status, 503);
    const html = await unavailable.text();
    assert.match(html, /A little out of fuel/);
    assert.doesNotMatch(html, /private asset details/);
    const head = await get('/studio', { 'x-fixture-outage': '1' }, 'HEAD');
    assert.equal(head.status, 503);
    assert.equal(await head.text(), '');
    const callback = await get('/auth/twitch/callback?code=private-code');
    assert.equal(callback.status, 503);
    assert.match(callback.headers.get('set-cookie')!, /Max-Age=0/);
    const auth = await callback.text();
    assert.match(auth, /A little out of fuel/);
    assert.doesNotMatch(auth, /start a fresh connection/);
    assert.doesNotMatch(auth, /private-code|private provider details/);
    const api = await get('/api/session');
    assert.equal(api.status, 503);
    assert.deepEqual(await api.json(), { error: 'private provider details' });
    const missingApi = await get('/api/missing');
    assert.equal(missingApi.status, 404);
    assert.deepEqual(await missingApi.json(), { error: 'Not found.' });
  } finally { await runtime.dispose(); }
});

// The pilot's own asset settings, as wrangler reads them, with a stand-in for the built files.
const addressSource = `
import gateway from './src/index.ts';
const open = { limit: async () => ({ success: true }) };
export default { async fetch(request, env) {
  const response = await gateway.fetch(request, { ...env, EDGE_PILOT_ENABLED: 'true', EDGE_ALLOWED_HOSTS: new URL(request.url).host,
    EDGE_CHANNEL_LOGIN_ALLOWLIST: 'fixture_channel', PILOT_INGRESS_LIMITER: open, PILOT_OAUTH_LIMITER: open });
  const headers = new Headers(response.headers); headers.set('x-fixture-gateway', '1');
  return new Response(response.body, { status: response.status, headers });
} };
`;

test('an address that does not exist gets the page of the gateway, and files still skip the gateway', { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'baited-assets-'));
  const { workerOptions } = unstable_getMiniflareWorkerOptions(fileURLToPath(new URL('../wrangler.pilot.jsonc', import.meta.url)));
  const result = await build({ stdin: { contents: addressSource, resolveDir: new URL('..', import.meta.url).pathname, sourcefile: 'unknown-address-fixture.ts', loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', external: ['cloudflare:workers'], logLevel: 'silent' });
  await writeFile(join(directory, 'index.html'), '<h1>Studio fixture</h1>');
  await writeFile(join(directory, 'error-page.css'), 'body { margin: 0 }');
  await writeFile(join(directory, '404.html'), '<h1>A plain file, without a content policy</h1>');
  const runtime = new Miniflare(convertV4MiniflareOptions({ name: 'unknown-address-fixture', modules: true, script: result.outputFiles[0]!.text,
    host: '127.0.0.1', port: 0, compatibilityDate: '2026-09-07', cf: false, cacheAPI: false, assets: { ...workerOptions.assets, directory },
    telemetry: { enabled: false }, unsafeRegisterWorker: false, unsafeLocalExplorer: false, unsafeObservability: false,
    outboundService: async () => { throw new Error('Error-page checks must not make external network requests.'); },
  } as any));
  try {
    const origin = (await runtime.ready).origin;
    const get = (path: string, accept: string) => runtime.dispatchFetch(origin + path, { headers: { accept, 'cf-connecting-ip': '127.0.0.1' } });
    for (const path of ['/nothing-here', '/nothing/here.html']) {
      const page = await get(path, 'text/html');
      assert.equal(page.status, 404, path);
      assert.match(await page.text(), /That link was a decoy/, path);
      assert.match(page.headers.get('content-security-policy') ?? '', /^default-src 'none'/, path);
      assert.equal(page.headers.get('cache-control'), 'no-store, no-transform', path);
    }
    // Studio reloads once when a deploy has removed a script it needs. That takes a 404, not a page.
    const script = await get('/assets/index-gone.js', '*/*');
    assert.equal(script.status, 404);
    assert.doesNotMatch(script.headers.get('content-type') ?? '', /html/);
    await script.arrayBuffer();
    const file = await get('/error-page.css', '*/*');
    assert.deepEqual([file.status, file.headers.get('x-fixture-gateway')], [200, null]);
    await file.arrayBuffer();
  } finally { await runtime.dispose(); await rm(directory, { recursive: true, force: true }); }
});
