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

test('the home page and the setup guide welcome every channel, and say who sees the card for now', async () => {
  for (const route of ['index.html', 'setup/index.html']) {
    const html = await page(route)
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ''
    const words = `${description} ${html.replace(/<(script|style|svg)\b[^]*?<\/\1>|<[^>]+>/g, ' ')}`.replace(/\s+/g, ' ')
    assert.doesNotMatch(words, /\binvit|\bpilot\b/i, route)
    assert.doesNotMatch(html, /mailto:[^"]*pilot/i, route)
    assert.match(words, /Any Twitch channel can sign in/, route)
    // Signing in isn't enough for chat to see the card until Twitch lists the Extension.
    assert.match(words, /isn’t in Twitch’s (?:Extension )?directory yet/, route)
    assert.match(words, /only test accounts see the card|every viewer who should see the card need testing access/, route)
  }
})

test('the setup guide says packs work in Studio', async () => {
  const cards = (await page('setup/index.html')).match(/<section class="guide-step" id="card-maker"[^]*?<\/section>/)?.[0]
  assert.ok(cards)
  assert.doesNotMatch(cards, /not enabled|local app/)
  assert.match(cards, /<strong>Cards<\/strong>/)
})

test('the privacy page and the terms name Irchiinnuss as the one who runs Baited', async () => {
  for (const route of ['privacy/index.html', 'terms/index.html']) {
    const html = (await page(route)).replace(/\s+/g, ' ')
    assert.doesNotMatch(html, /personal project|komediruzecki7/i, route)
    assert.match(html, /Irchiinnuss, a sole proprietorship \(obrt\) registered in Croatia/, route)
    // The registered name and address stay on the company's own page, not in this public repository.
    assert.match(html, /<a href="https:\/\/irchiinnuss\.com\/privacy\/[^"]*"\s*>company details<\/a/, route)
    assert.match(html, /<a href="mailto:hello@irchiinnuss\.com">/, route)
  }
  assert.match(await page('privacy/index.html'), /href="https:\/\/azop\.hr\/"/)
  assert.match(await page('terms/index.html'), /Croatian law applies/)
})
