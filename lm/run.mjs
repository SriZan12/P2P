// A local development benchmark, deliberately separate from the report builder.
import { availableParallelism, arch, platform } from 'node:os'
import { performance } from 'node:perf_hooks'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { getLlama, LlamaCompletion, LlamaLogLevel } from 'node-llama-cpp'
import { cases, prompts, promptVersion } from './experiment.mjs'
import { checkpoint, prepareModel } from './weights.mjs'

const now = () => performance.now()
const args = process.argv.slice(2)
const version = args[0] ?? promptVersion
if (args.length > 1 || !prompts.has(version)) {
  throw new Error('Choose one synthetic benchmark: ' + [...prompts.keys()].join(', '))
}
const promptBuilder = prompts.get(version)
const binding = JSON.parse(await readFile(new URL('./node_modules/node-llama-cpp/package.json', import.meta.url), 'utf8'))
const rounded = value => Math.round(value * 10) / 10
const metal = platform() === 'darwin' && arch() === 'arm64'
const context = { contextSize: 1024, threads: Math.min(4, availableParallelism()), sequences: 1 }
const decoding = { temperature: 0, seed: 42, maxTokens: 64, repeatPenalty: false, disableContextShift: true }

// Single user turn from the checkpoint chat template, enable_thinking=false.
function encode(model, item) {
  const prompt = promptBuilder(item)
  if (prompt.includes('<|') || prompt.includes('<think>')) throw new Error('Unexpected chat marker')
  const formatted = '<|im_start|>user\n' + prompt + '<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
  const tokens = model.tokenize(formatted, true)
  if (tokens.length + decoding.maxTokens > context.contextSize) throw new Error('Context limit exceeded')
  return tokens
}

async function infer(model, item, pass) {
  const start = now()
  const ctx = await model.createContext(context)
  try {
    const sequence = ctx.getSequence()
    const completion = new LlamaCompletion({contextSequence: sequence})
    const tokens = encode(model, item)
    let first
    let generated = 0
    const ready = now()
    const {response, metadata} = await completion.generateCompletionWithMeta(tokens, {
      ...decoding,
      onToken(chunk) {
        first ??= now()
        generated += chunk.length
      },
    })
    const end = now()
    if (!response.trim() || !generated) throw new Error('No generated text for ' + item.id)
    return {
      id: item.id, program: item.program, pass, response, stopReason: metadata.stopReason,
      inputTokens: tokens.length, outputTokens: generated,
      contextSetupMs: rounded(ready - start), firstTokenMs: rounded(first - ready),
      generationMs: rounded(end - ready), totalMs: rounded(end - start),
      decodeTokensPerSecond: generated > 1 ? rounded((generated - 1) * 1000 / (end - first)) : null,
    }
  } finally {
    await ctx.dispose()
  }
}

async function benchmark() {
  const started = now()
  const modelPath = await prepareModel()
  const verified = now()
  const llama = await getLlama({
    gpu: metal ? 'metal' : false, build: 'never', progressLogs: false, logLevel: LlamaLogLevel.error,
  })
  try {
    const loading = now()
    const model = await llama.loadModel({modelPath, gpuLayers: metal ? 'auto' : 0})
    try {
      const loaded = now()
      const template = model.fileInfo.metadata.tokenizer.chat_template
      if (model.architecture !== 'qwen3' || !template?.includes('enable_thinking')) {
        throw new Error('Unexpected architecture or template')
      }
      const samples = []
      for (const pass of [1, 2]) {
        for (const item of cases) samples.push(await infer(model, item, pass))
      }
      return {
        checkpoint,
        runtime: {
          node: process.version, binding: binding.name, version: binding.version,
          llamaCpp: llama.llamaCppRelease, os: platform(), arch: arch(), gpu: llama.gpu,
          gpuLayers: model.gpuLayers,
        },
        experiment: {
          promptVersion: version, promptSha256: createHash('sha256').update(JSON.stringify(cases.map(promptBuilder))).digest('hex'),
          template: 'Qwen3 single turn, thinking disabled', context, decoding, passes: 2,
        },
        timings: {
          verificationMs: rounded(verified - started), runtimeInitMs: rounded(loading - verified),
          loadMs: rounded(loaded - loading), peakProcessMiB: rounded(process.resourceUsage().maxRSS / 1024),
        },
        samples,
      }
    } finally {
      await model.dispose()
    }
  } finally {
    await llama.dispose()
  }
}

const result = await benchmark()
console.log(JSON.stringify(result, null, 2))
if (result.samples.some(s => s.stopReason !== 'eogToken')) process.exitCode = 1
