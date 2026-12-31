import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { verifyFile } from './weights.mjs'

// No dependencies or real model required to run this counterexample.
test('an arbitrary file cannot be loaded as the pinned checkpoint', async () => {
  const fixture = fileURLToPath(import.meta.url)
  await assert.rejects(verifyFile(fixture), /integrity check failed/)
})

test('a missing model fails explicitly', async () => {
  await assert.rejects(verifyFile(new URL('./missing-test-artifact.gguf', import.meta.url)), {code: 'ENOENT'})
})
