/**
 * The session door: a line posted into a named session of the RUNNING app, stamped with who sent it, and read
 * back from that session.
 *
 * A Unix socket in the app's own data directory, mode 0600, so only the user who runs the app can speak to it:
 * no port, no network. One JSON line in, one JSON line out:
 *
 *   {"verb":"sessions"}
 *   {"verb":"send","session":"<name|id|workspace>","from":"<sender>","text":"<line>"}
 *   {"verb":"read","session":"<name|id|workspace>","chars":900}
 *
 * A session is named by the name set in the app, its session or runtime id, its workspace's name (that
 * workspace's active session), or `active` (the one on screen). The door writes the `[from <sender>]` stamp itself, so a line always says who sent it.
 */
import { createServer, type Server } from 'node:net'
import { chmodSync, existsSync, unlinkSync } from 'node:fs'
import type { SessionRuntimeInfo, Workspace } from '../shared/ipc-contracts'

export interface SessionDoorHost {
  getWorkspaces(): Workspace[]
  getSessionRuntimes(): SessionRuntimeInfo[]
  sendCommandToSessionRuntime(runtimeId: string, command: Record<string, unknown>): Promise<unknown>
}

interface RpcReply {
  success?: boolean
  error?: string
  data?: Record<string, unknown>
}

interface Seat {
  runtime: SessionRuntimeInfo
  workspace: string
  name: string
  busy: boolean
}

const MAX_REQUEST_BYTES = 64 * 1024
const DEFAULT_CHARS = 900

async function rpc(host: SessionDoorHost, runtimeId: string, command: Record<string, unknown>): Promise<RpcReply> {
  const reply = (await host.sendCommandToSessionRuntime(runtimeId, command)) as RpcReply | null
  if (!reply || reply.success === false) throw new Error(reply?.error || `the session refused ${String(command.type)}`)
  return reply
}

async function seats(host: SessionDoorHost): Promise<Seat[]> {
  const workspaces = new Map(host.getWorkspaces().map((w) => [w.id, w.name]))
  const live = host.getSessionRuntimes().filter((r) => r.status === 'running')
  return Promise.all(
    live.map(async (runtime) => {
      // The session's name lives in the agent, not in the runtime record: ask it.
      const state = await rpc(host, runtime.runtimeId, { type: 'get_state' }).catch(() => null)
      return {
        runtime,
        workspace: workspaces.get(runtime.workspaceId) ?? '',
        name: typeof state?.data?.sessionName === 'string' ? state.data.sessionName : '',
        busy: state?.data?.isStreaming === true,
      }
    })
  )
}

