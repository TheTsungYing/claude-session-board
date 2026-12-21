import { atom, read, update } from 'claude-code'
import type { Register, RenderElement } from 'claude-code'

import type { AppSession, Board, BoardRow, ModRecord, SessionEntry, Settings, TurnRecord } from '../types'
import type { Strings } from './i18n'
import {
  APP_FAILURES,
  APP_FILE,
  APP_LIMIT,
  APP_POLL_MS,
  APP_SERVER,
  BAND_DETAILS,
  BAND_MODES,
  DISMISSED_FILE,
  GUIDE,
  HEARTBEAT_MS,
  INDENT_CELLS,
  LAG_MS,
  MINUTE,
  PHASES,
  PHASE_BAR_HEIGHT,
  PHASE_BAR_WIDTH,
  PID_CHECK_MS,
  POLL_MS,
  SELF_POLL_MS,
  UNREAD_DOT,
  UNREAD_DOT_CELLS,
  LANGUAGES,
  actionLine,
  agentIdsOf,
  agentLines,
  appSessionsOf,
  appText,
  bandOf,
  bandRows,
  barOf,
  barSvg,
  branchedProjects,
  buildBoard,
  assignColors,
  colorsOf,
  continuesTurn,
  countHeading,
  countsText,
  doneHeading,
  doneLine,
  fit,
  fitParts,
  groupsOf,
  headerParts,
  hoverLine,
  isReportTool,
  isSharedFresh,
  jitterOf,
  joinPath,
  latestFirst,
  lineDelta,
  metaText,
  newRecord,
  PROJECT_COLORS,
  parseAgents,
  parseAppSession,
  parseAppSessions,
  parseBoardArgs,
  parseColorIndex,
  parseDismissed,
  parseModRecord,
  parsePids,
  parseSessionEntry,
  parseSettings,
  parseSharedApp,
  pendingSeen,
  planChangeOf,
  progressOf,
  progressText,
  projectFromGitDir,
  projectOf,
  readAskAt,
  readConfig,
  restText,
  sectionsOf,
  sharedAppText,
  staleFiles,
  statesOf,
  statesProject,
  statusLine,
  stuckChoices,
  tempPathOf,
  textWidth,
  titleParts,
  transitions,
  unlistedEntries,
  urgentLine,
  urgentText,
  waitingText,
  withAgents,
  withEngineState,
  withLines,
  withPlanChange,
  withSeen,
  withSetting,
  withToolStart,
  withTurnStart,
  withWrap,
  workingLine,
  wrapOf,
} from './core'
import type { Group, ListedAgent, Placed, Tags } from './core'
import { LANGUAGE_NAMES, STRINGS } from './i18n'

const EMPTY_BOARD: Board = { rows: [], settings: readConfig({}), colors: {}, hasSessionList: true }

const board = atom({ plugin: 'session-board', key: 'board' } as const, EMPTY_BOARD)
const doneOpen = atom({ plugin: 'session-board', key: 'doneOpen' } as const, false)
const settingsOpen = atom({ plugin: 'session-board', key: 'settingsOpen' } as const, false)

/**
 * The pane's id, and the command that opens it. The command's registrations
 * and its `command.run` matcher spell the name as a literal, which is how
 * `claude plugin validate` tells a hook that answers its own command from one
 * that gates another's; keep them equal to `COMMAND`.
 */
const PANE = 'session-board'
const COMMAND = 'board'

/** `$.store` keys: the settings section's picks, and a language picked with `/board lang` before it existed. */
const STORE_SETTINGS = 'settings'
const STORE_LANGUAGE = 'language'
/** `$.store` key: the color each project was given. */
const STORE_COLORS = 'projectColors'

/** Cells a Button's label leaves beside it, at least: its frame and padding. */
const BUTTON_CELLS = 8

/** A row the band and the board can switch to: another desktop session. */
const canJump = (row: BoardRow): boolean =>
  !row.isSelf && !row.isTerminal && (row.link !== null || row.hostSessionId !== null)

/** A row that needs you now: it waits, failed or is stuck. */
const isUrgentRow = (row: BoardRow): boolean => row.state === 'waiting' || row.state === 'failed' || row.state === 'stuck'

/** The color a row's reason takes. */
const toneOf = (row: BoardRow): 'error' | 'warning' | undefined =>
  row.state === 'waiting' || row.state === 'failed' ? 'error' : row.state === 'stuck' ? 'warning' : undefined

/** A row's bar in words: how far its task list got, else the phase it is in, or plain running before its first classified call. */
const barName = (row: BoardRow, s: Strings): string =>
  row.planTotal > 0 ? `${row.planAt}/${row.planTotal}` : row.phase === null ? s.running : s.steps[row.phase]

/** Starts work nobody waits for; a failure (the module unloaded meanwhile) is dropped. */
const quietly = (work: Promise<unknown> | undefined): void => {
  void work?.catch(() => undefined)
}

