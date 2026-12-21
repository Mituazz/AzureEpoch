// AzureEpoch · 2026-12-22 · AGPL-3.0-only
// node --import tsx scripts/check-core-team.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFlowProject } from '../apps/desktop/src/main/flow-project-files.ts'
import { analyzeFlowRun } from '../apps/desktop/src/renderer/src/flow-analysis.ts'
import { defaults, newJob, runEpoch } from '../apps/desktop/src/shared/epoch.ts'

const root = mkdtempSync(join(tmpdir(), 'azureepoch-check-'))
const generator = fileURLToPath(new URL('./create-core-team.mjs', import.meta.url))
const generate = () => spawnSync(process.execPath, [generator, root], { encoding: 'utf8' })
const file = join(root, '.flow', 'project.json')
const first = generate()
assert.equal(first.status, 0, first.stderr)
const original = readFileSync(file)
assert.match(generate().stderr, /Refusing to overwrite/)
assert.deepEqual(readFileSync(file), original)
const state = await readFlowProject(root)
unlinkSync(file)
rmdirSync(join(root, '.flow'))
rmdirSync(root)
assert.equal(state.sessions.length, 7)
assert.ok(state.sessions.every(session => session.status === 'idle' && !session.messages.length))
const graph = state.graphs[0].definition
assert.equal(analyzeFlowRun(graph).runnableAgentIds.length, 7)
const config = { ...defaults, worker: 'ae004', reviewer: 'ae006' }

async function simulate(choices, calls = 12) {
  const invoked = []
  const job = newJob('AE-M01', { ...config, calls }, false, 1)
  const outcome = await runEpoch(graph, job, {
    signal: new AbortController().signal, save: async () => {}, revision: 1,
    async invoke(req) {
      const id = req.outputDirectory.path.split('/').at(-1)
      invoked.push(id)
      const prompt = req.messages.map(m => m.content).join('\n')
      let content = `mock-${id}-${invoked.length}`
      const name = graph.nodes[`out_${id}`].note
      if (id === 'ae006') {
        const spec = JSON.parse(prompt.match(/\{"candidate":.*"evidence":.*?\}/)[0])
        content = JSON.stringify({ ...spec, verdict: choices.shift(), evidence: 'mock-review' })
      }
      if (id === 'ae004' && invoked.filter(seat => seat === id).length > 1) {
        assert.match(prompt, /mock-review/)
      }
      const files = [{ name, relativePath: name, mimeType: 'text/plain',
        mode: 'text', size: Buffer.byteLength(content), content }]
      return { providerId: req.providerId, model: req.model, content, files }
    }
  })
  assert.equal(outcome.launches, invoked.length, outcome.status)
  console.log(outcome.state, outcome.round, invoked.join(' '))
  return { outcome, invoked }
}

const retry = await simulate(['revise', 'pass'])
assert.equal(retry.outcome.state, 'passed', retry.outcome.status)
assert.equal(retry.outcome.round, 2)
assert.equal(retry.invoked.length, 9)
assert.deepEqual(retry.invoked.slice(0, 4).sort(), ['ae002', 'ae003', 'ae004', 'ae005'])
assert.deepEqual(retry.invoked.slice(4), ['ae006', 'ae004', 'ae006', 'ae007', 'ae001'])
const held = await simulate(['block'])
assert.equal(held.outcome.state, 'paused', held.outcome.status)
assert.equal(held.invoked.length, 5)
assert.equal(held.invoked.at(-1), 'ae006')
const capped = await simulate(['pass'], 6)
assert.equal(capped.outcome.state, 'limit', capped.outcome.status)
assert.equal(capped.invoked.length, 5)
console.log('Core team checks passed. No external model was called.')
