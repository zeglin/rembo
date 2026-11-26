import { expect, mock, test } from 'claude-code/testing'

const SEARCH = 'mcp__plugin_rembo_rembo__search'
const REMEMBER = 'mcp__plugin_rembo_rembo__remember'

type Engine = Parameters<Parameters<typeof test>[1]>[0]

const BAND = {
  plugin: 'rembo',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

/** The text of rembo's row above the prompt, or undefined when the module draws none. */
async function band($: Engine): Promise<string | undefined> {
  const ui = await $.ui.mount(BAND)
  const row = await ui.find({ type: 'Text', text: /Rembo/ })
  await ui.unmount()
  return row?.text
}

type Seen = { status: (string | undefined)[]; toasts: string[]; runs: string[][]; commands: string[]; asked: string[] }

/** Hooks standing for the engine beneath the module. */
function engine(on: Parameters<Parameters<typeof test>[1]>[1], opts: { version?: string; rembo?: string; mode?: string; verdict?: string; auto?: string } = {}): Seen {
  const seen: Seen = { status: [], toasts: [], runs: [], commands: [], asked: [] }
  const files: Record<string, string> = {
    'app.json': JSON.stringify({ node: 'node', home: '/home/u/.rembo', version: '0.1.0' }),
    'config.json': JSON.stringify({ defaults: { mode: opts.mode ?? 'on' } }),
    'status.json': JSON.stringify({ ok: true, pending: 0 }),
  }
  on('session.version', () => ({ value: { version: opts.version ?? '2.1.306' } }))
  on('session.cwd', () => ({ value: '/work/project' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('env.get', (_, e) => ({ value: e.name === 'REMBO' ? opts.rembo : e.name === 'REMBO_AUTO' ? opts.auto : undefined }))
  on('fs.read', (_, e) => {
    const name = Object.keys(files).find(f => e.path.endsWith(f))
    if (!name) throw new Error(`ENOENT ${e.path}`)
    return { value: files[name]! }
  })
  on('command.register', (_, e) => {
    seen.commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.status', (_, e) => {
    seen.status.push(e.text)
    return { value: undefined }
  })
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.render', ($, e) => h($.ui.resolve(e).Text, null, 'engine'))
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('process.run', (_, e) => {
    seen.runs.push([...e.argv])
    const stdout = e.argv.includes('snapshot') ? '<rembo-memory>\nmemory\n</rembo-memory>' : e.argv.includes('remember') ? '✓ Remembered abc [project:project]' : 'ok'
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('tool.call', () => ({ result: { content: [] } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('model.complete', (_, e) => {
    seen.asked.push(e.prompt)
    const usage = { input_tokens: 900, output_tokens: 80, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    return { value: { isAnswered: true, text: opts.verdict ?? '{"verdict":"no","type":null,"scope":"project","title":null,"summary":null,"body":null}', usage } }
  })
  return seen
}

const YES = JSON.stringify({ verdict: 'yes', type: 'decision', scope: 'project', title: 'Weekly CSV goes to the client SFTP', summary: 'The export is delivered every Monday.', body: 'Decided on 2026-11-17.' })
const TURN = { durationMs: 1000, isAborted: false, turnId: 't1', reason: 'answer' } as const

test('registers /rembo and shows the mode with the sync state above the prompt', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  expect(seen.commands).toContain('rembo')
  expect(await band($)).toBe('💪 Rembo: Rembo Mode On · ✓')
  expect(seen.status).toEqual([]) // no engine-prefixed status line
})

test('/rembo off blocks the rembo tools; /rembo on brings memory back as context', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })

  const offAnswer = await $.command.run({ command: 'rembo', args: 'off' })
  expect(offAnswer.text).toMatch(/Rembo Mode Off/)
  expect(await band($)).toBe('💪 Rembo: Rembo Mode Off')
  const blocked = await $.tool.call({ tool: SEARCH, query: 'x' })
  expect(blocked.isError ?? blocked.deny !== undefined).toBeTruthy()

  const onAnswer = await $.command.run({ command: 'rembo', args: 'on' })
  expect(onAnswer.context?.[0]).toMatch(/^<rembo-memory>/)
  expect(seen.runs.at(-1)).toContain('snapshot')
  const allowed = await $.tool.call({ tool: SEARCH, query: 'x' })
  expect(allowed.isError).toBeUndefined()
})

test('REMBO=off at launch starts the session off', async ($, on) => {
  engine(on, { rembo: 'off' })
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  expect(await band($)).toBe('💪 Rembo: Rembo Mode Off')
})

test('a remembered fact shows a toast', async ($, on) => {
  const seen = engine(on)
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: REMEMBER, title: 'Build server is box-42' })
  expect(seen.toasts).toContain('Remembered: Build server is box-42')
})

test('outside the tested Claude Code range the module stays inert', async ($, on) => {
  const seen = engine(on, { version: '2.2.0' })
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  expect(seen.commands).toEqual([])
  expect(await band($)).toBeUndefined()
})

test('auto-capture saves a turn the gate judges durable, tagged auto, and logs the verdict', async ($, on) => {
  const clock = mock.clock(on)
  const seen = engine(on, { verdict: `Here it is: ${YES}` })
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'Od teraz eksport CSV idzie w poniedziałki na SFTP klienta.' })
  await $.turn.complete({ ...TURN, answer: 'Przyjąłem.' })
  await clock.settle()

  expect(seen.asked[0]).toMatch(/Existing memory:[\s\S]*<rembo-memory>[\s\S]*User:\nOd teraz eksport CSV/)
  const saved = seen.runs.find(argv => argv.includes('remember'))
  expect(saved).toEqual(expect.arrayContaining(['--tags=auto', '--type=decision', '--scope=project', '--summary=The export is delivered every Monday.']))
  expect(saved?.slice(-2)).toEqual(['--', 'Weekly CSV goes to the client SFTP'])
  expect(seen.toasts).toContain('Auto-remembered: Weekly CSV goes to the client SFTP')
  expect(seen.runs.at(-1)?.at(-1)).toMatch(/^auto: yes "Weekly CSV goes to the client SFTP" \(900 in, 80 out\) -> ✓ Remembered/)
})

test('auto-capture saves nothing on "no", and a short agreement carries the previous reply', async ($, on) => {
  const clock = mock.clock(on)
  const seen = engine(on)
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'Jak to wdrożyć?' })
  await $.turn.complete({ ...TURN, answer: 'Proponuję Caddy przed aplikacją.' })
  await $.prompt.submit({ text: 'ok, tak zrób' })
  await $.turn.complete({ ...TURN, turnId: 't2', answer: 'Zrobione.' })
  await clock.settle()

  expect(seen.asked).toHaveLength(2)
  expect(seen.asked[1]).toMatch(/previous reply \(context only\):\nProponuję Caddy[\s\S]*User:\nok, tak zrób/)
  expect(seen.runs.some(argv => argv.includes('remember'))).toBe(false)
  expect(seen.runs.at(-1)?.at(-1)).toMatch(/^auto: no ""/)
})

