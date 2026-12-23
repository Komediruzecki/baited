import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('the hosted Studio names Irchiinnuss in its privacy sheet', async () => {
  const source = await readFile(new URL('../client/main.tsx', import.meta.url), 'utf8');
  const start = source.indexOf('function Privacy()');
  const intro = source.slice(start, source.indexOf('<h2>Your microphone</h2>', start)).replace(/\s+/g, ' ');
  assert.match(intro, /isEdgeRuntime\(\)/);
  assert.match(intro, /Irchiinnuss, a sole proprietorship \(obrt\) registered in Croatia/);
  assert.match(intro, /<a href="https:\/\/irchiinnuss\.com\/privacy\/[^"]*"[^>]*>company details<\/a>/);
});
