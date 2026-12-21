import { describe, expect, test } from 'claude-code/testing'

import type { AppSession, ModRecord, SessionEntry, TurnRecord } from '../types'
import {
  APP_JITTER_MS,
  MINUTE,
  SECOND,
  actionOf,
  actionText,
  appSessionsOf,
  appStateOf,
  appText,
  assignColors,
  bandOf,
  bandRows,
  fit,
  fitParts,
  buildBoard,
  countsText,
  endedTaskIds,
  hoverText,
  isSharedFresh,
  jitterOf,
  lineDelta,
  metaText,
  newRecord,
  newTurn,
  nestRows,
  parseAppSession,
  parseAppSessions,
  parseBoardArgs,
  parseModRecord,
  parsePids,
  parseSessionEntry,
  parseSettings,
  parseSharedApp,
  phaseBar,
  phaseBarSvg,
  phaseOf,
  progressOf,
  projectFromGitDir,
  projectOf,
  readConfig,
  restText,
  sectionsOf,
  sharedAppText,
  sharedProjects,
  staleFiles,
  startTurn,
  stateOf,
  statesOf,
  statusLine,
  stuckChoices,
  tempPathOf,
  transitions,
  unlistedEntries,
  unreadCount,
  urgentText,
  withAgentCall,
  withAgentDone,
  withAgentId,
  withSetting,
  withToolStart,
} from '../hooks/core'
import type { BoardInput } from '../hooks/core'
import { STRINGS } from '../hooks/i18n'

const T0 = 1_700_000_000_000
const STUCK = 10 * MINUTE

const entry = (over: Partial<SessionEntry> = {}): SessionEntry => ({
  pid: 100,
  sessionId: 's1',
  cwd: 'D:\\Code\\erp',
  name: 'Invoice export',
  status: 'idle',
  statusUpdatedAt: T0,
  waitingFor: null,
  entrypoint: 'claude-desktop',
  hostSessionId: 'local_abc',
  ...over,
})

const turn = (over: Partial<TurnRecord> = {}): TurnRecord => ({ ...newTurn('t1', 'Add the invoice export', T0), ...over })

const record = (over: Partial<ModRecord> = {}): ModRecord => ({
  ...newRecord('s1', 'D:\\Code\\erp', 'erp', T0),
  heartbeatAt: T0,
  ...over,
})

const input = (over: Partial<BoardInput> = {}): BoardInput => ({
  app: null,
  appAt: T0,
  selfAppId: null,
  sessions: [],
  records: [],
  alive: null,
  selfId: 'self',
  now: T0,
  stuckMs: STUCK,
  dismissedAt: 0,
  ...over,
})

describe('reading files', () => {
  test('a sessions file needs pid, sessionId and status', () => {
    const text = JSON.stringify({
      pid: 11768,
      sessionId: 'abc',
      cwd: 'D:\\x',
      name: 'Title',
      status: 'waiting',
      waitingFor: 'input needed',
      entrypoint: 'claude-desktop',
      hostSessionId: 'local_1',
      statusUpdatedAt: 5,
      extra: true,
    })
    expect(parseSessionEntry(text)).toEqual({
      pid: 11768,
      sessionId: 'abc',
      cwd: 'D:\\x',
      name: 'Title',
      status: 'waiting',
      statusUpdatedAt: 5,
      waitingFor: 'input needed',
      entrypoint: 'claude-desktop',
      hostSessionId: 'local_1',
    })
    expect(parseSessionEntry(JSON.stringify({ pid: 1, sessionId: 'a' }))).toBe(null)
    expect(parseSessionEntry('{not json')).toBe(null)
    expect(parseSessionEntry('[]')).toBe(null)
  })

  test('a mod record needs this version', () => {
    expect(parseModRecord(JSON.stringify(record()))?.sessionId).toBe('s1')
    expect(parseModRecord(JSON.stringify({ ...record(), v: 2 }))).toBe(null)
    expect(parseModRecord('')).toBe(null)
  })

  test('pids come from tasklist CSV or ps', () => {
    const tasklist = '"System Idle Process","0","Services","0","8 K"\r\n"claude.exe","11768","Console","1","300,000 K"\r\n'
    expect([...parsePids(tasklist)]).toEqual([11768])
    expect([...parsePids('    1\n  234\n')]).toEqual([1, 234])
  })

  test('files older than a day are stale', () => {
    const files = [
      { name: 'a.json', mtimeMs: T0 - 25 * 60 * MINUTE },
      { name: 'b.json', mtimeMs: T0 - MINUTE },
      { name: 'c.txt', mtimeMs: T0 - 25 * 60 * MINUTE },
      // A temporary copy a crashed write left behind.
      { name: 'd.json.tmp', mtimeMs: T0 - 25 * 60 * MINUTE },
      { name: 'e.json.tmp', mtimeMs: T0 - MINUTE },
    ]
    expect(staleFiles(files, T0)).toEqual(['a.json', 'd.json.tmp'])
  })

  test('a temporary copy is never read as a record', () => {
    const temp = tempPathOf('C:/Users/me/.claude/session-board/self.json')
    expect(temp).toBe('C:/Users/me/.claude/session-board/self.json.tmp')
    expect(temp.endsWith('.json')).toBe(false)
  })
})

describe('projects', () => {
  test('a worktree belongs to its repository', () => {
    expect(projectOf('D:\\Code\\erp\\.claude\\worktrees\\feat-x')).toBe('erp')
    expect(projectOf('/home/me/kb')).toBe('kb')
    expect(projectFromGitDir('D:/Code/erp/.git', 'D:/elsewhere/wt')).toBe('erp')
    expect(projectFromGitDir('/srv/bare.git', '/srv/wt/kb')).toBe('kb')
  })
})

