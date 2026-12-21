import { describe, expect, test } from 'claude-code/testing'

import type { AppSession, BoardRow, Language, ModRecord } from '../types'
import type { Group, Tags } from '../hooks/core'
import {
  AGENT_LINES,
  BAR_CELLS,
  INDENT_CELLS,
  MAX_INDENT_LEVELS,
  MINUTE,
  READ_ASK_MS,
  READ_SETTLE_MS,
  UNREAD_SHOWN_MIN,
  actionLine,
  agentLines,
  barSvg,
  branchedProjects,
  buildBoard,
  countHeading,
  doneHeading,
  doneHoverText,
  doneLine,
  groupsOf,
  headerLine,
  headerParts,
  hoverLine,
  hoverText,
  latestFirst,
  pendingSeen,
  placeOf,
  placeRows,
  readAskAt,
  sectionsOf,
  statesProject,
  statusLine,
  textWidth,
  titleParts,
  urgentLine,
  urgentText,
  withSeen,
  workingLine,
} from '../hooks/core'
import { STRINGS } from '../hooks/i18n'

const T0 = 1_700_000_000_000

const app = (id: string, over: Partial<AppSession> = {}): AppSession => ({
  sessionId: `local_${id}`,
  title: id,
  cwd: 'D:\\Code\\erp',
  pid: 1,
  live: true,
  isArchived: false,
  state: 'working',
  lastActivityAt: T0,
  link: null,
  name: null,
  parentId: null,
  ...over,
})

/** The board the app's list alone gives. */
const boardOf = (apps: AppSession[], selfAppId: string | null = null): BoardRow[] =>
  buildBoard({
    app: apps,
    appAt: T0,
    selfAppId,
    sessions: null,
    records: [],
    alive: null,
    selfId: 'self',
    now: T0,
    stuckMs: 10 * MINUTE,
    dismissedAt: 0,
  })

/** Title, depth and indent of each row of a section, as drawn. */
const placedOf = (rows: readonly BoardRow[]) => placeRows(rows).map(p => [p.row.title, p.depth, p.indent])

/** A section's groups as drawn: the header's title, or null, then each row's title and depth. */
const drawnOf = (groups: Group[]) => groups.map(g => [g.header?.title ?? null, ...g.rows.map(p => `${p.depth} ${p.row.title}`)])

/** A running row to cut lines of. */
const working = (over: Partial<BoardRow> = {}): BoardRow => {
  const [row] = boardOf([app('row', { title: 'Invoice export' })])
  if (row === undefined) throw new Error('no row')
  return { ...row, state: 'running', phase: 'implement', ...over }
}

/** The pane's widths in cells, as `bodyColumns` less its margin, at 40, 55 and 80 columns. */
const WIDTHS = [38, 53, 78]
/** No indent, one level, two. */
const INDENTS = [0, INDENT_CELLS, MAX_INDENT_LEVELS * INDENT_CELLS]
const LANGUAGES: Language[] = ['en', 'zh-TW']

describe('nesting', () => {
  for (const [section, state] of [
    ['working', 'working'],
    ['urgent', 'needs_input'],
    ['done', 'unread'],
  ] as const) {
    test(`a child sits one level under its parent among the ${section} rows`, () => {
      const rows = boardOf([
        app('p', { title: 'Parent', state }),
        app('c', { title: 'Child', state, parentId: 'local_p' }),
        app('o', { title: 'Other', state }),
      ])
      expect(placedOf(sectionsOf(rows)[section])).toEqual([
        ['Other', 0, 0],
        ['Parent', 0, 0],
        ['Child', 1, INDENT_CELLS],
      ])
    })
  }

  test('a grandchild sits two levels in, and a deeper one no further', () => {
    const rows = boardOf([
      app('p', { title: 'Parent' }),
      app('c', { title: 'Child', parentId: 'local_p' }),
      app('g', { title: 'Grandchild', parentId: 'local_c' }),
      app('gg', { title: 'Great-grandchild', parentId: 'local_g' }),
    ])
    expect(placedOf(sectionsOf(rows).working)).toEqual([
      ['Parent', 0, 0],
      ['Child', 1, 2],
      ['Grandchild', 2, 4],
      ['Great-grandchild', 3, 4],
    ])
  })

  test('a session and the rows under it make one group', () => {
    const rows = boardOf([
      app('p', { title: 'Parent' }),
      app('c1', { title: 'Child one', parentId: 'local_p' }),
      app('c2', { title: 'Child two', parentId: 'local_p' }),
      app('g', { title: 'Grandchild', parentId: 'local_c1' }),
      app('o', { title: 'Other' }),
    ])
    expect(drawnOf(groupsOf(sectionsOf(rows).working))).toEqual([
      [null, '0 Other'],
      [null, '0 Parent', '1 Child one', '2 Grandchild', '1 Child two'],
    ])
    // A board with no nesting: every row its own group, as before.
    expect(drawnOf(groupsOf(boardOf([app('a'), app('b')])))).toEqual([[null, '0 a'], [null, '0 b']])
  })

  test('two rows that name each other are drawn once each', () => {
    const [a, b] = boardOf([app('a', { parentId: 'local_b' }), app('b', { parentId: 'local_a' })])
    expect(placedOf(sectionsOf(a === undefined || b === undefined ? [] : [a, b]).working)).toEqual([
      ['a', 0, 0],
      ['b', 1, 2],
    ])
  })
})

/** No branch, no marks. */
const BARE: Tags = { branch: null, marks: '' }
const BRANCHES = ['main', 'feature/2026_12_21_新增匯出報表功能']

describe('where a row is', () => {
  test('the branch gives way before the project name, cut and then left out', () => {
    const tags: Tags = { branch: 'feature/2026_12_21_新增匯出報表功能', marks: ' · here' }
    expect(placeOf('internal-toolkit', tags, 80)).toEqual({ project: 'internal-toolkit', tags: ' · feature/2026_12_21_新增匯出報表功能 · here' })
    expect(placeOf('internal-toolkit', tags, 53)).toEqual({ project: 'internal-toolkit', tags: ' · feature/2026_12_21_新增匯… · here' })
    expect(placeOf('internal-toolkit', tags, 34)).toEqual({ project: 'internal-toolkit', tags: ' · feature… · here' })
    // No room for a branch worth reading: it goes, the project is whole.
    expect(placeOf('internal-toolkit', tags, 30)).toEqual({ project: 'internal-toolkit', tags: ' · here' })
    expect(placeOf('internal-toolkit', tags, 23)).toEqual({ project: 'internal-toolkit', tags: ' · here' })
    // Only now is the project shortened.
    expect(placeOf('internal-toolkit', tags, 20)).toEqual({ project: 'internal-too…', tags: ' · here' })
    expect(placeOf('erp', BARE, 20)).toEqual({ project: 'erp', tags: '' })
  })

  test('fits every width, and never shortens the project while any of the branch shows', () => {
    for (const project of ['erp', 'internal-toolkit', 'claude-session-board']) {
      for (const branch of BRANCHES) {
        for (const marks of ['', ' · 這裡 · 未讀']) {
          for (let cols = 0; cols <= 80; cols++) {
            const place = placeOf(project, { branch, marks }, cols)
            const where = `${project} ${branch} ${cols}`
            expect([where, textWidth(place.project + place.tags) <= cols]).toEqual([where, true])
            const hasBranch = place.tags.includes(branch.slice(0, 3))
            expect([where, hasBranch && place.project !== project]).toEqual([where, false])
          }
        }
      }
    }
  })
})

