import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { BAR_CELLS, GUIDE, INDENT_CELLS, textWidth } from '../hooks/core'

const T0 = 1_700_000_000_000
const SECOND = 1000
const HOME = 'C:/Users/me'
const SESSIONS = `${HOME}/.claude/sessions`
const BOARD = `${HOME}/.claude/session-board`

/** Long enough for the app to be asked again: its 30 s, the session's wait on top, and one poll. */
const ASK = 45 * SECOND
/** The list of the app's sessions that every session shares. */
const SHARED = `${BOARD}/_app.json`

/** `/board` typed at the prompt with `args`. */
const board = (args: string) => ({
  command: 'board',
  args,
  origin: { kind: 'composer' as const },
  presentation: { isFullscreen: false, columns: 80 },
})

/** The pane, as desktop asks the plugin to draw it. */
const PANE = {
  plugin: 'session-board',
  surface: 'desktop' as const,
  component: 'Pane' as const,
  requestId: 'session-board',
  props: {
    title: 'Sessions',
    isFocused: true,
    bodyColumns: 60,
    placement: 'dock' as const,
    scroll: { offset: 0, bodyRows: 80 },
    view: {},
  },
}

/** The band above the prompt, as desktop asks the plugin to draw it. */
const BAND = {
  plugin: 'session-board',
  surface: 'desktop' as const,
  component: 'AbovePrompt' as const,
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
}

/** One row of the desktop app's session list, as `list_sessions` answers it. */
const listed = (id: string, fields: Record<string, unknown> = {}) => ({
  sessionId: `local_${id}`,
  title: id,
  cwd: 'D:\\Code\\erp',
  isArchived: false,
  isRunning: false,
  state: 'idle',
  live: true,
  pid: 4000,
  lastActivityAt: new Date(T0).toISOString(),
  group: null,
  link: `claude://claude.ai/epitaxy/local_${id}`,
  remoteControlActive: false,
  ...fields,
})

/** What the app answers about the asking session: no `pid`, no `live`. */
const SELF = { sessionId: 'local_self', title: 'Here', cwd: 'D:\\Code\\erp', isArchived: false, isRunning: true, state: 'idle' }

/**
 * Beneath the plugin: a clock, a store, a file system in memory, the screen
 * and the desktop app's session list, which no test has until it sets one.
 */
const world = (on: On, store: Record<string, unknown> = {}) => {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on, store)
  mock.env(on, { USERPROFILE: HOME, OS: 'Windows_NT' })
  const files = new Map<string, { text: string; mtimeMs: number }>()
  const status: (string | undefined)[] = []
  const toasts: string[] = []
  const opened: string[] = []
  const ran: string[][] = []
  const renamed: string[] = []
  // Set to stand for another process holding the target: renames reject with EBUSY.
  const disk = { isBusy: false }
  // The desktop app's sessions: `list` null is no such server (the call
  // throws), a string is answered as it is, rows are answered as JSON.
  const app: { list: unknown[] | string | null; self: Record<string, unknown> | null; calls: string[] } = {
    list: null,
    self: null,
    calls: [],
  }
  // The session's subagents, as `$.agent.list()` answers them.
  const agents: { list: Record<string, unknown>[] } = { list: [] }
  on('agent.list', async () => ({ value: agents.list as never }))
  on('session.info', async () => ({ value: {} as never }))
  on('session.state', async ($, e) => ({ status: e.status }))
  on('turn.complete', async () => ({ text: '' }))
  on('mcp.call', async ($, e) => {
    app.calls.push(`${e.server}/${e.tool}`)
    if (app.list === null) return { deny: `No MCP server named ${e.server}` }
    const text = (value: string, isError = false) => ({ value: { isError, content: [{ type: 'text' as const, text: value }] } })
    if (e.tool === 'list_sessions') return text(typeof app.list === 'string' ? app.list : JSON.stringify(app.list))
    if (e.tool === 'get_session' && app.self !== null) return text(JSON.stringify(app.self))
    return text(`Unknown session`, true)
  })

  on('session.start', async ($, e) => ({ cwd: e.cwd }))
  on('session.id', async () => ({ value: 'self' }))
  on('session.cwd', async () => ({ value: 'D:/Code/erp' }))
  on('command.register', async ($, e) => ({ value: { command: e.name } }))
  on('ui.status', async ($, e) => {
    status.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', async ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.open', async ($, e) => {
    opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('ui.panes', async () => ({ value: [] }))
  // Another plugin's band, beneath this one's.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'beneath' })
  })
  on('turn.start', async ($, e) => ({ turnId: e.turnId }))
  on('process.run', async ($, e) => {
    ran.push([...e.argv])
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  // The engine hands paths on in the platform's spelling.
  const norm = (path: string) => path.replace(/\\/g, '/')
  on('fs.write', async ($, e) => {
    files.set(norm(e.path), { text: e.text, mtimeMs: T0 })
    return { value: undefined }
  })
  on('fs.read', async ($, e) => {
    const file = files.get(norm(e.path))
    return file === undefined ? { deny: `ENOENT ${e.path}` } : { value: file.text }
  })
  on('fs.rename', async ($, e) => {
    if (disk.isBusy) return { deny: `EBUSY ${e.to}` }
    renamed.push(norm(e.to))
    const file = files.get(norm(e.from))
    if (file === undefined) return { deny: `ENOENT ${e.from}` }
    files.delete(norm(e.from))
    files.set(norm(e.to), file)
    return { value: undefined }
  })
  on('fs.remove', async ($, e) => {
    if (!files.delete(norm(e.path))) return { deny: `ENOENT ${e.path}` }
    return { value: undefined }
  })
  on('fs.exists', async ($, e) => ({ value: files.has(norm(e.path)) }))
  on('fs.list', async ($, e) => {
    const folder = `${norm(e.path ?? '.')}/`
    const value = [...files.entries()]
      .filter(([path]) => path.startsWith(folder) && !path.slice(folder.length).includes('/'))
      .map(([path, file]) => ({
        name: path.slice(folder.length),
        kind: 'file' as const,
        size: file.text.length,
        mtimeMs: file.mtimeMs,
        isLink: false,
      }))
    return { value }
  })

  /** Another session's sessions file. */
  const session = (pid: number, fields: Record<string, unknown>) =>
    files.set(`${SESSIONS}/${pid}.json`, {
      text: JSON.stringify({ pid, cwd: 'D:/Code/erp', entrypoint: 'claude-desktop', ...fields }),
      mtimeMs: T0 + files.size,
    })

  return { clock, files, status, toasts, opened, ran, renamed, disk, session, app, agents }
}

/** Another session's record, as its mod would write it: the session the app lists as `local_<id>`, its row `cc-<id>`. */
const recordFile = (id: string, turn: Record<string, unknown> = {}, fields: Record<string, unknown> = {}) => ({
  text: JSON.stringify({
    v: 1,
    sessionId: `cc-${id}`,
    appId: `local_${id}`,
    cwd: 'D:/Code/erp',
    project: 'erp',
    branch: null,
    startedAt: T0,
    heartbeatAt: T0,
    endedAt: null,
    waiting: null,
    state: { status: 'busy', since: T0 },
    turn: {
      id: 't1',
      text: 'Work',
      startedAt: T0,
      endedAt: null,
      isAborted: false,
      lastActivityAt: T0,
      toolCount: 1,
      phase: 'implement',
      recent: [],
      agents: [],
      added: 0,
      removed: 0,
      ...turn,
    },
    ...fields,
  }),
  mtimeMs: T0,
})

test('the board lists other sessions and tells when one waits', async ($, on) => {
  const { clock, status, toasts, session } = world(on)
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  session(2, { sessionId: 'other', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🟡1')

  session(2, { sessionId: 'other', name: 'Invoice export', status: 'waiting', waitingFor: 'input needed', statusUpdatedAt: T0 + 6 * SECOND, hostSessionId: 'local_x' })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🔴1')
  expect(toasts).toEqual(['“Invoice export” waiting for your input'])

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'go-other' })).not.toBe(undefined)
  await ui.unmount()
})

test('this session writes its turn to its own file', async ($, on) => {
  const { clock, files } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await clock.settle()

  const written = JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { turn?: { text: string } }
  expect(written.turn?.text).toBe('Fix the rounding')
})

test('the record is written beside its file and renamed over it', async ($, on) => {
  const { clock, files, renamed } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await clock.settle()

  expect(renamed).toContain(`${BOARD}/self.json`)
  expect(files.has(`${BOARD}/self.json.tmp`)).toBe(false)
})

test('a record that cannot be renamed into place is written in place', async ($, on) => {
  const { clock, disk, files } = world(on)
  // Another session reading the record holds it.
  disk.isBusy = true
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await clock.settle()

  const written = JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { turn?: { text: string } }
  expect(written.turn?.text).toBe('Fix the rounding')
  expect(files.has(`${BOARD}/self.json.tmp`)).toBe(false)
})

test("a subagent's turn leaves the main turn as it was", async ($, on) => {
  const { clock, files } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await $.turn.start({ turnId: 'sub-1', text: 'Find the rounding code', agentId: 'a1' })
  await clock.settle()

  const written = JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { turn?: { id: string; text: string } }
  expect(written.turn?.id).toBe('t1')
  expect(written.turn?.text).toBe('Fix the rounding')
})

test('stale files go with $.fs.remove, the live record stays', async ($, on) => {
  const { clock, files, ran } = world(on)
  const old = T0 - 25 * 60 * 60 * SECOND
  files.set(`${BOARD}/gone.json`, { text: '{}', mtimeMs: old })
  files.set(`${BOARD}/crashed.json.tmp`, { text: '{}', mtimeMs: old })
  files.set(`${BOARD}/fresh.json`, { text: '{}', mtimeMs: T0 })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(files.has(`${BOARD}/gone.json`)).toBe(false)
  expect(files.has(`${BOARD}/crashed.json.tmp`)).toBe(false)
  expect(files.has(`${BOARD}/fresh.json`)).toBe(true)
  expect(files.has(`${BOARD}/self.json`)).toBe(true)
  expect(ran.some(argv => argv.includes('del') || argv.includes('rm'))).toBe(false)
})

/** This session's record, as its file has it. */
const written = (files: Map<string, { text: string }>) =>
  JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as {
    waiting?: { tool: string | null; reason?: string } | null
    state?: { status: string }
    plan?: { steps: { content: string; status: string }[]; turnId: string } | null
    turn?: {
      toolCount: number
      recent: { label: string }[]
      agents: { id: string; parentId?: string | null; isDone: boolean; label?: string }[]
      wrap?: { ask: string | null; isBlocked: boolean } | null
    }
  }

/** One agent as `$.agent.list()` answers it. */
const agent = (id: string, fields: Record<string, unknown> = {}) => ({
  id,
  type: 'general-purpose',
  kind: 'local_agent',
  status: 'running',
  taskStatus: 'running',
  label: 'Review the backend',
  description: 'Review the backend',
  hasRow: true,
  ...fields,
})

test('subagents are read from the agent list, and one still running keeps the turn working', async ($, on) => {
  const { clock, files, status, agents, session } = world(on)
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  // An earlier turn's agent, still listed: not this turn's.
  agents.list = [agent('old', { status: 'completed' })]
  on('tool.call', async () => ({ result: { agentId: 'a1' } }) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Review the order flow' })
  await $.tool.call({ tool: 'Agent', description: 'Review the backend', prompt: 'x' } as never)
  agents.list = [agent('old', { status: 'completed' }), agent('a1'), agent('a2', { parentId: 'a1', label: 'Reading the tests' })]
  await clock.advance(5 * SECOND)

  expect(written(files).turn?.agents.map(a => [a.id, a.parentId ?? null, a.isDone])).toEqual([
    ['a1', null, false],
    ['a2', 'a1', false],
  ])

  // The main loop's turn ends; the agents work on.
  await $.turn.complete({ turnId: 't1', reason: 'answer' } as never)
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🟡1')

  agents.list = [agent('a1', { status: 'completed' }), agent('a2', { parentId: 'a1', status: 'completed' })]
  await clock.advance(5 * SECOND)
  expect(written(files).turn?.agents.map(a => a.isDone)).toEqual([true, true])
  expect(status.at(-1)).toBe('🟢1')
})

test('the task list is kept from update_plan calls, and a refused call changes nothing', async ($, on) => {
  const { clock, files, session } = world(on)
  session(1, { sessionId: 'self', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0 })
  const answers: Record<string, unknown>[] = []
  on('tool.call', async () => (answers.shift() ?? { result: 'ok' }) as never)
  const plan = 'mcp__ccd_turn__update_plan'
  const items = [
    { content: 'Read the export code', status: 'in_progress' },
    { content: 'Add the CSV writer', status: 'pending' },
    { content: 'Run the tests', status: 'pending' },
  ]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Add the invoice export' })

  answers.push({ result: [{ type: 'text', text: 'Plan shown (3 steps).' }], text: 'Plan shown (3 steps).' })
  await $.tool.call({ tool: plan, intro: 'Reading first.', scope: 'first_task', items } as never)
  answers.push({ result: [], text: 'Plan updated: step 2 of 3 is in progress.' })
  await $.tool.call({ tool: plan, advance: true } as never)
  // Refused by the engine, and failed: neither moved the list.
  answers.push({ deny: 'Not now' })
  await $.tool.call({ tool: plan, advance: true } as never)
  answers.push({ result: [], text: 'No such step', isError: true })
  await $.tool.call({ tool: plan, done: [2], start: 3 } as never)
  await $.tool.call({ tool: 'Read', file_path: 'D:/Code/erp/export.ts' } as never)
  await clock.advance(5 * SECOND)

  const record = written(files)
  expect(record.plan?.steps.map(st => st.status)).toEqual(['completed', 'in_progress', 'pending'])
  expect(record.plan?.turnId).toBe('t1')
  // The list's own calls are neither work nor the latest action.
  expect(record.turn?.toolCount).toBe(1)
  expect(record.turn?.recent.map(r => r.label)).toEqual(['Read export.ts'])

  // The session on screen has no row of its own: the pane has nothing to list.
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'card-self' })).toBe(undefined)
  expect(await ui.find({ text: /2\/3/ })).toBe(undefined)
  expect(await ui.find({ text: 'No other session is working or recently finished.' })).not.toBe(undefined)
  await ui.unmount()

  // A new turn that does not touch the list keeps it, as the earlier turn's.
  await $.turn.complete({ turnId: 't1', reason: 'answer' } as never)
  await $.turn.start({ turnId: 't2', text: 'Now the header row' })
  await $.tool.call({ tool: 'Edit', file_path: 'D:/Code/erp/export.ts', old_string: 'a', new_string: 'b' } as never)
  await clock.advance(5 * SECOND)
  expect(written(files).plan?.turnId).toBe('t1')
})

