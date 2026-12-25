<div align="center">

# Critter Workshop

### Claude and its helpers at tiny desks, right in the Claude desktop app

No window to manage. Claude sits beside the app's own Working line, helpers appear above the message box while they
work, and the rest of the time there's nothing there at all.

[![Claude Code plugin](https://img.shields.io/badge/Claude_Code-plugin-D97757?style=flat-square)](#how-it-works)
[![Desktop app](https://img.shields.io/badge/surface-desktop_app-C4643F?style=flat-square)](#install)
[![License: MIT](https://img.shields.io/badge/license-MIT-8A5A3B?style=flat-square)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/chat-dark.svg">
  <img alt="Claude at a small desk beside the working line, with two helpers above the message box" src="docs/chat-light.svg" width="640">
</picture>

</div>

## In the chat

- **Beside the Working line,** Claude is at a small desk, its screen showing what it's doing. The words are the app's
  own.
- **Above the message box,** each helper (subagent) gets a desk with its name and current step, and leaves a few
  seconds after it finishes.
- **Anyone waiting for you** stands first and waves, whether it's this session or another one.
- **In Background tasks,** each helper's row says what it's doing.

## The full workshop

`/critters` opens the whole place in a side pane, and closes it again. It never opens by itself.

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/hero-dark.svg">
  <img alt="The Critter Workshop: a masthead with live counts above a terracotta-roofed cottage where Claude runs tests while three helpers read, edit and search at their desks" src="docs/hero-light.svg" width="760">
</picture>

</div>


<img align="right" width="300" alt="The workshop in the app's right-hand column: two cottages, one working and one waiting for you" src="docs/column-light.svg#gh-light-mode-only"><img align="right" width="300" alt="The workshop in the app's right-hand column: two cottages, one working and one waiting for you" src="docs/column-dark.svg#gh-dark-mode-only">

- **A masthead** with a LIVE light while anything works, your local time, and four counts: rooms (sessions), crew,
  working, and jobs finished today.
- **One cottage per session**, with a terracotta tiled roof. Its chimney smokes while it works, and its badge reads
  WORKING, NEEDS YOU, DONE, IDLE or NAPPING. Inside there's a bookshelf, a wall clock showing your real time, a
  hanging plant, and windows that go from day to dusk to a starry night. A Claude spark sign glows and turns while
  work is happening.
- **A desk for each worker.** Claude is the terracotta one with a spark on its head. Each helper (subagent) is a
  sprout bean, a round-eared bun, a drop or a little robot, in its own colour. The nameplate says who it is and what
  it's doing.
- **Your other sessions** that are busy appear as their own cottages underneath.

Workers blink, mugs steam, and lamps glow over busy desks.

<br clear="right">

### Screens and poses

| Claude is… | Its desk shows |
|---|---|
| Thinking | Pulsing dots and a thought bubble |
| Typing a reply or editing | Typing hands and a document growing |
| Reading | A page scrolling |
| Running a command | A green terminal with a blinking cursor |
| Searching | A magnifier sweeping the page |
| Browsing | A web page with a globe |
| Sending a helper | A paper plane flying off |
| Waiting for you | A waving hand and a "?" |
| Done | A green tick and a sparkle |
| Napping | Screen off, "zZ" |

## Install

At the prompt of a terminal Claude Code session:

```
/plugin install critter-workshop --marketplace djdevMoo/critter-workshop
```

Answer `y` to add the marketplace, then pick a scope. User scope loads it in every session, including the desktop
app's Code tab.

<details>
<summary>Other ways to install</summary>

From a shell:

```
claude plugin install critter-workshop --marketplace djdevMoo/critter-workshop
```

In the desktop app, where `/plugin` doesn't run: click **+** next to the prompt box, then **Plugins**, **Add
marketplace** with `djdevMoo/critter-workshop`, then **Add plugin**.

</details>

## Using it

- **`/critters`** opens or closes the full workshop.
- Expand the pane to the full window and each cottage spreads out to four desks a floor.
- The desks in the chat are for the desktop app. In a terminal, the full workshop draws as a short text list.

## Options

Set these in the plugin's settings, or under `pluginConfigs["critter-workshop"].options` in `~/.claude/settings.json`.

| Option | Default | What it does |
|---|---|---|
| `inChat` | `true` | Draw beside the Working line and above the message box. |
| `motion` | `true` | Animate the workshop. Off keeps the picture still. |
| `showOtherSessions` | `true` | Show your other busy Claude Code sessions as their own cottages. |

## How it works

- `hooks/register.tsx` listens to Claude Code's events: turns, streamed thinking and text, tool calls, subagents
  starting and stopping, and the session waiting on you. It turns each into a mood and a few words for that
  worker's desk.
- Sessions share where they're at through the plugin's store, so each workshop can show the others.
- `hooks/studio.ts` draws everything as SVG pixel art on a two-unit grid, animated with SMIL. Plain pictures swap in
  place with no blink. The drawings redraw at most every 1.5 seconds, and only when something it shows has changed.
- No network, no dependencies, nothing outside Claude Code's plugin API.

## Make it yours

| To change | Look at |
|---|---|
| The workshop's colours | `C` in `hooks/studio.ts` |
| The characters | `SPRITES` (12×12 letter grids), `ACCENT`, `MAIN_COLOR`, `PALETTE` |
| What each screen shows | `screen()` |
| The small desks in the chat | `seat()` |
| Poses and bubbles | `desk()` |
| Room decor | `windowPane`, `shelf`, `sign`, `wallClock`, `plant`, `lamp` |
| The masthead | `masthead()` |
| Which tool gets which activity | `describe()` in `hooks/register.tsx` |
| Timings | `NAP_AFTER`, `AGENT_LINGER` and `SCENE_GAP` in `hooks/register.tsx` |

## Development

```
claude plugin test .       # run the tests in hooks/*.test.tsx
claude plugin validate .   # check the manifest, marketplace file and hooks
node --experimental-strip-types scripts/readme-art.ts   # redraw the pictures in docs/
```

To try changes live, start Claude Code with `--plugin-dir <this folder>`.

## License

[MIT](LICENSE)
