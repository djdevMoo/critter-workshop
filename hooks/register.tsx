import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Critter, Mood, Neighbor, Scene } from '../types'
import { colorFor, face, isMoving, MAIN_COLOR, masthead, room, SEAT, seat, shapeFor } from './studio'
import type { Room, Status, Worker } from './studio'

// The pane an earlier version opened; closed on start. The workshop is its own pane.
const OLD_PANE = 'critters'
const PANE = 'workshop'
const FINISHED_KEY = 'finished'
const MAIN = 'main'
const SESSION_PREFIX = 's:'

// Change a tag when that value's fields change: it declines what an earlier
// version stored, which outlives a reload.
const critters = atom({ plugin: 'critter-workshop', key: 'critters' } as const, [], {
  shape: 'critters-1',
})
const neighbors = atom({ plugin: 'critter-workshop', key: 'neighbors' } as const, [], {
  shape: 'neighbors-1',
})
const finished = atom({ plugin: 'critter-workshop', key: 'finished' } as const, 0)
const EMPTY_SCENE: Scene = { crew: [], others: [], finished: 0 }
const scene = atom({ plugin: 'critter-workshop', key: 'scene' } as const, EMPTY_SCENE, { shape: 'scene-1' })

const MINUTE = 60_000
const NAP_AFTER = 5 * MINUTE
const AGENT_LINGER = 8_000
const POLL_BUSY = 4_000
const POLL_QUIET = 20_000
// Each redraw restarts the pictures' animations, so the pane redraws at most this often,
// and only when something it shows has changed.
const SCENE_GAP = 1_500
const SCENE_SETTLE = 400

type Timer = { cancel(): void }

// Module state: a reload starts these over, which costs nothing that shows.
const live = {
  motion: true,
  inChat: true,
  showOthers: true,
  sessionId: '',
  folder: 'session',
  activeTools: new Map<string, number>(),
  lastNeighbors: '',
  pollTimer: undefined as Timer | undefined,
  publishTimer: undefined as Timer | undefined,
  napTimer: undefined as Timer | undefined,
  sceneTimer: undefined as Timer | undefined,
  sceneAt: 0,
  lastScene: '',
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? path
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** What a tool call looks like on a critter: its pose and a few words. */
function describe(tool: string, input: Record<string, unknown>): [Mood, string] {
  const file = basename(str(input.file_path) || str(input.notebook_path) || str(input.path))
  switch (tool) {
    case 'Read':
      return ['reading', file ? `reading ${file}` : 'reading']
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return ['writing', file ? `editing ${file}` : 'editing']
    case 'Write':
      return ['writing', file ? `writing ${file}` : 'writing']
    case 'Bash':
    case 'PowerShell': {
      // The program and its first argument, past any `cd …&&` and `VAR=…`.
      const words = str(input.command)
        .split(/&&|;|\n/)
        .map(part => part.trim())
        .filter(part => part && !/^cd\s/.test(part))
        .flatMap(part => part.split(/\s+/))
        .filter(word => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word))
      const cmd = words.slice(0, 2).join(' ').slice(0, 28)
      return ['running', cmd ? `$ ${cmd}` : 'running']
    }
    case 'Grep':
      return ['searching', str(input.pattern) ? `grep ${str(input.pattern)}` : 'searching']
    case 'Glob':
      return ['searching', str(input.pattern) ? `find ${str(input.pattern)}` : 'finding files']
    case 'ToolSearch':
      return ['searching', 'finding tools']
    case 'WebSearch':
      return ['browsing', 'searching web']
    case 'WebFetch':
      return ['browsing', 'reading a page']
    case 'Agent':
    case 'Task':
      return ['delegating', 'sending helper']
    case 'AskUserQuestion':
      return ['waiting', 'asking you']
    case 'Skill':
      return ['reading', str(input.skill) ? `skill ${str(input.skill)}` : 'a skill']
    case 'TodoWrite':
      return ['writing', 'planning']
    case 'SendMessage':
      return ['talking', 'messaging']
  }
  if (tool.startsWith('mcp__')) {
    const [, server = '', name = ''] = tool.split('__')
    if (/browser|chrome/i.test(server)) return ['browsing', 'in the browser']
    if (name === 'update_plan') return ['writing', 'planning']
    if (name === 'wrap_up') return ['writing', 'wrapping up']
    return ['running', name.replace(/_/g, ' ') || server]
  }
  return ['running', tool]
}