describe('settings and arguments', () => {
  const DEFAULTS = readConfig({})

  test('config falls back to defaults', () => {
    expect(DEFAULTS).toEqual({
      language: 'en',
      band: 'auto',
      bandDetail: 'compact',
      autoOpen: false,
      toastOnDone: true,
      stuckMinutes: 10,
    })
    expect(readConfig({ language: 'zh-TW', band: 'always', autoOpen: true, stuckMinutes: 0, toastOnDone: false })).toEqual({
      language: 'zh-TW',
      band: 'always',
      bandDetail: 'compact',
      autoOpen: true,
      toastOnDone: false,
      stuckMinutes: 1,
    })
    expect(readConfig({ band: 'sometimes' }).band).toBe('auto')
  })

  test('stored settings win field by field over the defaults', () => {
    expect(parseSettings(undefined, DEFAULTS)).toEqual(DEFAULTS)
    expect(parseSettings({ band: 'off', stuckMinutes: 20 }, DEFAULTS)).toEqual({ ...DEFAULTS, band: 'off', stuckMinutes: 20 })
    expect(parseSettings({ band: 'loud', autoOpen: 'yes' }, DEFAULTS)).toEqual(DEFAULTS)
    // A language picked with /board lang before the settings section existed.
    expect(parseSettings(undefined, DEFAULTS, 'zh-TW').language).toBe('zh-TW')
    expect(parseSettings({ language: 'en' }, DEFAULTS, 'zh-TW').language).toBe('en')
  })

  test('a pick in the settings section changes one field', () => {
    expect(withSetting(DEFAULTS, 'band', 'always')).toEqual({ ...DEFAULTS, band: 'always' })
    expect(withSetting(DEFAULTS, 'language', 'zh-TW')?.language).toBe('zh-TW')
    expect(withSetting(DEFAULTS, 'autoOpen', 'on')?.autoOpen).toBe(true)
    expect(withSetting(DEFAULTS, 'toastOnDone', 'off')?.toastOnDone).toBe(false)
    expect(withSetting(DEFAULTS, 'stuckMinutes', '30')?.stuckMinutes).toBe(30)
    expect(withSetting(DEFAULTS, 'bandDetail', 'detailed')?.bandDetail).toBe('detailed')
    expect(withSetting(DEFAULTS, 'band', 'loud')).toBe(null)
    expect(withSetting(DEFAULTS, 'autoOpen', 'true')).toBe(null)
    expect(withSetting(DEFAULTS, 'stuckMinutes', '0')).toBe(null)
  })

  test('the stuck choices include the one in effect', () => {
    expect(stuckChoices(10)).toEqual([5, 10, 20, 30])
    expect(stuckChoices(15)).toEqual([5, 10, 15, 20, 30])
  })

  test('/board lang switches or picks', () => {
    expect(parseBoardArgs('', 'en')).toEqual({ kind: 'open' })
    expect(parseBoardArgs('lang', 'en')).toEqual({ kind: 'language', language: 'zh-TW' })
    expect(parseBoardArgs('lang', 'zh-TW')).toEqual({ kind: 'language', language: 'en' })
    expect(parseBoardArgs('lang zh', 'en')).toEqual({ kind: 'language', language: 'zh-TW' })
    expect(parseBoardArgs('lang fr', 'en')).toEqual({ kind: 'unknown' })
    expect(parseBoardArgs('what', 'en')).toEqual({ kind: 'unknown' })
  })
})

describe('tool calls', () => {
  test('phases follow the tools', () => {
    expect(phaseOf('Read', {})).toBe('explore')
    expect(phaseOf('Agent', {})).toBe('explore')
    expect(phaseOf('Edit', {})).toBe('implement')
    expect(phaseOf('Bash', { command: 'npm test' })).toBe('verify')
    expect(phaseOf('Bash', { command: 'claude plugin validate plugins/x' })).toBe('verify')
    expect(phaseOf('Bash', { command: 'git status' })).toBe('explore')
    expect(phaseOf('PowerShell', { command: 'git commit -m "x"' })).toBe('wrapup')
    expect(phaseOf('Bash', { command: 'npm install' })).toBe(null)
    expect(phaseOf('Bash', { command: 'cd plugins && npx vitest run' })).toBe('verify')
    expect(phaseOf('Bash', { command: '"/c/x/claude.exe" plugin test plugins/a' })).toBe('verify')
    expect(phaseOf('Bash', { command: 'cargo test' })).toBe('verify')
    // A word in a path is no test run.
    expect(phaseOf('Bash', { command: 'mkdir -p tmp && cp tests/a.ts tmp/' })).toBe(null)
    expect(phaseOf('Bash', { command: 'ls tests/ && cat docs/check.md' })).toBe('explore')
    expect(phaseOf('TodoWrite', {})).toBe(null)
  })

  test('actions read short', () => {
    expect(actionOf('Edit', { file_path: 'D:\\a\\core.ts' })).toBe('Edit core.ts')
    expect(actionOf('Bash', { command: 'npm test', description: 'Run the tests' })).toBe('Bash: Run the tests')
    expect(actionOf('Grep', { pattern: 'TODO' })).toBe('Grep: TODO')
    expect(actionOf('mcp__github__create_pr', {})).toBe('create_pr')
  })

  test('an edit counts only the lines it changes', () => {
    expect(lineDelta('Edit', { old_string: 'a\nb\nc', new_string: 'a\nB\nc' })).toEqual({ added: 1, removed: 1 })
    expect(lineDelta('Edit', { old_string: 'a', new_string: 'a\nb\nc' })).toEqual({ added: 2, removed: 0 })
    expect(lineDelta('Write', { content: 'x\ny\n' })).toEqual({ added: 2, removed: 0 })
    expect(lineDelta('Read', { file_path: 'x' })).toEqual({ added: 0, removed: 0 })
  })

  test('a tool call moves the turn on', () => {
    const t = withToolStart(turn(), 'Edit', { file_path: 'x/a.ts' }, T0 + SECOND)
    expect(t.toolCount).toBe(1)
    expect(t.phase).toBe('implement')
    expect(t.lastActivityAt).toBe(T0 + SECOND)
    expect(t.recent.map(r => r.label)).toEqual(['Edit a.ts'])
    // A call that says nothing about the phase keeps it.
    expect(withToolStart(t, 'Bash', { command: 'npm install' }, T0).phase).toBe('implement')
    // Reading after an edit does not take the turn back to exploring; a test moves it on.
    expect(withToolStart(t, 'Read', { file_path: 'x/b.ts' }, T0).phase).toBe('implement')
    expect(withToolStart(t, 'Bash', { command: 'npm test' }, T0).phase).toBe('verify')
  })

  test('agents are counted from the Agent call to their completion', () => {
    let t = withAgentCall(withToolStart(turn(), 'Agent', { description: 'Search the repo' }, T0), 'tu1')
    t = withAgentCall(withToolStart(t, 'Agent', { description: 'Read docs' }, T0), 'tu2')
    expect(t.agents.map(a => a.description)).toEqual(['Search the repo', 'Read docs'])

    // A foreground agent finishes before its call resolves.
    t = withAgentId(t, 'tu1', 'ag1', new Set(['ag1']))
    // A background one finishes later.
    t = withAgentId(t, 'tu2', 'ag2', new Set(['ag1']))
    expect(t.agents.map(a => a.isDone)).toEqual([true, false])
    t = withAgentDone(t, 'ag2')
    expect(t.agents.map(a => a.isDone)).toEqual([true, true])
  })

  test('task notices name the subagents that ended', () => {
    const text =
      '<task-notification>\n<task-id>a98cc228365278041</task-id>\n<status>completed</status>\n</task-notification>\n' +
      'and <task-notification><task-id>b2</task-id></task-notification> <task-id>loose</task-id>'
    expect(endedTaskIds(text)).toEqual(['a98cc228365278041', 'b2'])
    expect(endedTaskIds('nothing here')).toEqual([])
  })

  test('a task notice carries the last turn on', () => {
    const ended = turn({ endedAt: T0 + MINUTE, toolCount: 3, added: 10 })
    expect(startTurn(ended, 't2', 'Fix the bug', T0 + 2 * MINUTE).added).toBe(0)
    const carried = startTurn(ended, 't2', '<task-notification>done</task-notification>', T0 + 2 * MINUTE)
    expect(carried.added).toBe(10)
    expect(carried.endedAt).toBe(null)
    expect(carried.startedAt).toBe(T0)
  })
})

