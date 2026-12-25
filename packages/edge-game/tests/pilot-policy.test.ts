import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { admissionMode, cardImages, pilotLimits, pilotLogins } from '../src/pilot-policy.js';

const logins = (count: number) => Array.from({ length: count }, (_, i) => `reserved_${i}`).join(',');

test('settings default to the invited pilot with no extra limits', () => {
  assert.equal(admissionMode({}), 'allowlist');
  assert.equal(admissionMode({ EDGE_ADMISSION: '' }), 'allowlist');
  assert.equal(cardImages({}), 'all');
  assert.equal(pilotLimits({}).channels, 3);
  assert.equal(pilotLimits({}).liveChannels, 3);
  assert.equal(pilotLimits({ EDGE_MAX_CHANNELS: '7' }).liveChannels, 7);
  assert.equal(pilotLimits({}).monthlyHours, 0);
  assert.equal(pilotLimits({ EDGE_MONTHLY_STREAM_HOURS: '0' }).monthlyHours, 0);
  assert.equal(pilotLimits({ EDGE_MONTHLY_STREAM_HOURS: '290' }).monthlyHours, 290);
  assert.equal(pilotLimits({}).channelHours, 0);
  assert.equal(pilotLimits({ EDGE_CHANNEL_MONTHLY_HOURS: '40' }).channelHours, 40);
});

test('invalid admission settings fail closed', () => {
  assert.throws(() => admissionMode({ EDGE_ADMISSION: 'public' }), /Invalid pilot admission/);
  assert.throws(() => cardImages({ EDGE_CARD_IMAGES: 'none' }), /Invalid pilot card images/);
  for (const value of ['0', '51', '2.5', '-1', 'all']) assert.throws(() => pilotLimits({ EDGE_MAX_LIVE_CHANNELS: value }), /Invalid pilot limit/, value);
  for (const value of ['1.5', '-1', '100001', 'none']) assert.throws(() => pilotLimits({ EDGE_MONTHLY_STREAM_HOURS: value }), /Invalid pilot limit/, value);
  for (const value of ['1.5', '-1', '745', 'none']) assert.throws(() => pilotLimits({ EDGE_CHANNEL_MONTHLY_HOURS: value }), /Invalid pilot limit/, value);
  assert.equal(pilotLimits({ EDGE_MAX_VIEWER_SOCKETS: '500' }).viewerSockets, 500);
  assert.throws(() => pilotLimits({ EDGE_MAX_VIEWER_SOCKETS: '501' }), /Invalid pilot limit/);
});

test('open mode keeps the channel list as reserved places within the live limit', () => {
  const open = { EDGE_ADMISSION: 'open', EDGE_MAX_LIVE_CHANNELS: '25' };
  assert.equal(pilotLogins({ ...open, EDGE_CHANNEL_LOGIN_ALLOWLIST: logins(12) }).length, 12);
  assert.throws(() => pilotLogins({ ...open, EDGE_CHANNEL_LOGIN_ALLOWLIST: logins(26) }), /Invalid channel allowlist/);
  // The invited pilot still refuses a list longer than its channel limit.
  assert.throws(() => pilotLogins({ EDGE_CHANNEL_LOGIN_ALLOWLIST: logins(4) }), /Invalid channel allowlist/);
});

const shipped = async () => JSON.parse((await readFile(new URL('../wrangler.pilot.jsonc', import.meta.url), 'utf8')).replace(/^\s*\/\/.*$/gm, '')).vars;

test('the shipped pilot takes any channel, inside the limits the owner agreed', async () => {
  const vars = await shipped();
  assert.equal(admissionMode(vars), 'open');
  // The monthly cost rests on these. An unset one means no limit, so none may go missing while anyone can sign in.
  const { liveChannels, monthlyHours, channelHours, viewerSockets } = pilotLimits(vars);
  assert.deepEqual({ liveChannels, monthlyHours, channelHours, viewerSockets, cardImages: cardImages(vars) },
    { liveChannels: 25, monthlyHours: 290, channelHours: 40, viewerSockets: 500, cardImages: 'listed' });
});

test('the shipped pilot settings are accepted, closed and open', async () => {
  const vars = await shipped();
  // One refused value would close the pilot on its next deploy.
  for (const EDGE_ADMISSION of ['allowlist', 'open']) assert.doesNotThrow(() => {
    const env = { ...vars, EDGE_ADMISSION }; admissionMode(env); cardImages(env); pilotLimits(env); pilotLogins(env);
  }, EDGE_ADMISSION);
  const { channelHours, monthlyHours } = pilotLimits(vars);
  assert.ok(channelHours > 0 && channelHours * 5 <= monthlyHours, 'a few channels cannot use up the month for everyone');
});
