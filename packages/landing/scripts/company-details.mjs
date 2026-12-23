import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// The legal pages have to say who runs Baited: registered name, address, register and VAT number. This
// repository is public, so the deploy passes them from its Actions secrets and nothing here holds them.
// A build without them (local, pull request) links to the company's own page instead.
export const COMPANY_KEYS = ['NAME', 'STREET', 'CITY', 'COUNTRY', 'MBO', 'REGISTER', 'VAT'].map((key) => `PUBLIC_COMPANY_${key}`)
const COMPANY_PAGE = 'https://irchiinnuss.com/privacy/#:~:text=Data%20controller'
const PLACE = '      <!-- company-details -->\n'
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

const missingKeys = (env) => COMPANY_KEYS.filter((key) => !env[key]?.trim())
const complaint = (missing) => `The company details are incomplete. Missing: ${missing.join(', ')}`

function detailsSection(env) {
  const missing = missingKeys(env)
  if (missing.length === COMPANY_KEYS.length) return null
  if (missing.length) throw new Error(complaint(missing))
  const [name, street, city, country, mbo, register, vat] = COMPANY_KEYS.map((key) => env[key].trim().replace(/[&<>"]/g, (character) => ENTITIES[character]))
  const rows = [
    ['Operator', name],
    ['Address', `${street}<br />${city}<br />${country}`],
    ['Trade register no. (MBO)', mbo],
    ['Register', register],
    ['VAT', vat],
    ['Email', '<a href="mailto:hello@irchiinnuss.com">hello@irchiinnuss.com</a>'],
  ]
  return `
      <h2 id="company">Company details</h2>
      <dl class="legal-company">
${rows.map(([term, value]) => `        <div><dt>${term}</dt><dd>${value}</dd></div>`).join('\n')}
      </dl>
`
}

export async function installCompanyDetails(site, env = process.env) {
  const section = detailsSection(env)
  for (const page of ['privacy/index.html', 'terms/index.html']) {
    const file = resolve(site, page)
    const html = await readFile(file, 'utf8')
    if (!html.includes(PLACE) || !html.includes(COMPANY_PAGE)) throw new Error(`${page} has no place for the company details`)
    // Replaced through functions, so a "$" in a value stays a "$".
    const filled = html.replace(PLACE, () => section ?? '')
    await writeFile(file, section ? filled.replace(COMPANY_PAGE, '#company') : filled)
  }
}

// Run on its own before a deploy: a build may go without the details, a published site may not.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const missing = missingKeys(process.env)
  if (missing.length) {
    console.error(`${complaint(missing)}. See docs/landing-deployment.md.`)
    process.exitCode = 1
  }
}
