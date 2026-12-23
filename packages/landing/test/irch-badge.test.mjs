import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8')
const pages = ['index.html', 'privacy/index.html', 'setup/index.html', 'terms/index.html']

test('every footer carries the Irchiinnuss Design badge once', async () => {
  const original = await read('design/irch-badge.svg')
  // As the studio's own snippet has it, but without style attributes: the content policy blocks those.
  const drawing = original.trim().replace('<svg ', '<svg aria-hidden="true" focusable="false" ')
    .replace(/<title>[^<]*<\/title>/, '').replace(/ style="[^"]*"/g, '')
  for (const page of pages) {
    const html = await read(`site/${page}`)
    const footer = html.slice(html.indexOf('<footer'), html.indexOf('</footer>'))
    const badges = footer.match(/<a class="irch-badge"[^]*?<\/a\s*>/g) ?? []
    assert.equal(badges.length, 1, page)
    assert.equal(html.match(/data-irch-badge/g).length, 1, page)
    assert.match(badges[0], /^<a class="irch-badge" href="https:\/\/design\.irchiinnuss\.com\/" aria-label="IRCHIINNUSS Design"\s*>/, page)
    assert.ok(badges[0].includes(drawing), `${page} has the studio's drawing`)
    const head = html.slice(0, html.indexOf('</head>'))
    assert.match(head, /<link rel="stylesheet" href="\/irch-badge\.css" \/>/, page)
    assert.match(head, /<script defer src="\/irch-badge\.js"><\/script>/, page)
  }
})

test("the badge's drawing and script are the design site's, unchanged", async () => {
  const sha256 = async (file) => createHash('sha256').update(await read(file)).digest('hex')
  assert.equal(await sha256('design/irch-badge.svg'), 'fa3c6edd31c937120c1f86b7470cdf95f51490c8726ac763cc79a9fdd7071697')
  assert.equal(await sha256('site/irch-badge.js'), '143e68b8837ceab2c6142b9eae6e195e297cc8ceaa66decdc84203f2341aeed3')
})
