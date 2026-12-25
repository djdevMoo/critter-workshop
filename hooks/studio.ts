// The Critter Workshop: a pixel-art cutaway of little clay-roofed workshops,
// one per Claude Code session. Each worker at a desk is Claude or one of its
// helpers, its screen and pose showing what it is doing right now.
//
// Everything is drawn as SVG on a 2-pixel grid (`crispEdges`), animated with
// SMIL, so the page plays it and this module only redraws when something changes.

import type { Mood } from '../types'

export type Shape = 'spark' | 'bean' | 'bun' | 'drop' | 'box'

export type Worker = {
  id: string
  name: string
  mood: Mood
  label: string
  color: string
  shape: Shape
}

export type Status = 'working' | 'waiting' | 'done' | 'idle' | 'napping'

export type Room = {
  id: string
  number: number
  title: string
  isMine: boolean
  status: Status
  workers: Worker[]
}

export type Stats = { rooms: number; crew: number; working: number; finished: number }

// ---- Colours and small helpers ----

export const MAIN_COLOR = '#D97757'
const PALETTE = ['#D4A27F', '#8A9A5B', '#6A9BCC', '#CC785C', '#C98B9A', '#9B91C9']
const HELPER_SHAPES: readonly Shape[] = ['bean', 'bun', 'drop', 'box']

function hash(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0
  return h
}

export function colorFor(seed: string): string {
  return PALETTE[hash(seed) % PALETTE.length] ?? MAIN_COLOR
}

export function shapeFor(seed: string): Shape {
  return HELPER_SHAPES[(hash(seed) >>> 8) % HELPER_SHAPES.length] ?? 'bean'
}

const STILL: ReadonlySet<Mood> = new Set<Mood>(['idle', 'done', 'sleeping'])

export function isMoving(mood: Mood): boolean {
  return !STILL.has(mood)
}