const WAITING_FOR: Record<string, string> = {
  'permission prompt': 'needs your OK',
  'input needed': 'needs you',
  'dialog open': 'dialog open',
  'goal proposal': 'has a plan',
  'sandbox request': 'needs your OK',
  'worker request': 'needs you',
}

/** Bookkeeping never gets in the way of real work. */
function safely(work: Promise<unknown>): void {
  work.catch(() => undefined)
}

// ---- The scene the pane draws, refreshed calmly ----

/** Something the pane shows may have changed: redraw soon, but never twice within SCENE_GAP. */
async function sceneChanged($: EngineInterface): Promise<void> {
  if (live.sceneTimer) return
  const now = await $.clock.now()
  const wait = Math.max(SCENE_SETTLE, live.sceneAt + SCENE_GAP - now)
  live.sceneTimer = $.clock.after(wait, () => {
    live.sceneTimer = undefined
    safely(flushScene($))
  })
}

async function flushScene($: EngineInterface): Promise<void> {
  const crew = await read($, critters)
  const others = await read($, neighbors)
  const done = await read($, finished)
  // Only what the picture shows: a new timestamp alone redraws nothing.
  const key = JSON.stringify([crew.map(c => [c.id, c.name, c.mood, c.label]), others.map(n => [n.id, n.name, n.mood, n.label, n.agents]), done])
  live.sceneAt = await $.clock.now()
  if (key === live.lastScene) return
  live.lastScene = key
  await update($, scene, () => ({ crew: [...crew], others: [...others], finished: done }))
}

async function setMood($: EngineInterface, id: string, mood: Mood, label: string, name?: string): Promise<void> {
  const list = await read($, critters)
  const found = list.find(c => c.id === id)
  if (found && found.mood === mood && found.label === label && (name === undefined || name === found.name)) return
  const at = await $.clock.now()
  await update($, critters, current => {
    if (!current.some(c => c.id === id)) {
      const fresh: Critter = {
        id,
        name: name ?? (id === MAIN ? 'Claude' : 'helper'),
        mood,
        label,
        isAgent: id !== MAIN,
        at,
      }
      // Claude always keeps a desk; past eight helpers the oldest gives up theirs.
      const all = [...current, fresh]
      return [...all.filter(c => !c.isAgent), ...all.filter(c => c.isAgent).slice(-8)]
    }
    return current.map(c => (c.id === id ? { ...c, mood, label, at, name: name ?? c.name } : c))
  })
  safely(sceneChanged($))
  if (id !== MAIN) return
  schedulePublish($)
  live.napTimer?.cancel()
  live.napTimer = undefined
  if (mood === 'done') {
    live.napTimer = $.clock.after(NAP_AFTER, () => safely(napIfDone($)))
  }
  if (isMoving(mood)) wakePoll($)
}

async function napIfDone($: EngineInterface): Promise<void> {
  const main = (await read($, critters)).find(c => c.id === MAIN)
  if (main?.mood === 'done') await setMood($, MAIN, 'sleeping', 'napping')
}

async function removeAgent($: EngineInterface, id: string): Promise<void> {
  live.activeTools.delete(id)
  await update($, critters, current => current.filter(c => c.id !== id || !c.isAgent || c.mood !== 'done'))
  safely(sceneChanged($))
}

/** Lets go of helpers that ended while nobody was listening: across a restart or a reload. */
async function dropGoneHelpers($: EngineInterface): Promise<void> {
  const agents = await $.agent.list()
  const running = new Set(agents.filter(a => ['pending', 'running', 'paused'].includes(a.taskStatus)).map(a => a.id))
  if (!(await read($, critters)).some(c => c.isAgent && !running.has(c.id))) return
  await update($, critters, current => current.filter(c => !c.isAgent || running.has(c.id)))
  safely(sceneChanged($))
}

