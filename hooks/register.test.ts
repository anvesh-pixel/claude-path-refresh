import { expect, test } from 'claude-code/testing'

// The registry's Machine and User PATH, as the PowerShell query prints them,
// before and after an install adds a folder.
const MACHINE = 'C:\\Windows\\system32;C:\\Windows'
const USER_BEFORE = 'C:\\Users\\dev\\AppData\\Local\\Microsoft\\WinGet\\Links'
const USER_AFTER = `${USER_BEFORE};C:\\Tools\\new-tool\\bin`
const query = (user: string) => ({ exitCode: 0, stdout: `${MACHINE}\r\n${user}\r\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false })

test('after winget install, the folder it added to PATH reaches the session', async ($, on) => {
  let installed = false
  let path = `${MACHINE};${USER_BEFORE}`
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'windows' } }))
  on('process.run', () => ({ value: query(installed ? USER_AFTER : USER_BEFORE) }))
  on('env.get', () => ({ value: path }))
  on('env.set', (_$, e) => {
    path = e.value ?? path
    return { value: {} }
  })
  on('tool.call', () => {
    installed = true
    return { result: { stdout: 'Successfully installed', stderr: '', interrupted: false } }
  })

  const ran = await $.tool.call({ tool: 'PowerShell', command: 'winget install Some.Tool' })
  const advice = (ran.context ?? []).join('\n')
  expect([path, /C:\\Tools\\new-tool\\bin/.test(advice)]).toEqual([`${MACHINE};${USER_AFTER}`, true])
})

test('an everyday command leaves PATH alone', async ($, on) => {
  let reads = 0
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'windows' } }))
  on('process.run', () => {
    reads++
    return { value: query(USER_BEFORE) }
  })
  on('tool.call', () => ({ result: { stdout: 'ok', stderr: '', interrupted: false } }))

  const ran = await $.tool.call({ tool: 'Bash', command: 'npm run build' })
  expect([reads, ran.context ?? []]).toEqual([0, []])
})