function shade(hex: string, by = 0.32): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(by >= 0 ? v * (1 - by) : v + (255 - v) * -by)))
      .toString(16)
      .padStart(2, '0')
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`
}

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function rand(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

/** A one-glyph face for surfaces that draw text only. */
export function face(mood: Mood): string {
  switch (mood) {
    case 'thinking':
      return '(•ᴗ•)…'
    case 'talking':
      return '(•o•)'
    case 'reading':
      return '(•_•)📖'
    case 'writing':
      return '(•ᴗ•)✎'
    case 'running':
      return 'ᕕ(•ᴗ•)ᕗ'
    case 'searching':
      return '(•ᴗ•)🔍'
    case 'browsing':
      return '(•ᴗ•)🌐'
    case 'delegating':
      return '(•ᴗ•)ノ'
    case 'waiting':
      return '(•ᴗ•)?'
    case 'done':
      return '(^ᴗ^)✓'
    case 'sleeping':
      return '(-ᴗ-)zz'
    default:
      return '(•ᴗ•)'
  }
}

// ---- The pixel grid ----

const U = 2 // svg units per pixel
const DESK_W = 54
const ROW_H = 34
/** A room's width, in pixels, for this many desks to a floor. */
export function roomWidth(perRow: number): number {
  return perRow * DESK_W + 10
}
/** How much bigger than its own size a drawing may grow to fill its column. */
const MAX_SCALE = 2.4
type Anim = (markup: string) => string

function px(x: number, y: number, w: number, h: number, fill: string, inner = ''): string {
  const attrs = `x="${x * U}" y="${y * U}" width="${w * U}" height="${h * U}" fill="${fill}"`
  return inner ? `<rect ${attrs}>${inner}</rect>` : `<rect ${attrs}/>`
}

/** Draws a sprite of letters, merging runs of one letter into one rect. */
function sprite(rows: readonly string[], x: number, y: number, colors: Record<string, string>): string {
  let out = ''
  rows.forEach((row, r) => {
    let i = 0
    while (i < row.length) {
      const ch = row[i] ?? '.'
      let j = i + 1
      while (j < row.length && row[j] === ch) j++
      const fill = colors[ch]
      if (fill) out += px(x + i, y + r, j - i, 1, fill)
      i = j
    }
  })
  return out
}

// Twelve by twelve. B body, D outline, E eye, C cheek, M mouth, A accent, W shine.
const SPRITES: Record<Shape, readonly string[]> = {
  spark: [
    '.....AA.....',
    '..A..AA..A..',
    '...A.AA.A...',
    '..DDDDDDDD..',
    '.DBBBBBBBBD.',
    '.DBWBBBBBBD.',
    '.DBEBBBBEBD.',
    '.DCBBMMBBCD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
  ],
  bean: [
    '...AA..AA...',
    '....AAAA....',
    '.....AA.....',
    '...DDDDDD...',
    '..DBBBBBBD..',
    '.DBWBBBBBBD.',
    '.DBEBBBBEBD.',
    '.DCBBMMBBCD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
  ],
  bun: [
    '............',
    '.DDD....DDD.',
    '.DAD....DAD.',
    '.DBBDDDDBBD.',
    'DBBBBBBBBBBD',
    'DBBWBBBBBBBD',
    'DBBEBBBBEBBD',
    'DBCBBMMBBCBD',
    'DBBBBBBBBBBD',
    'DBBBBBBBBBBD',
    'DBBBBBBBBBBD',
    'DBBBBBBBBBBD',
  ],
  drop: [
    '.....DD.....',
    '....DBBD....',
    '....DWBD....',
    '...DBBBBD...',
    '..DBBBBBBD..',
    '.DBBBBBBBBD.',
    '.DBEBBBBEBD.',
    '.DCBBMMBBCD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
    '.DBBBBBBBBD.',
  ],
  box: [
    '.....AA.....',
    '.....DD.....',
    '..DDDDDDDD..',
    '..DBBBBBBD..',
    '.DDBBBBBBDD.',
    '.DDEEBBEEDD.',
    '..DBBBBBBD..',
    '..DBMMMMBD..',
    '..DDDDDDDD..',
    '...DBBBBD...',
    '..DBBBBBBD..',
    '..DBBBBBBD..',
  ],
}
const ACCENT: Record<Shape, string> = {
  spark: '#F6C9A8',
  bean: '#7FA650',
  bun: '#F4A3A3',
  drop: '#F0E6D8',
  box: '#F2C14E',
}

// The workshop's own colours: cream plaster, terracotta, warm wood.
const C = {
  wall: '#F4E9D8',
  wallNight: '#E9DAC2',
  dots: '#E8D9C2',
  timber: '#8A5A3B',
  timberDark: '#6E4630',
  wood: '#C18A5A',
  woodEdge: '#8A5A3B',
  deskFront: '#9C6A45',
  deskPanel: '#8A5A3B',
  floor: '#7A4E33',
  floorDark: '#6B4430',
  tile: '#C4643F',
  tileAlt: '#B35634',
  tileSeam: '#9A4A2D',
  ridge: '#8E4129',
  brick: '#A9553A',
  brickDark: '#7A3B27',
  grass: '#7E9B5A',
  grassDark: '#647F45',
  stone: '#8C8279',
  ink: '#2A1E1A',
  cheek: '#F4A3A3',
  cream: '#FFF6E8',
  screenDark: '#2B2522',
  screenOff: '#1E1A18',
  screenLight: '#F7F1E7',
  line: '#B9AC9C',
  term: '#8BC47A',
  glow: '#FFD98A',
}

type Phase = 'day' | 'dawn' | 'dusk' | 'night'

export function phaseOf(hour: number): Phase {
  if (hour >= 21 || hour < 5) return 'night'
  if (hour < 8) return 'dawn'
  if (hour >= 18) return 'dusk'
  return 'day'
}

// ---- One desk and its worker ----


function screen(w: Worker, x: number, y: number, id: string, a: Anim): string {
  // A 16 by 10 screen at (x, y).
  const clipId = `s${id}`
  const lines = (color: string, count: number, seed: number) =>
    Array.from({ length: count }, (_, i) =>
      px(x + 2, y + 2 + i * 2, 4 + Math.floor(rand(seed + i) * 9), 1, color),
    ).join('')
  const inside = (fill: string, body: string) =>
    `<clipPath id="${clipId}"><rect x="${x * U}" y="${y * U}" width="${16 * U}" height="${10 * U}"/></clipPath>` +
    px(x, y, 16, 10, fill) +
    `<g clip-path="url(#${clipId})">${body}</g>`
  const cursor = (cx: number, cy: number, color: string) =>
    px(cx, cy, 1, 1, color, a('<animate attributeName="opacity" values="1;1;0;0" dur="1s" repeatCount="indefinite"/>'))

  switch (w.mood) {
    case 'thinking': {
      const dots = [0, 1, 2]
        .map(i =>
          px(
            x + 4 + i * 3,
            y + 4,
            2,
            2,
            MAIN_COLOR,
            a(
              `<animate attributeName="opacity" values="0.25;1;0.25" dur="1.2s" begin="${i * 0.2}s" repeatCount="indefinite"/>`,
            ),
          ),
        )
        .join('')
      return inside(C.screenDark, dots)
    }
    case 'talking':
    case 'writing': {
      const grow = px(
        x + 2,
        y + 8,
        1,
        1,
        MAIN_COLOR,
        a(`<animate attributeName="width" values="${U};${10 * U};${10 * U}" dur="2.4s" repeatCount="indefinite"/>`),
      )
      return inside(C.screenLight, lines(C.line, 3, hash(w.id) % 97) + grow)
    }
    case 'reading': {
      const scroll = `<g>${a(
        `<animateTransform attributeName="transform" type="translate" values="0 0;0 ${-8 * U}" dur="3s" repeatCount="indefinite"/>`,
      )}${lines(C.line, 9, hash(w.id) % 89)}</g>`
      return inside(C.screenLight, scroll)
    }
    case 'running': {
      const rows = [0, 1, 2]
        .map(i => px(x + 2, y + 2 + i * 2, 1, 1, MAIN_COLOR) + px(x + 4, y + 2 + i * 2, 3 + ((i * 5 + 3) % 8), 1, C.term))
        .join('')
      return inside(C.screenDark, rows + px(x + 2, y + 8, 1, 1, MAIN_COLOR) + cursor(x + 4, y + 8, C.term))
    }
    case 'searching': {
      const lens =
        `<g>${a(
          `<animateTransform attributeName="transform" type="translate" values="0 0;${8 * U} ${2 * U};${2 * U} ${4 * U};0 0" dur="2.6s" repeatCount="indefinite"/>`,
        )}` +
        `<rect x="${(x + 3) * U}" y="${(y + 1) * U}" width="${4 * U}" height="${4 * U}" fill="none" stroke="${C.ink}" stroke-width="${U}"/>` +
        px(x + 7, y + 5, 2, 2, C.ink) +
        '</g>'
      return inside(C.screenLight, lines(C.line, 4, 7) + lens)
    }
    case 'browsing': {
      const globe =
        px(x + 3, y + 4, 4, 4, '#6A9BCC') + px(x + 4, y + 5, 1, 2, '#8A9A5B') + px(x + 8, y + 4, 6, 1, C.line) + px(x + 8, y + 6, 4, 1, C.line)
      return inside('#E3ECF4', px(x, y, 16, 2, '#6A9BCC') + px(x + 1, y, 1, 1, C.cream) + globe)
    }
    case 'delegating': {
      const plane =
        `<g>${a(
          `<animateTransform attributeName="transform" type="translate" values="0 0;${10 * U} ${-6 * U}" dur="1.6s" repeatCount="indefinite"/>` +
            '<animate attributeName="opacity" values="1;1;0" dur="1.6s" repeatCount="indefinite"/>',
        )}` +
        `<path d="M ${(x + 4) * U} ${(y + 6) * U} l ${6 * U} ${-3 * U} l ${-2 * U} ${5 * U} z" fill="${C.cream}" stroke="${C.ink}" stroke-width="1"/></g>`
      return inside(C.screenLight, lines(C.line, 2, 3)) + plane
    }
    case 'waiting': {
      const q = sprite(['.OOO.', 'O...O', '...O.', '..O..', '.....', '..O..'], x + 6, y + 2, { O: '#F2A65A' })
      return inside(
        C.screenDark,
        `<g>${a('<animate attributeName="opacity" values="1;1;0.2" dur="1s" repeatCount="indefinite"/>')}${q}</g>`,
      )
    }
    case 'done': {
      const check = sprite(['.......O', '......O.', 'O....O..', '.O..O...', '..OO....'], x + 4, y + 3, { O: '#5E8B3E' })
      return inside('#E3EFD8', check)
    }
    case 'sleeping':
      return inside(C.screenOff, px(x + 14, y + 8, 1, 1, '#5E8B3E'))
    default: {
      // A screensaver: a little spark bouncing about.
      const bounce = px(
        x + 2,
        y + 2,
        2,
        2,
        MAIN_COLOR,
        a(
          `<animateTransform attributeName="transform" type="translate" values="0 0;${11 * U} ${5 * U};${5 * U} ${6 * U};${12 * U} 0;0 0" dur="6s" repeatCount="indefinite"/>`,
        ),
      )
      return inside(C.screenDark, bounce)
    }
  }
}

function desk(w: Worker, x: number, top: number, index: number, a: Anim, motion: boolean): string {
  const sx = x + 6 // the worker's sprite
  const sy = top + 6
  const deskY = top + 18
  const body = w.color
  const colors: Record<string, string> = {
    B: body,
    D: shade(body, 0.45),
    E: w.mood === 'sleeping' ? shade(body, 0.45) : C.ink,
    C: C.cheek,
    M: shade(body, 0.55),
    A: ACCENT[w.shape],
    W: shade(body, -0.45),
  }
  const rows = SPRITES[w.shape]
  let out = ''

  // Chair back, then the worker.
  out += px(sx - 1, top + 11, 14, 8, '#6B4A36') + px(sx, top + 12, 12, 6, '#7D5841')
  const bobs: Partial<Record<Mood, string>> = {
    thinking: `values="0 0;0 ${-U / 2};0 0" dur="1.8s"`,
    running: `values="0 0;0 ${-U};0 0" dur="0.4s"`,
    waiting: `values="0 0;0 ${-U};0 0" dur="0.8s"`,
    sleeping: `values="0 0;0 ${U / 2};0 0" dur="3.6s"`,
    talking: `values="0 0;0 ${-U / 2};0 0" dur="0.9s"`,
  }
  const bob = bobs[w.mood]
  let figure = sprite(rows, sx, sy, colors)
  // Eyes blink now and then (closed for good while napping).
  const blinkDur = (3.5 + rand(hash(w.id)) * 2.5).toFixed(1)
  rows.forEach((row, r) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] !== 'E') continue
      if (w.mood === 'sleeping' || !motion) continue
      // A lid in the body's colour, shown for a moment every few seconds.
      figure += px(
        sx + i,
        sy + r,
        1,
        1,
        body,
        `<animate attributeName="opacity" values="0;0;1;0" keyTimes="0;0.93;0.96;1" dur="${blinkDur}s" repeatCount="indefinite"/>`,
      ).replace('<rect ', '<rect opacity="0" ')
    }
  })
  out += bob
    ? `<g>${a(`<animateTransform attributeName="transform" type="translate" ${bob} repeatCount="indefinite"/>`)}${figure}</g>`
    : figure

  // The desk.
  out += px(x + 2, deskY, DESK_W - 4, 2, C.wood) + px(x + 2, deskY + 2, DESK_W - 4, 1, C.woodEdge)
  out += px(x + 3, deskY + 3, DESK_W - 6, 10, C.deskFront) + px(x + 4, deskY + 4, DESK_W - 8, 8, C.deskPanel)
  out += px(x + 3, deskY + 13, 2, 1, C.woodEdge) + px(x + DESK_W - 5, deskY + 13, 2, 1, C.woodEdge)

  // Keyboard and hands: typing while it writes, runs or looks things up.
  out += px(sx, deskY - 1, 12, 1, '#E8DCCB')
  const hand = shade(body, 0.12)
  const typing = ['writing', 'talking', 'running', 'searching', 'browsing'].includes(w.mood)
  const speed = w.mood === 'running' ? '0.25s' : '0.45s'
  for (const [hx, delay] of [
    [sx + 2, '0s'],
    [sx + 8, '0.12s'],
  ] as const) {
    out += typing
      ? px(hx, deskY - 2, 2, 1, hand, a(`<animate attributeName="y" values="${(deskY - 2) * U};${(deskY - 1) * U};${(deskY - 2) * U}" dur="${speed}" begin="${delay}" repeatCount="indefinite"/>`))
      : px(hx, deskY - 1, 2, 1, hand)
  }
  if (w.mood === 'waiting') {
    // One hand up, waving for attention.
    out += px(sx - 2, sy + 4, 2, 3, hand, a(`<animate attributeName="y" values="${(sy + 4) * U};${(sy + 3) * U};${(sy + 4) * U}" dur="0.5s" repeatCount="indefinite"/>`))
  }

  // The monitor faces the room.
  const mx = x + 22
  const my = top + 6
  out += px(mx - 1, my - 1, 18, 12, '#3A3330') + screen(w, mx, my, `${index}`, a)
  out += px(mx + 7, my + 11, 2, 1, '#3A3330') + px(mx + 5, deskY - 1, 6, 1, '#3A3330')

  // A mug (steaming while the kettle's on) or a little cactus.
  if (index % 3 === 1) {
    out += px(x + 44, deskY - 4, 3, 4, '#B35634') + px(x + 45, deskY - 7, 1, 3, '#7FA650') + px(x + 44, deskY - 6, 1, 1, '#7FA650') + px(x + 46, deskY - 5, 1, 1, '#7FA650')
  } else {
    out += px(x + 43, deskY - 3, 3, 3, C.cream) + px(x + 46, deskY - 2, 1, 1, C.cream) + px(x + 43, deskY - 3, 3, 1, '#E0CDB5')
    if (!isMoving(w.mood) || w.mood === 'thinking') {
      out += [0, 1]
        .map(i =>
          px(
            x + 44 + i,
            deskY - 5,
            1,
            1,
            '#CFC6BC',
            a(
              `<animate attributeName="y" values="${(deskY - 5) * U};${(deskY - 9) * U}" dur="2s" begin="${i}s" repeatCount="indefinite"/>` +
                `<animate attributeName="opacity" values="0.8;0" dur="2s" begin="${i}s" repeatCount="indefinite"/>`,
            ),
          ),
        )
        .join('')
    }
  }

  // Bubbles over the head.
  const hx = sx + 6
  if (w.mood === 'thinking') {
    out += [0, 1, 2]
      .map(i =>
        px(sx + 11 + i * 2, sy - 1 - i * 2, 1 + (i > 1 ? 1 : 0), 1 + (i > 1 ? 1 : 0), '#FFFFFF', a(`<animate attributeName="opacity" values="0;1;1;0" dur="1.8s" begin="${i * 0.3}s" repeatCount="indefinite"/>`)).replace('<rect ', `<rect stroke="${C.line}" stroke-width="0.5" `),
      )
      .join('')
  } else if (w.mood === 'waiting') {
    out +=
      `<g>${a('<animate attributeName="opacity" values="1;1;0.3;1" dur="1.2s" repeatCount="indefinite"/>')}` +
      px(hx + 5, sy - 6, 7, 6, C.cream).replace('<rect ', `<rect stroke="#F2A65A" stroke-width="1" `) +
      sprite(['.OO.', '...O', '..O.', '....', '..O.'], hx + 6, sy - 6 + 0.5, { O: '#E07A2F' }) +
      '</g>'
  } else if (w.mood === 'sleeping') {
    out += ['z', 'Z']
      .map(
        (z, i) =>
          `<text x="${(hx + 6 + i * 3) * U}" y="${(sy - 1 - i * 3) * U}" font-size="${7 + i * 2}" font-weight="700" fill="#8E86A8" font-family="ui-monospace, monospace">${z}${a(
            `<animate attributeName="opacity" values="0;1;0" dur="3s" begin="${i * 1.5}s" repeatCount="indefinite"/>`,
          )}</text>`,
      )
      .join('')
  } else if (w.mood === 'done') {
    out += sprite(['.Y.', 'YWY', '.Y.'], hx + 6, sy - 3, { Y: '#F2C14E', W: '#FFF6E8' })
  }

  // The nameplate on the desk front: who, and what they are doing.
  const cx = (x + DESK_W / 2) * U
  out +=
    `<text x="${cx}" y="${(deskY + 7.6) * U}" text-anchor="middle" font-size="7.6" font-weight="700" fill="${C.cream}">${esc(clip(w.name, 20))}</text>` +
    `<text x="${cx}" y="${(deskY + 11.4) * U}" text-anchor="middle" font-size="6.8" fill="#F1D9C2">${esc(clip(w.label, 22))}</text>`
  return `<g><title>${esc(`${w.name}: ${w.label}`)}</title>${out}</g>`
}

// ---- One small seat, for inside the chat ----

/** A seat's size on screen in CSS pixels: two to each drawn pixel, so the art stays sharp. */
export const SEAT = { width: 68, height: 32 }

/**
 * One worker at a small desk on a clear background, to stand beside the app's own text.
 * It says nothing in words, so a new label alone never changes the picture.
 */
export function seat(w: Worker, motion: boolean): string {
  const a: Anim = markup => (motion ? markup : '')
  const loop = (attr: string, values: string, dur: string, more = '') =>
    a(`<animate attributeName="${attr}" values="${values}" dur="${dur}" ${more}repeatCount="indefinite"/>`)
  const isAsleep = w.mood === 'sleeping'
  const x = 1
  const y = 2
  const deskY = 13
  const dark = shade(w.color, 0.45)
  const rows = SPRITES[w.shape]
  let figure = sprite(rows, x, y, {
    B: w.color,
    D: dark,
    E: isAsleep ? dark : C.ink,
    C: C.cheek,
    M: shade(w.color, 0.55),
    // On a clear background the spark's pale tips would vanish into a light theme.
    A: w.shape === 'spark' ? '#E8956F' : ACCENT[w.shape],
    W: shade(w.color, -0.45),
  })
  if (motion && !isAsleep) {
    const blink = (3.5 + rand(hash(w.id)) * 2.5).toFixed(1)
    rows.forEach((row, r) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== 'E') continue
        figure += px(x + i, y + r, 1, 1, w.color, loop('opacity', '0;0;1;0', `${blink}s`, 'keyTimes="0;0.93;0.96;1" ')).replace(
          '<rect ',
          '<rect opacity="0" ',
        )
      }
    })
  }
  // One slow breath, whatever the work: calm enough to sit next to text.
  if (isMoving(w.mood)) {
    figure = `<g>${a(`<animateTransform attributeName="transform" type="translate" values="0 0;0 ${-U / 2};0 0" dur="1.8s" repeatCount="indefinite"/>`)}${figure}</g>`
  }
  let out = figure

  // The monitor, then the desk in front of them both.
  out += px(15, 1, 18, 12, '#6B5D54') + screen(w, 16, 2, '0', a)
  out += px(0, deskY, 34, 2, C.wood) + px(0, deskY + 2, 34, 1, C.woodEdge)

  const hand = shade(w.color, 0.12)
  if (w.mood === 'waiting') {
    out += px(0, 8, 2, 3, hand, loop('y', `${8 * U};${7 * U};${8 * U}`, '0.8s'))
  } else if (['writing', 'talking', 'running', 'searching', 'browsing'].includes(w.mood)) {
    for (const [hx, begin] of [[3, '0s'], [9, '0.15s']] as const) {
      out += px(hx, deskY - 1, 2, 1, hand, loop('y', `${(deskY - 1) * U};${(deskY - 2) * U};${(deskY - 1) * U}`, '0.5s', `begin="${begin}" `))
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SEAT.width} ${SEAT.height}" width="${SEAT.width}" height="${SEAT.height}" ` +
    `shape-rendering="crispEdges">${out}</svg>`
  )
}