// ---- Sharing this session's critter with the other sessions ----

function schedulePublish($: EngineInterface): void {
  if (!live.showOthers || !live.sessionId || live.publishTimer) return
  live.publishTimer = $.clock.after(800, () => {
    live.publishTimer = undefined
    safely(publish($))
  })
}

async function publish($: EngineInterface): Promise<void> {
  const list = await read($, critters)
  const main = list.find(c => c.id === MAIN)
  if (!main) return
  const me: Neighbor = {
    id: live.sessionId,
    name: live.folder,
    mood: main.mood,
    label: main.label,
    agents: list.filter(c => c.isAgent && c.mood !== 'done').length,
    at: await $.clock.now(),
  }
  await $.store.set(`${SESSION_PREFIX}${live.sessionId}`, me)
}

function wakePoll($: EngineInterface): void {
  if (!live.showOthers) return
  live.pollTimer?.cancel()
  live.pollTimer = $.clock.after(POLL_BUSY, () => safely(poll($)))
}

async function poll($: EngineInterface): Promise<void> {
  live.pollTimer = undefined
  const now = await $.clock.now()
  const found: Neighbor[] = []
  for (const key of await $.store.keys()) {
    if (!key.startsWith(SESSION_PREFIX) || key === `${SESSION_PREFIX}${live.sessionId}`) continue
    const value = (await $.store.get(key)) as Neighbor | undefined
    if (!value || typeof value.at !== 'number') continue
    const age = now - value.at
    if (age > 12 * 60 * MINUTE) {
      await $.store.delete(key)
      continue
    }
    // A busy session shows for up to half an hour without news (so a crashed
    // one fades out); a finished one shows for three minutes.
    if (isMoving(value.mood) ? age < 30 * MINUTE : value.mood === 'done' && age < 3 * MINUTE) {
      found.push(value)
    }
  }
  found.sort((a, b) => a.id.localeCompare(b.id))
  const text = JSON.stringify(found.map(n => [n.id, n.mood, n.label, n.agents, n.name]))
  if (text !== live.lastNeighbors) {
    live.lastNeighbors = text
    await update($, neighbors, () => found.slice(0, 6))
    safely(sceneChanged($))
  }
  const mine = (await read($, critters)).some(c => isMoving(c.mood))
  const anyBusy = mine || found.some(n => isMoving(n.mood))
  live.pollTimer = $.clock.after(anyBusy ? POLL_BUSY : POLL_QUIET, () => safely(poll($)))
}

// ---- Today's finished count, shared by every session ----

function today(): string {
  return new Date().toDateString()
}

async function loadFinished($: EngineInterface): Promise<void> {
  const saved = (await $.store.get(FINISHED_KEY)) as { day?: string; n?: number } | undefined
  const n = saved?.day === today() && typeof saved.n === 'number' ? saved.n : 0
  await update($, finished, () => n)
}

async function bumpFinished($: EngineInterface): Promise<void> {
  const saved = (await $.store.get(FINISHED_KEY)) as { day?: string; n?: number } | undefined
  const n = (saved?.day === today() && typeof saved.n === 'number' ? saved.n : 0) + 1
  await $.store.set(FINISHED_KEY, { day: today(), n })
  await update($, finished, () => n)
  safely(sceneChanged($))
}

// ---- The workshop's rooms, from this session and the others ----

function statusOf(main: Mood | undefined, anyBusy: boolean): Status {
  if (main === 'waiting') return 'waiting'
  if (anyBusy) return 'working'
  if (main === 'done') return 'done'
  if (main === 'sleeping') return 'napping'
  return 'idle'
}

