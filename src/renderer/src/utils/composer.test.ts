import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstLine, heldSendStep, type EngineView } from './composer'

const held = { runtimeId: 'rt-1', workspaceId: 'ws-1' }
const ready: EngineView = {
  piStatus: 'running',
  runtimeId: 'rt-1',
  workspaceId: 'ws-1',
  sessionLoading: false,
  hasSessionState: true,
}

test('a held send waits while the engine starts and history loads', () => {
  assert.equal(heldSendStep(held, { ...ready, piStatus: 'starting' }), 'wait')
  assert.equal(heldSendStep(held, { ...ready, sessionLoading: true }), 'wait')
  assert.equal(heldSendStep(held, { ...ready, hasSessionState: false }), 'wait')
  assert.equal(heldSendStep(held, ready), 'send')
})

test('a held send never fires after a failure or into another session', () => {
  assert.equal(heldSendStep(held, { ...ready, piStatus: 'error' }), 'drop')
  assert.equal(heldSendStep(held, { ...ready, runtimeId: 'rt-2' }), 'drop')
  assert.equal(heldSendStep(held, { ...ready, workspaceId: 'ws-2' }), 'drop')
})

test('firstLine picks the first line with text', () => {
  assert.equal(firstLine('\n  boom: no model \n at x'), 'boom: no model')
  assert.equal(firstLine(null), '')
})
