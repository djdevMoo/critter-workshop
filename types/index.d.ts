export type Mood =
  | 'idle'
  | 'thinking'
  | 'talking'
  | 'reading'
  | 'writing'
  | 'running'
  | 'searching'
  | 'browsing'
  | 'delegating'
  | 'waiting'
  | 'done'
  | 'sleeping'

/** One critter in this session: the main loop or one subagent. */
export type Critter = {
  id: string
  name: string
  mood: Mood
  label: string
  isAgent: boolean
  at: number
}

/** What the workshop pane draws: a calmer copy of the live values, refreshed every few seconds at most. */
export type Scene = {
  crew: Critter[]
  others: Neighbor[]
  finished: number
}

/** Another session's main critter, read from the shared store. */
export type Neighbor = {
  id: string
  name: string
  mood: Mood
  label: string
  agents: number
  at: number
}

declare module 'claude-code' {
  interface PluginState {
    'critter-workshop': {
      critters: Shaped<Critter[]>
      neighbors: Shaped<Neighbor[]>
      /** Jobs finished today: helpers done and replies finished, across sessions. */
      finished: number
      /** The pane reads only this, so a burst of tool calls redraws it once, not ten times. */
      scene: Shaped<Scene>
    }
  }
}