async function findSeat(host: SessionDoorHost, wanted: string): Promise<Seat> {
  const all = await seats(host)
  // `active` (or nothing) is the session on screen.
  let found =
    !wanted || wanted === 'active'
      ? all.filter((s) => s.runtime.active)
      : all.filter((s) => [s.name, s.runtime.sessionId, s.runtime.runtimeId].includes(wanted))
  if (found.length === 0) {
    const inWorkspace = all.filter((s) => s.workspace === wanted)
    const active = inWorkspace.filter((s) => s.runtime.active)
    found = active.length === 1 ? active : inWorkspace
  }
  if (found.length === 1) return found[0]
  const known = all.map((s) => s.name || s.runtime.sessionId || s.runtime.runtimeId).join(', ') || 'none'
  throw new Error(
    found.length === 0
      ? `no running session is named "${wanted}" (running: ${known})`
      : `"${wanted}" names ${found.length} sessions; use a session id (running: ${known})`
  )
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter((c): c is { type: string; text: string } => c?.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n')
}

async function messages(host: SessionDoorHost, seat: Seat): Promise<{ role: string; text: string }[]> {
  const reply = await rpc(host, seat.runtime.runtimeId, { type: 'get_messages' })
  const list = Array.isArray(reply.data?.messages) ? (reply.data.messages as { role?: string; content?: unknown }[]) : []
  return list.map((m) => ({ role: m.role ?? '', text: textOf(m.content).trim() }))
}

/** One line, stamped. The sender may not break out of its own stamp. */
export function stamp(from: string, text: string): string {
  const who = from.replace(/[[\]\r\n]+/g, ' ').trim()
  const line = text.replace(/[\r\n]+/g, ' ').trim()
  if (!who) throw new Error('send needs a sender ("from")')
  if (!line) throw new Error('send needs a line ("text")')
  return `[from ${who}] ${line}`
}

export async function handleDoorRequest(
  host: SessionDoorHost,
  request: Record<string, unknown>,
  readBackMs = 4000
): Promise<Record<string, unknown>> {
  const str = (key: string): string => (typeof request[key] === 'string' ? (request[key] as string) : '')

  if (request.verb === 'sessions') {
    return {
      ok: true,
      sessions: (await seats(host)).map((s) => ({
        name: s.name,
        sessionId: s.runtime.sessionId,
        workspace: s.workspace,
        active: s.runtime.active,
        busy: s.busy,
        pid: s.runtime.pid,
      })),
    }
  }

  if (request.verb === 'send') {
    const line = stamp(str('from'), str('text'))
    const seat = await findSeat(host, str('session'))
    // `followUp` queues behind a turn already running; without it a busy session refuses the line.
    await rpc(host, seat.runtime.runtimeId, { type: 'prompt', message: line, streamingBehavior: 'followUp' })
    // Read it back from the session itself. A queued line is not in the history yet, and is said as queued.
    const until = Date.now() + readBackMs
    let readBack: boolean
    do {
      readBack = (await messages(host, seat)).some((m) => m.role === 'user' && m.text.includes(line))
      if (readBack || seat.busy) break
      await new Promise((resolve) => setTimeout(resolve, 200))
    } while (Date.now() < until)
    return {
      ok: true,
      session: seat.name || seat.runtime.sessionId,
      line,
      state: readBack ? 'read back' : seat.busy ? 'queued' : 'accepted, not yet in the history',
    }
  }

  if (request.verb === 'read') {
    const seat = await findSeat(host, str('session'))
    const limit = typeof request.chars === 'number' && request.chars > 0 ? request.chars : DEFAULT_CHARS
    const history = await messages(host, seat)
    const last = (role: string): string => [...history].reverse().find((m) => m.role === role && m.text)?.text ?? ''
    return {
      ok: true,
      session: seat.name || seat.runtime.sessionId,
      asked: last('user').slice(-limit),
      answer: last('assistant').slice(-limit),
      busy: seat.busy,
    }
  }

  throw new Error('unknown verb: use sessions, send or read')
}

/** Listen on the socket. Returns the server; the caller closes it on quit. */
export function startSessionDoor(host: SessionDoorHost, socketPath: string, log: (line: string) => void): Server {
  // A socket file left by a killed app refuses the next listen; this app holds the single-instance lock.
  if (existsSync(socketPath)) unlinkSync(socketPath)
  const server = createServer((connection) => {
    let buffer = ''
    connection.setEncoding('utf8')
    connection.on('error', () => connection.destroy())
    connection.on('data', (chunk) => {
      buffer += chunk
      if (buffer.length > MAX_REQUEST_BYTES) return void connection.destroy()
      const end = buffer.indexOf('\n')
      if (end < 0) return
      const raw = buffer.slice(0, end)
      buffer = ''
      connection.pause()
      void Promise.resolve()
        .then(() => handleDoorRequest(host, JSON.parse(raw) as Record<string, unknown>))
        .catch((err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : String(err) }))
        .then((reply) => connection.end(`${JSON.stringify(reply)}\n`))
    })
  })
  server.on('error', (err) => log(`session door: ${err.message}`))
  const previous = process.umask(0o177) // the socket is created owner-only, never briefly open to others
  server.listen(socketPath, () => chmodSync(socketPath, 0o600))
  process.umask(previous)
  return server
}