describe("a working row's second line", () => {
  const STEPS = ['Add the CSV writer and the header row to the export', '把匯出的 CSV 寫入器和標題列加進發票匯出流程']
  const PROJECTS = ['erp', 'claude-session-board']
  const lineWidth = (line: ReturnType<typeof workingLine>) =>
    textWidth(line.project + line.tags + line.sep + line.detail) + line.barCells

  test('fits every width, language and indent, and never cuts the count or the bar', () => {
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const planStep of STEPS) {
            for (const project of PROJECTS) {
              for (const tags of [BARE, { branch: 'main', marks: '' }, { branch: BRANCHES[1] ?? '', marks: ` · ${s.here}` }]) {
                const row = working({ project, planAt: 12, planTotal: 30, planStep, agentsDone: 1, agentsTotal: 2 })
                const line = workingLine(row, s, tags, cols - indent, true)
                const where = `${language} ${cols} ${indent} ${project} ${tags.branch} ${planStep}`
                expect([where, lineWidth(line) <= cols - indent]).toEqual([where, true])
                expect([where, line.detail.startsWith(' 12/30')]).toEqual([where, true])
                expect([where, line.barCells]).toEqual([where, BAR_CELLS])
                // From 55 columns up the step and the branch gave way and the project is whole,
                // unless a mark and the agents both stay beside it.
                if (cols >= 53 && tags.marks === '') expect([where, line.project]).toEqual([where, project])
              }
            }
          }
        }
      }
    }
  })

  test('the step text gives way first, then the branch, then the project name', () => {
    const s = STRINGS.en
    const row = working({
      project: 'claude-session-board',
      planAt: 2,
      planTotal: 5,
      planStep: 'Add the CSV writer and the header row',
      agentsDone: 1,
      agentsTotal: 2,
    })
    const main: Tags = { branch: 'main', marks: '' }
    // Room for all of it.
    expect(workingLine(row, s, main, 100, true)).toEqual({
      project: 'claude-session-board',
      tags: ' · main',
      sep: ' · ',
      detail: ' 2/5 Add the CSV writer and the header row · agents 1/2',
      barCells: 6,
    })
    // The step is cut; the project and the branch are whole.
    expect(workingLine(row, s, main, 60, true)).toEqual({
      project: 'claude-session-board',
      tags: ' · main',
      sep: ' · ',
      detail: ' 2/5 Add t… · agents 1/2',
      barCells: 6,
    })
    // No room for a step worth reading: it goes.
    expect(workingLine(row, s, main, 53, true)).toEqual({
      project: 'claude-session-board',
      tags: ' · main',
      sep: ' · ',
      detail: ' 2/5 · agents 1/2',
      barCells: 6,
    })
    // Then the branch.
    expect(workingLine(row, s, main, 48, true)).toEqual({
      project: 'claude-session-board',
      tags: '',
      sep: ' · ',
      detail: ' 2/5 · agents 1/2',
      barCells: 6,
    })
    // Then the project, to a few cells; then the agents go.
    expect(workingLine(row, s, main, 38, true)).toEqual({ project: 'claude-sess…', tags: '', sep: ' · ', detail: ' 2/5 · agents 1/2', barCells: 6 })
    expect(workingLine(row, s, main, 32, true)).toEqual({ project: 'claud…', tags: '', sep: ' · ', detail: ' 2/5 · agents 1/2', barCells: 6 })
    expect(workingLine(row, s, main, 24, true)).toEqual({ project: 'claude-ses…', tags: '', sep: ' · ', detail: ' 2/5', barCells: 6 })
  })

  test('a long branch keeps a dozen cells while a step shows, and the rest once it is gone', () => {
    const s = STRINGS['zh-TW']
    const row = working({ project: 'example-user', planAt: 1, planTotal: 8, planStep: '讀 notes.md 與相關的設計文件' })
    const tags: Tags = { branch: BRANCHES[1] ?? '', marks: '' }
    expect(workingLine(row, s, { branch: 'main', marks: '' }, 53, true)).toEqual({
      project: 'example-user',
      tags: ' · main',
      sep: ' · ',
      detail: ' 1/8 讀 notes.md 與相關…',
      barCells: 6,
    })
    expect(workingLine(row, s, tags, 53, true)).toEqual({
      project: 'example-user',
      tags: ' · feature/202…',
      sep: ' · ',
      detail: ' 1/8 讀 notes.md…',
      barCells: 6,
    })
    expect(workingLine(row, s, tags, 38, true)).toEqual({ project: 'example-user', tags: ' · feature/2…', sep: ' · ', detail: ' 1/8', barCells: 6 })
  })

  test('a CJK step is cut by cells, in an indented row too', () => {
    const s = STRINGS['zh-TW']
    const row = working({ project: 'erp', planAt: 2, planTotal: 5, planStep: '把匯出的寫入器和標題列加進發票匯出流程', agentsDone: 1, agentsTotal: 2 })
    const flat = workingLine(row, s, BARE, 53, true)
    const nested = workingLine(row, s, BARE, 53 - 4, true)
    expect(flat.detail).toBe(' 2/5 把匯出的寫入器和標題列加… · 代理 1/2')
    expect(nested.detail).toBe(' 2/5 把匯出的寫入器和標題… · 代理 1/2')
    expect([lineWidth(flat) <= 53, lineWidth(nested) <= 49]).toEqual([true, true])
    expect([flat.project, nested.project]).toEqual(['erp', 'erp'])
  })

  test('a row with no task list keeps its phase, and loses the agents only when nothing else is left', () => {
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      const row = working({ project: 'claude-session-board', agentsDone: 1, agentsTotal: 2 })
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          const line = workingLine(row, s, BARE, cols - indent, true)
          expect(lineWidth(line) <= cols - indent).toBe(true)
          expect(line.detail).toBe(` ${s.steps.implement} · ${s.agents(1, 2)}`)
        }
      }
      expect(workingLine(row, s, BARE, 20, true).detail).toBe(` ${s.steps.implement}`)
    }
  })
})

