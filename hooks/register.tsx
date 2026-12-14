import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { PathRefreshNotes } from '../types'

// PowerShell given a script on stdin (-Command -) reads it line by line and runs
// nothing of a multi-line one, and quotes inside -Command depend on how argv is
// joined. -EncodedCommand (UTF-16LE, base64) sidesteps both.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const encodePs = (script: string): string => {
  const bytes: number[] = []
  for (let i = 0; i < script.length; i++) {
    const unit = script.charCodeAt(i)
    bytes.push(unit & 0xff, unit >> 8)
  }
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0)
    out += B64.charAt((n >> 18) & 63) + B64.charAt((n >> 12) & 63)
    out += b === undefined ? '=' : B64.charAt((n >> 6) & 63)
    out += c === undefined ? '=' : B64.charAt(n & 63)
  }
  return out
}

// The line drawn under each tool row after which PATH was refreshed.
const notes = atom({ plugin: 'path-refresh', key: 'notes' } as const, {} as PathRefreshNotes, {
  shape: 'notes-1',
})

const KEEP = 60

// Commands that usually add a folder to PATH (or put a program in one).
const INSTALLS =
  /\b(?:winget|choco|scoop)(?:\.exe)?\s+(?:install|upgrade|update|add)\b|\bnpm\s+(?:i|install|add)\b[^\n|;&]*\s(?:-g|--global)\b|\b(?:pnpm|yarn)\s+(?:add\s+)?(?:-g|--global|global)\b|\bpip3?\s+install\b|\bpy(?:thon3?)?\s+-m\s+pip\s+install\b|\bpipx\s+install\b|\buv\s+tool\s+install\b|\bcargo\s+install\b|\bgo\s+install\b|\bdotnet\s+tool\s+install\b|\brustup\b|\bmsiexec\b|\.msi\b|\bsetup\.exe\b|\binstall(?:er)?\.exe\b|\b(?:nvm|fnm)\s+(?:install|use)\b|\bvolta\s+install\b|\bsetx\b|SetEnvironmentVariable/i

// "Program not found" in Git Bash, PowerShell and cmd.
const NOT_FOUND =
  /command not found|is not recognized as (?:the name of a cmdlet|an internal or external command)|CommandNotFoundException|ObjectNotFound:/i

const norm = (p: string) => p.trim().replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()

const short = (p: string) => {
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/)
  return parts.length > 2 ? `…\\${parts.slice(-2).join('\\')}` : p
}

// The PATH a new terminal would get: Machine then User, from the registry.
const REGISTRY_PATH =
  "[Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User')"

/** Adds folders on the registry PATH that this session's PATH lacks; returns them. */
const refresh = async ($: EngineInterface): Promise<string[]> => {
  const { platform } = await $.session.info()
  if (platform !== 'windows') return []

  const ran = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-EncodedCommand', encodePs(REGISTRY_PATH)], {
    timeoutMs: 15000,
  })
  if (ran.exitCode !== 0) return []

  const current = (await $.env.get('PATH')) ?? ''
  const have = new Set(current.split(';').filter(Boolean).map(norm))
  const added: string[] = []
  for (const entry of ran.stdout.split(/\r?\n/).flatMap(line => line.split(';'))) {
    const p = entry.trim()
    if (p && !have.has(norm(p))) {
      have.add(norm(p))
      added.push(p)
    }
  }
  if (added.length === 0) return []

  const set = await $.env.set('PATH', [current.replace(/;+$/, ''), ...added].join(';'))
  return 'deny' in set && set.deny ? [] : added
}

export const register: Register = on => {
  // A session started long after Claude did (the desktop app) inherits its old PATH.
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: 'path-refresh',
      description: 'Pick up PATH changes made since Claude started (new installs)',
    })
    const added = await refresh($).catch(() => [] as string[])
    if (added.length > 0) $.ui.toast(`PATH now includes ${added.map(short).join(", ")} (added since Claude started)`)
    return started
  })

  on('command.run', { command: 'path-refresh' }, async $ => {
    const added = await refresh($)
    return {
      text:
        added.length > 0
          ? `Added to this session's PATH:\n${added.map(p => `  ${p}`).join('\n')}`
          : "PATH already matches what's in the registry; nothing new to add.",
    }
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if ((e.tool !== 'Bash' && e.tool !== 'PowerShell') || ran.deny !== undefined) return ran

    const command = (e as { command?: unknown }).command
    const isInstall = typeof command === 'string' && INSTALLS.test(command)
    const isNotFound = ran.isError === true && NOT_FOUND.test(ran.text ?? '')
    if (!isInstall && !isNotFound) return ran

    const added = await refresh($)
    if (added.length === 0) return ran

    const line = `path-refresh: PATH now includes ${added.map(short).join(', ')}`
    await update($, notes, all => {
      const merged = { ...all, [e.tool_use_id ?? '']: line }
      const keys = Object.keys(merged)
      for (const k of keys.slice(0, Math.max(0, keys.length - KEEP))) delete merged[k]
      return merged
    })

    const advice =
      `path-refresh: these folders were added to PATH after this session started and are now on its PATH: ${added.join('; ')}. ` +
      (isNotFound ? 'Run the command that failed again: it may be found now.' : 'Commands from now on can find programs there.')
    return { ...ran, context: [...(ran.context ?? []), advice] }
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const line = (await read($, notes))[e.props.tool_use_id]
    if (!line) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const row = await next(e)

    return (
      <Box flexDirection="column">
        {row}
        <Box paddingLeft={2}>
          <Text color="success">{line}</Text>
        </Box>
      </Box>
    )
  })
}