const PLAN_STEPS = [
  { content: 'Read the export code', status: 'completed' },
  { content: 'Add the CSV writer', status: 'in_progress' },
  { content: 'Run the tests', status: 'pending' },
]

test('a row with a task list keeps its latest action for the pointer; a row without one shows it', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [listed('p', { title: 'Invoice export', state: 'working' }), listed('q', { title: 'Offer form', state: 'working' })]
  files.set(`${BOARD}/cc-p.json`, recordFile('p', { recent: [{ at: T0, label: 'Read export.ts' }] }, { plan: { turnId: 't1', steps: PLAN_STEPS } }))
  // Its list is an earlier turn's: the row is back to its phase.
  files.set(`${BOARD}/cc-q.json`, recordFile('q', { id: 't2', recent: [{ at: T0, label: 'Edit form.ts' }] }, { plan: { turnId: 't1', steps: PLAN_STEPS } }))
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  /** The lines under a row's title: whether each shows at rest, its element and its text. */
  const under = (card: unknown) =>
    childrenOf(linesOf(card as Drawn | undefined).rest).map(c => [c.props.display === 'none' ? 'hover' : 'rest', c.type, c.text])

  const ui = await $.ui.mount(paneAt(55))
  expect(await ui.find({ key: 'bar-cc-p' })).not.toBe(undefined)
  // Two lines at rest: the step is on the second, the action behind the pointer.
  expect(under(await ui.find({ key: 'card-cc-p' }))).toEqual([
    ['rest', 'Box', 'erp ·  2/3 Add the CSV writer'],
    ['hover', 'Box', 'Read export.ts (just now)'],
  ])
  expect(under(await ui.find({ key: 'card-cc-q' }))).toEqual([
    ['rest', 'Box', 'erp ·  Build'],
    ['rest', 'Text', 'Edit form.ts (just now)'],
    ['hover', 'Box', 'Explore › Build › Verify › Wrap up'],
  ])
  const hidden = childrenOf(linesOf((await ui.find({ key: 'card-cc-p' })) as Drawn | undefined).rest)[1]
  expect(hidden?.hover).toEqual({ display: 'flex' })
  await ui.unmount()

  // No pointer there: the lines as they were.
  const terminal = await $.ui.mount({ ...paneAt(55), surface: 'terminal' as const })
  expect(under(await terminal.find({ key: 'card-cc-p' })).map(line => [line[0], line[2]])).toEqual([
    ['rest', 'erp ·  2/3 Add the CSV writer'],
    ['rest', 'Read export.ts (just now)'],
  ])
  await terminal.unmount()
})

