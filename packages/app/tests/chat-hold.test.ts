import assert from 'node:assert/strict';
import test from 'node:test';
import { edgeStudio, type EdgeBootstrap, type EdgeSnapshot } from '../client/edge-transport';
import { chatHoldText } from '../shared/chat-hold';

const bootstrap = (hold?: 'full' | 'month') => ({ channelId: '123', token: 'fixture', tokenExpiresAt: Date.now() + 60_000, ...(hold ? { hold } : {}) }) as EdgeBootstrap;
const snapshot = (status: string) => ({ type: 'snapshot', protocol: 1, revision: 1, generation: 1, room: { connection: { status, detail: 'Twitch chat' } } }) as unknown as EdgeSnapshot;

test('Studio says why chat is waiting only while it is not connected', () => {
  assert.equal(edgeStudio(snapshot('offline'), bootstrap('full')).chatHold, 'full');
  assert.equal(edgeStudio(snapshot('offline'), bootstrap('month')).chatHold, 'month');
  assert.equal(edgeStudio(snapshot('connected'), bootstrap('full')).chatHold, undefined);
  assert.equal(edgeStudio(snapshot('offline'), bootstrap()).chatHold, undefined);
  assert.match(chatHoldText.full, /live places are taken/); assert.match(chatHoldText.month, /play time is used up/);
});