// ---- The room around the desks ----

function windowPane(x: number, y: number, phase: Phase, isLit: boolean, a: Anim): string {
  // An arched window, 16 by 15, with the sky outside it.
  const sky = { day: '#9CC7E8', dawn: '#F2B58A', dusk: '#E0896B', night: '#2C3157' }[phase]
  let out = px(x, y + 2, 16, 13, C.timber) + px(x + 2, y, 12, 2, C.timber)
  out += px(x + 1, y + 3, 14, 11, sky) + px(x + 3, y + 1, 10, 2, sky)
  if (phase === 'night') {
    out += px(x + 10, y + 3, 2, 2, '#F3E9C6') + px(x + 11, y + 4, 1, 1, sky)
    out += [
      [3, 5],
      [6, 9],
      [12, 10],
      [4, 11],
    ]
      .map(([sx, sy], i) =>
        px(x + (sx ?? 0), y + (sy ?? 0), 1, 1, '#F3E9C6', a(`<animate attributeName="opacity" values="0.2;1;0.2" dur="${1.6 + i * 0.7}s" repeatCount="indefinite"/>`)),
      )
      .join('')
  } else {
    const sun = phase === 'day' ? '#F7D36B' : '#F29A5A'
    const sy = phase === 'day' ? 4 : 9
    out += px(x + 10, y + sy, 3, 3, sun)
    out += `<g>${a(`<animateTransform attributeName="transform" type="translate" values="${-8 * U} 0;${14 * U} 0" dur="14s" repeatCount="indefinite"/>`)}${px(x + 2, y + 7, 5, 2, '#FFFFFF')}${px(x + 3, y + 6, 2, 1, '#FFFFFF')}</g>`
    out += px(x + 1, y + 12, 14, 2, phase === 'day' ? '#8FB070' : '#7A6A58')
  }
  out += px(x + 7, y + 1, 2, 13, C.timber) + px(x + 1, y + 8, 14, 1, C.timber)
  out += px(x - 1, y + 15, 18, 1, C.timberDark)
  if (isLit && phase === 'night') out += px(x + 1, y + 3, 14, 11, C.glow).replace('<rect ', '<rect opacity="0.12" ')
  return out
}