test("the pane's own session has no row while it works or once it finished, and heads the sessions it started", async ($, on) => {
  const { clock, status, app } = world(on, { settings: { band: 'always', bandDetail: 'standard' } })
  app.self = { ...SELF, title: 'Orchestrate the refresh' }
  app.list = [
    listed('a', { title: 'Batch one', state: 'working', startedBy: 'local_self' }),
    listed('b', { title: 'Batch two', state: 'working', startedBy: 'local_self' }),
  ]
  on('tool.call', async () => ({ result: 'ok' }) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Run the batches' })
  await $.tool.call({ tool: 'Edit', file_path: 'D:/Code/erp/a.ts', old_string: 'a', new_string: 'b' } as never)
  await clock.advance(5 * SECOND)

  // The status line counts this session with the two others; the band counts the others alone.
  expect(status.at(-1)).toBe('🟡3')
  let band = await $.ui.mount(BAND)
  expect(await band.find({ text: '2 in progress' })).not.toBe(undefined)
  await band.unmount()

  let ui = await $.ui.mount(paneAt(55))
  expect(await ui.find({ key: 'card-self' })).toBe(undefined)
  expect(await ui.find({ text: 'In progress 2' })).not.toBe(undefined)
  // Running, it is the dim line above the rows it started.
  const group = (await ui.find({ key: 'group-local_a' })) as Drawn | undefined
  expect(childrenOf(group).map(c => c.key)).toEqual(['head-local_a', 'card-local_a', 'card-local_b'])
  expect(childrenOf(childrenOf(group)[0]).map(c => [c.text, c.props.dimColor])).toEqual([
    ['Orchestrate the refresh · here · ', true],
    ['erp', undefined],
    ['', undefined],
  ])
  await ui.unmount()

  await $.turn.complete({ turnId: 't1', reason: 'answer' } as never)
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🟡2 🟢1')
  band = await $.ui.mount(BAND)
  expect(await band.find({ text: '2 in progress' })).not.toBe(undefined)
  await band.unmount()
  ui = await $.ui.mount(paneAt(55))
  expect(await ui.find({ key: 'done-self' })).toBe(undefined)
  expect(await ui.find({ key: 'done-toggle' })).toBe(undefined)
  expect((await ui.find({ key: 'head-local_a' }))?.text).toBe('Orchestrate the refresh · here · erp')
  await ui.unmount()
})

/** How often the app was asked for its list. */
const asks = (calls: string[]) => calls.filter(call => call.endsWith('/list_sessions')).length

test('unread finished sessions show under the collapsed heading, and the toggle lists the read ones', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [
    listed('u', { title: 'Offer form', state: 'unread' }),
    listed('r1', { title: 'Invoice export', state: 'idle' }),
    listed('r2', { title: 'Tax report', state: 'idle' }),
    // Left unread two hours ago, as a child session's result often is.
    listed('o', { title: 'Old batch', state: 'unread', lastActivityAt: new Date(T0 - 120 * 60 * SECOND).toISOString() }),
    listed('w', { title: 'Price list', state: 'working' }),
    listed('n', { title: 'Stock count', state: 'needs_input' }),
  ]
  for (const id of ['r1', 'r2']) {
    files.set(`${BOARD}/cc-${id}.json`, recordFile(id, { endedAt: T0, toolCount: 2 }, { state: { status: 'idle', since: T0 } }))
  }
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  expect(await ui.find({ text: 'Needs you 1' })).not.toBe(undefined)
  expect(await ui.find({ text: 'In progress 1' })).not.toBe(undefined)
  const label = async () => (await ui.find({ key: 'done-toggle' }))?.props.label
  // The old one counts as unread too.
  expect(await label()).toBe('Finished 4 · 2 unread ▸')
  // Collapsed: the one that finished lately is listed; the read ones and the old one are not.
  const titleOf = async (key: string) => linesOf((await ui.find({ key })) as Drawn | undefined).first.find(c => c.text !== '●')
  const unread = await titleOf('done-local_u')
  expect([unread?.text, unread?.props.bold === true, unread?.props.dimColor === true]).toEqual(['Offer form', false, false])
  expect(linesOf((await ui.find({ key: 'done-local_u' })) as Drawn | undefined).first[0]?.text).toBe('●')
  expect(await ui.find({ key: 'done-cc-r1' })).toBe(undefined)
  expect(await ui.find({ key: 'done-local_o' })).toBe(undefined)

  await ui.press({ key: 'done-toggle' })
  expect(await label()).toBe('Finished 4 · 2 unread ▾')
  const looked = await titleOf('done-cc-r1')
  expect([looked?.text, looked?.props.dimColor]).toEqual(['Invoice export', true])
  expect(await ui.find({ key: 'done-cc-r2' })).not.toBe(undefined)
  const section = childrenOf((await ui.find({ key: 'done' })) as Drawn | undefined).map(c => c.key)
  // Opened, the section is one list, the latest finish first; the three finished together, by title.
  expect(section.slice(1)).toEqual(['group-cc-r1', 'group-local_u', 'group-cc-r2', 'group-local_o'])
  // Expanded, the old one looks unread still.
  const old = linesOf((await ui.find({ key: 'done-local_o' })) as Drawn | undefined).first
  expect([old[0]?.text, old[1]?.text, old[1]?.props.dimColor === true]).toEqual(['●', 'Old batch', false])

  await ui.press({ key: 'done-toggle' })
  expect(await ui.find({ key: 'done-cc-r1' })).toBe(undefined)
  expect(await ui.find({ key: 'done-local_o' })).toBe(undefined)
  expect(await ui.find({ key: 'done-local_u' })).not.toBe(undefined)
  await ui.unmount()
})

test('Go on an unread row clears it at once, asks the app once, and believes what it says', async ($, on) => {
  const { clock, files, app, ran } = world(on)
  app.self = SELF
  app.list = [listed('u', { title: 'Offer form', state: 'unread' }), listed('w', { title: 'Price list', state: 'working' })]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)
  expect(asks(app.calls)).toBe(1)

  const isShown = async () => {
    const ui = await $.ui.mount(paneAt(55))
    const found = (await ui.find({ key: 'done-local_u' })) !== undefined
    await ui.unmount()
    return found
  }
  const go = async () => {
    const ui = await $.ui.mount(paneAt(55))
    await ui.press({ key: 'jump-local_u' })
    await clock.settle()
    await ui.unmount()
  }

  await go()
  expect(ran.at(-1)).toEqual(['explorer.exe', 'claude://claude.ai/epitaxy/local_u'])
  // Gone here at once, before the app is heard: nothing was asked.
  expect(await isShown()).toBe(false)
  expect(asks(app.calls)).toBe(1)

  // A few seconds on the app is asked, once. It still says unread: the row is back.
  await clock.advance(8 * SECOND)
  expect(asks(app.calls)).toBe(2)
  expect(await isShown()).toBe(true)
  await clock.advance(10 * SECOND)
  expect(asks(app.calls)).toBe(2)

  // Gone to again, and this time the app has it read: it stays gone, and the shared list says so to every session.
  app.list = [listed('u', { title: 'Offer form', state: 'idle' }), listed('w', { title: 'Price list', state: 'working' })]
  await go()
  expect(await isShown()).toBe(false)
  await clock.advance(8 * SECOND)
  expect(asks(app.calls)).toBe(3)
  expect(await isShown()).toBe(false)
  const list = JSON.parse(files.get(SHARED)?.text ?? '{}') as { at: number; sessions: { sessionId: string; state: string }[] }
  expect(list.at > T0 + 23 * SECOND).toBe(true)
  expect(list.sessions.find(one => one.sessionId === 'local_u')?.state).toBe('idle')
  await clock.advance(10 * SECOND)
  expect(asks(app.calls)).toBe(3)
})

test("an answer another session got after the press is taken up, with no ask of this session's own", async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [listed('u', { title: 'Offer form', state: 'unread' })]
  // With the mod: read, it stays among the finished.
  files.set(`${BOARD}/cc-u.json`, recordFile('u', { endedAt: T0, toolCount: 2 }, { state: { status: 'idle', since: T0 } }))
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  let ui = await $.ui.mount(paneAt(55))
  // Everything unread: nothing behind the toggle, so no arrow.
  expect((await ui.find({ key: 'done-toggle' }))?.props.label).toBe('Finished 1 · 1 unread')
  await ui.press({ key: 'jump-cc-u' })
  await clock.settle()
  await ui.unmount()
  // Read here from the press on: behind the toggle with the read ones.
  ui = await $.ui.mount(paneAt(55))
  expect((await ui.find({ key: 'done-toggle' }))?.props.label).toBe('Finished 1 ▸')
  expect(await ui.find({ key: 'done-cc-u' })).toBe(undefined)
  await ui.unmount()

  // Another session asks the app three seconds after the press and shares what it heard.
  await clock.advance(3 * SECOND)
  files.set(SHARED, {
    text: JSON.stringify({ v: 1, at: T0 + 8 * SECOND, sessions: [shared('u', { title: 'Offer form', state: 'idle' }), shared('self', { state: 'idle' })] }),
    mtimeMs: T0 + 8 * SECOND,
  })
  await clock.advance(12 * SECOND)
  expect(asks(app.calls)).toBe(1)
  ui = await $.ui.mount(paneAt(55))
  expect((await ui.find({ key: 'done-toggle' }))?.props.label).toBe('Finished 1 ▸')
  await ui.unmount()
})

test("another session's rewrite of the shared list reaches this one on its next poll", async ($, on) => {
  const { clock, status, files, app } = world(on)
  app.self = SELF
  app.list = [listed('w', { title: 'Price list', state: 'working' })]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🟡1')

  // Long before this session's own turn to ask.
  files.set(SHARED, {
    text: JSON.stringify({
      v: 1,
      at: T0 + 5 * SECOND,
      sessions: [shared('w', { title: 'Price list' }), shared('x', { title: 'Tax report' }), shared('self', { state: 'idle' })],
    }),
    mtimeMs: T0 + 5 * SECOND,
  })
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🟡2')
  expect(asks(app.calls)).toBe(1)
})

