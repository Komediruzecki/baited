import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'

const site = new URL('../site/', import.meta.url)
const page = (route) => readFile(new URL(route, site), 'utf8')

test('no public page mentions the hackathon', async () => {
  const routes = (await readdir(site, { recursive: true })).filter((file) => file.endsWith('.html'))
  for (const route of ['index.html', 'privacy/index.html', 'setup/index.html', 'terms/index.html']) assert.ok(routes.includes(route), route)
  for (const route of routes) assert.doesNotMatch(await page(route), /hackathon|devpost|\bjudges?\b/i, route)
})

test('the privacy page and the terms describe the hosted game, not the first local test', async () => {
  for (const route of ['privacy/index.html', 'terms/index.html']) {
    assert.doesNotMatch(await page(route), /\b(?:this|the|current|initial|requested|available) (?:\w+ ){0,3}test\b|\blocal (?:game )?server\b|\bBAIT\b|Deepgram/i, route)
  }
  const privacy = await page('privacy/index.html')
  assert.doesNotMatch(privacy, /not\s+written to disk/, 'a running round is saved, clues included')
  assert.match(privacy, /Delete my data/)
})

test('the setup guide says packs work in Studio', async () => {
  const cards = (await page('setup/index.html')).match(/<section class="guide-step" id="card-maker"[^]*?<\/section>/)?.[0]
  assert.ok(cards)
  assert.doesNotMatch(cards, /not enabled|local app/)
  assert.match(cards, /<strong>Cards<\/strong>/)
})