describe('the other lines', () => {
  const ASKS = ['Commit the export and open a pull request for it?', '要不要把匯出功能提交並開一個 pull request？']

  test("a finished row's question gives way first, then its branch, and its project last", () => {
    for (const cols of WIDTHS) {
      for (const indent of INDENTS) {
        for (const ask of ASKS) {
          for (const branch of [null, ...BRANCHES]) {
            const row = working({ state: 'done', project: 'claude-session-board', ask })
            const line = doneLine(row, { branch, marks: ' · unread' }, cols - indent)
            expect(textWidth(line.place + line.ask) <= cols - indent).toBe(true)
            expect(line.place.startsWith('claude-session-board')).toBe(true)
            expect(line.place.endsWith(' · unread')).toBe(true)
          }
        }
      }
    }
    const row = working({ state: 'done', project: 'erp', ask: ASKS[0] ?? '' })
    expect(doneLine(row, BARE, 30)).toEqual({ place: 'erp', ask: ' · Commit the export and o…' })
    expect(doneLine(row, { branch: BRANCHES[1] ?? '', marks: '' }, 53)).toEqual({
      place: 'erp · feature/202…',
      ask: ' · Commit the export and open a pu…',
    })
    // Nothing of the question fits: the branch has the room.
    expect(doneLine(row, { branch: 'main', marks: '' }, 12)).toEqual({ place: 'erp · main', ask: '' })
    expect(doneLine(working({ state: 'done', project: 'erp', ask: null }), BARE, 30)).toEqual({ place: 'erp', ask: '' })
  })

  test('a row that needs you says why on a line of its own, whatever the reason', () => {
    const tags: Tags = { branch: BRANCHES[1] ?? '', marks: '' }
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      const rows = [
        working({ state: 'waiting', isBlocked: true, ask: ASKS[0] ?? '' }),
        working({ state: 'waiting', isBlocked: true, ask: ASKS[1] ?? '' }),
        working({ state: 'waiting', waitingTool: 'Bash' }),
        working({ state: 'waiting', waitingFor: 'input needed' }),
        working({ state: 'failed' }),
      ]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const row of rows) {
            const line = urgentLine({ ...row, project: 'internal-toolkit' }, s, tags, cols - indent)
            expect(textWidth(line.project + line.tags) <= cols - indent).toBe(true)
            expect(textWidth(line.reason) <= cols - indent).toBe(true)
            // The project is whole, and the reason has the line to itself.
            expect(line.project).toBe('internal-toolkit')
            expect(line.reason.startsWith(urgentText(row, s).slice(0, 8))).toBe(true)
          }
        }
      }
    }
    const asked = working({ state: 'waiting', isBlocked: true, project: 'internal-toolkit', ask: '要照建議把匯出按鈕加到報表首頁嗎？' })
    expect(urgentLine(asked, STRINGS['zh-TW'], tags, 53)).toEqual({
      project: 'internal-toolkit',
      tags: ' · feature/2026_12_21_新增匯出報表功…',
      reason: '要照建議把匯出按鈕加到報表首頁嗎？',
    })
    expect(urgentLine(asked, STRINGS['zh-TW'], tags, 20).reason).toBe('要照建議把匯出按鈕…')
  })

  test('the hover line fits with a recap', () => {
    const recaps = ['The export is in and its tests pass.', '匯出功能已完成，測試全部通過。']
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const recap of recaps) {
            const row = working({ state: 'done', branch: 'feat-invoice', elapsedMin: 12, added: 120, removed: 34, recap })
            const line = hoverLine(row, s, cols - indent)
            expect(line?.hasSteps).toBe(false)
            expect(textWidth(line?.text ?? '') <= cols - indent).toBe(true)
          }
        }
      }
    }
    const row = working({ state: 'done', branch: 'main', elapsedMin: 3, recap: 'Done.' })
    expect(hoverText(row, STRINGS.en)).toBe('main · took 3m · Done.')
    expect(hoverLine(working({ phase: null }), STRINGS.en, 53)).toBe(null)
  })

  test('the hover line leaves the phases out where they do not fit', () => {
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      const steps = textWidth(['explore', 'implement', 'verify', 'wrapup'].map(p => s.steps[p as 'explore']).join(' › '))
      const row = working({ branch: 'feat-invoice', added: 3, removed: 1 })
      for (const cols of [20, ...WIDTHS]) {
        for (const indent of INDENTS) {
          const line = hoverLine(row, s, cols - indent)
          expect(line?.hasSteps).toBe(steps <= cols - indent)
          expect((line?.hasSteps === true ? steps : 0) + textWidth(line?.text ?? '') <= cols - indent).toBe(true)
        }
      }
    }
    // A task list's bar already says how far the row got.
    expect(hoverLine(working({ planAt: 1, planTotal: 3, branch: 'main' }), STRINGS.en, 78)).toEqual({ hasSteps: false, text: 'main' })
    expect(hoverLine(working({ branch: 'main' }), STRINGS.en, 78)).toEqual({ hasSteps: true, text: ' · main' })
  })
})

describe('subagents on hover', () => {
  const agent = (id: string, over: Partial<BoardRow['agents'][number]> = {}): BoardRow['agents'][number] => ({
    id,
    parentId: null,
    description: `Agent ${id}`,
    label: `Agent ${id}`,
    status: 'running',
    isDone: false,
    ...over,
  })

  test('lists those still running, a nested one after its parent and a step in', () => {
    const row = working({
      agents: [
        agent('a1'),
        agent('a2', { isDone: true, status: 'completed' }),
        agent('a3'),
        agent('n1', { parentId: 'a1', label: 'Reading the tests' }),
        // Its parent is done: it is listed at the edge.
        agent('n2', { parentId: 'a2' }),
      ],
    })
    expect(agentLines(row, 53, 10)).toEqual([
      { text: 'Agent a1', indent: 0 },
      { text: 'Reading the tests', indent: INDENT_CELLS },
      { text: 'Agent a3', indent: 0 },
      { text: 'Agent n2', indent: 0 },
    ])
  })

  test('stops at three lines and counts the rest on the last', () => {
    const row = working({ agents: ['a1', 'a2', 'a3', 'a4', 'a5'].map(id => agent(id)) })
    expect(AGENT_LINES).toBe(3)
    expect(agentLines(row, 53).map(l => l.text)).toEqual(['Agent a1', 'Agent a2', 'Agent a3 +2'])
    expect(agentLines({ ...row, agents: row.agents.slice(0, 3) }, 53).map(l => l.text)).toEqual(['Agent a1', 'Agent a2', 'Agent a3'])
  })

  test('cuts each line to its cells, the count kept', () => {
    const long = '檢查發票匯出流程裡所有會用到四捨五入的地方並整理成清單'
    const row = working({
      agents: [agent('a1', { label: long }), agent('n1', { parentId: 'a1', label: long }), agent('a3', { label: long }), agent('a4')],
    })
    for (const cols of WIDTHS) {
      for (const indent of INDENTS) {
        const lines = agentLines(row, cols - indent)
        expect(lines.map(l => textWidth(l.text) + l.indent <= cols - indent)).toEqual([true, true, true])
        expect(lines.at(-1)?.text.endsWith(' +1')).toBe(true)
      }
    }
  })

  test('says nothing for a row with none running', () => {
    expect(agentLines(working(), 53)).toEqual([])
    expect(agentLines(working({ agents: [agent('a1', { isDone: true })] }), 53)).toEqual([])
  })
})

describe('the session the pane belongs to', () => {
  const titles = (rows: readonly BoardRow[]) => {
    const { urgent, working, done, fresh, folded } = sectionsOf(rows)
    return [urgent, working, done, fresh, folded].map(section => section.map(r => r.title))
  }
  const all = () =>
    boardOf([
      app('a', { state: 'needs_input' }),
      app('b', { state: 'failed' }),
      app('c', { state: 'working' }),
      app('d', { state: 'unread' }),
    ])

  test('has no row in any section, whatever its state', () => {
    const rows = all()
    expect(titles(rows)).toEqual([['a', 'b'], ['c'], ['d'], ['d'], []])
    for (const mine of ['a', 'b', 'c', 'd']) {
      const board = rows.map(r => ({ ...r, isSelf: r.title === mine }))
      expect(titles(board).flat().includes(mine)).toBe(false)
      // The others stay where they were.
      expect(titles(board).flat().length).toBe(titles(rows).flat().length - (mine === 'd' ? 2 : 1))
    }
  })

  test('is counted by the status line while it works or has finished, not while it needs you', () => {
    const rows = all()
    const mine = (title: string) => rows.map(r => ({ ...r, isSelf: r.title === title }))
    expect(statusLine(rows)).toBe('🔴1 ❌1 🟡1 🟢1')
    expect(statusLine(mine('a'))).toBe('❌1 🟡1 🟢1')
    expect(statusLine(mine('b'))).toBe('🔴1 🟡1 🟢1')
    expect(statusLine(mine('c'))).toBe('🔴1 ❌1 🟡1 🟢1')
    expect(statusLine(mine('d'))).toBe('🔴1 ❌1 🟡1 🟢1')
  })

  test('running, it stands as the header of the rows it started', () => {
    const rows = boardOf(
      [
        app('self', { title: 'Orchestrate the refresh', state: 'working' }),
        app('a', { title: 'Batch one', parentId: 'local_self' }),
        app('b', { title: 'Batch two', parentId: 'local_self' }),
        app('o', { title: 'Another' }),
      ],
      'local_self',
    )
    expect(rows.find(r => r.isSelf)?.state).toBe('running')
    const groups = groupsOf(sectionsOf(rows).working)
    expect(drawnOf(groups)).toEqual([[null, '0 Another'], ['Orchestrate the refresh', '1 Batch one', '1 Batch two']])
    expect(groups[1]?.header?.isSelf).toBe(true)
  })
})