test('session.state turns waiting on and off, with the tool the dialog asks about', async ($, on) => {
  const { clock, files, status, session } = world(on)
  session(1, { sessionId: 'self', name: 'Here', status: 'busy', statusUpdatedAt: T0 })
  on('classic.PermissionRequest', async () => ({}) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await $.session.state({ status: 'busy' })

  // The dialog's hook alone does not make the session wait.
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: { command: 'npm test' } } as never)
  await clock.settle()
  expect(written(files).waiting ?? null).toBe(null)

  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await clock.advance(5 * SECOND)
  expect(written(files).waiting?.tool).toBe('Bash')
  expect(written(files).waiting?.reason).toBe('permission prompt')
  // The session on screen is not told that it needs you: neither the status line nor the pane lists it.
  expect(status.at(-1)).toBe(undefined)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: 'Needs you' })).toBe(undefined)
  expect(await ui.find({ text: 'waiting for approval: Bash' })).toBe(undefined)
  await ui.unmount()

  await $.session.state({ status: 'busy' })
  await clock.advance(5 * SECOND)
  expect(written(files).waiting).toBe(null)
  expect(written(files).state?.status).toBe('busy')
  expect(status.at(-1)).toBe('🟡1')

  // A wait no permission hook came before: the reason alone.
  await clock.advance(20 * SECOND)
  await $.session.state({ status: 'waiting', waitingFor: 'goal proposal' })
  await clock.advance(5 * SECOND)
  expect(written(files).waiting?.tool).toBe(null)
  expect(written(files).waiting?.reason).toBe('goal proposal')
  expect(status.at(-1)).toBe(undefined)
})

test('a turn that closes blocked needs you; a question that does not block stays with the finished', async ($, on) => {
  const { clock, files, status, toasts, app } = world(on)
  app.self = SELF
  app.list = [listed('other', { title: 'Offer form', state: 'idle' })]
  // Another session's record: its turn closed on a question that does not block.
  const other = (wrap: Record<string, unknown>) =>
    files.set(`${BOARD}/cc-other.json`, {
      text: JSON.stringify({
        v: 1,
        sessionId: 'cc-other',
        appId: 'local_other',
        cwd: 'D:/Code/erp',
        project: 'erp',
        branch: null,
        startedAt: T0,
        heartbeatAt: T0 + 60 * SECOND,
        endedAt: null,
        waiting: null,
        state: { status: 'idle', since: T0 + SECOND },
        turn: {
          id: 't1',
          text: 'Add the offer form',
          startedAt: T0,
          endedAt: T0 + SECOND,
          isAborted: false,
          lastActivityAt: T0 + SECOND,
          toolCount: 3,
          phase: 'implement',
          recent: [],
          agents: [],
          added: 0,
          removed: 0,
          wrap: { recap: 'The form is in. Nothing is committed.', actions: [], at: T0 + SECOND, ...wrap },
        },
      }),
      mtimeMs: T0 + files.size,
    })
  other({ ask: 'Commit it?', isBlocked: false })
  on('tool.call', async () => ({ result: [], text: 'Shown in the next-step box.' }) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🟢1')
  let ui = await $.ui.mount(PANE)
  await ui.press({ key: 'done-toggle' })
  // One line at rest: where it is and what it asked wait for the pointer.
  expect(await ui.find({ text: /^erp · .*Commit it\? · The form is in\.$/ })).not.toBe(undefined)
  expect(await ui.find({ text: 'Needs you' })).toBe(undefined)
  await ui.unmount()

  // The same session, blocked on its question: it needs you, and says so once.
  other({ ask: 'Which currency should the total use?', isBlocked: true })
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🔴1')
  expect(toasts).toEqual(['“Offer form” Which currency should the total use?'])
  ui = await $.ui.mount(PANE)
  // Where it is on one line, the question on the next, alone.
  expect((await ui.find({ type: 'Text', text: /^Which currency/ }))?.text).toBe('Which currency should the total use?')
  expect((await ui.find({ type: 'Text', text: /^Which currency/ }))?.props.color).toBe('error')
  expect(await ui.find({ key: 'go-cc-other' })).not.toBe(undefined)
  await ui.unmount()

  // This session's own wrap-up reaches its record, and clears with its next turn.
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })
  await $.tool.call({ tool: 'Edit', file_path: 'D:/Code/erp/a.ts', old_string: 'a', new_string: 'b' } as never)
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'Rounding fixed.', ask: 'Round half up or half even?', actions: [{ label: 'Half up' }], blocked: true } as never)
  await $.turn.complete({ turnId: 't1', reason: 'answer' } as never)
  await clock.advance(5 * SECOND)
  expect(written(files).turn?.wrap).toEqual({ recap: 'Rounding fixed.', ask: 'Round half up or half even?', actions: ['Half up'], isBlocked: true, at: T0 + 10 * SECOND } as never)
  // Blocked itself, this session is not counted or listed: the other one still is.
  expect(status.at(-1)).toBe('🔴1')
  ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: 'Round half up or half even?' })).toBe(undefined)
  expect(await ui.find({ key: 'card-cc-other' })).not.toBe(undefined)
  await ui.unmount()
  await $.turn.start({ turnId: 't2', text: 'Half up' })
  await clock.advance(5 * SECOND)
  expect(written(files).turn?.wrap ?? null).toBe(null)
  expect(status.at(-1)).toBe('🔴1 🟡1')
})

test('/board opens the pane and /board lang switches the language', async ($, on) => {
  const { opened } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })

  expect((await $.command.run(board(''))).text).toBe(undefined)
  expect(opened).toContain('session-board')
  expect((await $.command.run(board('lang zh-TW'))).text).toBe('語言：繁體中文')
  expect((await $.command.run(board('nope'))).text).toBe('/board 開啟看板 · /board lang en|zh-TW 切換語言')
})

test('a working row draws its phase bar', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [listed('x', { title: 'Invoice export', state: 'working' })]
  files.set(`${BOARD}/cc-x.json`, recordFile('x'))
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'bar-cc-x' })).not.toBe(undefined)
  await ui.unmount()
})

test('having used /board before no longer opens the board at start', async ($, on) => {
  const { clock, opened, session } = world(on, { autoOpen: true })
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(opened).toEqual([])
})

test('the board opens at start when set to', async ($, on) => {
  const { clock, opened, session } = world(on, { settings: { autoOpen: true } })
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(opened).toEqual(['session-board'])
})

test('the band shows the session waiting for you and switches to it', async ($, on) => {
  const { clock, opened, ran, session } = world(on)
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  session(2, { sessionId: 'other', name: 'Offer form', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  // Only running: nothing needs you, so the band stays empty.
  let ui = await $.ui.mount(BAND)
  expect(await ui.find({ key: 'band' })).toBe(undefined)
  await ui.unmount()

  session(2, { sessionId: 'other', name: 'Offer form', status: 'waiting', waitingFor: 'input needed', statusUpdatedAt: T0 + 6 * SECOND, hostSessionId: 'local_x' })
  await clock.advance(5 * SECOND)

  ui = await $.ui.mount(BAND)
  expect(await ui.find({ text: 'waiting for your input' })).not.toBe(undefined)
  // Drawn above whatever is beneath, not in its place.
  expect(await ui.find({ text: /^beneath$/ })).not.toBe(undefined)
  await ui.press({ key: 'band-go-other' })
  expect(ran.at(-1)).toEqual(['explorer.exe', 'claude://claude.ai/epitaxy/local_x'])
  await ui.unmount()
})

test('the settings section turns the band off for every session', async ($, on) => {
  const { clock, opened, session } = world(on, { settings: { band: 'always' } })
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  let band = await $.ui.mount(BAND)
  expect(await band.find({ text: 'No other session is working' })).not.toBe(undefined)
  await band.press({ key: 'band-board' })
  expect(opened).toEqual(['session-board'])
  await band.unmount()

  const pane = await $.ui.mount(PANE)
  expect(await pane.find({ key: 'set-band' })).toBe(undefined)
  await pane.press({ key: 'settings' })
  await pane.select({ key: 'set-band', value: 'off' })
  await pane.unmount()

  band = await $.ui.mount(BAND)
  expect(await band.find({ key: 'band' })).toBe(undefined)
  await band.unmount()
})

test('the settings section switches the language', async ($, on) => {
  const { clock } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const pane = await $.ui.mount(PANE)
  await pane.press({ key: 'settings' })
  await pane.select({ key: 'set-language', value: 'zh-TW' })
  expect(await pane.find({ text: '目前沒有其他執行中或剛完成的 session。' })).not.toBe(undefined)
  await pane.unmount()
})

test("the desktop app's session list is the board's source", async ($, on) => {
  const { clock, status, toasts, ran, app, files } = world(on)
  // No sessions files at all: the app's list is enough.
  app.self = SELF
  app.list = [listed('other', { title: 'Invoice export', state: 'working' }), listed('closed', { state: 'working', live: false })]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(app.calls).toContain('ccd_session_mgmt/list_sessions')
  expect(app.calls).toContain('ccd_session_mgmt/get_session')
  expect(status.at(-1)).toBe('🟡1')
  // The app says which of its sessions are live: no process list is asked for.
  expect(ran.some(argv => argv[0] === 'tasklist')).toBe(false)
  // This session learned its id in the app and wrote it to its record, for the others to join on.
  expect((JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { appId?: string }).appId).toBe('local_self')

  // The list is kept between asks: the board is read every 4 s, the app every 30 s or so.
  const asked = app.calls.length
  app.list = [listed('other', { title: 'Invoice export', state: 'failed' })]
  await clock.advance(10 * SECOND)
  expect(app.calls.length).toBe(asked)
  expect(status.at(-1)).toBe('🟡1')
  await clock.advance(ASK)
  expect(status.at(-1)).toBe('❌1')
  expect(toasts).toEqual(['“Invoice export” stopped on an error'])
  // This session is asked about with each ask for the list, so the row it shares carries its mark: twice by now.
  expect(app.calls.filter(call => call.endsWith('/get_session')).length).toBe(2)
  // Once per change.
  await clock.advance(ASK)
  expect(toasts.length).toBe(1)

  let ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: 'stopped on an error' })).not.toBe(undefined)
  expect(await ui.find({ key: 'go-other' })).toBe(undefined)
  expect(await ui.find({ key: 'go-local_other' })).not.toBe(undefined)
  await ui.unmount()

  app.list = [listed('other', { title: 'Invoice export', state: 'unread' })]
  await clock.advance(ASK)
  expect(status.at(-1)).toBe('🟢1')
  expect(toasts.at(-1)).toBe('“Invoice export” finished')
  ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /^Finished 1 · 1 unread/ })).not.toBe(undefined)
  await ui.unmount()
})

