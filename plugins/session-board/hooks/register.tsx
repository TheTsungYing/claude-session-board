import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Board, BoardRow, ModRecord, SessionEntry, Settings, TurnRecord } from '../types'
import {
  BAND_MODES,
  DISMISSED_FILE,
  HEARTBEAT_MS,
  MINUTE,
  PID_CHECK_MS,
  POLL_MS,
  ICONS,
  LANGUAGES,
  actionText,
  bandOf,
  bandText,
  buildBoard,
  detailText,
  endedTaskIds,
  groupRows,
  joinPath,
  lineDelta,
  newRecord,
  parseBoardArgs,
  parseDismissed,
  parseModRecord,
  parsePids,
  parseSessionEntry,
  parseSettings,
  phaseBar,
  projectFromGitDir,
  projectOf,
  readConfig,
  startTurn,
  staleFiles,
  statesOf,
  statusLine,
  stuckChoices,
  transitions,
  waitingText,
  withAgentCall,
  withAgentDone,
  withAgentId,
  withLines,
  withSetting,
  withToolStart,
} from './core'
import { LANGUAGE_NAMES, STRINGS } from './i18n'

const EMPTY_BOARD: Board = { rows: [], settings: readConfig({}), hasSessionsFile: true }

const board = atom({ plugin: 'session-board', key: 'board' } as const, EMPTY_BOARD)
// One member per session id: whether its details are open.
const expanded = { plugin: 'session-board', key: 'expanded' } as const
const settingsOpen = atom({ plugin: 'session-board', key: 'settingsOpen' } as const, false)

/** The pane's id, and the command that opens it. */
const PANE = 'session-board'
const COMMAND = 'board'

/** `$.store` keys: the settings section's picks, and a language picked with `/board lang` before it existed. */
const STORE_SETTINGS = 'settings'
const STORE_LANGUAGE = 'language'

