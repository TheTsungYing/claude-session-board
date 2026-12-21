import { describe, expect, test } from 'claude-code/testing'

import type { AppSession, BoardRow, Language } from '../types'
import type { Tags } from '../hooks/core'
import {
  AGENT_LINES,
  BAR_CELLS,
  INDENT_CELLS,
  MAX_INDENT_LEVELS,
  MINUTE,
  PARENT_CELLS,
  agentLines,
  barSvg,
  buildBoard,
  doneLine,
  groupsOf,
  hoverLine,
  hoverText,
  placeOf,
  placeRows,
  sectionsOf,
  statusLine,
  textWidth,
  unseenParent,
  urgentLine,
  urgentText,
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
const boardOf = (apps: AppSession[]): BoardRow[] =>
  buildBoard({
    app: apps,
    appAt: T0,
    selfAppId: null,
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

  test('a child whose parent is in another section stays at the left edge and knows its title', () => {
    const rows = boardOf([
      app('p', { title: 'Waiting parent', state: 'needs_input' }),
      app('c', { title: 'Child', parentId: 'local_p' }),
      app('g', { title: 'Grandchild', parentId: 'local_c' }),
    ])
    const placed = placeRows(sectionsOf(rows).working)
    expect(placed.map(p => [p.row.title, p.depth, unseenParent(p)])).toEqual([
      ['Child', 0, 'Waiting parent'],
      // Its own parent is drawn above it: nothing to name.
      ['Grandchild', 1, null],
    ])
  })

  test('a parent that is not on the board is named when the app lists it, else not', () => {
    const rows = boardOf([
      app('idle', { title: 'Idle parent', state: 'idle' }),
      app('c1', { title: 'Has a listed parent', parentId: 'local_idle' }),
      app('c2', { title: 'Has an unknown parent', parentId: 'local_gone' }),
      app('c3', { title: 'Has none' }),
    ])
    expect(rows.map(r => r.title)).not.toContain('Idle parent')
    expect(placeRows(sectionsOf(rows).working).map(p => [p.row.title, p.depth, unseenParent(p)])).toEqual([
      ['Has a listed parent', 0, 'Idle parent'],
      ['Has an unknown parent', 0, null],
      ['Has none', 0, null],
    ])
  })

  test('a row drawn from state an earlier version left names no parent', () => {
    const [row] = boardOf([app('idle', { state: 'idle' }), app('c', { parentId: 'local_idle' })])
    const { parentTitle: _, ...old } = row ?? ({} as BoardRow)
    expect(placeRows([old as BoardRow]).map(unseenParent)).toEqual([null])
  })

  test('a session and the rows under it make one group', () => {
    const rows = boardOf([
      app('p', { title: 'Parent' }),
      app('c1', { title: 'Child one', parentId: 'local_p' }),
      app('c2', { title: 'Child two', parentId: 'local_p' }),
      app('g', { title: 'Grandchild', parentId: 'local_c1' }),
      app('o', { title: 'Other' }),
    ])
    expect(groupsOf(sectionsOf(rows).working).map(group => group.map(p => p.row.title))).toEqual([
      ['Other'],
      ['Parent', 'Child one', 'Grandchild', 'Child two'],
    ])
    // A board with no nesting: every row its own group, as before.
    expect(groupsOf(boardOf([app('a'), app('b')])).map(group => group.length)).toEqual([1, 1])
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

  test('the hover line fits with a recap and the parent it names', () => {
    const recaps = ['The export is in and its tests pass.', '匯出功能已完成，測試全部通過。']
    for (const language of LANGUAGES) {
      const s = STRINGS[language]
      for (const cols of WIDTHS) {
        for (const indent of INDENTS) {
          for (const recap of recaps) {
            const row = working({ state: 'done', branch: 'feat-invoice', elapsedMin: 12, added: 120, removed: 34, recap })
            const line = hoverLine(row, s, cols - indent, 'Refresh the session board for 2.1.353')
            expect(line?.hasSteps).toBe(false)
            expect(textWidth(line?.text ?? '') <= cols - indent).toBe(true)
          }
        }
      }
    }
  })

  test('the hover line names an unseen parent before the recap, its title cut short', () => {
    const row = working({ state: 'done', branch: 'main', elapsedMin: 3, recap: 'Done.' })
    expect(hoverText(row, STRINGS.en, 'Plan the refresh')).toBe('main · took 3m · under Plan the refresh · Done.')
    expect(hoverText(row, STRINGS['zh-TW'], '規劃翻新')).toBe('main · 用時 3 分 · 上層：規劃翻新 · Done.')
    expect(hoverText(row, STRINGS.en)).toBe('main · took 3m · Done.')
    const long = hoverText(working(), STRINGS.en, 'Refresh the session board for Claude Code 2.1.353')
    expect(long).toBe('under Refresh the session boa…')
    expect(textWidth(long ?? '') - textWidth('under ')).toBe(PARENT_CELLS)
    // A row with nothing else to say still names it.
    expect(hoverLine(working({ phase: null }), STRINGS.en, 53, 'Plan the refresh')).toEqual({ hasSteps: false, text: 'under Plan the refresh' })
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
  test('is never among those that need you, in the pane or the status line', () => {
    const rows = boardOf([app('a', { state: 'needs_input' }), app('b', { state: 'failed' }), app('c', { state: 'working' })])
    const mine = rows.map(r => (r.title === 'c' ? r : { ...r, isSelf: r.title === 'a' }))
    expect(sectionsOf(rows).urgent.map(r => r.title)).toEqual(['a', 'b'])
    expect(sectionsOf(mine).urgent.map(r => r.title)).toEqual(['b'])
    expect(statusLine(rows)).toBe('🔴1 ❌1 🟡1')
    expect(statusLine(mine)).toBe('❌1 🟡1')
    // Working, it shows as any other row.
    const busy = rows.map(r => ({ ...r, isSelf: r.title === 'c' }))
    expect(sectionsOf(busy).working.map(r => r.title)).toEqual(['c'])
    expect(statusLine(busy)).toBe('🔴1 ❌1 🟡1')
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