describe('the latest action', () => {
  const ACTIONS = ['Bash: Rebuild and diff index.html before/after label move', 'Bash：重建 index.html 並比對標籤移動前後的差異']
  const plan = { planAt: 2, planTotal: 7, planStep: 'Move the labels' }

  test('waits for the pointer on a row whose second line names its step', () => {
    const row = working({ action: 'Edit core.ts', actionMin: 0 })
    const s = STRINGS.en
    expect(actionLine({ ...row, ...plan }, s, 53, true)).toEqual({ text: 'Edit core.ts (just now)', isOnHover: true })
    // No task list: the action is the only word on what the row does.
    expect(actionLine(row, s, 53, true)).toEqual({ text: 'Edit core.ts (just now)', isOnHover: false })
    // Stuck: where it stopped is the point.
    expect(actionLine({ ...row, ...plan, state: 'stuck', sinceMin: 12 }, s, 53, true)).toEqual({ text: 'Edit core.ts', isOnHover: false })
    // No hover on the surface: every row keeps the line.
    expect(actionLine({ ...row, ...plan }, s, 53, false)).toEqual({ text: 'Edit core.ts (just now)', isOnHover: false })
    expect(actionLine(working({ action: null }), s, 53, true)).toBe(null)
  })

  test("a subagent's word follows the same rule, and is left to the hover's own list", () => {
    const row = working({ action: 'Reading the order flow', actionMin: null, isAgentAction: true })
    expect(actionLine(row, STRINGS['zh-TW'], 53, true)).toEqual({ text: '代理：Reading the order flow', isOnHover: false })
    expect(actionLine({ ...row, ...plan }, STRINGS['zh-TW'], 53, true)).toBe(null)
    expect(actionLine({ ...row, ...plan, state: 'stuck' }, STRINGS.en, 53, true)).toEqual({ text: 'agent: Reading the order flow', isOnHover: false })
    expect(actionLine({ ...row, ...plan }, STRINGS.en, 53, false)).toEqual({ text: 'agent: Reading the order flow', isOnHover: false })
  })

  test('fits every width, language and indent, at rest and on hover', () => {
    const cases: Partial<BoardRow>[] = [{}, plan, { ...plan, state: 'stuck' }, { isAgentAction: true, actionMin: null }]
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const action of ACTIONS) {
            for (const over of cases) {
              const line = actionLine(working({ action, actionMin: 3, ...over }), s, cols - indent, true)
              expect(textWidth(line?.text ?? '') <= cols - indent).toBe(true)
              expect(line?.text.startsWith(over.isAgentAction === true ? s.agentAction('').trimEnd() : 'Bash')).toBe(true)
            }
          }
        }
      }
    }
    expect(actionLine(working({ action: ACTIONS[1] ?? '', actionMin: 0, ...plan }), STRINGS['zh-TW'], 38, true)?.text).toBe(
      'Bash：重建 index.html 並比對標籤移動…',
    )
  })
})

describe('the finished section', () => {
  const finished = (oldMin: number | null = 60) => {
    const rows = boardOf([
      app('p', { title: 'Plan', state: 'unread' }),
      app('c', { title: 'Child', state: 'unread', parentId: 'local_p' }),
      app('u', { title: 'Unread', state: 'unread' }),
      app('o', { title: 'Old', state: 'unread' }),
      app('r', { title: 'Read', state: 'unread' }),
      app('w', { title: 'Working' }),
    ])
    // Looked at since: the parent and one other, the latest of all. One was left unread long ago.
    return rows.map(r => ({
      ...r,
      isUnread: r.state === 'done' && r.title !== 'Plan' && r.title !== 'Read',
      sinceMin: r.title === 'Read' ? 0 : r.title === 'Old' ? oldMin : 5,
    }))
  }

  test('keeps in view the unread rows that finished within the hour, and folds the rest', () => {
    expect(UNREAD_SHOWN_MIN).toBe(60)
    const { done, fresh, folded } = sectionsOf(finished())
    expect(done.map(r => r.title)).toEqual(['Read', 'Plan', 'Child', 'Unread', 'Old'])
    expect(fresh.map(r => r.title)).toEqual(['Child', 'Unread'])
    // The read ones and the old unread one, by the order they had; it is unread still.
    expect(folded.map(r => [r.title, r.isUnread])).toEqual([['Read', false], ['Plan', false], ['Old', true]])
    // A parent that was read stands as a header over its unread child.
    expect(drawnOf(groupsOf(fresh))).toEqual([['Plan', '1 Child'], [null, '0 Unread']])
    expect(drawnOf(groupsOf(folded))).toEqual([[null, '0 Read'], [null, '0 Plan'], [null, '0 Old']])
    // A minute short of the hour it is in view; with no time known it is not.
    expect(sectionsOf(finished(59)).fresh.map(r => r.title)).toEqual(['Child', 'Unread', 'Old'])
    expect(sectionsOf(finished(null)).fresh.map(r => r.title)).toEqual(['Child', 'Unread'])
  })

  test('nests an unread child under its unread parent', () => {
    const rows = boardOf([app('p', { title: 'Plan', state: 'unread' }), app('c', { title: 'Child', state: 'unread', parentId: 'local_p' })])
    expect(drawnOf(groupsOf(sectionsOf(rows).fresh))).toEqual([[null, '0 Plan', '1 Child']])
  })

  test('its heading counts every unread row, and offers the toggle only where a row is folded', () => {
    const en = STRINGS.en
    const zh = STRINGS['zh-TW']
    expect(doneHeading(4, 1, false, en)).toEqual({ text: 'Finished 4 · 1 unread ▸', canToggle: true })
    expect(doneHeading(4, 1, true, zh)).toEqual({ text: '已完成 4 · 1 未讀 ▾', canToggle: true })
    // Nothing unread: as it was.
    expect(doneHeading(3, 0, false, zh)).toEqual({ text: '已完成 3 ▸', canToggle: true })
    // Everything unread and lately: all of it shows already.
    expect(doneHeading(2, 2, false, en)).toEqual({ text: 'Finished 2 · 2 unread', canToggle: false })
    expect(doneHeading(2, 2, true, zh, 0)).toEqual({ text: '已完成 2 · 2 未讀', canToggle: false })
    // An unread row folded for its age still counts as unread, and waits behind the toggle.
    expect(doneHeading(5, 4, false, zh, 3)).toEqual({ text: '已完成 5 · 4 未讀 ▸', canToggle: true })
    expect(doneHeading(2, 2, false, en, 1)).toEqual({ text: 'Finished 2 · 2 unread ▸', canToggle: true })
    const rows = finished()
    const { done, folded } = sectionsOf(rows)
    expect(doneHeading(done.length, done.filter(r => r.isUnread).length, false, en, folded.length).text).toBe('Finished 5 · 3 unread ▸')
    const narrow = WIDTHS[0] ?? 0
    for (const s of [en, zh]) {
      // Beside it: the clear button.
      expect(textWidth(doneHeading(99, 99, true, s, 9).text) + textWidth(s.clearDone) + 2 <= narrow).toBe(true)
      expect(countHeading(s.needsYou, 12)).toBe(`${s.needsYou} 12`)
      expect(textWidth(countHeading(s.inProgress, 120)) <= narrow).toBe(true)
    }
  })

  test("a finished row's hover line says where it is, what it asked and how it summed up", () => {
    const row = working({ state: 'done', project: 'erp', branch: 'main', elapsedMin: 3, added: 12, removed: 4, ask: 'Commit it?', recap: 'Done.' })
    expect(doneHoverText(row, STRINGS.en)).toBe('erp · main · took 3m · +12 −4 · Commit it? · Done.')
    expect(doneHoverText(working({ state: 'done', project: 'erp', elapsedMin: null }), STRINGS['zh-TW'])).toBe('erp')
    expect(hoverLine(row, STRINGS.en, 78)).toEqual({ hasSteps: false, text: 'erp · main · took 3m · +12 −4 · Commit it? · Done.' })
    const long = working({
      state: 'done',
      project: 'example-user.github.io',
      branch: 'feature/2026_12_21_新增匯出報表功能欄位',
      elapsedMin: 14,
      ask: '要不要把匯出功能提交並開一個 pull request？',
      recap: '匯出功能已完成，測試全部通過。',
    })
    for (const language of LANGUAGES) {
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          const line = hoverLine(long, STRINGS[language], cols - indent)
          expect(textWidth(line?.text ?? '') <= cols - indent).toBe(true)
          expect(line?.text.startsWith('example-user.github.io')).toBe(true)
        }
      }
    }
  })
})