function shelf(x: number, y: number, seed: number): string {
  const books = ['#C4643F', '#6A9BCC', '#8A9A5B', '#D4A27F', '#9B91C9', '#C98B9A', '#F2C14E']
  let out = ''
  for (const row of [0, 1]) {
    let bx = x + 1
    let i = 0
    while (bx < x + 23) {
      const bw = 2 + Math.floor(rand(seed + row * 10 + i) * 2)
      const bh = 4 + Math.floor(rand(seed + row * 20 + i) * 2)
      out += px(bx, y + row * 7 + (6 - bh), bw, bh, books[(seed + i + row * 3) % books.length] ?? '#C4643F')
      bx += bw + (rand(seed + i + 40) < 0.2 ? 1 : 0)
      i++
    }
    out += px(x, y + row * 7 + 6, 25, 1, C.timber)
  }
  return out
}

function sign(x: number, y: number, isOn: boolean, a: Anim): string {
  // Claude's spark, in pixels, glowing while the room works.
  const spark = sprite(
    ['....O....', '.O..O..O.', '..O.O.O..', '...OOO...', 'OOOOOOOOO', '...OOO...', '..O.O.O..', '.O..O..O.', '....O....'],
    x,
    y,
    { O: isOn ? MAIN_COLOR : '#C9B8A6' },
  )
  const glow = isOn
    ? `<circle cx="${(x + 4.5) * U}" cy="${(y + 4.5) * U}" r="${8 * U}" fill="${MAIN_COLOR}" opacity="0.14">${a(
        '<animate attributeName="opacity" values="0.06;0.2;0.06" dur="2.4s" repeatCount="indefinite"/>',
      )}</circle>`
    : ''
  return glow + (isOn ? `<g>${a(`<animateTransform attributeName="transform" type="rotate" values="0 ${(x + 4.5) * U} ${(y + 4.5) * U};360 ${(x + 4.5) * U} ${(y + 4.5) * U}" dur="12s" repeatCount="indefinite"/>`)}${spark}</g>` : spark)
}

