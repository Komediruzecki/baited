import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { COMPANY_KEYS, installCompanyDetails } from '../scripts/company-details.mjs'

// Every value here is invented. The real ones are in this repository's Actions secrets.
const company = {
  PUBLIC_COMPANY_NAME: 'Primjer, obrt za <žice> & "$& sitnice", vl. Ana Primjer',
  PUBLIC_COMPANY_STREET: 'Izmišljena 1',
  PUBLIC_COMPANY_CITY: '00000 Nigdjevo',
  PUBLIC_COMPANY_COUNTRY: 'Croatia',
  PUBLIC_COMPANY_MBO: '00000000',
  PUBLIC_COMPANY_REGISTER: 'Invented register',
  PUBLIC_COMPANY_VAT: 'HR00000000000',
}
const pages = ['privacy/index.html', 'terms/index.html']

async function build(t, env, edit = (html) => html) {
  const site = await mkdtemp(join(tmpdir(), 'baited-company-'))
  t.after(() => rm(site, { recursive: true, force: true }))
  for (const page of pages) {
    await mkdir(dirname(join(site, page)), { recursive: true })
    await writeFile(join(site, page), edit(await readFile(new URL(`../site/${page}`, import.meta.url), 'utf8')))
  }
  await installCompanyDetails(site, env)
  return Promise.all(pages.map((page) => readFile(join(site, page), 'utf8')))
}

test('a deploy prints the company details on both legal pages', async (t) => {
  for (const html of await build(t, company)) {
    const details = html.match(/<h2 id="company">Company details<\/h2>\s*<dl class="legal-company">([^]*?)<\/dl>\s*<\/main>/)?.[1]
    assert.ok(details, 'the last section of the page')
    assert.ok(details.includes('<dd>Primjer, obrt za &lt;žice&gt; &amp; &quot;$&amp; sitnice&quot;, vl. Ana Primjer</dd>'))
    assert.ok(details.includes('<dd>Izmišljena 1<br />00000 Nigdjevo<br />Croatia</dd>'))
    for (const value of ['00000000', 'Invented register', 'HR00000000000']) assert.ok(details.includes(`<dd>${value}</dd>`), value)
    assert.match(html, /<a href="#company"\s*>company details<\/a/)
    assert.doesNotMatch(html, /irchiinnuss\.com\/privacy/)
  }
})

test("a build without the details links to the company's own page", async (t) => {
  for (const env of [{}, { PUBLIC_COMPANY_NAME: ' ', PUBLIC_COMPANY_VAT: '' }]) {
    for (const html of await build(t, env)) {
      assert.doesNotMatch(html, /id="company"|href="#company"|company-details/)
      assert.match(html, /<a href="https:\/\/irchiinnuss\.com\/privacy\/[^"]*"\s*>company details<\/a/)
    }
  }
})

test('a build with only some of the details stops and names the missing ones, not their values', async (t) => {
  await assert.rejects(build(t, { ...company, PUBLIC_COMPANY_MBO: '  ', PUBLIC_COMPANY_VAT: undefined }), (error) => {
    assert.match(error.message, /Missing: PUBLIC_COMPANY_MBO, PUBLIC_COMPANY_VAT$/)
    for (const value of Object.values(company)) assert.ok(!error.message.includes(value))
    return true
  })
})

test('a legal page without a place for the details stops the build', async (t) => {
  for (const lost of [/ *<!-- company-details -->\n/, /https:\/\/irchiinnuss\.com\/privacy\/[^"]*/]) {
    await assert.rejects(build(t, company, (html) => html.replace(lost, '')), /privacy\/index\.html has no place for the company details/)
  }
})

test('the check before a deploy passes only with every detail, and prints no value', () => {
  const check = (env) => spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/company-details.mjs', import.meta.url))], { env, encoding: 'utf8' })
  const complete = check(company)
  assert.deepEqual([complete.status, complete.stdout, complete.stderr], [0, '', ''])
  assert.equal(check({}).status, 1)
  assert.match(check({}).stderr, new RegExp(COMPANY_KEYS.join(', ')))
  const partial = check({ ...company, PUBLIC_COMPANY_CITY: ' ' })
  assert.equal(partial.status, 1)
  assert.match(partial.stderr, /Missing: PUBLIC_COMPANY_CITY\b/)
  for (const value of Object.values(company)) assert.ok(!partial.stderr.includes(value))
})

test('every way to deploy runs that check first, and the workflow passes it the secrets', async () => {
  const { scripts } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  for (const name of ['deploy:dev', 'deploy:prod']) assert.match(scripts[name], /^node scripts\/company-details\.mjs && wrangler deploy /, name)
  const workflow = await readFile(new URL('../../../.github/workflows/deploy-landing.yml', import.meta.url), 'utf8')
  const check = workflow.indexOf('run: node packages/landing/scripts/company-details.mjs\n')
  assert.ok(check > workflow.indexOf('uses: actions/checkout@') && check < workflow.indexOf('uses: cloudflare/wrangler-action@'))
  assert.deepEqual([...COMPANY_KEYS].sort(), Object.keys(company).sort())
  for (const key of COMPANY_KEYS) assert.ok(workflow.includes(`${key}: \${{ secrets.${key} }}`), key)
})
