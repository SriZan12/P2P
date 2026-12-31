import assert from 'node:assert/strict'
import test from 'node:test'
import { cases, prompts, promptFor, promptVersion } from './experiment.mjs'

test('the development set has six distinct immutable cases', () => {
  assert.equal(promptVersion, 'results-v1')
  assert.equal(cases.length, 6)
  assert.equal(new Set(cases.map(item => item.id)).size, 6)
  assert.ok(Object.isFrozen(cases) && cases.every(Object.isFrozen))
})

for (const [program, unit] of [['BCA', 'ms'], ['BSc CSIT', 'dB']]) {
  test(`${program} isolates one change in ${unit} and withholds the missing measurement`, () => {
    const group = cases.filter(item => item.program === program)
    assert.equal(group.length, 3)
    const [first, missing, revised] = group.map(promptFor)
    const measurement = new RegExp(`\\b[0-9]+ ${unit}\\b`, 'g')
    assert.equal(first.match(measurement)?.length, 1)
    assert.equal(revised.match(measurement)?.length, 1)
    assert.notEqual(first, revised)
    assert.equal(first.replace(measurement, ''), revised.replace(measurement, ''))
    assert.doesNotMatch(missing, /[0-9]/)
    assert.ok(missing.endsWith('is unknown.'))
  })
}

for (const [version, build] of prompts) {
  test(version + ' isolates each brief and ignores unknown properties', () => {
    for (const item of cases) {
      const prompt = build(item)
      assert.ok(prompt.includes(item.program) && prompt.includes(item.brief))
      assert.equal(prompt, build({ ...item, id: 'unrelated', key: 'hidden' }))
      assert.doesNotMatch(prompt, /<\||\/no_think/)
      for (const other of cases) {
        if (other !== item) assert.ok(!prompt.includes(other.brief))
      }
    }
  })
}