function wallClock(x: number, y: number, hour: number, minute: number): string {
  let out = sprite(['..DDDDD..', '.DFFFFFD.', 'DFFFFFFFD', 'DFFFFFFFD', 'DFFFFFFFD', 'DFFFFFFFD', 'DFFFFFFFD', '.DFFFFFD.', '..DDDDD..'], x, y, {
    D: C.timber,
    F: C.cream,
  })
  const cx = (x + 4.5) * U
  const cy = (y + 4.5) * U
  const ha = ((hour % 12) + minute / 60) * 30
  const ma = minute * 6
  out += `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 4.5}" stroke="${C.ink}" stroke-width="1.6" stroke-linecap="round" transform="rotate(${ha} ${cx} ${cy})"/>`
  out += `<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - 6.5}" stroke="${C.ink}" stroke-width="1" stroke-linecap="round" transform="rotate(${ma} ${cx} ${cy})"/>`
  return out
}

function plant(x: number, y: number, a: Anim): string {
  // A hanging pothos, gently swaying.
  const leaves = sprite(
    ['..DDDD..', '.DLLLLD.', 'L.LDDL.L', 'L..LL..L', 'L...L..L', '.L..L.L.', '.L...L..', '.....L..'],
    x,
    y + 3,
    { D: '#B35634', L: '#6E9A4E' },
  )
  const cord = px(x + 3.5, y, 1, 3, '#7A6A58')
  return `${cord}<g>${a(`<animateTransform attributeName="transform" type="rotate" values="-3 ${(x + 4) * U} ${y * U};3 ${(x + 4) * U} ${y * U};-3 ${(x + 4) * U} ${y * U}" dur="5s" repeatCount="indefinite"/>`)}${leaves}</g>`
}