describe('the finished section, opened', () => {
  /** How long ago each finished, and whether it was looked at since. */
  const AGES: Record<string, [number, boolean]> = {
    Atlas: [5, true],
    'Atlas notes': [70, false],
    'Batch one': [8, true],
    'Batch two': [120, true],
    'Harbor one': [10, true],
    'Harbor two': [90, true],
    'Harbor three': [100, true],
  }
  const finished = () =>
    boardOf(
      [
        // A row of its own, with a child that was read long ago.
        app('p', { title: 'Atlas', state: 'unread' }),
        app('n', { title: 'Atlas notes', state: 'unread', parentId: 'local_p' }),
        // The pane's own session, and one that is idle: neither has a row.
        app('self', { title: 'Orchestrate', state: 'idle' }),
        app('b1', { title: 'Batch one', state: 'unread', parentId: 'local_self' }),
        app('b2', { title: 'Batch two', state: 'unread', parentId: 'local_self' }),
        app('h', { title: 'Harbor', state: 'idle' }),
        app('h1', { title: 'Harbor one', state: 'unread', parentId: 'local_h' }),
        app('h2', { title: 'Harbor two', state: 'unread', parentId: 'local_h' }),
        app('h3', { title: 'Harbor three', state: 'unread', parentId: 'local_h' }),
      ],
      'local_self',
    ).map(r => ({ ...r, sinceMin: AGES[r.title]?.[0] ?? 0, isUnread: AGES[r.title]?.[1] ?? false }))

  /** No parent heads two groups, and none is both a header and a row. */
  const isOncePerParent = (groups: Group[]) => {
    const heads = groups.flatMap(g => (g.header === null ? [] : [g.header.parentId]))
    const rows = new Set(groups.flatMap(g => g.rows.map(p => p.row.hostSessionId)))
    return new Set(heads).size === heads.length && heads.every(id => !rows.has(id))
  }

  test('folded, lists the unread rows that finished lately, grouped among themselves', () => {
    const groups = latestFirst(groupsOf(sectionsOf(finished()).fresh))
    expect(drawnOf(groups)).toEqual([[null, '0 Atlas'], ['Orchestrate', '1 Batch one'], ['Harbor', '1 Harbor one']])
    expect(isOncePerParent(groups)).toBe(true)
  })

  test('opened, gives each parent one header, or its own row with its children under it', () => {
    const { done, fresh, folded } = sectionsOf(finished())
    const groups = latestFirst(groupsOf(done))
    expect(drawnOf(groups)).toEqual([
      // A row itself: the child folded for its age sits under it, not under a header of its name.
      [null, '0 Atlas', '1 Atlas notes'],
      // Children on both sides of the hour, under one header.
      ['Orchestrate', '1 Batch one', '1 Batch two'],
      ['Harbor', '1 Harbor one', '1 Harbor two', '1 Harbor three'],
    ])
    expect(isOncePerParent(groups)).toBe(true)
    // The two lists drawn one after the other would head a parent twice.
    expect(isOncePerParent([...groupsOf(fresh), ...groupsOf(folded)])).toBe(false)
  })

  test('orders the groups by their latest finish, a group keeping its own order', () => {
    const rows = boardOf([
      app('o', { title: 'Old plan', state: 'unread' }),
      app('c', { title: 'New child', state: 'unread', parentId: 'local_o' }),
      app('m', { title: 'Mid', state: 'unread' }),
      app('z', { title: 'Last', state: 'unread' }),
    ]).map(r => ({ ...r, sinceMin: { 'Old plan': 200, 'New child': 2, Mid: 50, Last: null }[r.title] ?? null }))
    // By its own finish the parent is last, and its group with it.
    expect(drawnOf(groupsOf(sectionsOf(rows).done))).toEqual([[null, '0 Last'], [null, '0 Mid'], [null, '0 Old plan', '1 New child']])
    // By the group's latest finish it is ahead; a finish with no time known counts as just now.
    expect(drawnOf(latestFirst(groupsOf(sectionsOf(rows).done)))).toEqual([[null, '0 Last'], [null, '0 Old plan', '1 New child'], [null, '0 Mid']])
  })

  test('the other sections head a parent once too', () => {
    const rows = boardOf([
      app('p', { title: 'Plan', state: 'needs_input' }),
      app('a', { title: 'A', parentId: 'local_p' }),
      app('b', { title: 'B', state: 'needs_input', parentId: 'local_p' }),
      app('c', { title: 'C', parentId: 'local_p' }),
      app('i', { title: 'Idle', state: 'idle' }),
      app('d', { title: 'D', parentId: 'local_i' }),
      app('e', { title: 'E', state: 'failed', parentId: 'local_i' }),
      app('f', { title: 'F', parentId: 'local_i' }),
      app('g', { title: 'G', parentId: 'local_d' }),
    ])
    const { urgent, working } = sectionsOf(rows)
    expect(drawnOf(groupsOf(urgent))).toEqual([['Idle', '1 E'], [null, '0 Plan', '1 B']])
    expect(drawnOf(groupsOf(working))).toEqual([['Plan', '1 A', '1 C'], ['Idle', '1 D', '2 G', '1 F']])
    expect(isOncePerParent(groupsOf(urgent))).toBe(true)
    expect(isOncePerParent(groupsOf(working))).toBe(true)
  })
})

describe('the project on a finished line', () => {
  const TITLES = ['Offer form', 'Rework the quarterly report export and its tests', '把季報匯出功能重新整理並補上所有測試與文件']
  const PROJECTS = ['erp', 'atlas-web-console', 'claude-session-board']

  test('gives way before the title, and is left out rather than cut to a stub', () => {
    for (const cols of [10, 20, ...WIDTHS]) {
      for (const title of TITLES) {
        for (const project of PROJECTS) {
          const parts = titleParts(title, project, cols)
          expect(textWidth(parts.title + parts.sep + parts.project) <= cols).toBe(true)
          // While any of the project shows, the title is whole.
          expect(parts.project === '' || parts.title === title).toBe(true)
          expect(parts.project === '' || parts.project === project || textWidth(parts.project) >= 6).toBe(true)
          expect(parts.sep).toBe(parts.project === '' ? '' : ' · ')
        }
      }
    }
    expect(titleParts('Offer form', 'erp', 30)).toEqual({ title: 'Offer form', sep: ' · ', project: 'erp' })
    expect(titleParts('Offer form', 'atlas-web-console', 24)).toEqual({ title: 'Offer form', sep: ' · ', project: 'atlas-web-…' })
    expect(titleParts('Offer form', 'atlas-web-console', 17)).toEqual({ title: 'Offer form', sep: '', project: '' })
    expect(titleParts(TITLES[2] ?? '', 'erp', 30)).toEqual({ title: '把季報匯出功能重新整理並補上…', sep: '', project: '' })
    expect(titleParts('Offer form', null, 30)).toEqual({ title: 'Offer form', sep: '', project: '' })
  })

  test("a header there keeps its title too, the mark whole, at every width and language", () => {
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const control of [0, 8]) {
          for (const isSelf of [false, true]) {
            for (const title of TITLES) {
              for (const project of PROJECTS) {
                const parts = headerParts({ parentId: 'local_p', title, isSelf }, project, s, cols, control, true)
                expect(textWidth(parts.title + parts.mark + parts.sep + parts.project) <= cols - control).toBe(true)
                expect(parts.mark).toBe(isSelf ? ` · ${s.here}` : '')
                expect(parts.project === '' || parts.title === title).toBe(true)
              }
            }
          }
        }
      }
    }
    const head = { parentId: 'local_p', title: TITLES[1] ?? '', isSelf: false }
    // In the working section the title gives way first; here the project does.
    expect(headerParts(head, 'erp', STRINGS.en, 38).project).toBe('erp')
    expect(headerParts(head, 'erp', STRINGS.en, 38, 0, true)).toEqual({ title: 'Rework the quarterly report export an…', mark: '', sep: '', project: '' })
    expect(headerParts({ ...head, title: 'Harbor', isSelf: true }, 'erp', STRINGS['zh-TW'], 38, 0, true)).toEqual({
      title: 'Harbor',
      mark: ' · 這裡',
      sep: ' · ',
      project: 'erp',
    })
  })

  test('the second line a question keeps on the terminal leaves the project to the first', () => {
    const row = working({ state: 'done', project: 'erp', ask: 'Commit the export and open a pull request for it?' })
    expect(doneLine(row, BARE, 30, false)).toEqual({ place: '', ask: 'Commit the export and open a …' })
    expect(doneLine(row, { branch: 'main', marks: '' }, 30, false)).toEqual({ place: 'main', ask: ' · Commit the export and …' })
    for (const cols of WIDTHS) {
      for (const indent of INDENTS) {
        const line = doneLine(row, { branch: BRANCHES[1] ?? '', marks: '' }, cols - indent, false)
        expect(textWidth(line.place + line.ask) <= cols - indent).toBe(true)
        expect(line.place.startsWith('erp')).toBe(false)
      }
    }
  })
})