test('a session with the mod joins its app row by the id in its record', async ($, on) => {
  const { clock, app, files } = world(on)
  app.self = SELF
  app.list = [listed('other', { title: 'Invoice export', state: 'working' })]
  // The other session's record, keyed by Claude Code's id; no sessions file maps the two.
  files.set(`${BOARD}/cc-other.json`, {
    text: JSON.stringify({
      v: 1,
      sessionId: 'cc-other',
      appId: 'local_other',
      cwd: 'D:/Code/erp',
      project: 'erp',
      branch: null,
      startedAt: T0,
      heartbeatAt: T0,
      endedAt: null,
      waiting: null,
      turn: {
        id: 't1',
        text: 'Add the invoice export',
        startedAt: T0,
        endedAt: null,
        isAborted: false,
        lastActivityAt: T0,
        toolCount: 1,
        phase: 'implement',
        recent: [{ at: T0, label: 'Edit core.ts' }],
        agents: [],
        added: 3,
        removed: 1,
      },
    }),
    mtimeMs: T0,
  })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(PANE)
  // One row, with what only the record knows.
  expect(await ui.find({ key: 'card-cc-other' })).not.toBe(undefined)
  expect(await ui.find({ key: 'card-local_other' })).toBe(undefined)
  expect(await ui.find({ key: 'bar-cc-other' })).not.toBe(undefined)
  expect(await ui.find({ text: /^Edit core\.ts/ })).not.toBe(undefined)
  await ui.unmount()
})

test('a record without the app id joins through its sessions file', async ($, on) => {
  const { clock, status, app, session, toasts } = world(on)
  app.self = SELF
  app.list = [listed('x', { title: 'Offer form', state: 'needs_input' })]
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0, hostSessionId: 'local_self' })
  session(2, { sessionId: 'other', name: 'Offer form', status: 'waiting', waitingFor: 'input needed', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  // Listed once, under Claude Code's id, not once per source.
  expect(status.at(-1)).toBe('🔴1')
  expect(toasts).toEqual([])
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'go-other' })).not.toBe(undefined)
  expect(await ui.find({ key: 'go-local_x' })).toBe(undefined)
  await ui.unmount()
})

test('the sessions files take over when the app cannot be asked', async ($, on) => {
  const { clock, status, app, session, ran } = world(on)
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  session(2, { sessionId: 'other', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  // No such server: the call throws.
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(app.calls.length > 0).toBe(true)
  expect(status.at(-1)).toBe('🟡1')
  expect(ran.some(argv => argv[0] === 'tasklist')).toBe(true)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /could not be read/ })).toBe(undefined)
  await ui.unmount()

  // A failed ask is repeated on the next polls; where no desktop app hosts
  // the session, it is soon asked only now and then.
  await clock.advance(10 * SECOND)
  const asked = app.calls.length
  expect(asked).toBe(6)
  await clock.advance(20 * SECOND)
  expect(app.calls.length).toBe(asked)
  await clock.advance(10 * SECOND)
  expect(app.calls.length > asked).toBe(true)
})

test('the sessions files take over when the app answers garbage', async ($, on) => {
  const { clock, status, toasts, app, session } = world(on)
  app.self = SELF
  app.list = 'Sessions are unavailable right now.'
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  session(2, { sessionId: 'other', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🟡1')
  // Falling back says nothing.
  expect(toasts).toEqual([])

  // The app answers again: its word is back, and the row is still one row.
  app.list = [listed('x', { title: 'Invoice export', state: 'needs_input' })]
  await clock.advance(ASK)
  expect(status.at(-1)).toBe('🔴1')
  expect(toasts).toEqual(['“Invoice export” waiting for your input'])
})

test('with neither the app nor the sessions files, the pane says so', async ($, on) => {
  const { clock, files } = world(on)
  // A sessions file in a format this version cannot read.
  files.set(`${SESSIONS}/1.json`, { text: '{"format":2}', mtimeMs: T0 })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /could not be read/ })).not.toBe(undefined)
  await ui.unmount()
})

test('a terminal session only the sessions files know stays on the board', async ($, on) => {
  const { clock, status, app, session, ran } = world(on)
  app.self = SELF
  app.list = [listed('x', { title: 'Invoice export', state: 'working' })]
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0, hostSessionId: 'local_self' })
  session(2, { sessionId: 'other', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  session(3, { sessionId: 'term', name: 'In a terminal', status: 'busy', statusUpdatedAt: T0, entrypoint: 'cli' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  // Two sessions, neither twice; only the unlisted one has its process checked.
  expect(status.at(-1)).toBe('🟡2')
  expect(ran.some(argv => argv[0] === 'tasklist')).toBe(true)
  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ text: /· terminal/ })).not.toBe(undefined)
  await ui.unmount()
})

test("Go opens the app's own link", async ($, on) => {
  const { clock, app, ran } = world(on)
  app.self = SELF
  app.list = [listed('other', { title: 'Offer form', state: 'needs_input', link: 'claude://claude.ai/epitaxy/local_other?from=list' })]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'band-go-local_other' })
  expect(ran.at(-1)).toEqual(['explorer.exe', 'claude://claude.ai/epitaxy/local_other?from=list'])
  await ui.unmount()
})

/** A session as the shared list holds it. */
const shared = (id: string, fields: Record<string, unknown> = {}) => ({
  sessionId: `local_${id}`,
  title: id,
  cwd: 'D:\\Code\\erp',
  pid: 4000,
  live: true,
  isArchived: false,
  state: 'working',
  lastActivityAt: T0,
  link: `claude://claude.ai/epitaxy/local_${id}`,
  name: null,
  parentId: null,
  ...fields,
})

test('a list another session asked for a moment ago is used without asking again', async ($, on) => {
  const { clock, status, app, files } = world(on)
  // Written by the session that asked, its own row added: the app's list left it out.
  const text = JSON.stringify({ v: 1, at: T0 - 5 * SECOND, sessions: [shared('other', { title: 'Invoice export' }), shared('asker', { title: 'Asker' })] })
  files.set(SHARED, { text, mtimeMs: T0 })
  // Asking would say otherwise.
  app.self = SELF
  app.list = []
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(app.calls.includes('ccd_session_mgmt/list_sessions')).toBe(false)
  // Each session still asks about itself.
  expect(app.calls).toEqual(['ccd_session_mgmt/get_session'])
  // The other session and the one that asked both show.
  expect(status.at(-1)).toBe('🟡2')
  expect(files.get(SHARED)?.text).toBe(text)

  // Once it is due the list is asked for, and written for the others.
  app.list = [listed('other', { title: 'Invoice export', state: 'working' })]
  await clock.advance(ASK)
  expect(app.calls.filter(call => call.endsWith('/list_sessions')).length).toBe(1)
  expect(status.at(-1)).toBe('🟡1')
  const written = JSON.parse(files.get(SHARED)?.text ?? '{}') as { v: number; at: number; sessions: { sessionId: string }[] }
  expect(written.v).toBe(1)
  expect(written.at > T0).toBe(true)
  // This session, which the app left out of its answer, is in the copy it shares.
  expect(written.sessions.map(one => one.sessionId)).toEqual(['local_other', 'local_self'])
})

test("a terminal session reads the desktop sessions' list though it cannot ask", async ($, on) => {
  const { clock, status, app, files } = world(on)
  files.set(SHARED, { text: JSON.stringify({ v: 1, at: T0, sessions: [shared('other'), shared('asker')] }), mtimeMs: T0 })
  // No such server here: every call throws.
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'terminal', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🟡2')
  expect(app.calls.includes('ccd_session_mgmt/list_sessions')).toBe(false)
})

for (const [what, text] of [
  ['stale', JSON.stringify({ v: 1, at: T0 - 60 * SECOND, sessions: [shared('gone')] })],
  ['garbage', '{"v":1,"at":'],
  ['of another version', JSON.stringify({ v: 2, at: T0, sessions: [shared('gone')] })],
] as const) {
  test(`a shared list that is ${what} leads to one ask and a rewrite`, async ($, on) => {
    const { clock, status, app, files } = world(on)
    files.set(SHARED, { text, mtimeMs: T0 })
    app.self = SELF
    app.list = [listed('other', { title: 'Invoice export', state: 'working' })]
    await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
    await clock.advance(10 * SECOND)

    expect(app.calls.filter(call => call.endsWith('/list_sessions')).length).toBe(1)
    expect(status.at(-1)).toBe('🟡1')
    const written = JSON.parse(files.get(SHARED)?.text ?? '{}') as { v: number; at: number; sessions: { sessionId: string }[] }
    expect([written.v, written.at >= T0]).toEqual([1, true])
    expect(written.sessions.map(one => one.sessionId)).toEqual(['local_other', 'local_self'])
  })
}