function lamp(x: number, top: number, isOn: boolean, reach: number, a: Anim): string {
  let out = px(x, top, 1, 4, '#5A4A3E') + px(x - 3, top + 4, 7, 2, '#3E5A4A') + px(x - 2, top + 6, 5, 1, isOn ? C.glow : '#C9B8A6')
  if (isOn) {
    const y0 = (top + 7) * U
    const y1 = (top + 7 + reach) * U
    out += `<path d="M ${(x - 2) * U} ${y0} L ${(x + 3) * U} ${y0} L ${(x + 12) * U} ${y1} L ${(x - 11) * U} ${y1} Z" fill="${C.glow}" opacity="0.16">${a(
      '<animate attributeName="opacity" values="0.13;0.19;0.13" dur="3s" repeatCount="indefinite"/>',
    )}</path>`
  }
  return out
}

const BADGE: Record<Status, { text: string; fill: string }> = {
  working: { text: '● WORKING', fill: '#D97757' },
  waiting: { text: '? NEEDS YOU', fill: '#D98A2B' },
  done: { text: '✓ DONE', fill: '#6F8F4E' },
  idle: { text: '◦ IDLE', fill: '#9A8F88' },
  napping: { text: 'z NAPPING', fill: '#8E86A8' },
}

const THEME =
  '<style>' +
  '.t{fill:#3A2A22}.s{fill:#8A7E74}.c{fill:#F4ECDF;stroke:#E4D7C5}.n{fill:#C15F3C}' +
  '@media (prefers-color-scheme: dark){.t{fill:#F3E9DC}.s{fill:#A89E94}.c{fill:#2F2B27;stroke:#45403A}.n{fill:#E8956F}}' +
  '</style>'

