import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSkillDocument } from './skill-document'

test('quoted and block-scalar descriptions are read as their text', () => {
  assert.equal(parseSkillDocument('---\nname: a\ndescription: "quoted"\n---\nBody').description, 'quoted')
  assert.equal(parseSkillDocument('---\nname: a\ndescription: >-\n  folded\n  text\n---\n').description, 'folded text')
})

test('frontmatter that is not valid YAML is still read line by line', () => {
  const doc = parseSkillDocument('---\nname: a\ndescription: Keywords: one, two\n---\n\nBody\n')
  assert.deepEqual(doc, { name: 'a', description: 'Keywords: one, two', body: 'Body\n' })
})

test('a file without frontmatter is all body', () => {
  assert.deepEqual(parseSkillDocument('# Title\n'), { name: null, description: null, body: '# Title\n' })
})