function buildRooms(mine: readonly Critter[], others: readonly Neighbor[]): Room[] {
  const workers = mine.map(toWorker)
  const main = mine.find(c => c.id === MAIN)
  const rooms: Room[] = [
    {
      id: live.sessionId || 'here',
      number: 1,
      title: live.folder,
      isMine: true,
      status: statusOf(main?.mood, mine.some(c => isMoving(c.mood) && c.mood !== 'waiting')),
      workers,
    },
  ]
  others.forEach((n, i) => {
    const helpers: Worker[] = Array.from({ length: Math.min(n.agents, 8) }, (_, k) => ({
      id: `${n.id}:${k}`,
      name: 'helper',
      mood: 'thinking' as const,
      label: 'helping out',
      color: colorFor(`${n.id}:${k}`),
      shape: shapeFor(`${n.id}:${k}`),
    }))
    rooms.push({
      id: n.id,
      number: i + 2,
      title: n.name,
      isMine: false,
      status: statusOf(n.mood, isMoving(n.mood) && n.mood !== 'waiting'),
      workers: [{ id: n.id, name: 'Claude', mood: n.mood, label: n.label, color: MAIN_COLOR, shape: 'spark' }, ...helpers],
    })
  })
  return rooms
}

function toWorker(c: Critter): Worker {
  return {
    id: c.id,
    name: c.name,
    mood: c.mood,
    label: c.label,
    color: c.isAgent ? colorFor(c.id) : MAIN_COLOR,
    shape: c.isAgent ? shapeFor(c.id) : 'spark',
  }
}

/**
 * Who stands above the message box: helpers while they work, and anyone waiting for the
 * person, here or in another session. Usually nobody, and then nothing is drawn.
 */
function onDeck(crew: readonly Critter[], others: readonly Neighbor[]): Worker[] {
  const waiting = [
    ...crew.filter(c => c.mood === 'waiting').map(toWorker),
    ...others
      .filter(n => n.mood === 'waiting')
      .map((n): Worker => ({ id: n.id, name: n.name, mood: n.mood, label: n.label, color: MAIN_COLOR, shape: 'spark' })),
  ]
  return [...waiting, ...crew.filter(c => c.isAgent && c.mood !== 'waiting').map(toWorker)]
}