test('the sessions files take over when the shared list is stale and the app cannot be asked', async ($, on) => {
  const { clock, status, session, files } = world(on)
  const text = JSON.stringify({ v: 1, at: T0 - 60 * SECOND, sessions: [shared('gone')] })
  files.set(SHARED, { text, mtimeMs: T0 })
  session(1, { sessionId: 'self', name: 'Here', status: 'idle', statusUpdatedAt: T0 })
  session(2, { sessionId: 'other', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0, hostSessionId: 'local_x' })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  expect(status.at(-1)).toBe('🟡1')
  // Nothing learned, nothing written.
  expect(files.get(SHARED)?.text).toBe(text)
})

/** An element of a mounted drawing: `find` describes the one it found, and holds those inside it as plain data. */
type Drawn = { type: string; key?: string; props: Record<string, unknown>; hover?: unknown; text: string; children: unknown[] }

/** What an element shows: its strings in document order, and a Button's label. */
const shownText = (node: unknown): string => {
  if (typeof node === 'string') return node
  if (typeof node !== 'object' || node === null) return ''
  const { props, children } = node as { props?: Record<string, unknown>; children?: unknown[] }
  const label = typeof props?.label === 'string' ? props.label : ''
  return label + (children ?? []).map(shownText).join('')
}

/** The elements straight inside one, each with its key, props and text made plain. */
const childrenOf = (el: Drawn | undefined): Drawn[] =>
  (el?.children ?? []).flatMap((child): Drawn[] => {
    if (typeof child !== 'object' || child === null) return []
    const raw = child as { type: string; props?: Record<string, unknown>; hover?: unknown; children?: unknown[] }
    const props = raw.props ?? {}
    return [
      {
        type: raw.type,
        key: typeof props.key === 'string' ? props.key : undefined,
        props,
        hover: raw.hover,
        text: shownText(raw),
        children: raw.children ?? [],
      },
    ]
  })

/** A row's first line and the Box that holds the lines under it. */
const linesOf = (card: Drawn | undefined) => {
  const [first, rest] = childrenOf(card)
  return { first: childrenOf(first), rest }
}

/** The pane at `bodyColumns` columns. */
const paneAt = (bodyColumns: number) => ({ ...PANE, props: { ...PANE.props, bodyColumns } })

test('a child session is drawn indented under its parent, the right edge left where it was', async ($, on) => {
  const { clock, app } = world(on)
  app.self = SELF
  app.list = [
    listed('p', { title: 'Plan the refresh', state: 'needs_input' }),
    listed('c', { title: 'Batch one', state: 'needs_input', nestedUnder: 'local_p' }),
    listed('g', { title: 'Batch one tests', state: 'needs_input', startedBy: 'local_c' }),
    listed('gg', { title: 'Deeper still', state: 'needs_input', nestedUnder: 'local_g' }),
    listed('o', { title: 'Other', state: 'needs_input' }),
  ]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  // One group for the parent and all under it, one for the row beside them.
  const group = (await ui.find({ key: 'group-local_p' })) as Drawn | undefined
  expect(childrenOf(group).map(c => c.key)).toEqual(['card-local_p', 'card-local_c', 'card-local_g', 'card-local_gg'])
  expect(childrenOf((await ui.find({ key: 'group-local_o' })) as Drawn | undefined).map(c => c.key)).toEqual(['card-local_o'])

  const shape = async (id: string) => {
    const card = (await ui.find({ key: `card-local_${id}` })) as Drawn | undefined
    const { first, rest } = linesOf(card)
    return {
      left: card?.props.paddingLeft,
      rest: rest?.props.paddingLeft,
      guide: first[0]?.props.width === INDENT_CELLS ? first[0].text : null,
      // The spacer, then Go: the last two of the first line whatever the indent.
      tail: first.slice(-2).map(c => (c.type === 'Button' ? c.key : c.props.flexGrow)),
      width: textWidth(first.filter(c => c.type === 'Text').map(c => c.text).join('')),
      second: textWidth(childrenOf(rest)[0]?.text ?? ''),
    }
  }
  const [p, c, g, gg] = [await shape('p'), await shape('c'), await shape('g'), await shape('gg')]
  expect([p.left, p.rest, p.guide]).toEqual([0, 0, null])
  expect([c.left, c.rest, c.guide]).toEqual([0, INDENT_CELLS, GUIDE])
  expect([g.left, g.rest, g.guide]).toEqual([INDENT_CELLS, INDENT_CELLS, GUIDE])
  // Past two levels the indent grows no more.
  expect([gg.left, gg.rest, gg.guide]).toEqual([INDENT_CELLS, INDENT_CELLS, GUIDE])
  expect([p.tail, c.tail, g.tail]).toEqual([[1, 'go-local_p'], [1, 'go-local_c'], [1, 'go-local_g']])
  // Every line is cut to the cells its indent leaves.
  for (const [row, indent] of [[p, 0], [c, 2], [g, 4], [gg, 4]] as const) {
    expect(row.second <= 53 - indent).toBe(true)
  }
  await ui.unmount()
})

test('finished and working children nest too, and a parent with no row in the section stands as a header', async ($, on) => {
  const { clock, app, ran } = world(on)
  app.self = SELF
  app.list = [
    listed('p', { title: 'Plan the refresh', state: 'unread' }),
    listed('c', { title: 'Batch one', state: 'unread', nestedUnder: 'local_p' }),
    // Working while its parent is finished: under a header for it in its own section.
    listed('w', { title: 'Batch two', state: 'working', nestedUnder: 'local_p' }),
    listed('x', { title: 'Batch two tests', state: 'working', nestedUnder: 'local_w' }),
    // Its parent is idle, so not on the board, but the app lists it.
    listed('idle', { title: 'Tidy the docs', state: 'idle' }),
    listed('y', { title: 'Fix the links', state: 'working', nestedUnder: 'local_idle' }),
    // Its parent is nowhere.
    listed('z', { title: 'Orphan', state: 'working', nestedUnder: 'local_gone' }),
  ]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  await ui.press({ key: 'done-toggle' })
  const left = async (key: string) => {
    const card = (await ui.find({ key })) as Drawn | undefined
    return [card?.props.paddingLeft, linesOf(card).rest?.props.paddingLeft]
  }
  expect(await left('done-local_p')).toEqual([0, 0])
  expect(await left('done-local_c')).toEqual([0, INDENT_CELLS])
  // A header counts as a level.
  expect(await left('card-local_w')).toEqual([0, INDENT_CELLS])
  expect(await left('card-local_x')).toEqual([INDENT_CELLS, INDENT_CELLS])
  expect(await left('card-local_y')).toEqual([0, INDENT_CELLS])
  expect(await left('card-local_z')).toEqual([0, 0])

  // The header: the parent's title alone, dim, then room, then Go for the pointer; its rows after it.
  const group = (await ui.find({ key: 'group-local_w' })) as Drawn | undefined
  expect(childrenOf(group).map(c => c.key)).toEqual(['head-local_w', 'card-local_w', 'card-local_x'])
  const [name, project, room, go] = childrenOf(childrenOf(group)[0])
  expect([name?.type, name?.text, name?.props.dimColor, name?.props.bold]).toEqual(['Text', 'Plan the refresh · ', true, undefined])
  // The project its rows share, stated here once.
  expect([project?.type, project?.text, project?.props.dimColor]).toEqual(['Text', 'erp', undefined])
  expect(room?.props.flexGrow).toBe(1)
  expect([go?.props.display, go?.hover, go?.text]).toEqual(['none', { display: 'flex' }, 'Go'])
  expect((await ui.find({ key: 'head-local_y' }))?.text).toBe('Tidy the docs · erpGo')
  // Shown in its own section, or unknown: no header.
  expect(await ui.find({ key: 'head-local_c' })).toBe(undefined)
  expect(await ui.find({ key: 'head-local_z' })).toBe(undefined)
  await ui.press({ key: 'head-go-local_y' })
  expect(ran.at(-1)).toEqual(['explorer.exe', 'claude://claude.ai/epitaxy/local_idle'])

  // The finished row keeps its time at the right edge under the indent.
  const done = linesOf((await ui.find({ key: 'done-local_c' })) as Drawn | undefined).first
  expect(done.at(-1)?.text).toBe('just now')
  expect(done.at(-3)?.props.flexGrow).toBe(1)

  const hoverOf = async (key: string) => {
    const rest = childrenOf(linesOf((await ui.find({ key })) as Drawn | undefined).rest)
    return rest.filter(c => c.props.display === 'none').map(c => c.text)
  }
  // The header names the parent: the hover line does not repeat it.
  expect(await hoverOf('card-local_w')).toEqual([])
  expect(await hoverOf('card-local_y')).toEqual([])
  expect(await hoverOf('card-local_x')).toEqual([])
  expect(await hoverOf('card-local_z')).toEqual([])
  expect(await hoverOf('done-local_c')).toEqual(['erp'])
  await ui.unmount()
})

