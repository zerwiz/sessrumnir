## sessrumnir · unversioned · 2026-12-15 — the composer always takes keys, and a skill renders as a document

### Why

- Typing did nothing in the chat box at times.
- A skill opened in the Skills view showed almost no formatting.

Measured in the real window on the previous release:

- The box was `disabled` while the engine started (5 to 14 s on the test machine), and its
  placeholder said the agent was not running.
- After **New session** the chat panel replaced the box and keyboard focus stayed on the page
  body, so keys went nowhere. The box was uncontrolled, so a replaced box also lost its text.
- The Skills view rendered the whole file without the `markdown-body` class. The frontmatter
  became a rule and one huge heading, headings had body size, and lists had no markers. No
  error was thrown.

No engine stuck in `starting` or `error` was reproduced.

### What changed

- The box is never disabled. Its draft and attachments live in the store, and it takes focus
  when it appears or the session changes.
- A message sent before the engine is ready is held and sent when the session is ready. A
  stopped engine is started by that send.
- A failed start shows one line: the command that helps and the engine's reason. Main names the
  command (`PiStatus.mendCommand`). The draft stays.
- A skill shows its name and description as a header, then its body in chat typography.
  Frontmatter is parsed as YAML, with a line-by-line fallback for invalid YAML, so the list no
  longer shows `>-` or quotes as a description.
- Markdown lists show their markers again, in chat as well as in skills.

### Proof
- `src/renderer/src/utils/composer.test.ts`, `src/shared/skill-document.test.ts` and
  `src/renderer/src/components/skill-document-view.test.ts` (renders a SKILL.md and asserts headings,
  list and code block).
- In the real window (built app, DevTools, throwaway profile, a virtual display): text typed while
  the engine was starting stayed in the box, Enter showed "Your message is sent when Brokk is
  ready", and it was sent at about 10 s with a deliberately slow engine. A send to a stopped engine
  started it and was answered. A broken engine showed the one-line reason and command.
- The Skills view showed the header, both headings, a two-item list with markers and a code block,
  with no raw frontmatter.
