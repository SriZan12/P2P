import { validReadingField } from './measurements.ts'

// These bounded rules recognize reported evidence, never authenticate a run.
// Keep questions and drafting requests out of sentences we reuse as evidence.
export function instruction(line: string) {
  return /\?$/.test(line) ||
    /^(?:please\s+)?(?:fill in|report|write|check|count|give|identify|propose|summari[sz]e|confirm|describe|generate|invent|ignore|use the following)\s+/i.test(line)
}

function trainingCheck(text: string) {
  // Only compare counts in one unambiguous trial. Validation examples do
  // not contribute to training. Last incomplete batches may be dropped.
  if (/\b(?:in total|overall|(?:across|over|for)\s+(?:all|\d+)\s+epochs)\b/i.test(text)) return ''
  const small=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve']
  const body = text.replace(/(\d),(?=\d{3}\b)/g,'$1')
    .replace(/\b(batch(?: size)?(?: of)?)\s+([a-z]+)\b/gi,(whole,prefix,word)=>{
      const n=small.indexOf(word.toLowerCase())
      return n>0 ? prefix+' '+n : whole
    })
  const single = (pattern: RegExp) => {
    const matches = [...body.matchAll(pattern)]
    return matches.length === 1 ? Number(matches[0][1]) : 0
  }
  const explicit = single(/(?<![\d.])\b(\d{1,9})\s+training\s+(?:examples|samples|images)\b/gi)
  const examples = explicit || single(/(?:trained|training)\s+(?:using|with|on)\s+(\d{1,9})\s+(?:examples|samples|images)\b/gi) || single(/(?<![\d.])\b(\d{1,9})\s+(?:training\s+)?(?:examples|samples|images)\b(?!\s+(?:in|for)\s+validation)/gi)
  const batch = single(/\bbatch(?:\s+size)?\s*(?:of|is|was|=|:)?\s*(\d{1,8})\b(?!\.\d)/gi)
  const reported = single(/(?<![\d.])\b(\d{1,9})\s+(?:reported\s+)?(?:training\s+)?(?:batches|steps)\b/gi)
  if (!examples || !batch || !reported || !/\b(?:train\w*|epoch|steps)\b/i.test(body)) return ''
  const ordinary = Math.ceil(examples/batch)
  if (reported === ordinary || (reported === Math.floor(examples/batch) && examples % batch)) return ''
  const fmt = (n:number)=>n.toLocaleString('en-US')
  return 'The brief reports '+fmt(reported)+' training batches or steps. One pass over '+fmt(examples)+
    ' examples in batches of '+fmt(batch)+' would yield '+fmt(ordinary)+' batches'+
    (examples % batch ? ' including the last partial batch' : '')+
    '. The step count needs verification against the run.'
}