describe("a finished child of the pane's own session, left unread", () => {
  /** How long ago each finished, and whether it was looked at since. */
  const AGES: Record<string, [number, boolean]> = {
    'Fresh top': [4, true],
    'Old child': [189, true],
    'Mast read': [20, false],
    'Mast old': [183, true],
  }
  const apps = (child: Partial<AppSession> = {}) => [
    // The pane's own session, between turns: no row, and the parent of one that finished long ago.
    app('self', { title: 'Orchestrate', state: 'idle' }),
    app('c', { title: 'Old child', state: 'unread', parentId: 'local_self', ...child }),
    app('t', { title: 'Fresh top', state: 'unread' }),
    app('m', { title: 'Mast', state: 'idle' }),
    app('m1', { title: 'Mast read', state: 'unread', parentId: 'local_m' }),
    app('m2', { title: 'Mast old', state: 'unread', parentId: 'local_m' }),
  ]
  const aged = (rows: BoardRow[]) => rows.map(r => ({ ...r, sinceMin: AGES[r.title]?.[0] ?? 0, isUnread: AGES[r.title]?.[1] ?? false }))
  const heading = (rows: BoardRow[], isOpen: boolean) => {
    const { done, folded } = sectionsOf(rows)
    return doneHeading(done.length, done.filter(r => r.isUnread).length, isOpen, STRINGS['zh-TW'], folded.length).text
  }

  test('is under the header that stands for that session, opened, and behind the toggle, folded', () => {
    const rows = aged(boardOf(apps(), 'local_self'))
    const { done, fresh } = sectionsOf(rows)
    // Folded: only the one that finished lately shows; the heading counts all four, three unread.
    expect(drawnOf(latestFirst(groupsOf(fresh)))).toEqual([[null, '0 Fresh top']])
    expect(heading(rows, false)).toBe('已完成 4 · 3 未讀 ▸')
    // Opened: the old child under its parent's header, marked as the pane's own.
    const groups = latestFirst(groupsOf(done))
    expect(drawnOf(groups)).toEqual([[null, '0 Fresh top'], ['Mast', '1 Mast read', '1 Mast old'], ['Orchestrate', '1 Old child']])
    expect(groups[2]?.header).toEqual({ parentId: 'local_self', title: 'Orchestrate', isSelf: true })
    expect(groups[2]?.rows[0]?.row.isUnread).toBe(true)
    expect(heading(rows, true)).toBe('已完成 4 · 3 未讀 ▾')
    // The same in a pane that is not the parent's, but for the mark.
    const elsewhere = aged(boardOf(apps(), 'local_t'))
    expect(drawnOf(latestFirst(groupsOf(sectionsOf(elsewhere).done)))).toEqual([['Mast', '1 Mast read', '1 Mast old'], ['Orchestrate', '1 Old child']])
  })

  test('is lost to every board when the list it is read from carries no mark for it', () => {
    // What the session that asked for the list used to write for itself between its asks about itself.
    const record: ModRecord = {
      v: 1,
      sessionId: 'cc-c',
      appId: 'local_c',
      cwd: 'D:\\Code\\erp',
      project: 'erp',
      branch: null,
      startedAt: T0 - 200 * MINUTE,
      heartbeatAt: T0,
      endedAt: null,
      waiting: null,
      state: { status: 'idle', since: T0 - 189 * MINUTE },
      turn: {
        id: 't1',
        text: 'Work',
        startedAt: T0 - 195 * MINUTE,
        endedAt: T0 - 189 * MINUTE,
        isAborted: false,
        lastActivityAt: T0 - 189 * MINUTE,
        toolCount: 41,
        phase: 'wrapup',
        recent: [],
        agents: [],
        added: 0,
        removed: 0,
      },
    }
    const board = (child: Partial<AppSession>) =>
      buildBoard({
        app: apps(child),
        appAt: T0,
        selfAppId: 'local_self',
        sessions: null,
        records: [record],
        alive: null,
        selfId: 'self',
        now: T0,
        stuckMs: 10 * MINUTE,
        dismissedAt: 0,
      })
    const child = (rows: BoardRow[]) => rows.filter(r => r.title === 'Old child').map(r => [r.state, r.isUnread, r.sinceMin])
    // With the app's mark it stays listed, however long ago it finished.
    expect(child(board({ state: 'unread' }))).toEqual([['done', true, 189]])
    // With none, only its record speaks, and that knows nothing of unread: past half an hour it is off the board.
    expect(child(board({ state: null, live: null }))).toEqual([])
  })
})

describe('the branch at rest', () => {
  const on = (title: string, project: string, branch: string | null) => working({ title, project, branch })

  test('shows only where sessions of one project are on different branches', () => {
    // Every session of the project on one branch: the hover line has it.
    expect([...branchedProjects([on('a', 'erp', 'main'), on('b', 'erp', 'main'), on('c', 'kb', 'feat')])]).toEqual([])
    expect([...branchedProjects([on('a', 'erp', 'main'), on('b', 'erp', 'feat'), on('c', 'kb', 'main')])]).toEqual(['erp'])
    // A branch not known tells nothing apart.
    expect([...branchedProjects([on('a', 'erp', 'main'), on('b', 'erp', null)])]).toEqual([])
    expect([...branchedProjects([on('a', 'erp', 'feat')])]).toEqual([])
    expect([...branchedProjects([])]).toEqual([])
  })
})

