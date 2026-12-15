import { parseSkillDocument } from '../../../shared/skill-document'
import { MarkdownRenderer } from './markdown-renderer'

/** A skill as a document: its frontmatter as a small header, then its body in chat typography. */
export function SkillDocumentView({ content }: { content: string }): React.JSX.Element {
  const { name, description, body } = parseSkillDocument(content)

  return (
    <>
      {(name || description) && (
        <header className="mb-4 border-b border-border pb-3">
          {name && <div className="text-sm font-semibold text-primary">{name}</div>}
          {description && <p className="mt-1 text-xs leading-relaxed text-dim">{description}</p>}
        </header>
      )}
      <div className="markdown-body">
        <MarkdownRenderer content={body} />
      </div>
    </>
  )
}