describe('states', () => {
  test('waiting, from the sessions file or at once from the mod', () => {
    expect(stateOf(entry({ status: 'waiting' }), null, T0, STUCK, 0)).toBe('waiting')
    const asking = record({ turn: turn(), waiting: { since: T0 + SECOND, tool: 'Bash' } })
    expect(stateOf(entry({ status: 'busy' }), asking, T0 + 2 * SECOND, STUCK, 0)).toBe('waiting')
    // The sessions file moved on after the dialog: auto mode approved it.
    expect(stateOf(entry({ status: 'busy', statusUpdatedAt: T0 + 3 * SECOND }), asking, T0 + 4 * SECOND, STUCK, 0)).toBe('running')
  })

  test('running turns stall into stuck', () => {
    const r = record({ turn: turn({ lastActivityAt: T0 }), heartbeatAt: T0 + 9 * MINUTE })
    expect(stateOf(entry({ status: 'busy' }), r, T0 + 9 * MINUTE, STUCK, 0)).toBe('running')
    expect(stateOf(entry({ status: 'busy' }), { ...r, heartbeatAt: T0 + 11 * MINUTE }, T0 + 11 * MINUTE, STUCK, 0)).toBe('stuck')
  })

  test('without the mod, busy is running and idle is hidden', () => {
    expect(stateOf(entry({ status: 'busy' }), null, T0, STUCK, 0)).toBe('running')
    expect(stateOf(entry({ status: 'idle' }), null, T0, STUCK, 0)).toBe(null)
  })

  test('done shows for 30 minutes, only for work, until dismissed', () => {
    const work = record({ turn: turn({ endedAt: T0, toolCount: 4 }), heartbeatAt: T0 + 29 * MINUTE })
    expect(stateOf(entry(), work, T0 + 29 * MINUTE, STUCK, 0)).toBe('done')
    expect(stateOf(entry(), { ...work, heartbeatAt: T0 + 31 * MINUTE }, T0 + 31 * MINUTE, STUCK, 0)).toBe(null)
    expect(stateOf(entry(), work, T0 + MINUTE, STUCK, T0)).toBe(null)
    const chat = record({ turn: turn({ endedAt: T0, toolCount: 0 }) })
    expect(stateOf(entry(), chat, T0, STUCK, 0)).toBe(null)
    const aborted = record({ turn: turn({ endedAt: T0, toolCount: 2, isAborted: true }) })
    expect(stateOf(entry(), aborted, T0, STUCK, 0)).toBe(null)
  })

  test('background agents keep a finished turn running', () => {
    const t = turn({ endedAt: T0, toolCount: 1, agents: [{ id: 'tu', description: 'x', agentId: 'a', isDone: false }] })
    expect(stateOf(entry(), record({ turn: t }), T0 + MINUTE, STUCK, 0)).toBe('running')
    // Quiet past the stuck threshold: the end was missed, call it done.
    expect(stateOf(entry(), record({ turn: t, heartbeatAt: T0 + 11 * MINUTE }), T0 + 11 * MINUTE, STUCK, 0)).toBe('done')
  })

  test('a missed turn end is caught by the sessions file', () => {
    const r = record({ turn: turn({ lastActivityAt: T0 }) })
    expect(stateOf(entry({ status: 'idle', statusUpdatedAt: T0 + MINUTE }), r, T0 + MINUTE, STUCK, 0)).toBe(null)
  })

  test('no heartbeat for two minutes while working is offline', () => {
    const r = record({ turn: turn(), heartbeatAt: T0 })
    expect(stateOf(entry({ status: 'busy' }), r, T0 + 3 * MINUTE, STUCK, 0)).toBe('offline')
    const idle = record({ turn: turn({ endedAt: T0 }), heartbeatAt: T0 })
    expect(stateOf(entry(), idle, T0 + 3 * MINUTE, STUCK, 0)).toBe(null)
  })
})

