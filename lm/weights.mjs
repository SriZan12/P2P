import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { link, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
export const checkpoint = Object.freeze({
  name: 'Qwen3-0.6B',
  quantization: 'Q4_K_M',
  source: 'https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/resolve/50968a4468ef4233ed78cd7c3de230dd1d61a56b/Qwen3-0.6B-Q4_K_M.gguf',
  bytes: 396705472,
  sha256: 'ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a',
  packageVersion: '0.1.0-alpha.1',
})
export const modelPath = join(root, '.models', 'Qwen3-0.6B-Q4_K_M.gguf')

export async function verifyFile(path, expected = checkpoint) {
  const hash = createHash('sha256')
  let bytes = 0
  for await (const chunk of createReadStream(path)) {
    bytes += chunk.length
    hash.update(chunk)
  }
  if (bytes !== expected.bytes || hash.digest('hex') !== expected.sha256) {
    throw new Error('Model integrity check failed for ' + path)
  }
}

// The five pinned npm packages carry data only. Publish the local cache entry
// only after verifying every fragment and the entire checkpoint.
export async function prepareModel() {
  try {
    await verifyFile(modelPath)
    return modelPath
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  await mkdir(dirname(modelPath), { recursive: true })
  const partial = modelPath + '.' + process.pid + '.part'
  const file = await open(partial, 'wx', 0o600)
  try {
    let offset = 0
    for (let i = 1; i <= 5; i++) {
      const name = 'tripilot-model-qwen-part-' + i
      const directory = join(root, 'node_modules', name)
      const manifest = JSON.parse(await readFile(join(directory, 'provenance.json'), 'utf8'))
      const [part] = manifest.artifacts
      if (manifest.package !== name || manifest.version !== checkpoint.packageVersion ||
          part.source !== checkpoint.source || part.sourceByteOffset !== offset) {
        throw new Error('Unexpected model fragment ' + name)
      }
      const hash = createHash('sha256')
      let bytes = 0
      for await (const chunk of createReadStream(join(directory, 'artifacts', 'weights.part'))) {
        bytes += chunk.length
        hash.update(chunk)
        await file.writeFile(chunk)
      }
      if (bytes !== part.bytes || hash.digest('hex') !== part.sha256) {
        throw new Error('Invalid model fragment ' + name)
      }
      offset += bytes
    }
    await verifyFile(partial)
    await link(partial, modelPath)
    return modelPath
  } finally {
    await file.close()
    await unlink(partial)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await prepareModel()
  console.log('Verified', checkpoint.name, checkpoint.quantization, checkpoint.sha256)
}
