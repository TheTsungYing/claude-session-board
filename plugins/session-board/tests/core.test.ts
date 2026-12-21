import { describe, expect, test } from 'claude-code/testing'

import type { ModRecord, SessionEntry, TurnRecord } from '../types'
import {
  MINUTE,
  SECOND,
  actionOf,
  actionText,
  assignColors,
  bandOf,
  bandRows,
  fit,
  fitParts,
  buildBoard,
  countsText,
  endedTaskIds,
  hoverText,
  lineDelta,
  metaText,
  newRecord,
  newTurn,
  parseBoardArgs,
  parseModRecord,
  parsePids,
  parseSessionEntry,
  parseSettings,
  phaseBar,
  phaseBarSvg,
  phaseOf,
  progressOf,
  projectFromGitDir,
  projectOf,
  readConfig,
  restText,
  sectionsOf,
  sharedProjects,
  staleFiles,
  startTurn,
  stateOf,
  statesOf,
  statusLine,
  stuckChoices,
  tempPathOf,
  transitions,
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