export const register: Register = (on, options) => {
  live.motion = options.motion !== false
  live.showOthers = options.showOtherSessions !== false
  live.inChat = options.inChat !== false

  // ---- Session ----

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    live.sessionId = await $.session.id()
    live.folder = basename(e.cwd) || 'session'
    await $.command.register({
      name: 'critters',
      description: 'Open or close the full Critter Workshop',
    })
    // A fresh start or a reload: keep what is there, but make sure Claude is.
    if (!(await read($, critters)).some(c => c.id === MAIN)) {
      await setMood($, MAIN, 'idle', 'hi!', 'Claude')
    }
    await dropGoneHelpers($).catch(() => undefined)
    await loadFinished($)
    live.lastScene = ''
    await flushScene($)
    // Earlier versions opened a pane by themselves. This one lives in the chat, so tidy theirs away.
    safely($.ui.close({ id: OLD_PANE }))
    safely($.ui.close({ id: PANE }))
    if (live.showOthers) {
      schedulePublish($)
      live.pollTimer?.cancel()
      live.pollTimer = $.clock.after(1_500, () => safely(poll($)))
    }
    return result
  })

  on('session.end', async ($, e, next) => {
    live.pollTimer?.cancel()
    live.publishTimer?.cancel()
    live.napTimer?.cancel()
    live.sceneTimer?.cancel()
    if (live.sessionId) {
      await $.store.delete(`${SESSION_PREFIX}${live.sessionId}`).catch(() => undefined)
    }
    return next(e)
  })

  on('command.run', { command: 'critters' }, async $ => {
    const isOpen = (await $.ui.panes()).some(p => p.id === PANE)
    if (isOpen) {
      await $.ui.close({ id: PANE })
      return { text: 'The workshop is closed. Type /critters to open it again.' }
    }
    await $.ui.open({ id: PANE, title: 'Critter Workshop' })
    return { text: 'The Critter Workshop is open. Type /critters again to close it.' }
  })

  // ---- What Claude and its helpers are doing ----

  on('turn.start', ($, e, next) => {
    const id = e.agentId ?? MAIN
    live.activeTools.set(id, 0)
    safely(setMood($, id, 'thinking', 'thinking…'))
    if (id === MAIN) safely(dropGoneHelpers($))
    return next(e)
  })

  // Thinking vs. typing a reply, told apart by the stream's chunks. Only a
  // change of kind writes anything.
  on('turn.step', async function* ($, e, next) {
    const id = e.agentId ?? MAIN
    const stream = next(e)
    let last = ''
    for await (const chunk of stream) {
      const kind = chunk.kind
      if ((kind === 'thinking' || kind === 'text') && kind !== last && !live.activeTools.get(id)) {
        safely(
          kind === 'thinking'
            ? setMood($, id, 'thinking', 'thinking…')
            : setMood($, id, 'talking', id === MAIN ? 'typing reply' : 'writing notes'),
        )
      }
      if (kind === 'thinking' || kind === 'text' || kind === 'tool') last = kind
      yield chunk
    }
    return await stream.result
  })

  on('tool.call', async ($, e, next) => {
    const id = e.agentId ?? MAIN
    const [mood, label] = describe(String(e.tool), e as unknown as Record<string, unknown>)
    live.activeTools.set(id, (live.activeTools.get(id) ?? 0) + 1)
    // Awaited, in order, so a quick tool's "done" never lands before its "start".
    await setMood($, id, mood, label).catch(() => undefined)
    try {
      return await next(e)
    } finally {
      const left = Math.max(0, (live.activeTools.get(id) ?? 1) - 1)
      live.activeTools.set(id, left)
      if (left === 0) await setMood($, id, 'thinking', 'thinking…').catch(() => undefined)
    }
  }).catch(($, e, next) => next(e))

  on('classic.SubagentStart', async ($, e, next) => {
    let name = e.agent_type || 'helper'
    try {
      const info = (await $.agent.list()).find(a => a.id === e.agent_id)
      if (info?.description) name = info.description
    } catch {
      // The type's name will do.
    }
    safely(setMood($, e.agent_id, 'thinking', 'starting…', name))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.SubagentStop', ($, e, next) => {
    const id = e.agent_id
    safely(setMood($, id, 'done', 'done!'))
    safely(bumpFinished($))
    $.clock.after(AGENT_LINGER, () => safely(removeAgent($, id)))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', ($, e, next) => {
    const id = e.agentId ?? MAIN
    live.activeTools.set(id, 0)
    if (id === MAIN) {
      safely(
        e.isAborted
          ? setMood($, MAIN, 'idle', 'stopped')
          : setMood($, MAIN, 'done', e.reason === 'error' ? 'hit an error' : 'all done'),
      )
      if (!e.isAborted && e.reason !== 'error') safely(bumpFinished($))
    } else {
      safely(setMood($, id, 'done', 'done!'))
    }
    return next(e)
  })

  on('session.state', async ($, e, next) => {
    if (e.status === 'waiting') {
      safely(setMood($, MAIN, 'waiting', WAITING_FOR[e.waitingFor ?? ''] ?? 'needs you'))
    } else if (e.status === 'busy') {
      const main = (await read($, critters)).find(c => c.id === MAIN)
      if (main?.mood === 'waiting') safely(setMood($, MAIN, 'thinking', 'thinking…'))
    }
    return next(e)
  })

  // ---- Drawing: in the chat ----

  // The app's own "Working…" line, words, clock and all, with Claude at its desk beside it.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !live.inChat) return next(e)
    const crew = (await read($, scene)).crew
    const found = crew.find(c => c.id === e.requestId) ?? crew.find(c => c.id === MAIN)
    if (!found) return next(e)
    // The line shows only while a turn runs, so a mood left from before it reads as thinking.
    const worker = toWorker(isMoving(found.mood) ? found : { ...found, mood: 'thinking' })
    const { Box, Svg } = $.ui.resolve(e)
    return (
      <Box alignItems="center" gap="sm">
        <Svg source={seat(worker, live.motion)} alt="" width={SEAT.width} height={SEAT.height} />
        {await next(e)}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  // Above the message box: the helpers at work, and anyone waiting for the person.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !live.inChat || e.props.hasSurvey || e.props.isCollapsed) return next(e)
    const shown = await read($, scene)
    const everyone = onDeck(shown.crew, live.showOthers ? shown.others : [])
    if (everyone.length === 0) return next(e)
    const fit = Math.max(1, Math.min(4, Math.floor((e.props.bodyColumns || 90) / 28)))
    const seated = everyone.slice(0, fit)
    const more = everyone.length - seated.length
    const { Box, Svg, Text } = $.ui.resolve(e)
    return (
      <Box alignItems="center" gap="md">
        {seated.map(w => (
          <Box key={w.id} alignItems="center" gap="sm" flexShrink={1} minWidth={0}>
            <Svg source={seat(w, live.motion)} alt="" width={SEAT.width} height={SEAT.height} />
            <Box flexDirection="column" flexShrink={1} minWidth={0}>
              <Text size="footnote" weight="medium" wrap="truncate-end">
                {w.name}
              </Text>
              <Text size="footnote" dimColor wrap="truncate-end">
                {w.label}
              </Text>
            </Box>
          </Box>
        ))}
        {more > 0 ? (
          <Text size="footnote" dimColor>
            {`+${more} more`}
          </Text>
        ) : null}
      </Box>
    )
  }).catch(($, e, next) => next(e))

  // ---- Drawing: the full workshop, opened with /critters ----

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const shown = await read($, scene)
    const mine = shown.crew
    const others = live.showOthers ? shown.others : []
    const rooms = buildRooms(mine, others)
    const crew = rooms.flatMap(r => r.workers)
    const stats = {
      rooms: rooms.length,
      crew: crew.length,
      working: crew.filter(w => isMoving(w.mood) && w.mood !== 'waiting').length,
      finished: shown.finished,
    }

    if (e.surface === 'terminal') {
      const { Box, Text } = $.ui.resolve(e)
      return (
        <Box flexDirection="column">
          <Text bold>{`Critter Workshop · ${stats.working} working · ${stats.finished} finished today`}</Text>
          {rooms.map(r => (
            <Box flexDirection="column" marginTop={1}>
              <Text bold>{`${String(r.number).padStart(2, '0')} ${r.title} · ${r.status}`}</Text>
              {r.workers.map(w => (
                <Text dimColor wrap="truncate-end">{`  ${face(w.mood)} ${w.name}: ${w.label}`}</Text>
              ))}
            </Box>
          ))}
        </Box>
      )
    }

    const { Box, Svg } = $.ui.resolve(e)
    const now = new Date()
    const clock = { hour: now.getHours(), minute: now.getMinutes() }
    const placement = 'placement' in e.props ? e.props.placement : 'dock'
    const edges = 'anchoredEdges' in e.props ? (e.props.anchoredEdges ?? []) : []
    // A widget floating in a corner of the chat gets the counts alone; in the rail it gets everything.
    const isGlance = placement === 'widget' && edges.length > 0
    const perRow = placement === 'full' ? 4 : 2
    const head = masthead(stats, clock, live.motion, isGlance, perRow)
    const drawn = isGlance ? [] : rooms.map(r => room(r, clock, live.motion, perRow))
    // Plain pictures, not interactive frames: a frame reloads (and blinks) whenever its picture changes,
    // while a picture swaps in place. Each asks for the height it needs at the column's width.
    const across = placement === 'full' ? 960 : 400
    const tall = (d: { width: number; height: number }) => Math.round((across * d.height) / d.width)
    return (
      <Box flexDirection="column" gap={1}>
        <Svg source={head.svg} alt={head.alt} height={tall(head)} />
        {drawn.map(d => (
          <Svg source={d.svg} alt={d.alt} height={tall(d)} />
        ))}
      </Box>
    )
  })

  // A helper's row in the Background tasks list says what its critter is up to.
  on('ui.render', { component: 'AgentRow' }, async ($, e, next) => {
    const helper = (await read($, critters)).find(c => c.id === e.requestId)
    if (!helper) return next(e)
    return next({ ...e, props: { ...e.props, label: `${face(helper.mood)} ${helper.label}` } })
  })
}