test('a row lists its running subagents while the pointer is on it, on desktop alone', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [listed('o', { title: 'Order flow', state: 'working' })]
  const one = (id: string, label: string, fields: Record<string, unknown> = {}) => ({
    id,
    description: label,
    agentId: id,
    isDone: false,
    parentId: null,
    status: 'running',
    label,
    ...fields,
  })
  files.set(
    `${BOARD}/cc-o.json`,
    recordFile('o', {
      recent: [{ at: T0, label: 'Agent Review the backend' }],
      agents: [
        one('a1', 'Review the backend'),
        one('a2', 'Reading the tests', { parentId: 'a1' }),
        one('a3', 'Review the frontend', { isDone: true, status: 'completed' }),
        one('a4', 'Check the migrations'),
        one('a5', 'Check the docs'),
      ],
    }),
  )
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  // At rest the second line counts them; the list is the hover's.
  expect(await ui.find({ text: / · agents 1\/4$/ })).not.toBe(undefined)
  const lines = [0, 1, 2, 3].map(i => ui.find({ key: `agent-cc-o-${i}` }))
  const found = (await Promise.all(lines)) as (Drawn | undefined)[]
  expect(found.map(l => (l === undefined ? null : [l.text, l.props.paddingLeft]))).toEqual([
    ['Review the backend', 0],
    ['Reading the tests', INDENT_CELLS],
    ['Check the migrations +1', 0],
    null,
  ])
  const rest = childrenOf(linesOf((await ui.find({ key: 'card-cc-o' })) as Drawn | undefined).rest)
  // With no task list, what the agent is doing stays on the third line.
  expect([rest[1]?.type, rest[1]?.text, rest[1]?.props.display]).toEqual(['Text', 'agent: Review the backend', undefined])
  expect(rest.at(-1)?.props.display).toBe('none')
  expect(rest.at(-1)?.hover).toEqual({ display: 'flex' })
  await ui.unmount()

  const terminal = await $.ui.mount({ ...paneAt(55), surface: 'terminal' as const })
  expect(await terminal.find({ key: 'agent-cc-o-0' })).toBe(undefined)
  expect(await terminal.find({ key: 'card-cc-o' })).not.toBe(undefined)
  await terminal.unmount()
})

test('the detailed band cuts each line to its cells, whatever order the board nests its rows in', async ($, on) => {
  const { clock, app, files } = world(on, { settings: { band: 'always', bandDetail: 'detailed' } })
  app.self = SELF
  app.list = [
    listed('p', { title: 'Refresh the session board for the new release', state: 'working' }),
    listed('c', { title: 'Alpha batch', state: 'working', nestedUnder: 'local_p' }),
    listed('n', { title: 'Needs an answer about the currency of the total', state: 'needs_input', nestedUnder: 'local_c' }),
  ]
  // The parent's record: a task list with a long step, and agents.
  files.set(`${BOARD}/cc-p.json`, {
    text: JSON.stringify({
      v: 1,
      sessionId: 'cc-p',
      appId: 'local_p',
      cwd: 'D:/Code/erp',
      project: 'claude-session-board',
      branch: null,
      startedAt: T0,
      heartbeatAt: T0,
      endedAt: null,
      waiting: null,
      plan: {
        turnId: 't1',
        steps: [
          { content: 'Read the design', status: 'completed' },
          { content: '把看板的列依階層縮排並確認每一行都不會折行', status: 'in_progress' },
          { content: 'Run the tests', status: 'pending' },
        ],
      },
      turn: {
        id: 't1',
        text: 'Refresh the board',
        startedAt: T0,
        endedAt: null,
        isAborted: false,
        lastActivityAt: T0,
        toolCount: 1,
        phase: 'implement',
        recent: [{ at: T0, label: 'Edit core.ts' }],
        agents: [{ id: 'a1', description: 'Review', agentId: 'a1', isDone: false }],
        added: 0,
        removed: 0,
      },
    }),
    mtimeMs: T0,
  })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  for (const bodyColumns of [40, 55, 80]) {
    const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, bodyColumns } })
    // Who needs you first, then the working ones by project and title: the band's own order, not the pane's nesting.
    const rows = ((await ui.findAll({ type: 'Box' })) as Drawn[]).filter(b => b.key?.startsWith('band-row-') === true)
    expect(rows.map(r => r.key)).toEqual(['band-row-local_n', 'band-row-cc-p', 'band-row-local_c'])
    for (const row of rows) {
      const parts = childrenOf(row)
      const text = parts.filter(c => c.type === 'Text').map(c => c.text).join('')
      const bar = parts.some(c => c.key?.startsWith('bar-') === true) ? BAR_CELLS : 0
      const go = parts.some(c => c.type === 'Button') ? 8 : 0
      expect([row.key, bodyColumns, textWidth(text) + bar + go <= bodyColumns - 2]).toEqual([row.key, bodyColumns, true])
    }
    await ui.unmount()
  }
})

test("the pane's own idle session heads the sessions it started, on the terminal as plain text", async ($, on) => {
  const { clock, app } = world(on)
  app.self = { ...SELF, title: 'Orchestrate the refresh' }
  app.list = [
    listed('a', { title: 'Batch one', state: 'working', startedBy: 'local_self' }),
    listed('b', { title: 'Batch two', state: 'working', startedBy: 'local_self' }),
    listed('o', { title: 'Another', state: 'working' }),
  ]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  const group = (await ui.find({ key: 'group-local_a' })) as Drawn | undefined
  expect(childrenOf(group).map(c => c.key)).toEqual(['head-local_a', 'card-local_a', 'card-local_b'])
  // This session is where the pointer already is: no Go.
  expect(childrenOf(childrenOf(group)[0]).map(c => c.text)).toEqual(['Orchestrate the refresh · here · ', 'erp', ''])
  expect(await ui.find({ key: 'head-go-local_a' })).toBe(undefined)
  expect(childrenOf((await ui.find({ key: 'group-local_o' })) as Drawn | undefined).map(c => c.key)).toEqual(['card-local_o'])
  await ui.unmount()

  app.list = [listed('p', { title: 'Plan', state: 'idle' }), listed('c', { title: 'Batch', state: 'working', nestedUnder: 'local_p' })]
  await clock.advance(ASK)
  const terminal = await $.ui.mount({ ...paneAt(55), surface: 'terminal' as const })
  expect((await terminal.find({ key: 'head-local_c' }))?.text).toBe('Plan · erp')
  expect(await terminal.find({ key: 'head-go-local_c' })).toBe(undefined)
  await terminal.unmount()
})

test('a press the app cannot be asked about is dropped after one try, the list in hand kept', async ($, on) => {
  const { clock, status, files, app } = world(on)
  // A terminal session: it reads the list the desktop sessions share, and cannot ask.
  files.set(SHARED, {
    text: JSON.stringify({ v: 1, at: T0, sessions: [shared('u', { title: 'Offer form', state: 'unread' }), shared('w', { title: 'Price list' })] }),
    mtimeMs: T0,
  })
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'terminal', isInteractive: true })
  await clock.advance(5 * SECOND)
  expect(status.at(-1)).toBe('🟡1 🟢1')

  const ui = await $.ui.mount({ ...paneAt(55), surface: 'terminal' as const })
  await ui.press({ key: 'jump-local_u' })
  await clock.settle()
  await ui.unmount()
  expect(status.at(-1)).toBe('🟡1')

  // The one ask fails: the row is back, the other session never left, and nothing more is asked.
  await clock.advance(8 * SECOND)
  expect(asks(app.calls)).toBe(1)
  expect(status.at(-1)).toBe('🟡1 🟢1')
  await clock.advance(8 * SECOND)
  expect(asks(app.calls)).toBe(1)
  expect(status.at(-1)).toBe('🟡1 🟢1')
})

test('a group states its project once, and a branch shows only where it tells sessions apart', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [
    listed('p1', { title: 'Plan one', state: 'idle' }),
    listed('a', { title: 'Alpha', state: 'working', nestedUnder: 'local_p1' }),
    listed('b', { title: 'Beta', state: 'working', nestedUnder: 'local_p1' }),
    listed('p2', { title: 'Plan two', state: 'idle' }),
    listed('c', { title: 'Gamma', state: 'working', nestedUnder: 'local_p2' }),
    listed('d', { title: 'Delta', state: 'working', nestedUnder: 'local_p2' }),
    listed('t', { title: 'Top', state: 'working' }),
    listed('k', { title: 'Kid', state: 'working', nestedUnder: 'local_t' }),
  ]
  // Three sessions of erp on two branches; the two of kb on one.
  files.set(`${BOARD}/cc-a.json`, recordFile('a', {}, { branch: 'main' }))
  files.set(`${BOARD}/cc-b.json`, recordFile('b', {}, { branch: 'feat-export' }))
  files.set(`${BOARD}/cc-c.json`, recordFile('c', {}, { branch: 'main' }))
  files.set(`${BOARD}/cc-d.json`, recordFile('d', {}, { project: 'kb', branch: 'main' }))
  files.set(`${BOARD}/cc-t.json`, recordFile('t', {}, { project: 'kb', branch: 'main' }))
  files.set(`${BOARD}/cc-k.json`, recordFile('k', {}, { project: 'kb', branch: 'main' }))
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  const headOf = async (key: string) => childrenOf((await ui.find({ key })) as Drawn | undefined).map(c => c.text)
  const second = async (key: string) => childrenOf(linesOf((await ui.find({ key })) as Drawn | undefined).rest)[0]?.text
  // One project under the header: named there, in its color, and not on the rows.
  expect(await headOf('head-cc-a')).toEqual(['Plan one · ', 'erp', '', 'Go'])
  const project = childrenOf((await ui.find({ key: 'head-cc-a' })) as Drawn | undefined)[1]
  expect(typeof project?.props.color).toBe('string')
  expect(project?.props.dimColor).toBe(undefined)
  // erp is on two branches: each of its rows says which.
  expect(await second('card-cc-a')).toBe('main ·  Build')
  expect(await second('card-cc-b')).toBe('feat-export ·  Build')
  // Two projects under the header: it names none, each row its own. kb is on one branch: none shown.
  expect(await headOf('head-cc-c')).toEqual(['Plan two', '', 'Go'])
  expect(await second('card-cc-c')).toBe('erp · main ·  Build')
  expect(await second('card-cc-d')).toBe('kb ·  Build')
  // No header: the top row names the project, the row under it does not.
  expect(await second('card-cc-t')).toBe('kb ·  Build')
  expect(await second('card-cc-k')).toBe(' Build')
  // The headings: the working one in the bar's amber, by the theme's own token.
  expect((await ui.find({ type: 'Text', text: 'In progress 6' }))?.props.color).toBe('warning')
  await ui.unmount()
})

