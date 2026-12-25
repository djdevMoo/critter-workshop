import { expect, mock, test } from 'claude-code/testing'

const PANE = {
  plugin: 'critter-workshop',
  component: 'Pane',
  requestId: 'workshop',
  props: {
    title: 'Critter Workshop',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('the full workshop never opens itself, and shows a tool call at work', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: 1_000 })
  let opened = 0
  on('command.register', () => ({ value: { command: 'critters' } }))
  on('agent.list', () => ({ value: [] }))
  on('session.id', () => ({ value: 'test-session' }))
  on('ui.close', () => ({ value: undefined }))
  on('ui.open', () => {
    opened++
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  // While the tool runs, Claude's desk says what it is reading.
  let during = ''
  let isPeeking = true
  on('tool.call', async () => {
    if (!isPeeking) return { result: {} }
    await clock.advance(3_000) // the pane redraws a moment after a change, not at once
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    during = JSON.stringify(await ui.drawn())
    await ui.unmount()
    return { result: {} }
  })

  await $.session.start({ cwd: '/home/me/my-app', surface: 'desktop', isInteractive: true })
  expect(opened).toBe(0)
  await $.tool.call({ tool: 'Read', file_path: '/x/notes.md' })
  expect(during).toContain('reading notes.md')
  expect(during).toContain('my-app')

  // On the desktop: the masthead and one room, drawn as pixel art.
  await clock.advance(3_000)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const tree = JSON.stringify(await ui.drawn())
  expect(tree).toContain('CRITTER WORKSHOP')
  expect(tree).toContain('crispEdges')
  expect(tree).toContain('thinking…') // back to thinking once the read is done
  await ui.unmount()

  // A burst of tool calls redraws the pane once, not once per call.
  isPeeking = false
  let draws = 0
  const counted = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const before = JSON.stringify(await counted.drawn())
  for (const file of ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts']) await $.tool.call({ tool: 'Read', file_path: `/x/${file}` })
  if (JSON.stringify(await counted.drawn()) !== before) draws++
  expect(draws).toBe(0) // nothing yet: the redraw waits for the burst to settle
  await clock.advance(3_000)
  // Every read had finished, so Claude is back to thinking: the burst ended where it began and never redrew.
  expect(JSON.stringify(await counted.drawn())).toBe(before)
  await counted.unmount()

  // In the session rail the widget shows the whole workshop, two desks to a floor.
  const rail = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'widget', anchoredEdges: [] }, surface: 'desktop' })
  const railTree = JSON.stringify(await rail.drawn())
  expect(railTree).toContain('thinking…')
  expect(railTree).toContain('viewBox=\\"0 0 236 ') // roomWidth(2) * 2
  expect(railTree).toMatch(/"height":(\d{3})/) // every drawing asks for its full height, not the frame's default 150
  await rail.unmount()

  // Floating in a corner of the chat, it shows the counts alone.
  const corner = await $.ui.mount({ ...PANE, props: { ...PANE.props, placement: 'widget', anchoredEdges: ['bottom', 'right'] }, surface: 'desktop' })
  const cornerTree = JSON.stringify(await corner.drawn())
  expect(cornerTree).toContain('CRITTER WORKSHOP')
  expect(cornerTree).not.toContain('thinking…')
  await corner.unmount()
})

const BAND = {
  plugin: 'critter-workshop',
  component: 'AbovePrompt',
  requestId: 'site:above-prompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 90,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const LINE = {
  plugin: 'critter-workshop',
  component: 'Spinner',
  requestId: 'main',
  props: { word: 'Creating notes.md', message: null, suffix: '…', mode: 'tool-use' },
} as const

test('Claude sits beside the working line, and helpers come and go above the message box', async ($, on) => {
  mock.store(on)
  const clock = mock.clock(on, { now: 1_000 })
  on('command.register', () => ({ value: { command: 'critters' } }))
  on('agent.list', () => ({ value: [] }))
  on('session.id', () => ({ value: 'test-session' }))
  on('ui.close', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('classic.SubagentStart', () => ({}))
  on('classic.SubagentStop', () => ({}))
  on('ui.render', { component: 'Spinner' }, ($, e) => $.ui.resolve(e).Text({ children: [`${e.props.word}${e.props.suffix}`] }))
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => $.ui.resolve(e).Box({}))
  await $.session.start({ cwd: '/home/me/my-app', surface: 'desktop', isInteractive: true })

  // The app's own words stay, with one picture beside them.
  const line = await $.ui.mount({ ...LINE, surface: 'desktop' })
  const drawn = JSON.stringify(await line.drawn())
  expect(drawn).toContain('Creating notes.md')
  expect(drawn.split('<svg').length - 1).toBe(1)
  await line.unmount()

  // The terminal's line is left alone.
  const plain = await $.ui.mount({ ...LINE, surface: 'terminal' })
  expect(JSON.stringify(await plain.drawn())).not.toContain('<svg')
  await plain.unmount()

  // Nobody helping, nothing above the message box.
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(JSON.stringify(await band.drawn())).not.toContain('<svg')

  for (const n of [1, 2, 3, 4, 5]) {
    await $.classic.SubagentStart({ agent_id: `a${n}`, agent_type: `Helper ${n}` })
  }
  await clock.advance(3_000)
  const busy = JSON.stringify(await band.drawn())
  expect(busy).toContain('Helper 1')
  expect(busy.split('<svg').length - 1).toBe(3)
  expect(busy).toContain('+2 more')

  for (const n of [1, 2, 3, 4, 5]) {
    await $.classic.SubagentStop({ agent_id: `a${n}`, agent_type: `Helper ${n}`, stop_hook_active: false, agent_transcript_path: '' })
  }
  await clock.advance(3_000)
  expect(JSON.stringify(await band.drawn())).toContain('done!')
  await clock.advance(12_000)
  expect(JSON.stringify(await band.drawn())).not.toContain('<svg')
  await band.unmount()
})
