import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import * as React from 'react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const SKILL_MD = `---
name: demo-skill
description: >-
  Does the demo: folded over
  two lines.
---

# Demo heading

## Second heading

- first item
- second item

\`\`\`bash
echo hello
\`\`\`
`

type View = typeof import('./skill-document-view')['SkillDocumentView']
let SkillDocumentView: View

before(async () => {
  ;(globalThis as unknown as { window: unknown }).window = { piDesktop: {} }
  // tsx reads the root tsconfig, which carries no jsx setting, so it emits the
  // classic runtime; the app's own build uses the automatic one.
  ;(globalThis as unknown as { React: unknown }).React = React
  ;({ SkillDocumentView } = await import('./skill-document-view'))
})

test('a SKILL.md renders headings, a list and a code block in chat typography', () => {
  const html = renderToStaticMarkup(createElement(SkillDocumentView, { content: SKILL_MD }))

  assert.match(html, /<div class="markdown-body">/)
  assert.match(html, /<h1>Demo heading<\/h1>/)
  assert.match(html, /<h2>Second heading<\/h2>/)
  assert.match(html, /<ul>\s*<li>first item<\/li>\s*<li>second item<\/li>\s*<\/ul>/)
  assert.match(html, /<pre[^>]*><code class="language-bash">/)
})

test('the frontmatter shows as a header, never as markdown', () => {
  const html = renderToStaticMarkup(createElement(SkillDocumentView, { content: SKILL_MD }))

  assert.match(html, /<header[^>]*>.*demo-skill.*Does the demo: folded over two lines\..*<\/header>/s)
  assert.doesNotMatch(html, /<hr\/?>|description:/)
})