describe('the board', () => {
  test('merges files, drops closed sessions and dead processes', () => {
    const rows = buildBoard(
      input({
        sessions: [
          entry({ sessionId: 's1', status: 'busy' }),
          entry({ sessionId: 's2', pid: 200, status: 'busy', name: 'Dead one' }),
        ],
        records: [record({ sessionId: 's1', turn: turn() }), record({ sessionId: 'gone', turn: turn() })],
        alive: new Set([100]),
        now: T0 + MINUTE,
        selfId: 's1',
      }),
    )
    expect(rows.map(r => [r.sessionId, r.state, r.isSelf, r.elapsedMin])).toEqual([['s1', 'running', true, 1]])
  })

  test('falls back to the mod records when the sessions files cannot be read', () => {
    const rows = buildBoard(
      input({
        sessions: null,
        records: [record({ sessionId: 's1', turn: turn() }), record({ sessionId: 's9', endedAt: T0, turn: turn() })],
      }),
    )
    expect(rows.map(r => r.sessionId)).toEqual(['s1'])
    expect(rows[0]?.title).toBe('Add the invoice export')
  })

  test('three sections, each project kept together', () => {
    const rows = buildBoard(
      input({
        sessions: [
          entry({ sessionId: 'a', cwd: 'D:\\kb', status: 'busy', name: 'Search' }),
          entry({ sessionId: 'b', cwd: 'D:\\erp', status: 'busy', name: 'Rounding' }),
          entry({ sessionId: 'c', cwd: 'D:\\kb', status: 'waiting', name: 'Offer form' }),
          entry({ sessionId: 'd', cwd: 'D:\\erp', status: 'busy', name: 'Export' }),
        ],
      }),
    )
    const { urgent, working, done } = sectionsOf(rows)
    expect(urgent.map(r => r.title)).toEqual(['Offer form'])
    expect(working.map(r => r.title)).toEqual(['Export', 'Rounding', 'Search'])
    expect(done).toEqual([])
    expect([...sharedProjects(rows)].sort()).toEqual(['erp', 'kb'])
    expect(statusLine(rows)).toBe('🔴1 🟡3')
    expect(statusLine([])).toBe(undefined)
  })

  test('a new project gets a color no project on the board has, and keeps it', () => {
    const first = assignColors({}, ['kb', 'erp', 'board'])
    expect(first).toEqual({ kb: 0, erp: 1, board: 2 })
    expect(assignColors(first ?? {}, ['kb', 'erp'])).toBe(null)
    // erp left the board: the newcomer still avoids the colors on it, and the least used.
    expect(assignColors({ kb: 0, erp: 1, board: 2 }, ['kb', 'board', 'shop'])).toEqual({ kb: 0, erp: 1, board: 2, shop: 3 })
    // Every color on the board: the newcomer shares the least used one.
    const full = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((p, i) => [p, i]))
    expect(assignColors({ ...full, z: 0 }, [...Object.keys(full), 'y'])?.y).toBe(1)
  })

  test('the band lists the other sessions that need you, waiting first', () => {
    const rows = buildBoard(
      input({
        sessions: [
          entry({ sessionId: 'self', status: 'waiting', name: 'Here' }),
          entry({ sessionId: 'a', status: 'busy', name: 'Search' }),
          entry({ sessionId: 'b', status: 'waiting', name: 'Offer form' }),
        ],
      }),
    )
    const band = bandOf(rows, 'auto')
    // This session's own wait is left out.
    expect(band?.urgent.map(r => r.title)).toEqual(['Offer form'])
    expect(band?.working.map(r => r.title)).toEqual(['Search'])
    expect(band === null ? null : countsText(band, STRINGS['zh-TW'])).toBe('1 進行中')
    expect(bandOf(rows, 'off')).toBe(null)

    const stuck = rows.map(r => (r.sessionId === 'a' ? { ...r, state: 'stuck' as const, sinceMin: 11 } : r))
    const both = bandOf(stuck, 'auto')
    expect(both?.urgent.map(r => r.title)).toEqual(['Offer form', 'Search'])
    expect(both?.urgent.map(r => urgentText(r, STRINGS['zh-TW']))).toEqual(['等你輸入', '卡住 11 分'])
  })

  test('with nothing needing you the band shows only when set to always', () => {
    const rows = buildBoard(input({ sessions: [entry({ sessionId: 'a', status: 'busy', name: 'Search' })] }))
    expect(bandOf(rows, 'auto')).toBe(null)
    const band = bandOf(rows, 'always')
    expect(band?.urgent).toEqual([])
    expect(band === null ? null : countsText(band, STRINGS.en)).toBe('1 in progress')
    const empty = bandOf([], 'always')
    expect(empty === null ? 'x' : countsText(empty, STRINGS.en)).toBe(null)
  })

  test('the detailed band lists four rows and counts the rest', () => {
    const rows = buildBoard(
      input({
        sessions: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) =>
          entry({ sessionId: id, pid: 100 + i, status: i < 2 ? 'waiting' : 'busy', name: `Task ${id}` }),
        ),
      }),
    )
    const band = bandOf(rows, 'always')
    const listed = band === null ? null : bandRows(band)
    expect(listed?.rows.map(r => r.title)).toEqual(['Task a', 'Task b', 'Task c', 'Task d'])
    expect(listed?.more).toBe(2)
    expect(band === null || listed === null ? null : restText(band, listed.more, STRINGS.en)).toBe('2 more')
  })

  test('a placeholder title gives way to the prompt', () => {
    const rows = buildBoard(
      input({ sessions: [entry({ name: 'New session', status: 'busy' })], records: [record({ turn: turn() })] }),
    )
    expect(rows[0]?.title).toBe('Add the invoice export')
  })

  test('toasts for another session that starts waiting or finishes', () => {
    const base = input({ sessions: [entry({ status: 'busy' })], records: [record({ turn: turn() })] })
    const before = statesOf(buildBoard(base))
    const waiting = buildBoard({ ...base, sessions: [entry({ status: 'waiting' })] })
    expect(transitions(before, waiting).map(t => t.kind)).toEqual(['waiting'])
    const done = buildBoard({
      ...base,
      sessions: [entry({ status: 'idle' })],
      records: [record({ turn: turn({ endedAt: T0, toolCount: 2 }) })],
    })
    expect(transitions(before, done).map(t => t.kind)).toEqual(['done'])
    expect(transitions(null, done)).toEqual([])
    expect(transitions(before, done.map(r => ({ ...r, isSelf: true })))).toEqual([])
  })

  test('a line is cut to the cells it has, wide characters taking two', () => {
    expect(fit('Search', 10)).toBe('Search')
    expect(fit('生產備料選項優化評估', 9)).toBe('生產備料…')
    expect(fit('ai-kb-chenyunpaochuan-erp', 12)).toBe('ai-kb-cheny…')
    // The project gives way before the reason is cut.
    expect(fitParts(['ai-kb-chenyunpaochuan-erp', ' · ', '等你輸入'], 20, 0)).toEqual(['ai-kb-ch…', ' · ', '等你輸入'])
    // Past the shrinking part's floor, the line is cut at its end.
    expect(fitParts(['erp', ' · ', 'waiting for approval: Bash'], 12, 0)).toEqual(['erp', ' · ', 'waiti…'])
  })

  test('a card reads in both languages', () => {
    const [row] = buildBoard(
      input({
        sessions: [entry({ status: 'busy' })],
        records: [
          record({
            heartbeatAt: T0 + 12 * MINUTE,
            branch: 'feat-invoice',
            turn: turn({
              phase: 'implement',
              added: 120,
              removed: 34,
              agents: [
                { id: 'a', description: 'x', agentId: 'a', isDone: true },
                { id: 'b', description: 'y', agentId: null, isDone: false },
              ],
            }),
          }),
        ],
        now: T0 + 12 * MINUTE,
        stuckMs: 60 * MINUTE,
      }),
    )
    expect(row === undefined ? '' : metaText(row, STRINGS.en)).toBe('12m')
    expect(row === undefined ? null : progressOf(row, STRINGS['zh-TW'], true)).toEqual({ text: ' 實作 · 代理 1/2', barCells: 6 })
    expect(row === undefined ? '' : hoverText(row, STRINGS.en)).toBe('feat-invoice · +120 −34')

    const [asking] = buildBoard(
      input({
        sessions: [entry({ status: 'busy' })],
        records: [record({ turn: turn(), waiting: { since: T0, tool: 'Bash' } })],
      }),
    )
    expect(asking === undefined ? '' : urgentText(asking, STRINGS['zh-TW'])).toBe('等你授權：Bash')
  })
})

