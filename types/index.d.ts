/** One line per tool call, keyed by its tool_use_id. */
export type PathRefreshNotes = Record<string, string>

declare module 'claude-code' {
  interface PluginState {
    'path-refresh': { notes: Shaped<PathRefreshNotes> }
  }
}