test('a finished row is one line, the rest behind the pointer; without a pointer a question keeps its line', async ($, on) => {
  const { clock, files, app } = world(on)
  app.self = SELF
  app.list = [listed('q', { title: 'Offer form', state: 'unread' }), listed('r', { title: 'Invoice export', state: 'idle' })]
  const ended = { endedAt: T0, toolCount: 2 }
  const wrap = { recap: 'The form is in. Nothing is committed.', ask: 'Commit it?', actions: [], isBlocked: false, at: T0 }
  files.set(`${BOARD}/cc-q.json`, recordFile('q', { ...ended, wrap }, { branch: 'feat-form', state: { status: 'idle', since: T0 } }))
  files.set(`${BOARD}/cc-r.json`, recordFile('r', ended, { branch: 'main', state: { status: 'idle', since: T0 } }))
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  /** A finished row's first line as text, and the lines under it: whether each shows at rest, and its text. */
  const lines = (card: unknown) => {
    const { first, rest } = linesOf(card as Drawn | undefined)
    return {
      first: first.map(c => c.text),
      under: childrenOf(rest).map(c => [c.props.display === 'none' ? 'hover' : 'rest', c.text]),
    }
  }

  const ui = await $.ui.mount(paneAt(55))
  await ui.press({ key: 'done-toggle' })
  // Unread: the dot in the accent color, the title, its project, room, Go for the pointer, the time. Nothing under it at rest.
  expect(lines(await ui.find({ key: 'done-cc-q' }))).toEqual({
    first: ['●', 'Offer form', ' · ', 'erp', '', 'Go', 'just now'],
    under: [['hover', 'erp · feat-form · took 0m · Commit it? · The form is…']],
  })
  const dot = linesOf((await ui.find({ key: 'done-cc-q' })) as Drawn | undefined).first[0]
  expect([dot?.props.width, childrenOf(dot)[0]?.props.color]).toEqual([2, 'suggestion'])
  // Read: no dot, and no word on either row says which is unread.
  expect(lines(await ui.find({ key: 'done-cc-r' }))).toEqual({
    first: ['Invoice export', ' · ', 'erp', '', 'Go', 'just now'],
    under: [['hover', 'erp · main · took 0m']],
  })
  expect(await ui.find({ text: /unread$/ })).toBe(undefined)
  await ui.unmount()

  const terminal = await $.ui.mount({ ...paneAt(55), surface: 'terminal' as const })
  await terminal.press({ key: 'done-toggle' })
  // The question has a line; the row with none is its title alone. The two are on different branches.
  // The first line has the project: the second opens with the branch.
  expect(lines(await terminal.find({ key: 'done-cc-q' })).under).toEqual([['rest', 'feat-form · Commit it?']])
  expect(lines(await terminal.find({ key: 'done-cc-r' })).under).toEqual([])
  await terminal.unmount()
})

test('the finished section names a project once a group, and opened heads each parent once', async ($, on) => {
  const { clock, app } = world(on)
  app.self = SELF
  const old = new Date(T0 - 120 * 60 * SECOND).toISOString()
  app.list = [
    listed('h', { title: 'Harbor', state: 'idle' }),
    listed('k1', { title: 'Harbor one', state: 'unread', nestedUnder: 'local_h' }),
    // Left unread two hours ago: folded, though its sibling is in view.
    listed('k2', { title: 'Harbor two', state: 'unread', nestedUnder: 'local_h', lastActivityAt: old }),
    listed('m', { title: 'Mast', state: 'idle' }),
    listed('x', { title: 'Mast one', state: 'unread', nestedUnder: 'local_m' }),
    listed('y', { title: 'Mast two', state: 'unread', nestedUnder: 'local_m', cwd: 'D:\\Code\\kb' }),
    // A row of its own, with a child folded for its age.
    listed('t', { title: 'Top', state: 'unread' }),
    listed('c', { title: 'Top notes', state: 'unread', nestedUnder: 'local_t', lastActivityAt: old }),
  ]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(paneAt(55))
  const keysOf = async (key: string) => childrenOf((await ui.find({ key })) as Drawn | undefined).map(c => c.key)
  const textsOf = async (key: string) => childrenOf((await ui.find({ key })) as Drawn | undefined).map(c => c.text)
  const firstOf = async (key: string) => linesOf((await ui.find({ key })) as Drawn | undefined).first.map(c => c.text)
  const heads = async () => ((await ui.findAll({ type: 'Box' })) as Drawn[]).filter(b => b.key?.startsWith('head-') === true).map(b => b.key)

  // Folded: the rows that finished lately, grouped among themselves.
  expect(await keysOf('group-local_k1')).toEqual(['head-local_k1', 'done-local_k1'])
  expect(await ui.find({ key: 'done-local_k2' })).toBe(undefined)
  expect(await ui.find({ key: 'done-local_c' })).toBe(undefined)
  // One project under the header: after its title, in the project's color, not on the row.
  expect(await textsOf('head-local_k1')).toEqual(['Harbor · ', 'erp', '', 'Go'])
  const project = childrenOf((await ui.find({ key: 'head-local_k1' })) as Drawn | undefined)[1]
  expect([typeof project?.props.color, project?.props.dimColor]).toEqual(['string', undefined])
  expect(await firstOf('done-local_k1')).toEqual(['└', '●', 'Harbor one', '', 'Go', 'just now'])
  // Two projects under the header: each row names its own.
  expect(await textsOf('head-local_x')).toEqual(['Mast', '', 'Go'])
  expect(await firstOf('done-local_x')).toEqual(['└', '●', 'Mast one', ' · ', 'erp', '', 'Go', 'just now'])
  expect(await firstOf('done-local_y')).toEqual(['└', '●', 'Mast two', ' · ', 'kb', '', 'Go', 'just now'])
  // No header: on the row itself, after the title, on the one line.
  expect(await firstOf('done-local_t')).toEqual(['●', 'Top', ' · ', 'erp', '', 'Go', 'just now'])
  expect(await heads()).toEqual(['head-local_x', 'head-local_k1'].sort())

  await ui.press({ key: 'done-toggle' })
  // Opened: still one header a parent, the folded sibling under the same one.
  expect(await keysOf('group-local_k1')).toEqual(['head-local_k1', 'done-local_k1', 'done-local_k2'])
  // The parent that is a row keeps its folded child under it, with no header of its own name.
  expect(await keysOf('group-local_t')).toEqual(['done-local_t', 'done-local_c'])
  expect(await firstOf('done-local_c')).toEqual(['└', '●', 'Top notes', '', 'Go', '120m ago'])
  expect((await heads()).sort()).toEqual(['head-local_k1', 'head-local_x'])
  await ui.unmount()
})

test('the session that asks for the list shares its own row with its mark, each time it asks', async ($, on) => {
  const { clock, files, app } = world(on)
  // Finished and not looked at: what the other sessions' boards list it by.
  app.self = { ...SELF, state: 'unread' }
  app.list = [listed('other', { title: 'Price list', state: 'working' })]
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await clock.advance(5 * SECOND)

  const own = () => {
    const list = JSON.parse(files.get(SHARED)?.text ?? '{}') as { at: number; sessions: { sessionId: string; state: string | null }[] }
    return { at: list.at, state: list.sessions.find(one => one.sessionId === 'local_self')?.state }
  }
  const first = own()
  expect(first.state).toBe('unread')

  // Asked again, long before it would ask about itself alone: the row it shares still says so.
  await clock.advance(ASK)
  expect(asks(app.calls)).toBe(2)
  const second = own()
  expect(second.at > first.at).toBe(true)
  expect(second.state).toBe('unread')

  // And follows the app once it is looked at.
  app.self = { ...SELF, state: 'idle' }
  await clock.advance(ASK)
  expect(asks(app.calls)).toBe(3)
  expect(own().state).toBe('idle')
  // One ask about itself for each ask for the list, no more.
  expect(app.calls.filter(call => call.endsWith('/get_session')).length).toBe(3)
})