describe('progress', () => {
  const working = (over: Partial<TurnRecord> = {}): TurnRecord =>
    turn({
      toolCount: 2,
      phase: 'implement',
      lastActivityAt: T0 + 3 * MINUTE,
      recent: [
        { at: T0 + MINUTE, label: 'Read core.ts' },
        { at: T0 + 3 * MINUTE, label: 'Edit core.ts' },
      ],
      ...over,
    })
  const rowAt = (now: number, over: Partial<TurnRecord> = {}) =>
    buildBoard(
      input({
        sessions: [entry({ status: 'busy' })],
        records: [record({ heartbeatAt: now, turn: working(over) })],
        now,
      }),
    )[0]

  test('the bar lights one step per phase reached', () => {
    const row = rowAt(T0 + 3 * MINUTE)
    expect(row === undefined ? null : phaseBar(row)).toEqual({ filled: '■■', empty: '□□' })
    const verifying = rowAt(T0 + 3 * MINUTE, { phase: 'verify' })
    expect(verifying === undefined ? null : phaseBar(verifying)).toEqual({ filled: '■■■', empty: '□' })
    // No phase yet: no bar, and the detail line says it runs.
    const starting = rowAt(T0 + 3 * MINUTE, { phase: null })
    expect(starting === undefined ? 'x' : phaseBar(starting)).toBe(null)
    expect(starting === undefined ? 'x' : phaseBarSvg(starting)).toBe(null)
    const svg = row === undefined ? null : phaseBarSvg(row)
    expect(svg?.match(/<rect /g)?.length).toBe(4)
    expect(svg?.match(/fill="#EF9F27"/g)?.length).toBe(2)
  })

  test('the latest action shows with when it began', () => {
    const now = rowAt(T0 + 3 * MINUTE + 20 * SECOND)
    expect(now === undefined ? '' : actionText(now, STRINGS.en)).toBe('Edit core.ts (just now)')
    const later = rowAt(T0 + 5 * MINUTE, { lastActivityAt: T0 + 5 * MINUTE })
    expect(later === undefined ? '' : actionText(later, STRINGS['zh-TW'])).toBe('Edit core.ts（2 分前）')
    // Stuck already says for how long.
    const stuck = rowAt(T0 + 20 * MINUTE)
    expect(stuck?.state).toBe('stuck')
    expect(stuck === undefined ? '' : actionText(stuck, STRINGS.en)).toBe('Edit core.ts')
  })

  test('a finished row shows neither', () => {
    const [done] = buildBoard(
      input({
        sessions: [entry()],
        records: [record({ heartbeatAt: T0 + 5 * MINUTE, turn: working({ endedAt: T0 + 4 * MINUTE }) })],
        now: T0 + 5 * MINUTE,
      }),
    )
    expect(done?.state).toBe('done')
    expect(done === undefined ? 'x' : phaseBar(done)).toBe(null)
    expect(done === undefined ? 'x' : actionText(done, STRINGS.en)).toBe(null)
  })
})

