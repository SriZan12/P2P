import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cases, prompts } from './experiment.mjs'
import { checkpoint } from './weights.mjs'

// Audit the recorded experiment, without regenerating text or grading factuality.
for (const [version, prompt] of prompts) {
  test(version + ' recording matches the frozen cases, weights and prompt', async () => {
    const path = new URL('./evidence/' + version + '.json', import.meta.url)
    const report = JSON.parse(await readFile(path, 'utf8'))
    assert.deepEqual(report.checkpoint, checkpoint)
    assert.equal(report.experiment.promptVersion, version)
    assert.equal(report.experiment.promptSha256,
      createHash('sha256').update(JSON.stringify(cases.map(prompt))).digest('hex'))
    assert.equal(report.samples.length, cases.length * 2)
    for (const item of cases) {
      const runs = report.samples.filter(sample => sample.id === item.id)
      assert.deepEqual(runs.map(s => s.pass), [1, 2])
      for (const run of runs) {
        assert.equal(run.program, item.program)
        assert.equal(run.stopReason, 'eogToken')
        assert.ok(run.outputTokens > 0 && run.response.trim())
        assert.ok(run.inputTokens + run.outputTokens <= report.experiment.context.contextSize)
        assert.ok(run.firstTokenMs > 0 && run.totalMs >= run.firstTokenMs)
      }
      assert.equal(runs[0].response, runs[1].response)
    }
  })
}