function open(width: number, height: number, alt: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${Math.round(width * MAX_SCALE)}" height="${Math.round(height * MAX_SCALE)}" preserveAspectRatio="xMidYMin meet" ` +
    `role="img" aria-label="${esc(alt)}" shape-rendering="crispEdges" ` +
    'style="background:transparent;color-scheme:light dark" font-family="ui-monospace, SFMono-Regular, Consolas, monospace">' +
    THEME
  )
}

/** One session's workshop: a tiled roof, a decorated wall, and a floor of desks per two workers (four in the full view). */
export function room(
  r: Room,
  clock: { hour: number; minute: number },
  motion: boolean,
  perRow = 2,
): { svg: string; alt: string; width: number; height: number } {
  const W = roomWidth(perRow)
  const a: Anim = markup => (motion ? markup : '')
  const phase = phaseOf(clock.hour)
  const isOn = r.status === 'working' || r.status === 'waiting'
  const workers = r.workers.slice(0, 8) // keeps one room's SVG under the 128 KB limit
  const deskRows = Math.max(1, Math.ceil(workers.length / perRow))
  const HEAD = 12
  const ROOF = 14
  const DECOR = 26
  const inside = HEAD + ROOF
  const floorsTop = inside + DECOR
  const bottom = floorsTop + deskRows * ROW_H
  const H = bottom + 5
  let out = ''

  // Header: number, name, badge.
  const badge = BADGE[r.status]
  const badgeW = badge.text.length * 3 + 6
  out += `<text class="t" x="${4 * U}" y="${8.5 * U}" font-size="11" font-weight="700"><tspan class="n">${String(r.number).padStart(2, '0')}</tspan>  ${esc(clip(r.title, perRow > 2 ? 18 : 13))}</text>`
  if (r.isMine) out += `<text class="s" x="${4 * U}" y="${11.6 * U}" font-size="6.5">this chat</text>`
  out += `<rect x="${(W - 4 - badgeW) * U}" y="${2 * U}" width="${badgeW * U}" height="${8 * U}" rx="${4 * U}" fill="${badge.fill}"/>`
  out += `<text x="${(W - 4 - badgeW / 2) * U}" y="${7.7 * U}" text-anchor="middle" font-size="8" font-weight="700" fill="#FFFFFF">${badge.text}</text>`

  // Chimney (smoking while the room works), then the tiled roof.
  const chx = W - 56 // between the title and the badge, so its smoke clears both
  out += px(chx, HEAD + 0, 8, 10, C.brick) + px(chx - 1, HEAD - 1, 10, 2, C.brickDark) + px(chx + 2, HEAD + 4, 4, 1, C.brickDark)
  if (isOn) {
    out += [0, 1, 2]
      .map(i =>
        px(
          chx + 2 + i,
          HEAD - 3,
          3,
          3,
          '#CFC6BC',
          a(
            `<animate attributeName="y" values="${(HEAD - 3) * U};${(HEAD - 13) * U}" dur="2.4s" begin="${i * 0.8}s" repeatCount="indefinite"/>` +
              `<animate attributeName="x" values="${(chx + 2) * U};${(chx + 6 + i * 2) * U}" dur="2.4s" begin="${i * 0.8}s" repeatCount="indefinite"/>` +
              `<animate attributeName="opacity" values="0.75;0" dur="2.4s" begin="${i * 0.8}s" repeatCount="indefinite"/>`,
          ),
        ),
      )
      .join('')
  }
  for (let i = 0; i < 7; i++) {
    const inset = (6 - i) * 2
    const y = HEAD + i * 2
    out += px(inset, y, W - inset * 2, 2, i % 2 ? C.tileAlt : C.tile)
    for (let sx = inset + ((i % 2) * 3) + 3; sx < W - inset - 1; sx += 6) out += px(sx, y, 1, 2, C.tileSeam)
  }
  out += px(12, HEAD, W - 24, 1, C.ridge)

  // Walls and the decorated band.
  out += px(4, inside, W - 8, bottom - inside, phase === 'night' ? C.wallNight : C.wall)
  for (let dy = inside + 3; dy < bottom - 2; dy += 6) {
    for (let dx = 8 + ((dy / 6) % 2) * 4; dx < W - 8; dx += 8) out += px(dx, dy, 1, 1, C.dots)
  }
  out += px(4, inside, 2, bottom - inside, C.timber) + px(W - 6, inside, 2, bottom - inside, C.timber)
  out += px(4, inside, W - 8, 1, C.timberDark)
  // Window, shelf, spark sign, clock, plant, window: spread evenly along the wall.
  const decor: [number, (x: number) => string][] = [
    [16, x => windowPane(x, inside + 4, phase, isOn, a)],
    [25, x => shelf(x, inside + 4, hash(r.id) % 50)],
    [9, x => sign(x, inside + 6, isOn, a)],
    [9, x => wallClock(x, inside + 5, clock.hour, clock.minute)],
    [8, x => plant(x, inside + 1, a)],
    [16, x => windowPane(x, inside + 4, phase, isOn, a)],
  ]
  const used = decor.reduce((sum, [w]) => sum + w, 0)
  const gap = (W - 20 - used) / (decor.length - 1)
  let dx = 10
  for (const [w, draw] of decor) {
    out += draw(Math.round(dx))
    dx += w + gap
  }

  // Desks, perRow to a floor.
  for (let row = 0; row < deskRows; row++) {
    const top = floorsTop + row * ROW_H
    const onRow = workers.slice(row * perRow, row * perRow + perRow)
    const offset = (W - 8 - perRow * DESK_W) / 2 + 4
    if (row > 0) out += px(4, top - 1, W - 8, 1, C.timberDark)
    onRow.forEach((w, i) => {
      const x = offset + i * DESK_W + ((perRow - onRow.length) * DESK_W) / 2
      out += lamp(x + 30, top - (row === 0 ? 8 : 1), isMoving(w.mood) && w.mood !== 'waiting', 18, a)
      out += desk(w, x, top, row * perRow + i, a, motion)
    })
    out += px(4, top + ROW_H - 3, W - 8, 3, C.floor)
    for (let fx = 8 + (row % 2) * 5; fx < W - 6; fx += 11) out += px(fx, top + ROW_H - 3, 1, 3, C.floorDark)
  }

  // Ground.
  out += px(0, bottom, W, 2, C.stone) + px(0, bottom + 2, W, 3, C.grass)
  for (let gx = 3; gx < W; gx += 9 + (gx % 5)) out += px(gx, bottom + 1, 1, 1, C.grassDark) + px(gx + 1, bottom + 1, 1, 1, C.grass)

  const alt = `${r.title}: ${workers.map(w => `${w.name} ${w.label}`).join(', ')}`
  return { svg: `${open(W * U, H * U, alt)}${out}</svg>`, alt, width: W * U, height: H * U }
}

