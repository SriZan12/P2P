// Isolated, single-request worker. No server, history, retrieval, or model download.
import { availableParallelism } from 'node:os'
import { stdin } from 'node:process'
import { text } from 'node:stream/consumers'
import { pathToFileURL } from 'node:url'
import { allowedResults, matchesReading, readingIssue, readingNotes } from '../src/measurements.ts'
import { isPlanInput, matchesPlan, planChoices } from '../src/plan.ts'
import { checkpoint, modelPath, verifyFile } from './weights.mjs'

export const promptVersion = 'results-bounded-v3'

// Save the remaining decode when no completion could pass the exact check.
// Leading and trailing whitespace are ignored by the final acceptance rule.
export function viablePrefix(prefix,choices) {
  const text = prefix.trimStart()
  return choices.some(choice => choice.startsWith(text) || choice === text.trimEnd())
}

function chatTokens(model, prompt) {
  return model.tokenize('<|im_start|>user\n' + prompt +
    '<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n', true)
}

// Decode the full three lines. The grammar allows either relevant question
// followed by either coherent heading pair, with no free-form evidence.
export async function selectPlan(input, { llama, model, completion }) {
  const choices = planChoices(input)
  if (!choices.length) throw new Error('Invalid planning input')
  const prompt = [
    'Help a student plan a final project report.',
    'Program: ' + input.program + '. Topic: ' + input.topic + '. Focus: ' + input.need + '.',
    'Write exactly three lines without labels or numbering.',
    'First ask one specific follow-up question. Then write a method heading and a results heading.',
  ].join('\n')
  const literals = lines => [...new Set(lines)].map(line => JSON.stringify(line)).join(' | ')
  const grammar = await llama.createGrammar({ grammar: [
    'root ::= question "\\n" headings',
    'question ::= ' + literals(choices.map(c => c.question)),
    'headings ::= ' + literals(choices.map(c => c.method + '\n' + c.results)),
  ].join('\n') + '\n' })
  const { response, metadata } = await completion.generateCompletionWithMeta(chatTokens(model, prompt), {
    temperature:0, seed:42, repeatPenalty:false, maxTokens:64, disableContextShift:true, grammar,
  })
  const lines = response.split('\n')
  const plan = {question:lines[0], method:lines[1], results:lines[2]}
  if (metadata.stopReason !== 'eogToken' || lines.length !== 3 || !matchesPlan(input,plan)) {
    throw new Error('No verified plan')
  }
  return plan
}

export async function suggest(reading) {
  const planning = isPlanInput(reading)
  if (!planning && readingIssue(reading)) throw new Error('Incomplete reading')
  await verifyFile(modelPath)
  const {getLlama, LlamaCompletion, LlamaLogLevel} = await import('node-llama-cpp')
  const metal = process.platform === 'darwin' && process.arch === 'arm64'
  const llama = await getLlama({
    gpu: metal ? 'metal' : false, build: 'never', progressLogs: false, logLevel: LlamaLogLevel.error,
  })
  try {
    const model = await llama.loadModel({modelPath, gpuLayers: metal ? 'auto' : 0})
    try {
      if (model.architecture !== 'qwen3' || model.fileInfo.metadata.general.file_type !== 15) {
        throw new Error('Unexpected checkpoint')
      }
      const ctx = await model.createContext({contextSize:1024, threads:Math.min(4,availableParallelism()), sequences:1})
      try {
        const completion = new LlamaCompletion({contextSequence:ctx.getSequence()})
        if (planning) return await selectPlan(reading, { llama, model, completion })
        const prompt = [
          'Turn the final project note into a short English results statement.',
          'Use full past-tense sentences and keep every number and unit. No equations or bullets.',
          'Example note: Average file size: 82 MB.',
          'Example answer: The average file size was 82 MB.',
          'Example note: Messages sent: 80. Messages received: 79.',
          'Example answer: Of the 80 messages sent, 79 were received.',
          'Example note: Devices: 4. Messages sent: 160. Median message delay: 28 ms.',
          'Example answer: 4 devices sent 160 messages. The median message delay was 28 ms.',
          'Project note: ' + readingNotes(reading).replaceAll(' = ', ': ').replaceAll('\n', '. ') + '.',
          'Answer:',
        ].join('\n')
        const input = chatTokens(model, prompt)
        const attempts = []
        const choices = allowedResults(reading)
        // LlamaCompletion resets the sequence before the second decode.
        // Try normal decoding first. If wording cannot be verified, restrict
        // the next decode to the approved sentences for this exact reading.
        for (const mode of ['direct', 'constrained']) {
          const grammar = mode === 'direct' ? undefined : await llama.createGrammar({
            grammar: 'root ::= ' + choices.map(s => JSON.stringify(s)).join(' | ') + '\n',
          })
          let tokens = 0
          const direct = mode === 'direct' ? new AbortController() : undefined
          let prefix = ''
          const {response, metadata} = await completion.generateCompletionWithMeta([...input], {
            temperature:0, seed:42, maxTokens:96, repeatPenalty:false, disableContextShift:true,
            signal:direct?.signal, stopOnAbortSignal:true,
            onTextChunk:direct && (chunk => {
              prefix += chunk
              if (!viablePrefix(prefix,choices)) direct.abort()
            }),
            grammar, onToken(chunk) { tokens += chunk.length },
          })
          const stop = metadata.stopReason
          attempts.push({mode, tokens, stop})
          if (tokens && stop === 'eogToken' && matchesReading(reading,response.trim())) {
            return {text:response.trim(), mode, attempts, promptVersion, model:checkpoint.name,
              quantization:checkpoint.quantization, gpu:llama.gpu}
          }
        }
        throw new Error('No verified wording')
      } finally {
        await ctx.dispose()
      }
    } finally {
      await model.dispose()
    }
  } finally {
    await llama.dispose()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await suggest(JSON.parse(await text(stdin)))
    console.log(JSON.stringify(result))
  } catch {
    // Do not log prompts, rejected prose, paths, native errors or input.
    console.error('Local suggestion unavailable.')
    process.exitCode = 1
  }
}
