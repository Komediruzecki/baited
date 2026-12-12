import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { cardArtFile, illustratedWords } from '../extension/presentation.js';

const { EXTENSION_FILES } = (await import(new URL('../scripts/build-extension.mjs', import.meta.url).href)) as {
  EXTENSION_FILES: readonly string[];
};

const assets = new URL('../extension/assets/', import.meta.url);
const proofs = new URL('../public/cards/proofs/', import.meta.url);
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const receipt = JSON.parse(readFileSync(new URL('card-art.json', assets), 'utf8')) as {
  cards: { word: string; source: string; sourceSha256: string; file: string; sha256: string; bytes: number; width: number; height: number }[];
};

/** Width and height from a lossless WebP (RIFF, VP8L chunk, 14-bit sizes after the 0x2f signature). */
function losslessSize(bytes: Buffer) {
  assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
  assert.equal(bytes.toString('latin1', 8, 12), 'WEBP');
  assert.equal(bytes.toString('latin1', 12, 16), 'VP8L', 'card art is lossless WebP');
  assert.equal(bytes[20], 0x2f);
  const bits = bytes.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
}

test('every illustrated word ships one receipted 512 px lossless WebP, derived from its current original', () => {
  assert.deepEqual(receipt.cards.map(({ word }) => word), [...illustratedWords]);
  for (const card of receipt.cards) {
    assert.equal(card.file, cardArtFile(card.word));
    assert.equal(card.source, `public/cards/proofs/${card.word}.png`);
    assert.equal(sha(readFileSync(new URL(`${card.word}.png`, proofs))), card.sourceSha256, `${card.word}: original changed; run sync-card-art.mjs`);
    const bytes = readFileSync(new URL(card.file, assets));
    assert.equal(sha(bytes), card.sha256, `${card.word}: Extension image edited outside sync-card-art.mjs`);
    assert.equal(bytes.length, card.bytes);
    assert.deepEqual(losslessSize(bytes), { width: 512, height: 512 });
    assert.deepEqual([card.width, card.height], [512, 512]);
  }
});

test('the Extension bundle lists the WebP card images and no full-size PNG copies remain', () => {
  for (const word of illustratedWords) assert.ok(EXTENSION_FILES.includes(`assets/${cardArtFile(word)}`), word);
  assert.deepEqual(readdirSync(assets).filter((name) => /^card-.*\.png$/.test(name)), []);
  assert.equal(EXTENSION_FILES.some((file) => /^assets\/card-.*\.png$/.test(file)), false);
});