describe('the app list', () => {
  const app = (over: Partial<AppSession> = {}): AppSession => ({
    sessionId: 'local_abc',
    title: 'Invoice export',
    cwd: 'D:\\Code\\erp',
    pid: 100,
    live: true,
    isArchived: false,
    state: 'working',
    lastActivityAt: T0,
    link: 'claude://claude.ai/epitaxy/local_abc',
    name: null,
    parentId: null,
    ...over,
  })
  // What list_sessions answers, as measured on 2.1.353.
  const LISTED = JSON.stringify([
    {
      sessionId: 'local_parent',
      title: 'Dashboard panels',
      label: '"Dashboard panels" (auto-generated title), folder D:\\Code\\kb, last active 2026-12-21 (local_parent)',
      cwd: 'D:\\Code\\kb',
      isArchived: false,
      isRunning: false,
      state: 'idle',
      live: true,
      pid: 60508,
      lastActivityAt: '2026-12-21T01:33:42.577Z',
      group: null,
      link: 'claude://claude.ai/epitaxy/local_parent',
      remoteControlActive: false,
    },
    {
      sessionId: 'local_child',
      title: 'Panels, stage A',
      cwd: 'D:\\Code\\kb',
      isArchived: false,
      isRunning: false,
      state: 'working',
      nestedUnder: 'local_parent',
      live: true,
      pid: 12520,
      lastActivityAt: '2026-12-21T01:33:39.335Z',
      group: null,
      link: 'claude://claude.ai/epitaxy/local_child',
      remoteControlActive: false,
      name: 'a-3',
      startedBy: 'local_starter',
    },
  ])
  const result = (text: string, isError = false) => ({ isError, content: [{ type: 'text', text }] })
  const at = (now: number, over: Partial<BoardInput> = {}): BoardInput => input({ now, appAt: now, ...over })
  /** A record joined to `app()` by the app id it carries, written at `now`. */
  const joined = (now: number, over: Partial<ModRecord> = {}): ModRecord =>
    record({ appId: 'local_abc', heartbeatAt: now, ...over })
  const worked = (over: Partial<TurnRecord> = {}): TurnRecord => turn({ endedAt: T0, toolCount: 3, ...over })

  test('a tool result gives its text unless the call failed', () => {
    expect(appText(result('[]'))).toBe('[]')
    expect(appText(result('no such session', true))).toBe(null)
    expect(appText({ isError: false, content: [] })).toBe(null)
    expect(appText({ isError: false, content: [{ type: 'image', data: 'x' }, { type: 'text', text: '{}' }] })).toBe('{}')
    expect(appText(undefined)).toBe(null)
  })

  test('the list parses into the fields the board uses', () => {
    const rows = parseAppSessions(appText(result(LISTED)))
    expect(rows?.map(r => [r.sessionId, r.state, r.parentId, r.name, r.pid, r.live])).toEqual([
      ['local_parent', 'idle', null, null, 60508, true],
      // nestedUnder names the parent; startedBy only when it is absent.
      ['local_child', 'working', 'local_parent', 'a-3', 12520, true],
    ])
    expect(rows?.[0]?.lastActivityAt).toBe(Date.parse('2026-12-21T01:33:42.577Z'))
    expect(rows?.[0]?.link).toBe('claude://claude.ai/epitaxy/local_parent')
    expect(parseAppSessions(JSON.stringify([{ sessionId: 'local_a', startedBy: 'local_b', state: 'napping' }]))).toEqual([
      app({ sessionId: 'local_a', title: null, cwd: '', pid: null, live: null, state: null, lastActivityAt: null, link: null, parentId: 'local_b' }),
    ])
    // Only the app's own scheme is kept as a link.
    expect(parseAppSessions(JSON.stringify([{ sessionId: 'local_a', link: 'https://example.com/x' }]))?.[0]?.link).toBe(null)
  })

  test('an answer that is no list reads as the app not saying', () => {
    expect(parseAppSessions(null)).toBe(null)
    expect(parseAppSessions('Session list unavailable')).toBe(null)
    expect(parseAppSessions('{"sessions":[]}')).toBe(null)
    expect(parseAppSessions('[{"id":1},{"id":2}]')).toBe(null)
    expect(parseAppSessions('[]')).toEqual([])
    expect(parseAppSession('[]')).toBe(null)
    expect(parseAppSession('{not json')).toBe(null)
    expect(parseAppSession(JSON.stringify({ sessionId: 'local_self', state: 'needs_input' }))?.state).toBe('needs_input')
  })

  test('this session joins the list, which leaves it out', () => {
    const self = app({ sessionId: 'local_self', pid: null, live: null })
    expect(appSessionsOf([app()], self)?.map(a => a.sessionId)).toEqual(['local_abc', 'local_self'])
    expect(appSessionsOf([app(), app({ sessionId: 'local_self' })], self)?.length).toBe(2)
    expect(appSessionsOf([app()], null)?.length).toBe(1)
    expect(appSessionsOf(null, self)).toBe(null)
    // Nobody named at all: the app cannot say.
    expect(appSessionsOf([], null)).toBe(null)
  })

  test('a list from another session already holds this one', () => {
    const self = app({ sessionId: 'local_self', title: 'Kept', state: null })
    const fresher = app({ sessionId: 'local_self', title: 'From the list', state: 'working' })
    expect(appSessionsOf([app(), fresher], self)).toEqual([app(), fresher])
  })

  test('the shared list reads back as written, for 30 seconds', () => {
    const sessions = [app(), app({ sessionId: 'local_child', parentId: 'local_abc', name: 'a-1', state: 'unread' })]
    const read = parseSharedApp(sharedAppText({ at: T0, sessions }))
    expect(read).toEqual({ at: T0, sessions })
    expect(isSharedFresh(read, T0 + 29 * SECOND)).toBe(true)
    expect(isSharedFresh(read, T0 + 30 * SECOND)).toBe(false)
    // Stamped well ahead of this clock: not to be trusted.
    expect(isSharedFresh(read, T0 - MINUTE)).toBe(false)
    expect(isSharedFresh(null, T0)).toBe(false)
  })

  test('a shared list of another shape reads as absent', () => {
    const sessions = [app()]
    expect(parseSharedApp(JSON.stringify({ v: 2, at: T0, sessions }))).toBe(null)
    expect(parseSharedApp(JSON.stringify({ v: 1, sessions }))).toBe(null)
    expect(parseSharedApp(JSON.stringify({ v: 1, at: T0, sessions: 'none' }))).toBe(null)
    expect(parseSharedApp(JSON.stringify({ v: 1, at: T0, sessions: [{ title: 'No id' }] }))).toBe(null)
    expect(parseSharedApp('{"v":1,"at":')).toBe(null)
    // A link of another scheme is dropped on the way in, as from the app.
    const odd = parseSharedApp(JSON.stringify({ v: 1, at: T0, sessions: [{ ...app(), link: 'file:///c:/x.cmd' }] }))
    expect(odd?.sessions[0]?.link).toBe(null)
  })

  test('each session waits its own while before asking', () => {
    const waits = ['a1f3', 'b72c', 'c9d0', 'self'].map(jitterOf)
    expect(waits.every(ms => ms >= 0 && ms <= APP_JITTER_MS)).toBe(true)
    expect(new Set(waits).size > 1).toBe(true)
    expect(jitterOf('a1f3')).toBe(jitterOf('a1f3'))
  })

  test('the app list decides who is on the board', () => {
    const rows = buildBoard(
      at(T0, {
        app: [
          app({ sessionId: 'local_a', title: 'Search', cwd: 'D:\\kb', link: 'claude://claude.ai/epitaxy/local_a' }),
          app({ sessionId: 'local_b', title: 'Closed', live: false }),
          app({ sessionId: 'local_c', title: 'Put away', isArchived: true }),
          app({ sessionId: 'local_self', title: 'Here', pid: null, live: null }),
        ],
        selfAppId: 'local_self',
        // Sessions files unreadable: the app's list is enough.
        sessions: null,
      }),
    )
    expect(rows.map(r => [r.title, r.state, r.project, r.isSelf, r.isTerminal, r.hasMod, r.hostSessionId])).toEqual([
      ['Here', 'running', 'erp', true, false, false, 'local_self'],
      ['Search', 'running', 'kb', false, false, false, 'local_a'],
    ])
    expect(rows[1]?.link).toBe('claude://claude.ai/epitaxy/local_a')
    // No file names it: the app's id stands in for Claude Code's.
    expect(rows[1]?.sessionId).toBe('local_a')
  })

  test('a record joins its app row by the app id it carries', () => {
    const [row] = buildBoard(
      at(T0 + MINUTE, {
        app: [app()],
        sessions: null,
        records: [joined(T0 + MINUTE, { sessionId: 'cc-1', branch: 'feat-x', turn: turn({ phase: 'verify' }) })],
        selfId: 'cc-1',
      }),
    )
    expect([row?.sessionId, row?.hasMod, row?.phase, row?.branch, row?.isSelf]).toEqual(['cc-1', true, 'verify', 'feat-x', true])
  })

  test('a record written before the app id joins through its sessions file', () => {
    const rows = buildBoard(
      at(T0 + MINUTE, {
        app: [app()],
        sessions: [entry({ sessionId: 'cc-1', hostSessionId: 'local_abc', status: 'busy' })],
        records: [record({ sessionId: 'cc-1', heartbeatAt: T0 + MINUTE, turn: turn({ phase: 'implement' }) })],
      }),
    )
    // One row, not one from each source.
    expect(rows.map(r => [r.sessionId, r.hasMod, r.phase, r.hostSessionId])).toEqual([['cc-1', true, 'implement', 'local_abc']])
  })

  test('after a clear the record still written is the one joined', () => {
    const [row] = buildBoard(
      at(T0 + 5 * MINUTE, {
        app: [app()],
        sessions: null,
        records: [
          joined(T0, { sessionId: 'before-clear', turn: turn() }),
          joined(T0 + 5 * MINUTE, { sessionId: 'after-clear', turn: turn({ phase: 'explore', startedAt: T0 + 4 * MINUTE }) }),
        ],
      }),
    )
    expect(row?.sessionId).toBe('after-clear')
  })

  test('a terminal session only the sessions files know stays, once', () => {
    const sessions = [
      entry({ sessionId: 'cc-1', hostSessionId: 'local_abc', status: 'busy' }),
      entry({ sessionId: 'term', pid: 300, hostSessionId: null, entrypoint: 'cli', status: 'busy', name: 'In a terminal' }),
      entry({ sessionId: 'dead', pid: 400, hostSessionId: null, entrypoint: 'cli', status: 'busy', name: 'Gone' }),
    ]
    expect(unlistedEntries(sessions, [app()]).map(e => e.sessionId)).toEqual(['term', 'dead'])
    const rows = buildBoard(at(T0, { app: [app()], sessions, alive: new Set([300]) }))
    expect(rows.map(r => [r.title, r.isTerminal, r.state])).toEqual([
      ['In a terminal', true, 'running'],
      ['Invoice export', false, 'running'],
    ])
    // The app's word on its own sessions needs no process check: pid 100 is not in `alive`.
    expect(rows.some(r => r.sessionId === 'cc-1')).toBe(true)
  })

  test('a session the app says is closed is gone, whatever its files say', () => {
    const rows = buildBoard(
      at(T0, {
        app: [app({ live: false })],
        sessions: [entry({ sessionId: 'cc-1', hostSessionId: 'local_abc', status: 'busy' })],
        records: [record({ sessionId: 'cc-1', turn: turn() })],
      }),
    )
    expect(rows).toEqual([])
  })

  test('a session whose record says it ended is gone before the app is asked again', () => {
    const closed = buildBoard(
      at(T0, { app: [app()], sessions: null, records: [joined(T0, { endedAt: T0, turn: turn() })] }),
    )
    expect(closed).toEqual([])
    // Cleared, not closed: the record that took over keeps the row.
    const cleared = buildBoard(
      at(T0, {
        app: [app()],
        sessions: null,
        records: [joined(T0, { sessionId: 'old', endedAt: T0 }), joined(T0, { sessionId: 'new', turn: turn() })],
      }),
    )
    expect(cleared.map(r => r.sessionId)).toEqual(['new'])
  })

  test("without a record the app's mark is the state", () => {
    const stateAt = (state: AppSession['state'], now = T0) => {
      const [row] = buildBoard(at(now, { app: [app({ state })], sessions: null }))
      return row === undefined ? null : [row.state, row.isUnread]
    }
    expect(stateAt('needs_input')).toEqual(['waiting', false])
    expect(stateAt('failed')).toEqual(['failed', false])
    expect(stateAt('working')).toEqual(['running', false])
    expect(stateAt('unread')).toEqual(['done', true])
    // Idle with nothing known to have finished: not shown, as before.
    expect(stateAt('idle')).toBe(null)
    // The app cannot say, and no file can either.
    expect(stateAt(null)).toBe(null)
  })

  test('a mark the app left out falls back to the sessions file', () => {
    const [row] = buildBoard(
      at(T0, { app: [app({ state: null })], sessions: [entry({ sessionId: 'cc-1', hostSessionId: 'local_abc', status: 'busy' })] }),
    )
    expect(row?.state).toBe('running')
  })

  test('with a record, needs_input waits and keeps the reason the mod knows', () => {
    const now = T0 + MINUTE
    const [asked] = buildBoard(
      at(now, {
        app: [app({ state: 'needs_input' })],
        sessions: null,
        records: [joined(now, { turn: turn(), waiting: { since: T0, tool: 'Bash' } })],
      }),
    )
    expect(asked?.state).toBe('waiting')
    expect(asked === undefined ? '' : urgentText(asked, STRINGS.en)).toBe('waiting for approval: Bash')
    // A finished turn that left a question: the app knows, the record does not.
    const [left] = buildBoard(at(now, { app: [app({ state: 'needs_input' })], sessions: null, records: [joined(now, { turn: worked() })] }))
    expect(left?.state).toBe('waiting')
    expect(left === undefined ? '' : urgentText(left, STRINGS['zh-TW'])).toBe('等你輸入')
    // The mod sees a dialog before the app does.
    const early = appStateOf(app({ state: 'working' }), null, joined(now, { turn: turn(), waiting: { since: T0, tool: 'Bash' } }), at(now))
    expect(early?.state).toBe('waiting')
  })

  test('with a record, failed needs you', () => {
    const now = T0 + 2 * MINUTE
    const rows = buildBoard(
      at(now, { app: [app({ state: 'failed', lastActivityAt: T0 })], sessions: null, records: [joined(now, { turn: turn() })] }),
    )
    expect(rows.map(r => [r.state, r.sinceMin])).toEqual([['failed', 2]])
    expect(sectionsOf(rows).urgent.length).toBe(1)
    expect(urgentText(rows[0] ?? ({} as never), STRINGS['zh-TW'])).toBe('執行失敗')
    expect(statusLine(rows)).toBe('❌1')
    expect(bandOf(rows, 'auto')?.urgent.length).toBe(1)
  })

  test('with a record, working keeps the phase, the action and stuck', () => {
    const quiet = turn({ phase: 'implement', toolCount: 1, recent: [{ at: T0, label: 'Edit core.ts' }] })
    const [running] = buildBoard(
      at(T0 + MINUTE, { app: [app()], sessions: null, records: [joined(T0 + MINUTE, { turn: quiet })] }),
    )
    expect([running?.state, running?.phase, running?.action]).toEqual(['running', 'implement', 'Edit core.ts'])
    const [stuck] = buildBoard(
      at(T0 + 11 * MINUTE, { app: [app()], sessions: null, records: [joined(T0 + 11 * MINUTE, { turn: quiet })] }),
    )
    expect([stuck?.state, stuck?.sinceMin]).toEqual(['stuck', 11])
    // The mod there stopped writing while the app still sees work.
    const [silent] = buildBoard(at(T0 + 5 * MINUTE, { app: [app()], sessions: null, records: [joined(T0, { turn: quiet })] }))
    expect(silent?.state).toBe('offline')
    // The app sees work the record's ended turn does not: background work.
    const [after] = buildBoard(at(T0 + MINUTE, { app: [app()], sessions: null, records: [joined(T0 + MINUTE, { turn: worked() })] }))
    expect(after?.state).toBe('running')
  })

  test('with a record, idle is finished and read for 30 minutes', () => {
    const stateAt = (state: AppSession['state'], now: number, t: TurnRecord = worked(), dismissedAt = 0) =>
      appStateOf(app({ state }), null, joined(now, { turn: t }), at(now, { dismissedAt }))
    expect(stateAt('idle', T0 + 29 * MINUTE)).toEqual({ state: 'done', isUnread: false })
    expect(stateAt('idle', T0 + 31 * MINUTE)).toBe(null)
    // A plain answer and an aborted turn are no finished work, read or not.
    expect(stateAt('idle', T0 + MINUTE, worked({ toolCount: 0 }))).toBe(null)
    expect(stateAt('unread', T0 + MINUTE, worked({ toolCount: 0 }))).toBe(null)
    expect(stateAt('unread', T0 + MINUTE, worked({ isAborted: true }))).toBe(null)
    // No turn under the mod yet: nothing finished to show.
    expect(appStateOf(app({ state: 'idle' }), null, joined(T0), at(T0))).toBe(null)
  })

  test('unread stays listed past 30 minutes, until read or cleared', () => {
    const stateAt = (state: AppSession['state'], now: number, dismissedAt = 0) =>
      appStateOf(app({ state }), null, joined(now, { turn: worked() }), at(now, { dismissedAt }))
    expect(stateAt('unread', T0 + 29 * MINUTE)).toEqual({ state: 'done', isUnread: true })
    expect(stateAt('unread', T0 + 5 * 60 * MINUTE)).toEqual({ state: 'done', isUnread: true })
    // Looked at: the 30 minutes apply again.
    expect(stateAt('idle', T0 + 5 * 60 * MINUTE)).toBe(null)
    // × clears it like any finished row.
    expect(stateAt('unread', T0 + 5 * 60 * MINUTE, T0 + MINUTE)).toBe(null)

    // Without a record the app's last activity stands for the end.
    const late = T0 + 5 * 60 * MINUTE
    const rows = buildBoard(at(late, { app: [app({ state: 'unread' })], sessions: null }))
    expect(rows.map(r => [r.state, r.isUnread, r.sinceMin])).toEqual([['done', true, 300]])
    expect(unreadCount(rows)).toBe(1)
    expect(statusLine(rows)).toBe('🟢1')
    expect(buildBoard(at(late, { app: [app({ state: 'unread' })], sessions: null, dismissedAt: T0 + MINUTE }))).toEqual([])
  })

  test('a record newer than the app was asked knows better', () => {
    // Asked at T0, when the turn had not begun; the list is reused until it is due again.
    const started = joined(T0 + 3 * SECOND, { turn: turn({ startedAt: T0 + 2 * SECOND, lastActivityAt: T0 + 2 * SECOND }) })
    const stale = input({ now: T0 + 3 * SECOND, appAt: T0 })
    expect(appStateOf(app({ state: 'idle' }), null, started, stale)?.state).toBe('running')
    expect(appStateOf(app({ state: 'needs_input' }), null, started, stale)?.state).toBe('running')
    // Asked after the turn's last sign of life, and the app calls it idle: the end was missed.
    const quiet = joined(T0 + MINUTE, { turn: turn() })
    expect(appStateOf(app({ state: 'idle' }), null, quiet, at(T0 + MINUTE))).toBe(null)
    expect(appStateOf(app({ state: 'unread' }), null, quiet, at(T0 + MINUTE))).toEqual({ state: 'done', isUnread: true })
  })

  test('a session follows the one it sits under within a section', () => {
    const rows = buildBoard(
      at(T0, {
        app: [
          app({ sessionId: 'local_p', title: 'Zeta plan' }),
          app({ sessionId: 'local_c1', title: 'Alpha step', parentId: 'local_p', name: 'a-1' }),
          app({ sessionId: 'local_g', title: 'Beta sub-step', parentId: 'local_c1' }),
          app({ sessionId: 'local_o', title: 'Middle' }),
          // Its parent waits, in another section: ordered as any other row.
          app({ sessionId: 'local_w', title: 'Waiting parent', state: 'needs_input' }),
          app({ sessionId: 'local_c2', title: 'Aardvark', parentId: 'local_w' }),
          // Its parent is not on the board at all.
          app({ sessionId: 'local_c3', title: 'Orphan', parentId: 'local_gone' }),
        ],
        sessions: null,
      }),
    )
    const { urgent, working } = sectionsOf(rows)
    expect(urgent.map(r => r.title)).toEqual(['Waiting parent'])
    expect(working.map(r => r.title)).toEqual(['Aardvark', 'Middle', 'Orphan', 'Zeta plan', 'Alpha step', 'Beta sub-step'])
    expect(working.find(r => r.title === 'Alpha step')?.name).toBe('a-1')
    expect(working.find(r => r.title === 'Alpha step')?.parentId).toBe('local_p')
    // Two that name each other keep their order rather than vanish.
    const loop = rows.filter(r => r.title === 'Middle' || r.title === 'Orphan')
    const [a, b] = loop
    const tied = a === undefined || b === undefined ? [] : [{ ...a, parentId: b.hostSessionId }, { ...b, parentId: a.hostSessionId }]
    expect(nestRows(tied).map(r => r.title)).toEqual(['Middle', 'Orphan'])
  })

  test('a toast for a session that fails, once', () => {
    const working = buildBoard(at(T0, { app: [app()], sessions: null }))
    const failed = buildBoard(at(T0, { app: [app({ state: 'failed' })], sessions: null }))
    expect(transitions(statesOf(working), failed).map(t => t.kind)).toEqual(['failed'])
    expect(transitions(statesOf(failed), failed)).toEqual([])
    const unread = buildBoard(at(T0, { app: [app({ state: 'unread' })], sessions: null }))
    expect(transitions(statesOf(working), unread).map(t => t.kind)).toEqual(['done'])
    expect(transitions(statesOf(unread), unread)).toEqual([])
  })

  test('a record carries its app id through parsing, and one without still parses', () => {
    expect(parseModRecord(JSON.stringify(record({ appId: 'local_abc' })))?.appId).toBe('local_abc')
    expect(parseModRecord(JSON.stringify(record()))?.appId).toBe(undefined)
  })
})