test('auto-capture stays out of subagent turns, turns the model saved itself and turns nobody typed', async ($, on) => {
  const clock = mock.clock(on)
  const seen = engine(on, { verdict: YES })
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: true })
  await $.prompt.submit({ text: 'Zapamiętaj: serwer buildów to box-42.' })
  await $.turn.complete({ ...TURN, agentId: 'a1', answer: 'Raport subagenta.' })
  await $.tool.call({ tool: REMEMBER, title: 'Build server is box-42' })
  await $.turn.complete({ ...TURN, answer: 'Zapisane.' })
  await $.turn.complete({ ...TURN, turnId: 't2', answer: 'Zadanie w tle skończone.' }) // no prompt before it
  await clock.settle()
  expect(seen.asked).toEqual([])
})

for (const [name, opts, isInteractive] of [['REMBO_AUTO=off', { auto: 'off' }, true], ['a scripted run', {}, false]] as const) {
  test(`auto-capture is off under ${name}`, async ($, on) => {
    const clock = mock.clock(on)
    const seen = engine(on, { verdict: YES, ...opts })
    await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive })
    await $.prompt.submit({ text: 'Od teraz eksport CSV idzie w poniedziałki.' })
    await $.turn.complete({ ...TURN, answer: 'Przyjąłem.' })
    await clock.settle()
    expect(seen.asked).toEqual([])
  })
}

test('REMBO_AUTO=on makes a scripted run capture too, and its turn waits for the gate', async ($, on) => {
  mock.clock(on)
  const seen = engine(on, { verdict: YES, auto: 'on' })
  await $.session.start({ cwd: '/work/project', surface: 'terminal', isInteractive: false })
  await $.prompt.submit({ text: 'Od teraz eksport CSV idzie w poniedziałki.' })
  await $.turn.complete({ ...TURN, answer: 'Przyjąłem.' })
  expect(seen.runs.some(argv => argv.includes('remember'))).toBe(true)
})