/** Actions and agents the details list. */
const DETAIL_ROWS = 6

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
  // Subagents that have ended; their Agent call may resolve later.
  const finished = new Set<string>()
  let isWindows = true
  // Set by session.start: closures over its `$`, for hooks and buttons.
  let flush: (() => Promise<void>) | null = null
  let poll: (() => Promise<void>) | null = null
  let syncId: (() => Promise<void>) | null = null
  let refreshBranch: (() => Promise<void>) | null = null
  let dismiss: (() => Promise<void>) | null = null
  let jumpTo: ((row: BoardRow) => Promise<void>) | null = null
  let changeSetting: ((field: keyof Settings, value: string) => Promise<Settings | null>) | null = null

  // A board written before settings existed (an older copy, or state kept over a reload) has none.
  const settingsOf = (view: Board): Settings => (view as Partial<Board>).settings ?? settings

  const change = (fn: (r: ModRecord) => ModRecord) => {
    if (record !== null) {
      record = fn(record)
      quietly(flush?.())
    }
  }
  const changeTurn = (fn: (t: TurnRecord) => TurnRecord) =>
    change(r => (r.turn === null ? r : { ...r, turn: fn(r.turn) }))
  // Subagents that ended: marked now if their Agent call has resolved, or
  // when it does (a foreground agent ends before its call returns).
  const noteEnded = (agentIds: readonly string[], at: number) => {
    if (agentIds.length === 0) return
    for (const id of agentIds) finished.add(id)
    changeTurn(t => ({ ...agentIds.reduce(withAgentDone, t), lastActivityAt: at }))
  }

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

    await $.command.register({ name: COMMAND, description: strings.commandDescription })

    const git = async (args: string[]): Promise<string | null> => {
      try {
        const ran = await $.process.run(['git', ...args], { cwd, timeoutMs: 5000 })
        return ran.exitCode === 0 ? ran.stdout.trim() : null
      } catch {
        return null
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
          if (r !== null) await $.fs.write(joinPath(dir, `${r.sessionId}.json`), JSON.stringify(r))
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
        record = { ...newRecord(id, cwd, project, await $.clock.now()), branch: record.branch }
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
    record =
      kept !== null && kept.endedAt === null && kept.sessionId === id
        ? { ...kept, heartbeatAt: now, cwd }
        : newRecord(id, cwd, project, now)
    quietly(flush())

    // Files of the board folder and the sessions folder, read again only when changed.
    const cache = new Map<string, { mtimeMs: number; size: number; value: unknown }>()
    const readAll = async <T,>(folder: string, parse: (text: string) => T | null, skip: (name: string) => boolean) => {
      const entries = (await $.fs.list(folder)).filter(f => f.kind === 'file' && f.name.endsWith('.json') && !skip(f.name))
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
      return { values, count: entries.length }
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
    let selfEntry: SessionEntry | null = null

    poll = async () => {
      if (isPolling) return
      isPolling = true
      try {
        const at = await $.clock.now()
        // Another session's settings reach this one here.
        await loadSettings()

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
          records = (await readAll(dir, parseModRecord, name => name.startsWith('_'))).values
          if (await $.fs.exists(joinPath(dir, DISMISSED_FILE))) {
            dismissedAt = parseDismissed(await $.fs.read(joinPath(dir, DISMISSED_FILE)))
          }
        } catch {
          records = []
        }
        const own = record
        if (own !== null) records = [...records.filter(r => r.sessionId !== own.sessionId), own]
        selfEntry = sessions?.find(s => s.sessionId === own?.sessionId) ?? null

        if (sessions !== null && at - aliveAt >= PID_CHECK_MS) {
          aliveAt = at
          alive = await livePids()
        }

        const rows = buildBoard({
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
          else if (settings.toastOnDone) $.ui.toast(strings.toastDone(t.row.title))
        }
        before = statesOf(rows)

        const view: Board = { rows, settings, hasSessionsFile: sessions !== null }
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
      } finally {
        isPolling = false
      }
    }

    dismiss = async () => {
      await $.fs.write(joinPath(dir, DISMISSED_FILE), JSON.stringify({ at: await $.clock.now() }))
      await poll?.()
    }

    jumpTo = async row => {
      const url = `claude://claude.ai/epitaxy/${row.hostSessionId}`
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
        await $.command.register({ name: COMMAND, description: strings.commandDescription })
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
      const isDesktop = e.surface === 'desktop' || entry?.entrypoint === 'claude-desktop'
      const isShown = (await $.ui.panes()).some(p => p.id === PANE)
      if (isDesktop && !isShown && settings.autoOpen) {
        await $.ui.open({ id: PANE, title: strings.paneTitle })
      }

      // Records older than a day: their sessions are long gone. `$.fs` cannot delete.
      try {
        const old = staleFiles(await $.fs.list(dir), await $.clock.now())
          .filter(name => name !== `${record?.sessionId}.json`)
          .map(name => joinPath(dir, name))
        if (old.length > 0) {
          await $.process.run(
            isWindows ? ['cmd', '/c', 'del', '/q', ...old.map(p => p.replaceAll('/', '\\'))] : ['rm', '-f', ...old],
            { timeoutMs: 10_000 },
          )
        }
      } catch {
        // Left for the next session start.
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

  on('command.run', { command: COMMAND }, async ($, e) => {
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

  on('turn.start', async ($, e, next) => {
    await syncId?.()
    const at = await $.clock.now()
    change(r => ({ ...r, waiting: null, turn: startTurn(r.turn, e.turnId, e.text, at) }))
    // A background agent's notice may be what started this turn.
    noteEnded(endedTaskIds(e.text), at)
    quietly(refreshBranch?.())

    return next(e)
  })

  // A background agent's end reaches the main loop as a task notice folded
  // into the conversation, while it runs or as the prompt of a new turn.
  on('session.append', async ($, e, next) => {
    const appended = await next(e)

    if (e.agentId === undefined && e.message.type !== 'assistant') {
      const text = e.message.content.flatMap(block => (block.type === 'text' ? [block.text] : [])).join('\n')
      const ids = endedTaskIds(text)
      if (ids.length > 0) noteEnded(ids, await $.clock.now())
    }

    return appended
  })

  on('turn.complete', async ($, e, next) => {
    const at = await $.clock.now()

    if (e.agentId !== undefined) {
      noteEnded([e.agentId], at)
    } else {
      change(r => ({
        ...r,
        waiting: null,
        turn: r.turn === null ? null : { ...r.turn, endedAt: at, isAborted: e.reason === 'aborted' },
      }))
      quietly(poll?.())
    }

    return next(e)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    const at = await $.clock.now()
    change(r => ({ ...r, waiting: { since: at, tool: e.tool_name } }))
    quietly(poll?.())

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const isMain = e.agentId === undefined
    const tool = String(e.tool)
    const startedAt = await $.clock.now()

    if (isMain) {
      changeTurn(t => {
        const turn = withToolStart(t, tool, e, startedAt)
        return tool === 'Agent' ? withAgentCall(turn, e.tool_use_id) : turn
      })
    } else {
      changeTurn(t => ({ ...t, lastActivityAt: startedAt }))
    }

    const ran = await next(e)
    const endedAt = await $.clock.now()
    const isDone = ran.deny === undefined && ran.isError !== true

    changeTurn(t => {
      let turn: TurnRecord = { ...t, lastActivityAt: endedAt }
      if (isDone) turn = withLines(turn, lineDelta(tool, e))
      if (isMain && tool === 'Agent') {
        const result = ran.result as { agentId?: unknown } | undefined
        const agentId = isDone && typeof result?.agentId === 'string' ? result.agentId : null
        turn = withAgentId(turn, e.tool_use_id, agentId, finished)
        // An Agent call that failed starts no subagent.
        if (!isDone) turn = { ...turn, agents: turn.agents.filter(a => a.id !== e.tool_use_id) }
      }
      return turn
    })
    // The dialog, if any, is answered by now.
    if (isMain && record?.waiting != null) change(r => ({ ...r, waiting: null }))

    return ran
  })

  // The band above the prompt: the other session that needs you, folded
  // above whatever another plugin draws there.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const view = await read($, board)
    const st = settingsOf(view)
    const band = bandOf(view.rows, st.band)
    if (band === null) return next(e)

    const below = await next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const s = STRINGS[st.language]
    const lead = band.waitingCount > 1 ? null : band.lead
    const text = bandText(band, s)
    const tone = band.waitingCount > 0 ? 'error' : band.lead?.state === 'stuck' ? 'warning' : undefined
    const canJump = lead !== null && !lead.isTerminal && lead.hostSessionId !== null
    const isDoneLead = band.waitingCount === 0 && band.lead?.state === 'done'

    return (
      <Box key="session-board" flexDirection="column">
        <Box key="band" flexDirection="row" gap={1}>
          {band.lead !== null ? <Text>{ICONS[band.lead.state]}</Text> : null}
          {lead !== null && canJump ? (
            <Button key="band-jump" plain label={lead.title} onPress={() => quietly(jumpTo?.(lead))} />
          ) : lead !== null ? (
            <Text>{lead.title}</Text>
          ) : null}
          {text !== null ? <Text color={tone}>{text}</Text> : null}
          {band.lead === null ? <Text dimColor>{band.summary ?? s.bandIdle}</Text> : null}
          {band.lead !== null && band.summary !== undefined ? <Text dimColor>· {band.summary}</Text> : null}
          {isDoneLead ? (
            <Button key="band-dismiss" plain dimColor label={s.dismiss} onPress={() => quietly(dismiss?.())} />
          ) : null}
          <Button
            key="band-board"
            plain
            dimColor
            label={s.openBoard}
            onPress={() => quietly($.ui.open({ id: PANE, title: s.paneTitle }))}
          />
        </Box>
        {below}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    // Mobile draws no Select: no settings there.
    const Select = 'Select' in elements ? elements.Select : null
    const view = await read($, board)
    const st = settingsOf(view)
    const s = STRINGS[st.language]
    const { waiting, groups } = groupRows(view.rows)
    const isOpen = new Map<string, boolean>()
    for (const row of view.rows) isOpen.set(row.sessionId, (await read($, { ...expanded, id: row.sessionId })) === true)
    const isSettingsOpen = await read($, settingsOpen)

    const drawRow = (row: BoardRow) => {
      const open = isOpen.get(row.sessionId) === true
      const bar = phaseBar(row)
      const action = actionText(row, s)
      const tone = row.state === 'waiting' ? 'error' : row.state === 'stuck' ? 'warning' : undefined
      const hasDetails = row.recent.length > 0 || row.agents.length > 0
      const canJump = !row.isSelf && !row.isTerminal && row.hostSessionId !== null
      const tags = [row.branch, row.isSelf ? s.here : null, row.isTerminal ? s.terminal : null].filter(
        (t): t is string => t !== null,
      )

      return (
        <Box key={`row-${row.sessionId}`} flexDirection="column">
          <Box flexDirection="row" gap={1}>
            <Text>{ICONS[row.state]}</Text>
            {hasDetails ? (
              <Button
                key={`toggle-${row.sessionId}`}
                plain
                dimColor
                label={open ? '▾' : '▸'}
                onPress={() => quietly(update($, { ...expanded, id: row.sessionId }, v => v !== true))}
              />
            ) : null}
            {canJump ? (
              <Button key={`jump-${row.sessionId}`} plain label={row.title} onPress={() => quietly(jumpTo?.(row))} />
            ) : (
              <Text bold={row.isSelf}>{row.title}</Text>
            )}
            {tags.length > 0 ? <Text dimColor>{tags.join(' · ')}</Text> : null}
          </Box>
          <Box paddingLeft={3} flexDirection="row" gap={1}>
            {bar !== null ? (
              <Box key={`bar-${row.sessionId}`} flexDirection="row">
                <Text color={tone}>{bar.filled}</Text>
                <Text dimColor>{bar.empty}</Text>
              </Box>
            ) : null}
            <Text dimColor={tone === undefined} color={tone}>
              {detailText(row, s)}
            </Text>
          </Box>
          {action !== null ? (
            <Box paddingLeft={3}>
              <Text dimColor>{action}</Text>
            </Box>
          ) : null}
          {open ? (
            <Box flexDirection="column" paddingLeft={3}>
              {row.agents.length > 0 ? <Text dimColor bold>{s.agentsHeading}</Text> : null}
              {row.agents.slice(-DETAIL_ROWS).map(a => (
                <Text dimColor>
                  {a.isDone ? '✓' : '·'} {a.description}
                </Text>
              ))}
              {row.recent.length > 0 ? <Text dimColor bold>{s.recent}</Text> : null}
              {row.recent.slice(0, DETAIL_ROWS).map(label => (
                <Text dimColor>· {label}</Text>
              ))}
            </Box>
          ) : null}
        </Box>
      )
    }

    const hasDone = view.rows.some(r => r.state === 'done')
    const onOff = [
      { value: 'on', label: s.on },
      { value: 'off', label: s.off },
    ]
    const pick = (field: keyof Settings) => (value: string) => quietly(changeSetting?.(field, value))

    return (
      <Box flexDirection="column" gap={1}>
        {view.hasSessionsFile ? null : <Text color="warning">{s.fallback}</Text>}
        {view.rows.length === 0 ? <Text dimColor>{s.empty}</Text> : null}
        {waiting.length > 0 ? (
          <Box key="waiting" flexDirection="column">
            <Text bold color="error">
              {s.waitingSection}
            </Text>
            {waiting.map(drawRow)}
          </Box>
        ) : null}
        {groups.map(group => (
          <Box key={`group-${group.project}`} flexDirection="column">
            <Text bold dimColor>
              {group.project}
            </Text>
            {group.rows.map(drawRow)}
          </Box>
        ))}
        <Box key="footer" flexDirection="row" gap={2}>
          {hasDone ? <Button key="dismiss" plain dimColor label={s.dismiss} onPress={() => quietly(dismiss?.())} /> : null}
          {Select !== null ? (
            <Button
              key="settings"
              plain
              dimColor
              label={`⚙ ${s.settings} ${isSettingsOpen ? '▾' : '▸'}`}
              onPress={() => quietly(update($, settingsOpen, v => !v))}
            />
          ) : null}
        </Box>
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
