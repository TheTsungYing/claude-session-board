import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const T0 = 1_700_000_000_000
const SECOND = 1000
const HOME = 'C:/Users/me'
const SESSIONS = `${HOME}/.claude/sessions`
const BOARD = `${HOME}/.claude/session-board`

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
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
}

/** Beneath the plugin: a clock, a store, a file system in memory and the screen. */
const world = (on: On, store: Record<string, unknown> = {}) => {
  const clock = mock.clock(on, { now: T0 })
  mock.store(on, store)
  mock.env(on, { USERPROFILE: HOME, OS: 'Windows_NT' })
  const files = new Map<string, { text: string; mtimeMs: number }>()
  const status: (string | undefined)[] = []
  const toasts: string[] = []
  const opened: string[] = []
  const ran: string[][] = []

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

  return { clock, files, status, toasts, opened, ran, session }
}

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
  const { files } = world(on)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Fix the rounding' })

  const written = JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { turn?: { text: string } }
  expect(written.turn?.text).toBe('Fix the rounding')
})

test('a background agent counts as done once its task notice arrives', async ($, on) => {
  const { files } = world(on)
  on('tool.call', async () => ({ result: { agentId: 'a98cc228365278041' } }) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Review the order flow' })
  await $.tool.call({ tool: 'Agent', description: 'Review the backend', prompt: 'x' } as never)

  const agents = () =>
    (JSON.parse(files.get(`${BOARD}/self.json`)?.text ?? '{}') as { turn?: { agents: { isDone: boolean }[] } }).turn
      ?.agents
  expect(agents()?.map(a => a.isDone)).toEqual([false])

  const notice = '<task-notification>\n<task-id>a98cc228365278041</task-id>\n<status>completed</status>\n</task-notification>'
  // The notice wakes the session: a turn that carries the last one on.
  await $.turn.start({ turnId: 't2', text: notice })
  expect(agents()?.map(a => a.isDone)).toEqual([true])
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
  const { clock, session } = world(on)
  session(1, { sessionId: 'self', name: 'Invoice export', status: 'busy', statusUpdatedAt: T0 })
  on('tool.call', async () => ({ result: 'ok' }) as never)
  await $.session.start({ cwd: 'D:/Code/erp', surface: 'desktop', isInteractive: true })
  await $.turn.start({ turnId: 't1', text: 'Add the invoice export' })
  await $.tool.call({ tool: 'Edit', file_path: 'D:/Code/erp/a.ts', old_string: 'a', new_string: 'b' } as never)
  await clock.advance(5 * SECOND)

  const ui = await $.ui.mount(PANE)
  expect(await ui.find({ key: 'bar-self' })).not.toBe(undefined)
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
  expect(await pane.find({ text: '目前沒有執行中或剛完成的 session。' })).not.toBe(undefined)
  await pane.unmount()
})