export const register: Register = (on, options) => {
  const defaults = readConfig(options)
  let settings: Settings = defaults
  let strings = STRINGS[settings.language]
  // This session's record, written to its file whenever it changes.
  let record: ModRecord | null = null
  // Agents the agent list held before this session's turn began: an earlier turn's.
  let ignored: ReadonlySet<string> = new Set<string>()
  // The tool a permission dialog asked about last, until its call ends.
  let asked: { tool: string; at: number } | null = null
  let isWindows = true
  // Set by session.start: closures over its `$`, for hooks and buttons.
  let flush: (() => Promise<void>) | null = null
  let poll: (() => Promise<void>) | null = null
  let listAgents: (() => Promise<ListedAgent[] | null>) | null = null
  let readAgents: (() => Promise<void>) | null = null
  let syncId: (() => Promise<void>) | null = null
  let refreshBranch: (() => Promise<void>) | null = null
  let dismiss: (() => Promise<void>) | null = null
  let jumpTo: ((to: Pick<BoardRow, 'link' | 'hostSessionId'> & { isUnread?: boolean }) => Promise<void>) | null = null
  let changeSetting: ((field: keyof Settings, value: string) => Promise<Settings | null>) | null = null

  // A board written before settings existed (an older copy, or state kept over a reload) has none.
  const settingsOf = (view: Board): Settings => (view as Partial<Board>).settings ?? settings
  const colorOf = (view: Board, project: string): string =>
    (view as Partial<Board>).colors?.[project] ?? PROJECT_COLORS[0] ?? '#378ADD'

  // A change that hands back the record it was given changes nothing, and writes nothing.
  const change = (fn: (r: ModRecord) => ModRecord) => {
    if (record === null) return
    const changed = fn(record)
    if (changed === record) return
    record = changed
    quietly(flush?.())
  }
  const changeTurn = (fn: (t: TurnRecord) => TurnRecord) =>
    change(r => {
      if (r.turn === null) return r
      const turn = fn(r.turn)
      return turn === r.turn ? r : { ...r, turn }
    })

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME')) ?? ''
    isWindows = (await $.env.get('OS')) === 'Windows_NT' || /^[A-Za-z]:/.test(home)
    const dir = joinPath(home, '.claude', 'session-board')
    const sessionsDir = joinPath(home, '.claude', 'sessions')
    const cwd = await $.session.cwd()
    let project = projectOf(cwd)
    const loadSettings = async () => {
      settings = parseSettings(await $.store.get(STORE_SETTINGS), defaults, await $.store.get(STORE_LANGUAGE))
      strings = STRINGS[settings.language]
    }
    await loadSettings()

    await $.command.register({ name: 'board', description: strings.commandDescription })

    const git = async (args: string[]): Promise<string | null> => {
      try {
        const ran = await $.process.run(['git', ...args], { cwd, timeoutMs: 5000 })
        return ran.exitCode === 0 ? ran.stdout.trim() : null
      } catch {
        return null
      }
    }

    // Written to a sibling first and renamed over the file, so a reader never
    // finds it half written. Where that fails (a reader holding the file:
    // EBUSY) it is written in place, so the content is never lost.
    const writeFile = async (path: string, text: string) => {
      const temp = tempPathOf(path)
      try {
        await $.fs.write(temp, text)
        await $.fs.rename(temp, path)
        return
      } catch {
        // Falls through to the plain write.
      }
      await $.fs.write(path, text)
      try {
        await $.fs.remove(temp)
      } catch {
        // Not written, or already gone; the stale-file sweep takes any left.
      }
    }

    // One write at a time; changes made meanwhile go out in one more.
    let isWriting = false
    let isPending = false
    flush = async () => {
      if (isWriting) {
        isPending = true
        return
      }
      isWriting = true
      try {
        do {
          isPending = false
          const r = record
          if (r !== null) await writeFile(joinPath(dir, `${r.sessionId}.json`), JSON.stringify(r))
        } while (isPending)
      } catch {
        // The next change or heartbeat writes again.
      } finally {
        isWriting = false
      }
    }

    // A /clear goes on under a new id with no session.start: start a new record.
    syncId = async () => {
      const id = await $.session.id()
      if (record !== null && record.sessionId !== id) {
        record = { ...newRecord(id, cwd, project, await $.clock.now()), branch: record.branch, appId: record.appId }
        quietly(flush?.())
      }
    }

    refreshBranch = async () => {
      const branch = (await git(['branch', '--show-current'])) || null
      if (record !== null && record.branch !== branch) change(r => ({ ...r, branch }))
    }

    // A reload starts the module over: pick up this session's record where it was.
    const id = await $.session.id()
    const now = await $.clock.now()
    let kept: ModRecord | null = null
    try {
      kept = parseModRecord(await $.fs.read(joinPath(dir, `${id}.json`)))
    } catch {
      kept = null
    }
    // What the session is doing now: a state that changes later is raised as
    // session.state, and so is busy or waiting at this load.
    let status: 'busy' | 'waiting' | 'idle' = 'idle'
    try {
      status = (await $.session.info()).state?.status ?? 'idle'
    } catch {
      status = 'idle'
    }
    record =
      kept !== null && kept.endedAt === null && kept.sessionId === id
        ? { ...kept, heartbeatAt: now, cwd, waiting: null, state: { status, since: now } }
        : { ...newRecord(id, cwd, project, now), state: { status, since: now } }
    quietly(flush())

    // The session's subagents, read from the engine's own list; null when it cannot be read.
    listAgents = async () => {
      try {
        return parseAgents(await $.agent.list())
      } catch {
        return null
      }
    }
    // Agents listed already are earlier turns', but for those the kept turn holds.
    const held = new Set(agentIdsOf(record.turn))
    ignored = new Set(((await listAgents()) ?? []).flatMap(a => (held.has(a.id) ? [] : [a.id])))
    readAgents = async () => {
      if (record?.turn == null) return
      const listed = await listAgents?.()
      if (listed === null || listed === undefined) return
      const at = await $.clock.now()
      changeTurn(t => withAgents(t, listed, ignored, at))
    }

    // Files of the board folder and the sessions folder, read again only when changed.
    const cache = new Map<string, { mtimeMs: number; size: number; value: unknown }>()
    const readAll = async <T,>(folder: string, parse: (text: string) => T | null, skip: (name: string) => boolean) => {
      const all = await $.fs.list(folder)
      const entries = all.filter(f => f.kind === 'file' && f.name.endsWith('.json') && !skip(f.name))
      const values: T[] = []
      for (const entry of entries) {
        const path = joinPath(folder, entry.name)
        const cached = cache.get(path)
        if (cached !== undefined && cached.mtimeMs === entry.mtimeMs && cached.size === entry.size) {
          if (cached.value !== null) values.push(cached.value as T)
          continue
        }
        let value: T | null = null
        try {
          value = parse(await $.fs.read(path))
        } catch {
          value = null
        }
        // A file caught mid-write reads as nothing: keep what it said before.
        if (value === null && cached !== undefined) {
          if (cached.value !== null) values.push(cached.value as T)
          continue
        }
        cache.set(path, { mtimeMs: entry.mtimeMs, size: entry.size, value })
        if (value !== null) values.push(value)
      }
      return { values, count: entries.length, all }
    }

    const livePids = async (): Promise<Set<number> | null> => {
      try {
        const ran = isWindows
          ? await $.process.run(['tasklist', '/FO', 'CSV', '/NH'], { timeoutMs: 10_000 })
          : await $.process.run(['ps', '-A', '-o', 'pid='], { timeoutMs: 10_000 })
        const pids = ran.exitCode === 0 ? parsePids(ran.stdout) : null
        return pids !== null && pids.size > 0 ? pids : null
      } catch {
        return null
      }
    }

    let alive: Set<number> | null = null
    let aliveAt = 0
    let before: Map<string, BoardRow['state']> | null = null
    let shownStatus: string | undefined
    let shownBoard = ''
    let isPolling = false
    let isPollWanted = false
    let selfEntry: SessionEntry | null = null

    // The desktop app's own session list, the board's first source; null
    // while the app cannot say. One answer serves every session: whoever
    // finds the shared file due asks the app and writes it, the rest read it.
    let app: AppSession[] | null = null
    let appAt = 0
    let appDueAt = 0
    let appFailures = 0
    let selfAppId: string | null = record.appId ?? null
    // The app's answer about this session, asked again only now and then.
    let selfApp: AppSession | null = null
    let selfDueAt = 0
    // Unread sessions the person went to from this pane, until the app is heard on them.
    let seen = new Map<string, number>()
    // The shared list's file as last looked at: another session's rewrite is read at once.
    let sharedStamp = ''
    const appPath = joinPath(dir, APP_FILE)
    const ask = async (tool: string, args: Record<string, unknown>): Promise<string | null> => {
      try {
        return appText(await $.mcp.call(APP_SERVER, tool, args))
      } catch {
        return null
      }
    }
    // The app's list leaves out the session that asks, so each session asks
    // about itself apart. For its own board that is seldom: between asks the
    // kept answer stands in without its state, which the session's own
    // record and sessions file give. The session about to ask for the list
    // asks now (`isSharing`): the row it adds is what every other session
    // reads of it, and with no state there its unread or failed mark is lost
    // to them, and a session that finished long ago and unread drops off.
    const askSelf = async (at: number, isSharing: boolean): Promise<AppSession | null> => {
      const isDue = isSharing || selfApp === null || at >= selfDueAt
      const fresh = isDue ? parseAppSession(await ask('get_session', { session_id: 'self' })) : null
      if (fresh !== null) {
        selfApp = fresh
        selfAppId = fresh.sessionId
        selfDueAt = at + SELF_POLL_MS
        return fresh
      }
      const kept = selfApp
      return kept === null ? null : { ...kept, state: null }
    }
    const readShared = async () => {
      try {
        return (await $.fs.exists(appPath)) ? parseSharedApp(await $.fs.read(appPath)) : null
      } catch {
        return null
      }
    }

    const pollOnce = async () => {
      {
        // This session's subagents first, so its own row is as new as the rest.
        await readAgents?.()
        const at = await $.clock.now()
        // Another session's settings reach this one here.
        await loadSettings()

        // Go pressed on an unread row: the app is asked once, a few seconds on,
        // unless an answer it gave since the press is at hand already.
        const followAt = readAskAt(seen, appAt)
        const isFollowUp = followAt !== null && at >= followAt
        if (at >= appDueAt || isFollowUp) {
          const jitter = jitterOf(record?.sessionId ?? '')
          const onDisk = await readShared()
          const shared = isSharedFresh(onDisk, at) && !(isFollowUp && readAskAt(seen, onDisk.at) !== null) ? onDisk : null
          // Where the app cannot be asked at all, asking about this session each time gains nothing.
          const self = await askSelf(at, shared === null && appFailures < APP_FAILURES)
          if (shared !== null) {
            // Another session asked not long ago: its answer, with this session added, is the list.
            app = appSessionsOf(shared.sessions, self)
            appAt = shared.at
            appFailures = 0
            appDueAt = shared.at + APP_POLL_MS + jitter
          } else {
            const answer = appSessionsOf(parseAppSessions(await ask('list_sessions', { limit: APP_LIMIT })), self)
            if (answer === null && at < appDueAt) {
              // Only the press asked, and the app could not say: the list in
              // hand stands, and the press is dropped rather than asked about again.
              seen = new Map()
            } else {
              app = answer
              appAt = await $.clock.now()
              if (app !== null) {
                try {
                  await writeFile(appPath, sharedAppText({ at: appAt, sessions: app }))
                } catch {
                  // The others ask for themselves until a write lands.
                }
              }
              // A failed ask is repeated on the next poll, a few times; where no
              // desktop app hosts the session every ask fails, and it is asked rarely.
              appFailures = app === null ? appFailures + 1 : 0
              appDueAt = at + (app === null && appFailures < APP_FAILURES ? POLL_MS : APP_POLL_MS + jitter)
            }
          }
          // The id the app knows this session by joins its record to the app's list.
          const known = selfAppId
          if (known !== null && record !== null && record.appId !== known) change(r => ({ ...r, appId: known }))
        }

        let sessions: SessionEntry[] | null
        try {
          const listed = await readAll(sessionsDir, parseSessionEntry, () => false)
          // Files there but none readable: the format changed under us.
          sessions = listed.count > 0 && listed.values.length === 0 ? null : listed.values
        } catch {
          sessions = null
        }

        let records: ModRecord[] = []
        let dismissedAt = 0
        try {
          const listed = await readAll(dir, parseModRecord, name => name.startsWith('_'))
          records = listed.values
          // The shared list rewritten since it was last looked at: another
          // session asked the app, and what it heard is taken up now, not
          // when this session's own turn to ask comes.
          const file = listed.all.find(f => f.name === APP_FILE)
          const stamp = file === undefined ? '' : `${file.mtimeMs}:${file.size}`
          if (stamp !== sharedStamp) {
            sharedStamp = stamp
            const shared = await readShared()
            if (isSharedFresh(shared, at) && shared.at > appAt) {
              app = appSessionsOf(shared.sessions, selfApp === null ? null : { ...selfApp, state: null })
              appAt = shared.at
              appFailures = 0
              appDueAt = shared.at + APP_POLL_MS + jitterOf(record?.sessionId ?? '')
            }
          }
          if (await $.fs.exists(joinPath(dir, DISMISSED_FILE))) {
            dismissedAt = parseDismissed(await $.fs.read(joinPath(dir, DISMISSED_FILE)))
          }
        } catch {
          records = []
        }
        const own = record
        if (own !== null) records = [...records.filter(r => r.sessionId !== own.sessionId), own]
        selfEntry = sessions?.find(s => s.sessionId === own?.sessionId) ?? null

        // The app says itself which of its sessions are live: only sessions
        // it does not list need the processes checked.
        const needsPids = sessions !== null && (app === null || unlistedEntries(sessions, app).length > 0)
        if (needsPids && at - aliveAt >= PID_CHECK_MS) {
          aliveAt = at
          alive = await livePids()
        }

        seen = pendingSeen(seen, appAt)
        const rows = buildBoard({
          app: withSeen(app, seen, appAt),
          appAt,
          selfAppId,
          sessions,
          records,
          alive,
          selfId: own?.sessionId ?? '',
          now: at,
          stuckMs: settings.stuckMinutes * MINUTE,
          dismissedAt,
        })

        // Only the session on screen shows its toasts, so every session sends them.
        for (const t of transitions(before, rows)) {
          if (t.kind === 'waiting') $.ui.toast(strings.toastWaiting(t.row.title, waitingText(t.row, strings)))
          else if (t.kind === 'failed') $.ui.toast(strings.toastFailed(t.row.title))
          else if (settings.toastOnDone) $.ui.toast(strings.toastDone(t.row.title))
        }
        before = statesOf(rows)

        // A project seen for the first time gets a color, kept for every session from then on.
        const projects = [...new Set(rows.map(r => r.project))]
        let colorIndex = parseColorIndex(await $.store.get(STORE_COLORS))
        const assigned = assignColors(colorIndex, projects)
        if (assigned !== null) {
          colorIndex = assigned
          await $.store.set(STORE_COLORS, assigned)
        }

        const view: Board = {
          rows,
          settings,
          colors: colorsOf(colorIndex, projects),
          hasSessionList: app !== null || sessions !== null,
        }
        const json = JSON.stringify(view)
        if (json !== shownBoard) {
          shownBoard = json
          await update($, board, () => view)
        }

        const text = statusLine(rows)
        if (text !== shownStatus) {
          shownStatus = text
          $.ui.status(text)
        }
      }
    }

    // One poll at a time; one asked for meanwhile runs right after it.
    poll = async () => {
      if (isPolling) {
        isPollWanted = true
        return
      }
      isPolling = true
      try {
        do {
          isPollWanted = false
          await pollOnce()
        } while (isPollWanted)
      } finally {
        isPolling = false
      }
    }

    dismiss = async () => {
      await writeFile(joinPath(dir, DISMISSED_FILE), JSON.stringify({ at: await $.clock.now() }))
      await poll?.()
    }

    jumpTo = async to => {
      // An unread session gone to counts as looked at here at once; the app says so later.
      if (to.isUnread === true && to.hostSessionId !== null) {
        seen = new Map(seen).set(to.hostSessionId, await $.clock.now())
        quietly(poll?.())
      }
      // The app's own link where it gave one; else the same link built from the id.
      const url = to.link ?? `claude://claude.ai/epitaxy/${to.hostSessionId}`
      try {
        await $.process.run(isWindows ? ['explorer.exe', url] : ['open', url], { timeoutMs: 10_000 })
      } catch {
        // explorer.exe reports 1 either way; nothing to tell.
      }
    }

    // Read again first: another session may have changed a setting since the last poll.
    changeSetting = async (field, value) => {
      await loadSettings()
      const picked = withSetting(settings, field, value)
      if (picked === null) return null
      const wasLanguage = settings.language
      await $.store.set(STORE_SETTINGS, picked)
      await loadSettings()
      if (settings.language !== wasLanguage) {
        await $.command.register({ name: 'board', description: strings.commandDescription })
        if ((await $.ui.panes()).some(p => p.id === PANE)) await $.ui.open({ id: PANE, title: strings.paneTitle })
      }
      await poll?.()
      return settings
    }

    $.clock.every(POLL_MS, () => quietly(poll?.()))
    const beat = async () => {
      await syncId?.()
      const at = await $.clock.now()
      change(r => ({ ...r, heartbeatAt: at }))
    }
    $.clock.every(HEARTBEAT_MS, () => quietly(beat()))

    // The slow parts run behind the first prompt.
    const settle = async () => {
      const common = await git(['rev-parse', '--path-format=absolute', '--git-common-dir'])
      if (common !== null) {
        project = projectFromGitDir(common, cwd)
        change(r => ({ ...r, project }))
      }
      await refreshBranch?.()
      await poll?.()

      // Only when the settings ask for it: the band and /board open it otherwise.
      // Set by the poll above; TypeScript cannot see a closure assign it.
      const entry = selfEntry as SessionEntry | null
      const isDesktop = e.surface === 'desktop' || entry?.entrypoint === 'claude-desktop' || app !== null
      const isShown = (await $.ui.panes()).some(p => p.id === PANE)
      if (isDesktop && !isShown && settings.autoOpen) {
        await $.ui.open({ id: PANE, title: strings.paneTitle })
      }

      // Records older than a day, and temporary copies a crashed write left:
      // their sessions are long gone. Each file that will not go is left for
      // the next session start.
      let old: string[] = []
      try {
        old = staleFiles(await $.fs.list(dir), await $.clock.now())
          .filter(name => name !== `${record?.sessionId}.json`)
          .map(name => joinPath(dir, name))
      } catch {
        old = []
      }
      for (const path of old) {
        try {
          await $.fs.remove(path)
        } catch {
          // Held by another process, or already removed.
        }
      }
    }
    quietly(settle())

    return started
  })

  on('session.end', async ($, e, next) => {
    const at = await $.clock.now()
    change(r => ({ ...r, endedAt: at }))
    await flush?.()

    return next(e)
  })

  on('command.run', { command: 'board' }, async ($, e) => {
    const asked = parseBoardArgs(e.args, settings.language)

    if (asked.kind === 'unknown') return { text: strings.usage(COMMAND) }

    if (asked.kind === 'language') {
      await changeSetting?.('language', asked.language)
      return { text: STRINGS[asked.language].languageSet(LANGUAGE_NAMES[asked.language]) }
    }

    const opened = await $.ui.open({ id: PANE, title: strings.paneTitle })
    quietly(poll?.())

    return opened.isPlaced ? {} : { text: strings.paneUnplaced(opened.reason) }
  })

  // A subagent's run raises turn.start too: only the main loop starts the record's turn.
  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) return next(e)
    await syncId?.()
    // A new turn counts only the agents it starts: those listed now are an
    // earlier turn's. A turn carried on keeps counting its own.
    if (!continuesTurn(record?.turn ?? null, e.text)) {
      const listed = await listAgents?.()
      ignored = new Set([...ignored, ...agentIdsOf(record?.turn ?? null), ...(listed ?? []).map(a => a.id)])
    }
    const at = await $.clock.now()
    change(r => withTurnStart(r, e.turnId, e.text, at))
    quietly(refreshBranch?.())

    return next(e)
  })

  // The hooks below only keep this session's record. Each `.catch` lets what
  // they wrap go on when that bookkeeping fails: it runs the hooks beneath
  // where the hook had not reached `next`, and replays their answer where it had.

  on('turn.complete', async ($, e, next) => {
    const at = await $.clock.now()

    if (e.agentId !== undefined) {
      // A subagent's end: the agent list says which, and counts as activity.
      changeTurn(t => ({ ...t, lastActivityAt: at }))
      quietly(readAgents?.())
    } else {
      change(r => ({
        ...r,
        turn: r.turn === null ? null : { ...r.turn, endedAt: at, isAborted: e.reason === 'aborted' },
      }))
      quietly(poll?.())
    }

    return next(e)
  })

  // What the session is doing, from the engine itself: this alone turns the
  // record's waiting on and off.
  on('session.state', async ($, e, next) => {
    const at = await $.clock.now()
    const tool = asked !== null && at - asked.at <= LAG_MS ? asked.tool : null
    change(r => withEngineState(r, e.status, e.waitingFor ?? null, tool, at))
    quietly(poll?.())

    return next(e)
  }).catch(($, e, next) => next(e))

  // Adds the one thing session.state does not say: which tool a permission
  // dialog asks about. It reaches the record with the waiting state, or now
  // when that state came first.
  on('classic.PermissionRequest', async ($, e, next) => {
    const at = await $.clock.now()
    const tool = e.tool_name
    asked = { tool, at }
    if (record?.waiting != null && record.waiting.tool !== tool) {
      change(r => (r.waiting == null ? r : { ...r, waiting: { ...r.waiting, tool } }))
      quietly(poll?.())
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const isMain = e.agentId === undefined
    const tool = String(e.tool)
    const startedAt = await $.clock.now()

    // The task list's and the wrap-up's own calls are no action of the turn.
    if (isMain && !isReportTool(tool)) {
      changeTurn(t => withToolStart(t, tool, e, startedAt))
    } else {
      changeTurn(t => ({ ...t, lastActivityAt: startedAt }))
    }

    const ran = await next(e)
    const endedAt = await $.clock.now()
    const isDone = ran.deny === undefined && ran.isError !== true

    changeTurn(t => {
      const turn: TurnRecord = { ...t, lastActivityAt: endedAt }
      return isDone ? withLines(turn, lineDelta(tool, e)) : turn
    })
    // A call the engine refused, or that failed, changed neither the list nor the turn's close.
    if (isMain && isDone) {
      const planChange = planChangeOf(tool, e)
      if (planChange !== null) change(r => withPlanChange(r, planChange, typeof ran.text === 'string' ? ran.text : null))
      const wrap = wrapOf(tool, e, endedAt)
      if (wrap !== null) change(r => withWrap(r, wrap))
    }
    // A foreground agent has ended by now, a background one has started.
    if (tool === 'Agent' || tool === 'Task') quietly(readAgents?.())
    // The dialog, if this call opened one, is answered by now.
    if (isMain) asked = null

    return ran
  }).catch(($, e, next) => next(e))

  // The band above the prompt: the other sessions that need you, as much as
  // the settings ask for, folded above whatever another plugin draws there.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const view = await read($, board)
    const st = settingsOf(view)
    const band = bandOf(view.rows, st.band)
    if (band === null) return next(e)

    const below = await next(e)
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const Svg = 'Svg' in elements ? elements.Svg : null
    const s = STRINGS[st.language]
    const cols = Math.max(24, e.props.bodyColumns - 2)
    const counts = countsText(band, s)

    const bar = (row: BoardRow) => {
      const svg = barSvg(row)
      const steps = barOf(row)
      if (svg !== null && Svg !== null) {
        return (
          <Box key={`bar-${row.sessionId}`} flexShrink={0}>
            <Svg source={svg} alt={barName(row, s)} width={PHASE_BAR_WIDTH} height={PHASE_BAR_HEIGHT} />
          </Box>
        )
      }
      if (steps === null) return null
      return (
        <Box key={`bar-${row.sessionId}`} flexDirection="row">
          <Text color={toneOf(row)}>{steps.filled}</Text>
          <Text dimColor>{steps.empty}</Text>
        </Box>
      )
    }

    const openBoard = (
      <Button
        key="band-board"
        plain
        dimColor
        label={s.openBoard}
        onPress={() => quietly($.ui.open({ id: PANE, title: s.paneTitle }))}
      />
    )

    // One session in one line: title, project, then why it needs you or how far it got.
    const line = (row: BoardRow, room: number) => {
      const isUrgent = isUrgentRow(row)
      const go = isUrgent && canJump(row)
      const progress = isUrgent ? null : progressOf(row, s, Svg !== null)
      const tail = isUrgent ? urgentText(row, s) : progress === null ? '' : progressText(progress)
      const [title, sep, project, sep2, rest] = fitParts(
        [row.title, ' · ', row.project, isUrgent ? ' · ' : ' ', tail],
        // Go, and the cell that sets it off from the text.
        room - (go ? BUTTON_CELLS + 1 : 0) - (progress?.barCells ?? 0),
        2,
      )
      return (
        <Box key={`band-row-${row.sessionId}`} flexDirection="row" alignItems="center">
          <Text>{title}</Text>
          <Text dimColor>{sep}</Text>
          <Text color={colorOf(view, row.project)}>{project}</Text>
          <Text>{sep2}</Text>
          {progress !== null ? bar(row) : null}
          <Text color={toneOf(row)} dimColor={!isUrgent}>
            {rest}
          </Text>
          {go ? <Text> </Text> : null}
          {go ? <Button key={`band-go-${row.sessionId}`} label={s.go} onPress={() => quietly(jumpTo?.(row))} /> : null}
        </Box>
      )
    }

    let body
    if (st.bandDetail === 'detailed') {
      const { rows, more } = bandRows(band)
      const rest = restText(band, more, s)
      body = (
        <Box key="band" flexDirection="column">
          {rows.map(row => line(row, cols))}
          <Box key="band-tail" flexDirection="row" gap={1}>
            {rows.length === 0 ? <Text dimColor>{s.bandIdle}</Text> : null}
            {rest !== null ? <Text dimColor>{rest}</Text> : null}
            {openBoard}
          </Box>
        </Box>
      )
    } else {
      const lead = band.urgent.length === 1 ? band.urgent[0] : undefined
      const showCounts = st.bandDetail === 'standard' || band.urgent.length === 0
      const countLabel = showCounts ? (counts ?? s.bandIdle) : null
      const room = cols - (countLabel === null ? 0 : textWidth(countLabel) + 2) - BUTTON_CELLS
      body = (
        <Box key="band" flexDirection="row" gap={1} alignItems="center">
          {lead !== undefined ? (
            line(lead, room)
          ) : band.urgent.length > 1 ? (
            <Text color="error">{s.needYouMany(band.urgent.length)}</Text>
          ) : null}
          {countLabel !== null ? <Text dimColor>{countLabel}</Text> : null}
          {lead === undefined || showCounts ? openBoard : null}
        </Box>
      )
    }

    return (
      <Box key="session-board" flexDirection="column">
        {body}
        {below}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    // Mobile draws no Select: no settings there. Only remote surfaces draw Svg.
    const Select = 'Select' in elements ? elements.Select : null
    const Svg = 'Svg' in elements ? elements.Svg : null
    const isDesktop = e.surface === 'desktop'
    const cols = Math.max(24, e.props.bodyColumns - 2)
    const view = await read($, board)
    const st = settingsOf(view)
    const s = STRINGS[st.language]
    // The pane's own session is in no section: it is the one on screen.
    const { urgent, working, done, fresh, folded } = sectionsOf(view.rows)
    const others = view.rows.filter(r => !r.isSelf)
    const branched = branchedProjects(others)
    const isDoneOpen = await read($, doneOpen)
    const heading = doneHeading(done.length, done.filter(r => r.isUnread).length, isDoneOpen, s, folded.length)
    const isSettingsOpen = await read($, settingsOpen)

    const bar = (row: BoardRow) => {
      const svg = barSvg(row)
      const steps = barOf(row)
      if (svg !== null && Svg !== null) {
        return (
          <Box key={`bar-${row.sessionId}`} flexShrink={0}>
            <Svg source={svg} alt={barName(row, s)} width={PHASE_BAR_WIDTH} height={PHASE_BAR_HEIGHT} />
          </Box>
        )
      }
      if (steps === null) return null
      return (
        <Box key={`bar-${row.sessionId}`} flexDirection="row">
          <Text color={toneOf(row)}>{steps.filled}</Text>
          <Text dimColor>{steps.empty}</Text>
        </Box>
      )
    }

    const jump = (row: BoardRow) => () => quietly(jumpTo?.(row))
    // The title, cut to `room`. On desktop it is text, lined up with the lines
    // under it, and Go shows at the right while the pointer is on the row; a
    // Button's inset would push it off. Elsewhere pressing the title switches.
    // A finished row's title is quieter: plain where nobody has looked at it yet, dim once read.
    const title = (row: BoardRow, room: number, tone: 'bold' | 'plain' | 'dim' = 'bold') =>
      isDesktop || !canJump(row) ? (
        <Text bold={tone === 'bold'} dimColor={tone === 'dim'}>
          {fit(row.title, room)}
        </Text>
      ) : (
        <Button
          key={`jump-${row.sessionId}`}
          plain
          dimColor={tone === 'dim'}
          label={fit(row.title, room)}
          onPress={jump(row)}
        />
      )
    const goOnHover = (row: BoardRow) =>
      isDesktop && canJump(row) ? (
        <Box display="none" hover={{ display: 'flex' }}>
          <Button key={`jump-${row.sessionId}`} plain label={s.go} onPress={jump(row)} />
        </Box>
      ) : null
    // Cells the hover's Go takes beside a title.
    const goCells = (row: BoardRow) => (isDesktop && canJump(row) ? BUTTON_CELLS : 0)
    // The branch where the project's sessions are on different ones, and where the row is.
    const tagsOf = (row: BoardRow): Tags => ({
      branch: branched.has(row.project) ? row.branch : null,
      marks: row.isTerminal ? ` · ${s.terminal}` : '',
    })

    // A row that sits under the one above it is moved right as a whole: its
    // first line opens with the guide, the lines under it are padded by the
    // guide's cells, and every line is cut to the cells left. What a first
    // line holds at its right stays at the pane's right edge.
    const guide = (indent: number) =>
      indent > 0 ? (
        <Box width={INDENT_CELLS} flexShrink={0}>
          <Text dimColor>{GUIDE}</Text>
        </Box>
      ) : null
    const leftOf = (indent: number) => Math.max(0, indent - INDENT_CELLS)
    const restOf = (indent: number) => Math.min(indent, INDENT_CELLS)

    // Shown while the pointer is on the row (desktop): the latest action of a
    // row whose second line already names its step.
    const actionOnHover = (text: string) => (
      <Box display="none" hover={{ display: 'flex' }}>
        <Text dimColor>{text}</Text>
      </Box>
    )

    // Shown with it: the steps, then branch and lines changed.
    const hover = (placed: Placed, room: number) => {
      if (!isDesktop) return null
      const { row } = placed
      const line = hoverLine(row, s, room)
      if (line === null) return null
      return (
        <Box display="none" hover={{ display: 'flex' }} flexDirection="row">
          {line.hasSteps
            ? PHASES.map((p, i) => (
                <Text key={`step-${p}`} dimColor={p !== row.phase}>
                  {i > 0 ? ` › ${s.steps[p]}` : s.steps[p]}
                </Text>
              ))
            : null}
          {line.text !== '' ? <Text dimColor>{line.text}</Text> : null}
        </Box>
      )
    }

    // Shown with it: the row's subagents still running, one line each.
    const agentsOnHover = (row: BoardRow, room: number) => {
      const lines = isDesktop ? agentLines(row, room) : []
      if (lines.length === 0) return null
      return (
        <Box display="none" hover={{ display: 'flex' }} flexDirection="column">
          {lines.map((line, i) => (
            <Box key={`agent-${row.sessionId}-${i}`} paddingLeft={line.indent}>
              <Text dimColor>{line.text}</Text>
            </Box>
          ))}
        </Box>
      )
    }

    // `hasProject`: the row names its project itself; false where its group stated it once already.
    const urgentRow = (placed: Placed, hasProject: boolean) => {
      const { row, indent } = placed
      const room = cols - indent
      const go = canJump(row)
      const line = urgentLine(row, s, tagsOf(row), room, hasProject)
      return (
        <Box key={`card-${row.sessionId}`} flexDirection="column" paddingLeft={leftOf(indent)}>
          <Box flexDirection="row" alignItems="center">
            {guide(indent)}
            {title(row, room - (go ? BUTTON_CELLS : 0))}
            <Box flexGrow={1} />
            {go ? <Button key={`go-${row.sessionId}`} label={s.go} onPress={jump(row)} /> : null}
          </Box>
          <Box flexDirection="column" paddingLeft={restOf(indent)}>
            {line.project + line.tags !== '' ? (
              <Box flexDirection="row">
                <Text color={colorOf(view, row.project)}>{line.project}</Text>
                <Text dimColor>{line.tags}</Text>
              </Box>
            ) : null}
            <Text color="error">{line.reason}</Text>
            {hover(placed, room)}
          </Box>
        </Box>
      )
    }

    const workingRow = (placed: Placed, hasProject: boolean) => {
      const { row, indent } = placed
      const room = cols - indent
      const meta = metaText(row, s)
      const tone = row.state === 'stuck' ? 'warning' : undefined
      const line = workingLine(row, s, tagsOf(row), room, Svg !== null, hasProject)
      const action = actionLine(row, s, room, isDesktop)
      return (
        <Box key={`card-${row.sessionId}`} flexDirection="column" paddingLeft={leftOf(indent)}>
          <Box flexDirection="row" alignItems="center">
            {guide(indent)}
            {title(row, room - textWidth(meta) - 2 - goCells(row))}
            <Box flexGrow={1} />
            {goOnHover(row)}
            <Text dimColor={tone === undefined} color={tone}>
              {meta}
            </Text>
          </Box>
          <Box flexDirection="column" paddingLeft={restOf(indent)}>
            <Box flexDirection="row" alignItems="center">
              <Text color={colorOf(view, row.project)}>{line.project}</Text>
              <Text dimColor>{line.tags + line.sep}</Text>
              {bar(row)}
              <Text dimColor>{line.detail}</Text>
            </Box>
            {action === null ? null : action.isOnHover ? actionOnHover(action.text) : <Text dimColor>{action.text}</Text>}
            {hover(placed, room)}
            {agentsOnHover(row, room)}
          </Box>
        </Box>
      )
    }

    // One line: the title, the project where the row states it, and when it
    // finished. The branch, the question its turn left and its summary show
    // while the pointer is on it; where there is no pointer, a question
    // keeps a second line. One nobody has looked at yet opens with a dot and
    // keeps its title undimmed.
    const doneRow = (placed: Placed, hasProject: boolean) => {
      const { row, indent } = placed
      const room = cols - indent
      const meta = metaText(row, s)
      const dot = row.isUnread ? UNREAD_DOT_CELLS : 0
      const line = titleParts(row.title, hasProject ? row.project : null, room - textWidth(meta) - 2 - goCells(row) - dot)
      const asked = !isDesktop && row.ask !== null ? doneLine(row, tagsOf(row), room, false) : null
      return (
        <Box key={`done-${row.sessionId}`} flexDirection="column" paddingLeft={leftOf(indent)}>
          <Box flexDirection="row" alignItems="center">
            {guide(indent)}
            {row.isUnread ? (
              <Box width={UNREAD_DOT_CELLS} flexShrink={0}>
                <Text color="suggestion">{UNREAD_DOT}</Text>
              </Box>
            ) : null}
            {title(row, textWidth(line.title), row.isUnread ? 'plain' : 'dim')}
            {line.project !== '' ? <Text dimColor>{line.sep}</Text> : null}
            {line.project !== '' ? <Text color={colorOf(view, row.project)}>{line.project}</Text> : null}
            <Box flexGrow={1} />
            {goOnHover(row)}
            <Text dimColor>{meta}</Text>
          </Box>
          <Box flexDirection="column" paddingLeft={restOf(indent)}>
            {asked !== null ? <Text dimColor>{asked.place + asked.ask}</Text> : null}
            {hover(placed, room)}
          </Box>
        </Box>
      )
    }

    // The line that stands for a parent with no row in the section: its
    // title, quiet, then the project its rows share, stated here once for
    // them all, and on desktop Go while the pointer is on it. The pane's own
    // session needs no Go. `keepsTitle`: the project gives way before the title.
    const header = (group: Group, id: string, keepsTitle: boolean) => {
      const head = group.header
      if (head === null) return null
      const go = isDesktop && !head.isSelf
      const parts = headerParts(head, group.project, s, cols, go ? BUTTON_CELLS : 0, keepsTitle)
      return (
        <Box key={`head-${id}`} flexDirection="row" alignItems="center">
          <Text dimColor>{parts.title + parts.mark + parts.sep}</Text>
          {parts.project !== '' ? <Text color={colorOf(view, group.project ?? '')}>{parts.project}</Text> : null}
          <Box flexGrow={1} />
          {go ? (
            <Box display="none" hover={{ display: 'flex' }}>
              <Button
                key={`head-go-${id}`}
                plain
                label={s.go}
                onPress={() => quietly(jumpTo?.({ link: null, hostSessionId: head.parentId }))}
              />
            </Box>
          ) : null}
        </Box>
      )
    }

    // A section's groups: a session and those under it close together, the
    // section's own gap between the groups. A group states its project once.
    const groups = (
      list: readonly Group[],
      draw: (placed: Placed, hasProject: boolean) => RenderElement,
      keepsTitle = false,
    ) =>
      list.map(group => {
        const id = group.rows[0]?.row.sessionId ?? ''
        return (
          <Box key={`group-${id}`} flexDirection="column">
            {header(group, id, keepsTitle)}
            {group.rows.map(placed => draw(placed, statesProject(group, placed)))}
          </Box>
        )
      })

    const onOff = [
      { value: 'on', label: s.on },
      { value: 'off', label: s.off },
    ]
    const pick = (field: keyof Settings) => (value: string) => quietly(changeSetting?.(field, value))

    return (
      <Box flexDirection="column" gap={1}>
        {(view as Partial<Board>).hasSessionList === false ? <Text color="warning">{s.fallback}</Text> : null}
        {others.length === 0 ? <Text dimColor>{s.empty}</Text> : null}
        {urgent.length > 0 ? (
          <Box key="urgent" flexDirection="column" gap={1}>
            <Text color="error">{countHeading(s.needsYou, urgent.length)}</Text>
            {groups(groupsOf(urgent), urgentRow)}
          </Box>
        ) : null}
        {working.length > 0 ? (
          <Box key="working" flexDirection="column" gap={1}>
            <Text color="warning">{countHeading(s.inProgress, working.length)}</Text>
            {groups(groupsOf(working), workingRow)}
          </Box>
        ) : null}
        {done.length > 0 ? (
          <Box key="done" flexDirection="column" gap={1}>
            {/* Folded, the unread rows that finished lately; opened, every finished row, as one list. */}
            <Box flexDirection="row">
              <Button
                key="done-toggle"
                plain
                dimColor
                label={heading.text}
                onPress={() => quietly(update($, doneOpen, v => !v))}
              />
              <Box flexGrow={1} />
              <Button key="dismiss" plain dimColor label={s.clearDone} onPress={() => quietly(dismiss?.())} />
            </Box>
            {groups(latestFirst(groupsOf(isDoneOpen ? done : fresh)), doneRow, true)}
          </Box>
        ) : null}
        {Select !== null ? (
          <Box key="footer" flexDirection="row">
            <Button
              key="settings"
              plain
              dimColor
              label={`⚙ ${s.settings} ${isSettingsOpen ? '▾' : '▸'}`}
              onPress={() => quietly(update($, settingsOpen, v => !v))}
            />
          </Box>
        ) : null}
        {isSettingsOpen && Select !== null ? (
          <Box key="settings-list" flexDirection="column" gap={1}>
            <Select
              key="set-language"
              label={s.settingLanguage}
              value={st.language}
              options={LANGUAGES.map(l => ({ value: l, label: LANGUAGE_NAMES[l] }))}
              onSelect={pick('language')}
            />
            <Select
              key="set-band"
              label={s.settingBand}
              value={st.band}
              options={BAND_MODES.map(m => ({ value: m, label: s.bandModes[m] }))}
              onSelect={pick('band')}
            />
            <Select
              key="set-band-detail"
              label={s.settingBandDetail}
              value={st.bandDetail}
              options={BAND_DETAILS.map(d => ({ value: d, label: s.bandDetails[d] }))}
              onSelect={pick('bandDetail')}
            />
            <Select
              key="set-auto-open"
              label={s.settingAutoOpen}
              value={st.autoOpen ? 'on' : 'off'}
              options={onOff}
              onSelect={pick('autoOpen')}
            />
            <Select
              key="set-toast-done"
              label={s.settingToastOnDone}
              value={st.toastOnDone ? 'on' : 'off'}
              options={onOff}
              onSelect={pick('toastOnDone')}
            />
            <Select
              key="set-stuck"
              label={s.settingStuck}
              value={String(st.stuckMinutes)}
              options={stuckChoices(st.stuckMinutes).map(n => ({ value: String(n), label: s.minutes(n) }))}
              onSelect={pick('stuckMinutes')}
            />
          </Box>
        ) : null}
      </Box>
    )
  })
}