describe('the project, stated once a group', () => {
  const kb = { cwd: 'D:\\Code\\kb' }
  const flags = (groups: Group[]) => groups.map(g => [g.project, ...g.rows.map(p => `${p.row.title}:${statesProject(g, p)}`)])

  test('goes on the header when its rows share one, and stays on the rows when they do not', () => {
    const same = boardOf([app('p', { title: 'Plan', state: 'idle' }), app('a', { title: 'A', parentId: 'local_p' }), app('b', { title: 'B', parentId: 'local_p' })])
    expect(flags(groupsOf(sectionsOf(same).working))).toEqual([['erp', 'A:false', 'B:false']])
    const mixed = boardOf([app('p', { title: 'Plan', state: 'idle' }), app('a', { title: 'A', parentId: 'local_p' }), app('b', { title: 'B', parentId: 'local_p', ...kb })])
    expect(flags(groupsOf(sectionsOf(mixed).working))).toEqual([[null, 'A:true', 'B:true']])
  })

  test('is on the top row of a group without a header, and on a child of another project', () => {
    const rows = boardOf([
      app('p', { title: 'Plan' }),
      app('a', { title: 'A', parentId: 'local_p' }),
      app('b', { title: 'B', parentId: 'local_p', ...kb }),
      app('g', { title: 'G', parentId: 'local_a' }),
      app('o', { title: 'Other' }),
    ])
    expect(flags(groupsOf(sectionsOf(rows).working))).toEqual([
      ['erp', 'Other:true'],
      ['erp', 'Plan:true', 'A:false', 'G:false', 'B:true'],
    ])
  })

  test("the header's line fits every width with the project, the title giving way first", () => {
    const titles = ['Plan the refresh', 'Refresh the session board for the new release and write it up', '把 session 看板翻新到新版並補上所有測試與文件']
    const projects = ['erp', 'example-user.github.io', 'claude-session-board']
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const control of [0, 8]) {
          for (const isSelf of [false, true]) {
            for (const title of titles) {
              for (const project of projects) {
                const parts = headerParts({ parentId: 'local_p', title, isSelf }, project, s, cols, control)
                expect(textWidth(parts.title + parts.mark + parts.sep + parts.project) <= cols - control).toBe(true)
                expect(parts.mark).toBe(isSelf ? ` · ${s.here}` : '')
                // The project is whole wherever the title can keep a dozen cells beside it.
                expect(parts.project === project || parts.project === '' || textWidth(parts.title) <= 12).toBe(true)
                expect(parts.sep).toBe(parts.project === '' ? '' : ' · ')
              }
            }
          }
        }
      }
    }
    const head = { parentId: 'local_p', title: 'Plan the refresh', isSelf: false }
    expect(headerParts(head, 'erp', STRINGS.en, 53)).toEqual({ title: 'Plan the refresh', mark: '', sep: ' · ', project: 'erp' })
    expect(headerParts(head, null, STRINGS.en, 53)).toEqual({ title: 'Plan the refresh', mark: '', sep: '', project: '' })
    expect(headerParts({ ...head, title: titles[2] ?? '', isSelf: true }, 'erp', STRINGS['zh-TW'], 38)).toEqual({
      title: '把 session 看板翻新到新…',
      mark: ' · 這裡',
      sep: ' · ',
      project: 'erp',
    })
  })

  test('a row whose group stated it opens with its bar, the step given the room', () => {
    const row = working({ project: 'example-user.github.io', planAt: 6, planTotal: 7, planStep: '無頭瀏覽器操作並確認每一個連結都能開啟' })
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const tags of [BARE, { branch: 'main', marks: '' }, { branch: BRANCHES[1] ?? '', marks: ` · ${s.terminal}` }]) {
            const bare = workingLine(row, s, tags, cols - indent, true, false)
            const full = workingLine(row, s, tags, cols - indent, true)
            expect(textWidth(bare.project + bare.tags + bare.sep + bare.detail) + bare.barCells <= cols - indent).toBe(true)
            expect(bare.project).toBe('')
            expect(bare.tags.startsWith(' · ')).toBe(false)
            expect(bare.sep).toBe(bare.tags === '' ? '' : ' · ')
            expect(bare.detail.startsWith(' 6/7')).toBe(true)
            expect(textWidth(bare.detail) >= textWidth(full.detail)).toBe(true)
          }
        }
      }
    }
    expect(workingLine(row, STRINGS['zh-TW'], BARE, 51, true, false)).toEqual({
      project: '',
      tags: '',
      sep: '',
      detail: ' 6/7 無頭瀏覽器操作並確認每一個連結都能開…',
      barCells: BAR_CELLS,
    })
    expect(workingLine(row, STRINGS['zh-TW'], BARE, 51, true).detail).toBe(' 6/7 無頭瀏覽器操作…')
    // A row that needs you: nothing left of the line that says where it is.
    const asked = working({ state: 'waiting', waitingTool: 'Bash' })
    expect(urgentLine(asked, STRINGS.en, BARE, 53, false)).toEqual({ project: '', tags: '', reason: 'waiting for approval: Bash' })
    expect(urgentLine(asked, STRINGS.en, { branch: 'main', marks: '' }, 53, false).tags).toBe('main')
  })
})

describe('an unread session gone to from the pane', () => {
  const PRESS = T0 + 5000
  const apps = [app('u', { state: 'unread' }), app('v', { state: 'unread' }), app('w')]
  const states = (list: AppSession[] | null) => list?.map(one => one.state)

  test('counts as looked at until the app is heard after the press', () => {
    const seen = new Map([['local_u', PRESS]])
    // The list in hand was read before the press, or too soon after it.
    expect(states(withSeen(apps, seen, T0))).toEqual(['idle', 'unread', 'working'])
    expect(states(withSeen(apps, seen, PRESS + READ_SETTLE_MS - 1))).toEqual(['idle', 'unread', 'working'])
    // An answer from after it is believed: still unread, it shows again.
    expect(states(withSeen(apps, seen, PRESS + READ_SETTLE_MS))).toEqual(['unread', 'unread', 'working'])
    expect(withSeen(apps, new Map(), T0)).toBe(apps)
    expect(withSeen(null, seen, T0)).toBe(null)
    // On the board: a session without the mod leaves it, as it will once the app says read.
    const board = (at: number) => boardOf(withSeen(apps, seen, at) ?? []).map(r => r.title)
    expect(board(T0)).toEqual(['w', 'v'])
    expect(board(PRESS + READ_SETTLE_MS)).toEqual(['w', 'u', 'v'])
  })

  test('is asked about once, a few seconds on, and not at all once an answer came', () => {
    const seen = new Map([
      ['local_u', PRESS],
      ['local_v', PRESS + 1000],
    ])
    // One ask serves both presses, after the later one.
    expect(readAskAt(seen, T0)).toBe(PRESS + 1000 + READ_ASK_MS)
    expect([...pendingSeen(seen, T0).keys()]).toEqual(['local_u', 'local_v'])
    // An answer that settles the first press leaves the second.
    expect([...pendingSeen(seen, PRESS + READ_SETTLE_MS).keys()]).toEqual(['local_v'])
    expect(readAskAt(seen, PRESS + READ_SETTLE_MS)).toBe(PRESS + 1000 + READ_ASK_MS)
    // An answer after both: nothing left to ask.
    expect(pendingSeen(seen, PRESS + 1000 + READ_SETTLE_MS).size).toBe(0)
    expect(readAskAt(seen, PRESS + 1000 + READ_SETTLE_MS)).toBe(null)
    expect(readAskAt(new Map(), T0)).toBe(null)
    expect(READ_ASK_MS > READ_SETTLE_MS).toBe(true)
  })
})

describe('the bar picture', () => {
  const rects = (row: BoardRow) => [...(barSvg(row) ?? '').matchAll(/<rect x="([\d.]+)" y="0" width="([\d.]+)"[^>]*fill="([^"]+)"/g)].map(m => [Number(m[1]), Number(m[2]), m[3]])

  test('draws a step per item up to five, each wide enough to see', () => {
    const five = rects(working({ planAt: 2, planTotal: 5 }))
    expect(five.length).toBe(5)
    expect(five.every(([, width]) => Number(width) >= 6)).toBe(true)
    expect(five.filter(([, , fill]) => fill === '#EF9F27').length).toBe(2)
  })

  test('draws a longer list as one bar lit by its share', () => {
    expect(rects(working({ planAt: 1, planTotal: 8 }))).toEqual([[0, 40, '#8F8B8340'], [0, 5, '#EF9F27']])
    expect(rects(working({ planAt: 4, planTotal: 8 }))).toEqual([[0, 40, '#8F8B8340'], [0, 20, '#EF9F27']])
    // Seen once work began, whole only at the last item.
    expect(rects(working({ planAt: 1, planTotal: 30 }))[1]).toEqual([0, 4, '#EF9F27'])
    expect(rects(working({ planAt: 29, planTotal: 30 }))[1]).toEqual([0, 36, '#EF9F27'])
    expect(rects(working({ planAt: 30, planTotal: 30 }))[1]).toEqual([0, 40, '#EF9F27'])
    expect(rects(working({ planAt: 0, planTotal: 8 }))).toEqual([[0, 40, '#8F8B8340']])
  })
})

