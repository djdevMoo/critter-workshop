// Draws the README pictures (docs/*.svg) with the mod's own drawing code. Run: node --experimental-strip-types scripts/readme-art.ts
import { masthead, room, seat, SEAT, MAIN_COLOR } from '../hooks/studio.ts'
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = new URL('../docs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const w = (id: string, name: string, mood: any, label: string, color: string, shape: any) => ({ id, name, mood, label, color, shape })
const clock = { hour: 14, minute: 5 }

const busy = {
  id: 'my-app', number: 1, title: 'my-app', isMine: true, status: 'working' as const,
  workers: [
    w('main', 'Claude', 'running', '$ npm test', MAIN_COLOR, 'spark'),
    w('h1', 'Explore the code', 'reading', 'reading app.ts', '#D4A27F', 'bean'),
    w('h2', 'Fix the parser', 'writing', 'editing parse.ts', '#C98B9A', 'bun'),
    w('h3', 'Find old calls', 'searching', 'grep fetchUser', '#8A9A5B', 'drop'),
  ],
}
const asking = {
  id: 'api', number: 2, title: 'api-server', isMine: false, status: 'waiting' as const,
  workers: [w('m2', 'Claude', 'waiting', 'needs your OK', MAIN_COLOR, 'spark'), w('h5', 'Write docs', 'done', 'done!', '#9B91C9', 'box')],
}
const stats = { rooms: 2, crew: 6, working: 4, finished: 12 }

type Drawn = { svg: string; width: number; height: number }

/** Stacks drawings into one SVG, each at its own size, `gap` units apart. */
function stack(parts: Drawn[], gap: number, title: string): string {
  const width = Math.max(...parts.map(p => p.width))
  let y = 0
  const inner = parts
    .map(p => {
      const placed = p.svg.replace(/ width="\d+" height="\d+"/, ` x="${(width - p.width) / 2}" y="${y}" width="${p.width}" height="${p.height}"`)
      y += p.height + gap
      return placed
    })
    .join('')
  const height = y - gap
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width * 2}" height="${height * 2}" role="img" aria-label="${title}"><title>${title}</title>${inner}</svg>`
}

mkdirSync(OUT, { recursive: true })
const hero = stack([masthead(stats, clock, true, false, 4), room(busy, clock, true, 4)], 8, 'The Critter Workshop: Claude and three helpers at work in one cottage')
const column = stack(
  [masthead(stats, clock, true, false, 2), room(busy, clock, true, 2), room(asking, clock, true, 2)],
  8,
  'The Critter Workshop in the right-hand column: two sessions, one waiting for you',
)
/** The chat: Claude beside the working line, and two helpers above the message box. */
function chat(ink: string, dim: string, box: string, edge: string): string {
  const at = (worker: any, x: number, y: number) =>
    seat(worker, true).replace('<svg ', `<svg x="${x}" y="${y}" `).replaceAll('url(#s0)', `url(#${worker.id})`).replaceAll('id="s0"', `id="${worker.id}"`)
  const say = (text: string, x: number, y: number, size: number, fill: string, weight = 400) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${text}</text>`
  const [claude, explore, fix] = busy.workers
  const helper = (worker: any, x: number) =>
    at(worker, x, 74) + say(worker.name, x + SEAT.width + 8, 88, 12, ink, 500) + say(worker.label, x + SEAT.width + 8, 104, 12, dim)
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 164" width="1120" height="328" role="img" font-family="system-ui, Segoe UI, sans-serif">' +
    '<title>Claude at a small desk beside the working line, with two helpers above the message box</title>' +
    at(claude, 8, 8) + say('Running tests…', 84, 30, 14, dim) + helper(explore, 8) + helper(fix, 208) +
    `<rect x="4.5" y="114.5" width="551" height="44" rx="12" fill="${box}" stroke="${edge}"/>` + say('Type / for commands', 20, 141, 14, dim) +
    '</svg>'
  )
}
writeFileSync(`${OUT}/chat-light.svg`, chat('#2A2622', '#77756E', '#FFFFFF', '#DDD9CF'))
writeFileSync(`${OUT}/chat-dark.svg`, chat('#EEEBE4', '#9C9A92', '#2B2B2A', '#45433F'))

// GitHub picks a picture by its own theme, so each comes in a fixed light and a fixed dark version.
const DARK = /@media \(prefers-color-scheme: dark\)\{((?:\.[a-z]\{[^}]*\})+)\}/g
const light = (svg: string) => svg.replace(DARK, '')
const dark = (svg: string) => svg.replace(/<style>(?:\.[a-z]\{[^}]*\})+@media \(prefers-color-scheme: dark\)\{((?:\.[a-z]\{[^}]*\})+)\}<\/style>/g, '<style>$1</style>')
for (const [name, svg] of [['hero', hero], ['column', column]] as const) {
  writeFileSync(`${OUT}/${name}-light.svg`, light(svg))
  writeFileSync(`${OUT}/${name}-dark.svg`, dark(svg))
  console.log(name, light(svg).length, dark(svg).length, (svg.match(DARK) ?? []).length, 'theme blocks')
}
