import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Any channel can sign in before Twitch lists the Extension. Without this a new streamer starts a round that nobody in chat can see.
test('the hosted Studio says that seeing the card takes test access', async () => {
  const source = (await readFile(new URL('../client/main.tsx', import.meta.url), 'utf8')).replace(/\s+/g, ' ');
  const after = (heading: string) => { const at = source.indexOf(heading); assert.ok(at > 0, heading); return source.slice(at, at + 1200); };
  assert.match(after("'Your Twitch channel' : 'Viewer link'"), /Accounts with test access see the secret word in the Baited Extension\./);
  assert.match(after('<h2>Bring chat into the game</h2>'), /still in testing on Twitch.*<a href="https:\/\/baited\.maff\.app\/setup\/#access"[^>]*>test access<\/a>/);
});
