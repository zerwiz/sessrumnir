import type { PiProcessStatus, PromptImage } from '../../../shared/ipc-contracts'

// A staged attachment: either inlined as text or sent to Pi as an image block.
export type Attachment =
  | { kind: 'text'; name: string; path: string; content: string }
  | { kind: 'image'; name: string; path: string; image: PromptImage }

/** A send waiting for the engine, bound to the session it was typed into. */
export interface HeldSend {
  runtimeId: string | null
  workspaceId: string | null
}

export interface EngineView {
  piStatus: PiProcessStatus
  runtimeId: string | null
  workspaceId: string | null
  sessionLoading: boolean
  hasSessionState: boolean
}

/**
 * What to do with a held send. `drop` keeps the text in the box: the engine
 * failed, or the user moved to another session, so nothing may send by itself.
 */
export function heldSendStep(held: HeldSend, view: EngineView): 'send' | 'wait' | 'drop' {
  if (held.workspaceId !== view.workspaceId) return 'drop'
  if (held.runtimeId !== null && view.runtimeId !== null && held.runtimeId !== view.runtimeId) return 'drop'
  if (view.piStatus === 'error') return 'drop'
  // Loading history clears the chat, which would wipe a prompt sent too early.
  if (view.piStatus !== 'running' || view.sessionLoading || !view.hasSessionState) return 'wait'
  return 'send'
}

/** The first line that says something: engine stderr is often a long dump. */
export function firstLine(text: string | null): string {
  return text?.split('\n').map((line) => line.trim()).find(Boolean) ?? ''
}
