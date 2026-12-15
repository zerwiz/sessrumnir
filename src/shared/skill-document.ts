import { parse } from 'yaml'

/** A markdown skill file split into its frontmatter fields and its body. */
export interface SkillDocument {
  name: string | null
  description: string | null
  body: string
}

// Windows-authored files carry CRLF endings and sometimes a UTF-8 BOM.
const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/**
 * Split a SKILL.md into frontmatter and body. The frontmatter is never part of
 * the body: left in, markdown reads it as a rule followed by one huge heading.
 */
export function parseSkillDocument(content: string): SkillDocument {
  const match = content.match(FRONTMATTER)
  if (!match) return { name: null, description: null, body: content }

  const fields = readFields(match[1])
  return {
    name: fields.name,
    description: fields.description,
    body: content.slice(match[0].length).replace(/^\s*\n/, ''),
  }
}

function readFields(source: string): { name: string | null; description: string | null } {
  try {
    const data: unknown = parse(source)
    if (data && typeof data === 'object') {
      const record = data as Record<string, unknown>
      return { name: asText(record.name), description: asText(record.description) }
    }
  } catch {
    // Hand-written frontmatter is often not valid YAML (an unquoted colon in a
    // description). Both engines still load it, so read the lines as they are.
  }
  return {
    name: asText(source.match(/^name:\s*(.+)$/m)?.[1]),
    description: asText(source.match(/^description:\s*(.+)$/m)?.[1]),
  }
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}