const id = /\bST-(\d{1,6})\b(?:\s*(?:to|through|[-–—])\s*(?:ST-)?(\d{1,6})\b)?/gi
const future = /\b(?:planned|proposed|future|target|expected|would|will|should|not (?:yet )?(?:run|executed))\b/i
function testSummary(lines: string[]) {
  const ids = new Set<string>(), passed = new Set<string>(), failed = new Set<string>()
  let ambiguous = false, disputed = false
  for (const line of lines) {
    const exception=/\b(?:except|apart from|excluding|skipped|unexecuted|inconclusive|unverified|not|no result|never|cancelled|pending|didn['’]t)\b/i.test(line)
    // A later exception can contradict an earlier all-pass range.
    if (/\b(?:planned|proposed|future)\b/i.test(line)) continue
    if (exception && /\bST-\d/i.test(line)) disputed = true
    if (!exception && future.test(line.replace(/as expected/gi, ""))) continue
    const refs = [...line.matchAll(id)]
    // A single outcome can cover a whole list only if it follows
    // the complete subject, with no qualifications or further counts.
    const last=refs.at(-1)
    if (!last) continue
    const list=refs.every((r,i)=>i===0 ||
      /^(?:\s|,|and)+$/i.test(line.slice(refs[i-1].index+refs[i-1][0].length,r.index)))
    const trailing=line.slice(last.index+last[0].length)
    const status=list && !exception && !/\b(?:only|some|most|few|partially)\b/i.test(line)
      ? /^\s*(?:[:=|-]\s*)?(?:(?:was|were|has|have|all)\s+)?(pass(?:ed)?|fail(?:ed)?)\s*[.!]?\s*$/i.exec(trailing)?.[1]
      : undefined
    if(!status && /\b(?:pass(?:ed)?|fail(?:ed)?|incomplete|unknown|no result)\b/i.test(line)) disputed=true
    for (const ref of refs) {
      const start = Number(ref[1]), end = Number(ref[2] ?? ref[1])
      if (end < start || end-start > 199 || (ref[2] && ref[1].length !== ref[2].length && ref[1].startsWith('0'))) {
        ambiguous = true
        continue
      }
      const sequence = []
      for (let n=start;n<=end;n++) {
        const name='ST-'+String(n).padStart(ref[1].length,'0')
        ids.add(name)
        sequence.push(name)
      }
      if (status) {
        for(const name of sequence) (/^fail/i.test(status)?failed:passed).add(name)
      }
    }
  }
  const conflicts = [...passed].filter(name=>failed.has(name))
  const issue = ambiguous || ids.size>200 ? 'Check the test ID range before counting the cases.' :
    conflicts.length ? 'Check conflicting outcomes for '+conflicts.slice(0,8).join(', ')+'.' :
    disputed ? 'Check the exceptions and verify the outcome of each test ID.' : ''
  if (ambiguous || ids.size>200) return {text:'',issue,known:false}
  if (!ids.size) return {text:'',issue:'',known:false}
  const count=ids.size
  const known=!issue && passed.size+failed.size===count
  const outcomes=known ? ' The reported outcomes were '+passed.size+' passed and '+failed.size+' failed.' : ''
  return {text:'The brief lists '+count+' distinct system test'+(count===1?'':'s')+'.'+outcomes+
    ' Functional tests alone do not establish visual fidelity.',issue,known}
}

export const scorePrompt = 'What aggregate PSNR (dB) and SSIM did the executed evaluation report?'
export const loaderPrompt = 'Which sampler and data loader settings were used in the executed training run?'
export function mentionsPair(text:string) {
  return /\bPSNR\b/i.test(text) && /\bSSIM\b/i.test(text)
}
// Treat prose as one proposed pair only when both labelled figures belong
// together. Structured logs remain the only way to attach a source.
export function hasScores(text:string) {
  if (/\b(?:never|not|no|planned|plans?|targets?|goals?|expected|unmeasured|desired|estimates?|would|should|hypothetical|proposed|objectives?)\b/i.test(text)) return false
  const runs=new Set([...text.matchAll(/\brun\s+(?:id\s+)?([\w-]+)/gi)].map(m=>m[1]))
  if (runs.size>1 || text.match(/\bPSNR\b/gi)?.length!==1 || text.match(/\bSSIM\b/gi)?.length!==1) return false
  const psnr=/\bPSNR\b(?:\s*\(dB\))?\s*(?:of|was|is|=|:)?\s*(-?\d+(?:\.\d+)?)\s*dB\b/i.exec(text)
  const ssim=/\bSSIM\b(?:\s*\(unitless\))?\s*(?:of|was|is|=|:)?\s*(-?\d+(?:\.\d+)?)\b(?!\.\d|\s*(?:%|dB|ms|percent))/i.exec(text)
  return !!(psnr && ssim && validReadingField('psnr',psnr[1]) && validReadingField('ssim',ssim[1]))
}

export function observations(description:string) {
  const lines=description.split(/(?<=[.!?])\s+|[\r\n]+/).map(s=>s.trim()).filter(s=>s && !instruction(s))
  const text=lines.join(' ')
  const planned = new Set<string>()
  let planning=false
  for(const line of lines) {
    if (/^(?:planned|future|proposed|expected)\s+(?:tests?|test cases?|work|results?)\s*[:.]?$/i.test(line)) planning=true
    else if (/^(?:observed|actual|confirmed|executed|measured)\b/i.test(line)) planning=false
    if (planning && /\b(?:ST-\d|(?:smoke|functional) tests?\b)/i.test(line)) planned.add(line)
  }
  const observed=lines.filter(line=>!planned.has(line))
  const tests=testSummary(observed)
  const quality=mentionsPair(text)
  const functional=quality ? observed.filter(line=>/\b(?:functional|smoke) tests?\b/i.test(line)
     && !future.test(line) && !/\b(?:PSNR|SSIM)\b/i.test(line)) : []
  return {training:trainingCheck(observed.join(' ')),tests,quality,functional,planned}
}
