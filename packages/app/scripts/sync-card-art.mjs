// Copy recorded originals to the landing without changing their pixels, and derive the
// Extension's panel-sized WebP files from the same verified originals. The game must
// not depend on the landing.
//
// The Extension draws card art at 133 CSS px in the panel and up to 168 CSS px in the
// video overlay, so a 512 px lossless WebP covers a 3x phone screen. The 1254 px
// originals made one active round weigh over 1 MB on mobile (Twitch guideline 3.2).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { cardArtFile, proofWords, recordingArtWords } from '../extension/presentation.js';

const check = process.argv.includes('--check');
if (process.argv.slice(2).some((arg) => arg !== '--check'))
  throw new Error('Usage: node scripts/sync-card-art.mjs [--check]');
const source = new URL('../public/cards/proofs/', import.meta.url);
const extensionAssets = new URL('../extension/assets/', import.meta.url);
const receiptPath = new URL('card-art.json', extensionAssets);
const manifests = ['manifest', 'expansion-a', 'expansion-b', 'expansion-60-a', 'expansion-60-b', 'expansion-100'];
const assets = (await Promise.all(manifests.map(async (name) =>
  JSON.parse(await readFile(new URL(`${name}.json`, source), 'utf8'))
))).flatMap(({ assets }) => assets);
if (assets.length !== proofWords.length || new Set(assets.map(({ id }) => id)).size !== proofWords.length)
  throw new Error('Generation is incomplete or the catalogue has duplicate entries.');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function checkParent(path) {
  const parent = new URL('./', path);
  if ((await realpath(parent)) !== fileURLToPath(parent).replace(/\/$/, ''))
    throw new Error(`Artwork directories must not contain symlinks: ${fileURLToPath(parent)}`);
}
async function regularFile(path, label) {
  await checkParent(path);
  if (!(await lstat(path)).isFile()) throw new Error(`${label} must be a regular file: ${fileURLToPath(path)}`);
  return readFile(path);
}

const derivative = Object.freeze({
  size: 512,
  args: ['-filter', 'Lanczos', '-resize', '512x512', '-strip', '-define', 'webp:lossless=true', '-define', 'webp:method=6'],
});

// Originals: the 100 deck cards carry generation receipts. Recording art has none and is
// pinned by the source hash in card-art.json instead.
const originals = [];
for (const word of proofWords) {
  const record = assets.find(({ id }) => id === word);
  if (!record || record.file !== `${word}.png` || !/^[a-z]+$/.test(word))
    throw new Error(`Missing or invalid card record: ${word}`);
  const original = new URL(record.file, source);
  const sha = hash(await regularFile(original, 'Original'));
  if (sha !== record.sha256) throw new Error(`Original does not match its generation receipt: ${word}`);
  originals.push({ word, original, sha, receipted: true });
}
for (const word of recordingArtWords) {
  if (!/^[a-z]+$/.test(word)) throw new Error(`Invalid recording art word: ${word}`);
  const original = new URL(`${word}.png`, source);
  originals.push({ word, original, sha: hash(await regularFile(original, 'Original')), receipted: false });
}

// Landing: byte-identical copies of the deck originals, never overwritten.
const copies = [];
for (const { word, original, sha, receipted } of originals) {
  if (!receipted) continue;
  const target = new URL(`../../landing/site/cards/proofs/${word}.png`, import.meta.url);
  await checkParent(target);
  try {
    if (!(await lstat(target)).isFile())
      throw new Error(`Preserving non-file artwork destination: ${fileURLToPath(target)}`);
    if (hash(await readFile(target)) !== sha)
      throw new Error(`Preserving unexpected existing artwork: ${fileURLToPath(target)}`);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    copies.push({ original, target });
  }
}

// Extension: one WebP per illustrated word, recorded in card-art.json.
let receipt = { cards: [] };
try {
  receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const recorded = new Map(receipt.cards.map((card) => [card.word, card]));
const derive = [];
for (const { word, original, sha } of originals) {
  const file = cardArtFile(word);
  const target = new URL(file, extensionAssets);
  await checkParent(target);
  const entry = recorded.get(word);
  let current = null;
  try {
    current = hash(await regularFile(target, 'Extension artwork'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (entry && entry.file === file && entry.sourceSha256 === sha && current === entry.sha256) continue;
  if (entry && entry.sourceSha256 === sha && current && current !== entry.sha256)
    throw new Error(`Preserving an Extension image edited outside this script: ${fileURLToPath(target)}`);
  derive.push({ word, original, sha, file, target });
}
const stale = receipt.cards.filter(({ word }) => !originals.some((original) => original.word === word));
if (check) {
  const problems = [];
  if (copies.length) problems.push(`${copies.length} landing card copies are missing`);
  if (derive.length)
    problems.push(`${derive.length} Extension card images are missing or out of date (${derive.map(({ word }) => word).join(', ')})`);
  if (stale.length) problems.push(`card-art.json lists cards that are not illustrated: ${stale.map(({ word }) => word).join(', ')}`);
  if (problems.length) throw new Error(`${problems.join('. ')}. Run sync-card-art.mjs.`);
  console.log(`${originals.length} originals verified. Landing copies and Extension images are current.`);
  process.exit(0);
}

for (const { original, target } of copies) await copyFile(original, target, constants.COPYFILE_EXCL);
const tool = execFileSync('magick', ['-version'], { encoding: 'utf8' }).split('\n')[0]
  .replace(/^Version: /, '').split(' https://')[0];
for (const { word, original, sha, file, target } of derive) {
  const temporary = new URL(`${file}.tmp`, extensionAssets);
  await rm(temporary, { force: true });
  execFileSync('magick', [fileURLToPath(original), ...derivative.args, `webp:${fileURLToPath(temporary)}`], { stdio: 'inherit' });
  const bytes = await readFile(temporary);
  await rename(temporary, target);
  recorded.set(word, {
    word, source: `public/cards/proofs/${word}.png`, sourceSha256: sha,
    file, sha256: hash(bytes), bytes: bytes.length, width: derivative.size, height: derivative.size, tool,
  });
}
for (const { word } of stale) recorded.delete(word);
if (derive.length || stale.length) {
  await writeFile(receiptPath, `${JSON.stringify({
    about: 'Panel-sized Extension card images, derived from the approved originals by scripts/sync-card-art.mjs. Do not edit by hand.',
    derivation: `magick <original> ${derivative.args.join(' ')} webp:<file>`,
    cards: originals.map(({ word }) => recorded.get(word)),
  }, null, 2)}\n`);
}
console.log(`${originals.length} originals verified. ${copies.length} landing copies and ${derive.length} Extension images added.`);