/** The masthead: the workshop's name, a live light, the time, and four counts. */
export function masthead(
  stats: Stats,
  clock: { hour: number; minute: number },
  motion: boolean,
  isCompact = false,
  perRow = 2,
): { svg: string; alt: string; width: number; height: number } {
  const a: Anim = markup => (motion ? markup : '')
  const width = roomWidth(perRow) * U
  const height = isCompact ? 70 : 92
  const time = `${String(clock.hour).padStart(2, '0')}:${String(clock.minute).padStart(2, '0')}`
  const isLive = stats.working > 0
  let out = sprite(
    ['....O....', '.O..O..O.', '..O.O.O..', '...OOO...', 'OOOOOOOOO', '...OOO...', '..O.O.O..', '.O..O..O.', '....O....'],
    2,
    2,
    { O: MAIN_COLOR },
  )
  out += '<g shape-rendering="auto">'
  out += `<text class="t" x="28" y="15" font-size="12" font-weight="800" letter-spacing="0.6">CRITTER WORKSHOP</text>`
  out += `<text class="s" x="28" y="26" font-size="7.5" letter-spacing="1">YOUR CREW, LIVE</text>`
  out += `<circle cx="${width - 54}" cy="11" r="3" fill="${isLive ? '#6FBF5A' : '#9A8F88'}">${isLive ? a('<animate attributeName="opacity" values="1;0.3;1" dur="1.4s" repeatCount="indefinite"/>') : ''}</circle>`
  out += `<text class="s" x="${width - 48}" y="14" font-size="8" font-weight="700">${isLive ? 'LIVE' : 'QUIET'}</text>`
  out += `<text class="t" x="${width - 4}" y="27" text-anchor="end" font-size="9">${time}</text>`
  const tiles: [string, number][] = [
    ['ROOMS', stats.rooms],
    ['CREW', stats.crew],
    ['WORKING', stats.working],
    ['FINISHED', stats.finished],
  ]
  const tw = (width - 4 * 3) / 4
  tiles.forEach(([label, n], i) => {
    const x = i * (tw + 4)
    const y = 34
    const h = isCompact ? 32 : 50
    out += `<rect class="c" x="${x + 0.5}" y="${y + 0.5}" width="${tw - 1}" height="${h}" rx="6" stroke-width="1"/>`
    out += `<text class="n" x="${x + 8}" y="${y + (isCompact ? 19 : 27)}" font-size="${isCompact ? 15 : 20}" font-weight="800">${String(n).padStart(2, '0')}</text>`
    out += `<text class="s" x="${x + 8}" y="${y + (isCompact ? 28 : 41)}" font-size="6.5" font-weight="700" letter-spacing="1">${label}</text>`
  })
  out += '</g>'
  const alt = `Critter Workshop: ${stats.rooms} rooms, ${stats.crew} crew, ${stats.working} working, ${stats.finished} finished`
  return { svg: `${open(width, height, alt)}${out}</svg>`, alt, width, height }
}