describe('a parent with no row in the section', () => {
  test('stands as a header over its children, which sit together one level in', () => {
    const rows = boardOf([
      app('idle', { title: 'Plan the refresh', state: 'idle' }),
      // Between the two siblings by title, and unrelated.
      app('m', { title: 'Middle' }),
      app('c1', { title: 'Alpha batch', parentId: 'local_idle' }),
      app('c2', { title: 'Zeta batch', parentId: 'local_idle' }),
    ])
    expect(rows.map(r => r.title)).not.toContain('Plan the refresh')
    const groups = groupsOf(sectionsOf(rows).working)
    expect(drawnOf(groups)).toEqual([
      ['Plan the refresh', '1 Alpha batch', '1 Zeta batch'],
      [null, '0 Middle'],
    ])
    expect(groups[0]?.header).toEqual({ parentId: 'local_idle', title: 'Plan the refresh', isSelf: false })
    expect(groups[0]?.rows.map(p => p.indent)).toEqual([INDENT_CELLS, INDENT_CELLS])
  })

  test('counts as a level: a grandchild is two in, and a deeper row no further', () => {
    const rows = boardOf([
      app('idle', { title: 'Plan the refresh', state: 'idle' }),
      app('c', { title: 'Child', parentId: 'local_idle' }),
      app('g', { title: 'Grandchild', parentId: 'local_c' }),
      app('gg', { title: 'Great-grandchild', parentId: 'local_g' }),
      app('c2', { title: 'Second child', parentId: 'local_idle' }),
    ])
    const [group] = groupsOf(sectionsOf(rows).working)
    expect(group?.header?.title).toBe('Plan the refresh')
    expect(group?.rows.map(p => [p.row.title, p.depth, p.indent])).toEqual([
      ['Child', 1, 2],
      ['Grandchild', 2, 4],
      ['Great-grandchild', 3, 4],
      ['Second child', 1, 2],
    ])
  })

  test('gets a header in the section of a child whose parent is shown in another', () => {
    const rows = boardOf([
      app('p', { title: 'Waiting parent', state: 'needs_input' }),
      app('c', { title: 'Child', parentId: 'local_p' }),
      app('g', { title: 'Grandchild', parentId: 'local_c' }),
      app('d', { title: 'Finished child', state: 'unread', parentId: 'local_p' }),
    ])
    const { urgent, working, done } = sectionsOf(rows)
    // Where the parent has its row, nothing stands in for it.
    expect(drawnOf(groupsOf(urgent))).toEqual([[null, '0 Waiting parent']])
    expect(drawnOf(groupsOf(working))).toEqual([['Waiting parent', '1 Child', '2 Grandchild']])
    expect(drawnOf(groupsOf(done))).toEqual([['Waiting parent', '1 Finished child']])
  })

  test('a parent shown in the section is drawn as before, with no header', () => {
    const rows = boardOf([app('p', { title: 'Parent' }), app('c', { title: 'Child', parentId: 'local_p' })])
    expect(drawnOf(groupsOf(sectionsOf(rows).working))).toEqual([[null, '0 Parent', '1 Child']])
  })

  test('a parent whose title is unknown leaves its child at the left edge', () => {
    const rows = boardOf([
      app('c', { title: 'Orphan', parentId: 'local_gone' }),
      app('u', { title: 'Untitled parent', parentId: 'local_blank' }),
      app('blank', { title: null, state: 'idle' }),
    ])
    expect(drawnOf(groupsOf(sectionsOf(rows).working))).toEqual([[null, '0 Orphan'], [null, '0 Untitled parent']])
    // A row drawn from state an earlier version left has no title to show either.
    const [row] = boardOf([app('idle', { state: 'idle' }), app('c', { parentId: 'local_idle' })])
    const { parentTitle: _, isParentSelf: __, ...old } = row ?? ({} as BoardRow)
    expect(drawnOf(groupsOf([old as BoardRow]))).toEqual([[null, '0 c']])
  })

  test("the pane's own session, idle, heads the sessions it started and says it is here", () => {
    const rows = boardOf(
      [
        app('self', { title: 'Orchestrate the refresh', state: 'idle' }),
        app('c1', { title: 'Batch one', parentId: 'local_self' }),
        app('c2', { title: 'Batch two', parentId: 'local_self' }),
      ],
      'local_self',
    )
    const [group] = groupsOf(sectionsOf(rows).working)
    expect(group?.header).toEqual({ parentId: 'local_self', title: 'Orchestrate the refresh', isSelf: true })
    expect(group?.rows.map(p => p.row.title)).toEqual(['Batch one', 'Batch two'])
    expect(headerLine(group?.header ?? { parentId: '', title: '', isSelf: false }, STRINGS.en, 53)).toBe('Orchestrate the refresh · here')
    expect(headerLine(group?.header ?? { parentId: '', title: '', isSelf: false }, STRINGS['zh-TW'], 53)).toBe('Orchestrate the refresh · 這裡')
    // Finished and so not listed itself, it still heads the finished ones it started.
    const done = boardOf([app('self', { title: 'Orchestrate', state: 'unread' }), app('d', { title: 'Batch', state: 'unread', parentId: 'local_self' })], 'local_self')
    expect(drawnOf(groupsOf(sectionsOf(done).done.filter(r => !r.isSelf)))).toEqual([['Orchestrate', '1 Batch']])
  })

  test('a session that heads its children in one section is a plain row in its own', () => {
    // Finished itself while a child still runs: a header there, a row here, never under its own name.
    const rows = boardOf([app('p', { title: 'Plan', state: 'unread' }), app('c', { title: 'Batch', parentId: 'local_p' })])
    const { working: busy, fresh } = sectionsOf(rows)
    expect(drawnOf(groupsOf(busy))).toEqual([['Plan', '1 Batch']])
    expect(drawnOf(groupsOf(fresh))).toEqual([[null, '0 Plan']])
    // One that names itself as its parent gets no header either.
    expect(drawnOf(groupsOf(sectionsOf(boardOf([app('q', { title: 'Loop', parentId: 'local_q' })])).working))).toEqual([[null, '0 Loop']])
  })

  test('two rows that name each other get no header', () => {
    const [a, b] = boardOf([app('a', { parentId: 'local_b' }), app('b', { parentId: 'local_a' })])
    expect(drawnOf(groupsOf(sectionsOf(a === undefined || b === undefined ? [] : [a, b]).working))).toEqual([[null, '0 a', '1 b']])
  })

  test('its line fits every width, the mark and the room for Go kept', () => {
    const titles = ['Plan', 'Refresh the session board for Claude Code 2.1.353 and release it', '把 session 看板翻新到新版並補上階層縮排、真實進度與發佈前的所有收尾工作']
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const title of titles) {
          for (const isSelf of [false, true]) {
            for (const control of [0, 8]) {
              const line = headerLine({ parentId: 'local_p', title, isSelf }, s, cols, control)
              expect([title, cols, textWidth(line) + control <= cols]).toEqual([title, cols, true])
              expect(line.endsWith(` · ${s.here}`)).toBe(isSelf)
              expect(line.startsWith(title.slice(0, 4))).toBe(true)
            }
          }
        }
      }
    }
    expect(headerLine({ parentId: 'local_p', title: titles[2] ?? '', isSelf: false }, STRINGS['zh-TW'], 38, 8)).toBe('把 session 看板翻新到新版並補…')
    expect(headerLine({ parentId: 'local_p', title: titles[2] ?? '', isSelf: true }, STRINGS['zh-TW'], 38)).toBe('把 session 看板翻新到新版並補… · 這裡')
  })
})
