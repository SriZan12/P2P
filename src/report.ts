import { instruction, observations, scorePrompt, loaderPrompt, hasScores } from './observations.ts'
import type { PlanInput, PlanChoice } from './plan.ts'
import { semesters, templates } from './model.ts'
import { matchesReading, metrics, readingIssue, readingNotes, validReadingField, type Reading } from './measurements.ts'
import { logIssue, resultNotes, reviewEvidence, type LogEntry } from './evidence.ts'
import type { ReportSnapshot } from './export.ts'

export const programs = ['BCA', 'BSc CSIT'] as const
export const terms = semesters.slice(0, 8)
type AnswerId = 'method' | 'results' | 'next'
type Answers = Record<AnswerId, string>
type Heading = { id: string; heading: string }
type Section = Heading & { body: string; source: string; gap: boolean; edited: boolean; accepted?: boolean; locator?: string }
type Inputs = {
  program: typeof programs[number]
  semester: string
  title: string
  description: string
  answers: Answers
  reading?: Reading
  log?: LogEntry
  outline: Heading[]
  loaderNote?: string
  plan?: {input:PlanInput;choice:PlanChoice}
}
export type Session = Inputs & {
  example?: boolean
  revision: number
  approved?: string
  // Local to this brief. Never part of a model request or a download.
  readingHistory?: Reading[]
  partialHistory?: [string,string][]
  sourceHistory?: {id:string; run:string; row?:number}[]
  sections: Section[]
}

const blank = (): Answers => ({ method: '', results: '', next: '' })
const chapters = templates['Final Year Project']
export function start(): Session {
  return {
    program: 'BCA', semester: terms[7], title: '', description: '', answers: blank(),
    revision: 1, sections: [],
    outline: [
      { id: 'intro', heading: chapters[1] },
      { id: 'method', heading: chapters[4] },
      { id: 'results', heading: chapters[6] },
      { id: 'next', heading: chapters[7] },
    ],
  }
}

// A local input revision, not a signature or a claim of university approval.
function inputVersion(p: Session) {
  return JSON.stringify([p.revision, p.program, p.semester, p.title, p.description,
    p.answers, p.outline, p.example, p.reading, p.log, p.loaderNote, p.plan])
}

function sameReading(a: Reading, b?: Reading) {
  if (a === b) return true
  if (!a.values || !b?.values || a.kind !== b.kind) return false
  return Object.keys(a.values).length === Object.keys(b.values).length &&
    Object.entries(a.values).every(([key,value]) => b.values[key] === value)
}

// Remember the student's complete entry independently of any conflicting
// source. Keep the exact spelling so a later precision change is visible.
function remember(p: Session) {
  const {reading,readingHistory} = p
  if (!reading || readingIssue(reading) || readingHistory?.some(prev => sameReading(prev,reading))) {
    return readingHistory
  }
  return [...(readingHistory ?? []), {kind:reading.kind, values:{...reading.values}}]
}

function rememberFields(p: Session, next?: Reading) {
  const reading = p.reading
  if (!reading?.values || !Object.hasOwn(metrics,reading.kind) || !readingIssue(reading)) return p.partialHistory
  const fields = [...(p.partialHistory ?? [])]
  for (const {key} of metrics[reading.kind].fields) {
    const value = reading.values[key]
    if (!validReadingField(key,value) || value === next?.values?.[key]) continue
    if (!fields.some(([k,v]) => k === key && v === value)) fields.push([key,value])
  }
  return fields.length ? fields : undefined
}

// Retain just the identity of an approved or replaced source. Never capture
// the other CSV rows, source values, file name or partially typed manual IDs.
function rememberSource(p: Session) {
  const {log,sourceHistory} = p
  if (!log?.reading || logIssue(log.reading.kind,{...log,run:log.recordedRun})) return sourceHistory
  const id = log.id.trim(), run = log.recordedRun.trim(), row = log.csvRow
  if (sourceHistory?.some(s => s.id===id && s.run===run && s.row===row)) return sourceHistory
  return [...(sourceHistory ?? []),{id,run,row}]
}

export type EditMode = 'replace' | 'typing'

function sourceReplaced(p: Session, next: Session, mode?: EditMode) {
  const prev = p.log, log = next.log
  if (!prev || prev === log) return false
  if (!log || prev.csvRow !== undefined || log.csvRow !== undefined) return true
  if (mode) return mode === 'replace'
  // Direct callers may supply incremental entries without a focus event.
  // An extension in an ongoing edit is a prefix, never a separate run.
  if (!p.approved && p.sourceHistory?.length &&
      (log.id !== prev.id || log.recordedRun !== prev.recordedRun) &&
      log.id?.startsWith(prev.id) && log.recordedRun?.startsWith(prev.recordedRun)) return false
  return prev.id !== log.id || prev.recordedRun !== log.recordedRun ||
    prev.unit !== log.unit || prev.reading !== log.reading
}

export function revise(p: Session, patch: Partial<Inputs>, mode?: EditMode): Session {
  const next = { ...p, ...patch }
  // A different file can have the same recorded values. Explicit replacement
  // still requires a fresh approval before it can carry a source reference.
  const replacingRow = patch.log?.csvRow !== undefined && patch.log !== p.log
  if (!replacingRow && inputVersion(next) === inputVersion(p)) return p
  if (p.description !== next.description || p.title !== next.title) {
    next.loaderNote = undefined
    next.answers = blank()
    next.reading = undefined
  }
  if (p.plan && (p.description!==next.description || p.title!==next.title || p.program!==next.program || p.semester!==next.semester)) {
    const defaults=start().outline
    next.outline=next.outline.map(row=>{
      if ((row.id==='method' || row.id==='results') && row.heading===p.plan!.choice[row.id]) {
        return defaults.find(s=>s.id===row.id)!
      }
      return row
    })
    next.plan=undefined
  }
  if (!next.reading || (p.reading?.kind !== next.reading.kind && !Object.hasOwn(patch,'log'))) {
    next.log = undefined
  }
  if (p.description !== next.description) {
    next.readingHistory = undefined
    next.partialHistory = undefined
    next.sourceHistory = undefined
  } else {
    if (sourceReplaced(p,next,mode)) next.sourceHistory = rememberSource(p)
    // The first change in an edit replaces the old value. Subsequent
    // keystrokes can produce valid-looking prefixes of the new value.
    if (mode !== 'typing' && p.reading && !sameReading(p.reading,next.reading)) {
      next.readingHistory = remember(p)
      next.partialHistory = rememberFields(p,next.reading)
    }
  }
  // Keep prior text for review until the student explicitly approves replacement.
  return { ...next, approved: undefined, revision: p.revision + (p.approved ? 1 : 0) }
}

export function issue(p: Session, checkOutline = true) {
  if (!programs.includes(p.program) || !terms.includes(p.semester)) return 'Select your program and semester.'
  if (!p.title.trim() || !p.description.trim()) return 'Enter your project title and description.'
  if (!checkOutline) return ''
  const names = p.outline.map(row => row.heading.trim().toLowerCase())
  if (!names.length || names.some(name => !name)) return 'Give each section a heading.'
  if (new Set(names).size !== names.length) return 'Use a different heading for each section.'
  if (new Set(p.outline.map(row => row.id)).size !== names.length) return 'Sections must be unique.'
  return ''
}

// A unit can precede its value. Counts may omit the noun in a second
// sentence, e.g. "143 packets were sent. 94 were received."
const cues: Record<string, RegExp> = {
  psnr: /\b(?:psnr|peak signal[- ]to[- ]noise ratio)(?:\s*\(dB)?\b/i,
  ssim: /\bssim(?:\s*\(unitless)?\b/i,
  ms: /(?:\bms\b|\dms\b|\b(?:milliseconds?|latency|response time|delay)\b)/i,
  db: /(?:\bdb\b|\ddb\b|\b(?:decibels?|snr|signal-to-noise ratio)\b)/i,
  sent: /\b(?:sent|transmitted|dispatched|tx)\b/i,
  received: /\b(?:received|arrived|delivered|got|reached|arrivals?|rx|made it (?:through|to the receiver))\b/i,
  sensors: /\bsensors?\b/i,
}
// South Asian and Western groupings can use commas or typographic spaces.
// Never group across lines. Structured fields keep their stricter grammar.
const group = /[, \u00a0\u2009\u202f]/.source
const grouped = '\\d{1,2}(?:'+group+'\\d{2}){1,3}'+group+'\\d{3}|\\d{1,3}(?:'+group+'\\d{3})+'
const numberToken = new RegExp('[-+−]?(?:(?:'+grouped+'|\\d+)(?:\\.\\d+)?|\\.\\d+)(?:[eE][-+−]?\\d+)?','g')
const scaleWord = /[ \u00a0\u2009\u202f]*(lakhs?|lacs?|crores?)\b/i
const quantity = new RegExp(numberToken.source+'(?:'+scaleWord.source+')?','gi')
const continuation = new RegExp('^(?:(?:it|this|that|the (?:value|result|total|median)) (?:was|is|came to) )?'+numberToken.source+'[.!?]?$','i')
// Only a standalone value can complete a label from the previous line.
// "7 API tests" is a count with its own noun, even when it starts in capitals.
const splitValue = new RegExp('^'+numberToken.source+
  '(?:\\s*(?:ms|milliseconds?|db|decibels?))?(?:[.!?]?$|(?=\\s+(?:I|we) (?:would|will)\\b))','i')
const score = /\b(?:psnr|ssim|accuracy)\s*[:=]?\s*[-+−.]?\d/i
const observed = /\b(?:actual(?:ly)?|current|confirmed|measured|observed|recorded|achieved|obtained|in practice)\b/i
const labels = Object.entries(cues).map(([key,pattern]) => ({
  key, ending: new RegExp(pattern.source+'$', 'i'),
}))

// Both the overview and all follow-up suggestions use this classification,
// even before the student has chosen a structured measurement.
function topic(sentence: string): AnswerId | undefined {
  // A measurement can occur alongside a method or limitation. Keep the whole
  // sentence with Results so correcting the reading also replaces that claim.
  if (/\d/.test(sentence)) {
    if (score.test(sentence) || (/\b(?:actual|current|confirmed)\b/i.test(sentence) && assignment(sentence)) ||
        cues.ms.test(sentence) || cues.db.test(sentence) || cues.sensors.test(sentence) ||
        /\b(?:packets?|median)\b/i.test(sentence) || continuation.test(sentence)) return 'results'
    for (const match of sentence.matchAll(quantity)) {
      if (measurementRole(sentence.slice(0,match.index),sentence.slice(match.index+match[0].length))) return 'results'
    }
  }
  if (/\b(limitation|future work|next step|would improve)\b/i.test(sentence)) return 'next'
  if (/\b(found|achieved|observed|recorded|measured|looked|showed)\b/i.test(sentence)) return 'results'
  if (/\b(used|trained|built|implemented|developed|collected|converted|surveyed|compared|predicts)\b/i.test(sentence)) return 'method'
}

function metricLabel(line: string) {
  return !/[\d.!?]/.test(line) && (measurementRole(line,'') || /\b(?:PSNR|SSIM|accuracy)\s*[:=]?$/i.test(line))
}

function assignment(line = '') {
  if (score.test(line) || /(?:[:=]|\b(?:psnr|ssim|accuracy) (?:of|is|was|at))\s*[-+−.]?\d/i.test(line) ||
      /\d\s*(?:%|(?:percent|ms|db|milliseconds?|decibels?)\b)/i.test(line)) return true
  // Reuse the join rule for a planned measurement without punctuation,
  // e.g. "Future work" followed by "PSNR (dB)" and "31" on separate lines.
  const start = line.search(numberToken)
  return start > 0 && metricLabel(line.slice(0,start)) && splitValue.test(line.slice(start))
}

function sentences(text: string) {
  // Keep labels, values and units together in pasted two-line observations.
  // Avoid attaching a standalone value to the next unrelated sentence.
  const lines: string[] = []
  // Join both sides of a wrapped count before classifying standalone
  // numbers. A noun on the next line alone is not a denominator.
  const count = /^[ \t]*\d+(?:\s+(?:out\s+)?of\s+(?:the\s+)?|\s*[/⁄]\s*)(?:\d+|\p{L}+)\b/gimu
  const joined = text.replace(count,fragment=>fragment.replace(/\s+/g,' '))
  // A list marker ("1. Open the tool.") belongs with its instruction.
  // A number on a line by itself ("1.") can still complete a label.
  const rows = joined.split(/\r?\n/).flatMap(row=>row.trim().split(/(?<=[.!?])(?<!^\d+\.)\s+/))
  for (const raw of rows) {
    const line = raw.trim()
    if (!line) continue
    const prior = lines.at(-1)
    if (prior && /\d$/.test(prior) && /^(?:ms|milliseconds?|db|decibels?)[.!?]?$/i.test(line)) {
      lines[lines.length-1] += ' ' + line
      continue
    }
    const value = line.match(splitValue)
    if (prior && value && metricLabel(prior)) {
      lines[lines.length-1] += ' ' + value[0]
      const rest = line.slice(value[0].length).trim()
      if (rest) lines.push(rest)
    } else lines.push(line)
  }
  return lines
}

function planHeading(line: string) {
  const heading = line.replace(/^(?:our|the|my)\s+/i,'')
  if (/^(?:future work|next steps?|objectives?|aims?|targets?|goals?)\b/i.test(heading)) return true
  // "Proposed score" qualifies a measurement. "The proposed project"
  // describes the project itself and must not absorb later observations.
  const qualifier = /^(?:planned|unmeasured|desired|proposed|expected|not (?:yet )?(?:measured|tested))\b/i.exec(heading)
  if (!qualifier) return false
  const rest = heading.slice(qualifier[0].length).trim()
  return !rest || /^[:(]|:$/.test(rest) ||
    /^(?:performance|outcomes?|results?|objectives?|goals?|targets?|benchmarks?|scores?|measurements?|metrics?|values?|accuracy|psnr|ssim|snr|latency|response time)\b/i.test(rest) ||
    assignment(rest)
}

// Classify the brief once per view so selecting or skipping a suggestion
// cannot leave an isolated target value or empty label in the introduction.
function briefParts(description: string) {
  const lines = sentences(description).filter(line=>!instruction(line))
  const facts=observations(description)
  const parts: Record<AnswerId|'intro'|'missing',string[]> = {intro:[],method:[],results:[],next:[],missing:[]}
  const unmeasured = /\b(?:unmeasured|not (?:yet )?(?:been )?(?:measured|tested|observed|recorded)|did not measure|neither (?:metric|value|score) was measured|proposed (?:goals?|targets?))\b/i
  // A new heading qualifies what follows, never the preceding observation.
  const disclaimer = (line='') => !planHeading(line) && unmeasured.test(line)
  for (let i=0;i<lines.length;i++) {
    const line = lines[i]
    if (facts.planned.has(line)) {
      parts.next.push('Planned test: '+line)
      continue
    }
    if (facts.functional.includes(line)) continue
    const planned = planHeading(line)
    if (planned || (assignment(line) && (unmeasured.test(line) || disclaimer(lines[i+1])))) {
      parts.next.push(line)
      // A single heading can qualify several targets. Stop at an explicit observation.
      if (planned) {
        while (assignment(lines[i+1]) && (!observed.test(lines[i+1]) || unmeasured.test(lines[i+1]))) {
          parts.next.push(lines[++i])
        }
      }
      if (disclaimer(lines[i+1])) parts.next.push(lines[++i])
    } else if (metricLabel(line) && (/[:=)]$/.test(line) || /^\d/.test(lines[i+1] ?? ''))) {
      parts.missing.push(line.replace(/[:=]$/,'').trim())
    } else {
      if (facts.quality && hasScores(line)) parts.results.push(line)
      else parts[topic(line) ?? 'intro'].push(line)
    }
  }
  if (facts.quality) {
    // Do not combine numbers extracted from unrelated lines or runs.
    const proposed=parts.results.filter(line=>/\b(?:psnr|ssim)\b/i.test(line) && /\d/.test(line))
    if (proposed.length!==1 || !hasScores(proposed[0])) {
      parts.results=parts.results.filter(line=>!proposed.includes(line))
    }
    parts.intro=parts.intro.filter(line=>!(/\b(?:psnr|ssim)\b/i.test(line) && /\d/.test(line)))
  }
  return parts
}

export function questions(p: Session) {
  const parts = briefParts(p.description)
  const facts=observations(p.description)
  const askScores=facts.quality && !hasScores(parts.results.join(' '))
  const match = (id: AnswerId) => parts[id].join(' ')
  return [
    { id: 'method', prompt: facts.training ? loaderPrompt : 'How did you carry out the project?',
      hint: facts.training || 'Describe your inputs, tools and the steps you followed.',
      suggestion: match('method') },
    { id: 'results', prompt: askScores ? scorePrompt : facts.tests.text ? 'What outcomes did you record for the distinct functional tests?' : 'What did you observe when you tested it?',
      hint: askScores ? scorePrompt : parts.missing.length ? 'What value, if any, did you record for '+parts.missing.join(' and ')+'?' :
        'Include the test conditions and any recorded measurements.',
      suggestion: match('results') },
    { id: 'next', prompt: 'What would you change next?',
      hint: 'Mention a limitation or a specific improvement.',
      suggestion: match('next') },
  ] satisfies { id: AnswerId; prompt: string; hint: string; suggestion: string }[]
}

// A matched sentence belongs to one follow-up only. It cannot reappear in the
// introduction after skipping, editing a draft directly or revising the title.
export function overview(p: Session) {
  const intro=briefParts(p.description).intro
  const facts=observations(p.description)
  const suppliedPair = p.reading ? p.reading.kind==='quality' && !reviewEvidence(p.reading,p.log).issue :
    hasScores(p.answers.results)
  // An unqualified absence in the original brief describes the earlier
  // evidence, not the current draft. Keep run- or dataset-specific caveats.
  if (facts.quality && suppliedPair) {
    const absent = /^no (?:aggregate|overall) (?:image quality )?(?:results|scores|measurements|values) (?:were|are|have been) (?:saved|available|retained|reported|recorded|provided)[.!]?$/i
    for (const [i,line] of intro.entries()) {
      if (absent.test(line)) intro[i]='The initial brief did not include aggregate scores.'
    }
  }
  // The structured Results body must remain exactly the checked reading.
  // Put separate functional evidence in the overview in that case.
  if (p.reading) {
    intro.push(...facts.functional, facts.tests.text)
    if(facts.quality && p.reading.kind!=='quality') intro.push('[Add details. '+scorePrompt+']')
    if (facts.tests.issue) intro.push('[Add details. '+facts.tests.issue+']')
  }
  return intro.filter(Boolean).join(' ')
}

export function useSuggestion(p: Session, id: AnswerId) {
  if (id === 'results' && p.reading) return p
  const text = questions(p).find(question => question.id === id)?.suggestion
  if (!text || p.answers[id]) return p
  return revise(p, { answers: { ...p.answers, [id]: text } })
}

export function approve(p: Session): Session {
  const error = issue(p)
  if (error) throw new Error(error)
  if (p.approved === inputVersion(p)) return p
  const prompts = questions(p)
  const facts=observations(p.description)
  const sections = p.outline.map(({ id, heading }) => {
    const base = { id, heading: heading.trim(), edited: false }
    if (id === 'intro') {
      const context = overview(p)
      const body = 'This report presents “' + p.title.trim() + '”.\n\n' +
        (context || '[Add details. What problem does this project address?]')
      return { ...base, body, source: 'Project brief', gap: body.includes('[Add details.') }
    }
    if (id === 'results' && p.reading) {
      return { ...base, body: resultNotes(p.reading,p.log), source: 'Your measurements',
        gap: !!reviewEvidence(p.reading,p.log).issue }
    }
    const question = prompts.find(q => q.id === id)
    const fact = question && p.answers[question.id].trim()
    if (id==='method' && facts.training) {
      const clarification=p.loaderNote?.trim()
      const body=[fact,facts.training,clarification ? 'Student clarification: '+clarification :
        '[Add details. '+loaderPrompt+']'].filter(Boolean).join('\n')
      return {...base,body,source:'Training notes in the brief',gap:body.includes('[Add details.')}
    }
    if (id==='results' && (facts.tests.text || facts.tests.issue || facts.quality)) {
      const lines=[...facts.functional,facts.tests.text,fact]
      if (facts.tests.issue) lines.push('[Add details. '+facts.tests.issue+']')
      if (facts.quality && !hasScores(fact || '')) lines.push('[Add details. '+scorePrompt+']')
      if (facts.tests.text && !facts.tests.known && !facts.tests.issue && !fact) {
        lines.push('[Add details. What outcome was recorded for each functional test?]')
      }
      const body=lines.filter(Boolean).join('\n')
      return {...base,body,source:'Project brief and follow-up',gap:body.includes('[Add details.')}
    }
    if (!question || !fact) {
      const guidance = question?.hint || 'Supply the relevant facts and sources.'
      return { ...base, body: '[Add details. ' + guidance + ']', source: 'Missing details', gap: true }
    }
    return { ...base, body: fact, source: question.prompt, gap: false }
  })
  return { ...p, approved: inputVersion(p), sections,
    readingHistory:remember(p), sourceHistory:rememberSource(p) }
}

function currentDraft(p: Session) {
  return p.approved && p.approved === inputVersion(p) && p.outline.length === p.sections.length &&
    p.sections.every((s, i) => s.id === p.outline[i].id && s.heading === p.outline[i].heading.trim())
}
const approvalIssue = 'Review and approve the current outline first.'
function assertApproved(p: Session) {
  if (!currentDraft(p)) throw new Error(approvalIssue)
}

export function editSection(p: Session, id: string, body: string): Session {
  assertApproved(p)
  return { ...p, sections: p.sections.map(s => s.id === id ?
    { ...s, body, edited: true, accepted: false, locator: undefined,
      source: 'Your edit', gap: !body.trim() || body.includes('[Add details.') } : s) }
}

export function suggestionReading(p: Session): Reading {
  assertApproved(p)
  const results = p.sections.find(s => s.id === 'results')
  if (!p.reading || reviewEvidence(p.reading,p.log).issue || !results || results.edited || results.accepted ||
      results.body !== readingNotes(p.reading)) {
    throw new Error('Suggestions need a complete measurement and an unedited results section.')
  }
  return p.reading
}

const notesSource = 'Checked measurements'
const modelSource = 'Local Qwen3 suggestion'

function accept(p: Session, body: string, source: string, locator?: string): Session {
  return { ...p, sections: p.sections.map(s => s.id === 'results' ?
    { ...s, body, source, locator, accepted: true } : s) }
}

export function acceptCheckedNotes(p: Session): Session {
  const reading = suggestionReading(p)
  const {locator} = reviewEvidence(reading,p.log)
  if (!locator) throw new Error('Check the measurements against a matching student log first.')
  return accept(p,readingNotes(reading),notesSource,locator)
}

export function acceptResults(p: Session, text: string): Session {
  const reading = suggestionReading(p)
  if (!matchesReading(reading, text)) throw new Error('The suggestion does not match the approved measurements.')
  return accept(p,text,modelSource,reviewEvidence(reading,p.log).locator || undefined)
}

// Associate a number with its own unit, label or verb, not every cue in
// the sentence ("150 packets sent, 120 were received" has two roles).
function qualityRole(before:string,after:string) {
  const prefix=/\b(psnr|ssim|peak signal[- ]to[- ]noise ratio)(?:\s+(?:score|value|reading))?(?:\s*\([^()]*\))?\s*(?:was|is|of|at|=|:)?\s*(?:measured|recorded|observed)?\s*(?:at|as|=|:)?\s*$/i.exec(before)
  const suffix=/^\s*(?:dB\s+)?(psnr|ssim)\b/i.exec(after)
  const subject=(prefix ?? suffix)?.[1]
  if (subject) return subject.toLowerCase()==='ssim' ? 'ssim' : 'psnr'
}

function measurementRole(before: string, after: string) {
  const quality=qualityRole(before,after)
  if (quality) return quality
  const suffix = after.trimStart()
  if (/^(?:ms|milliseconds?)\b/i.test(suffix)) return 'ms'
  if (/^(?:db|decibels?)\b/i.test(suffix)) return 'db'
  if (/^(?:of\s+(?:the\s+)?)?sensors?\b/i.test(suffix)) return 'sensors'
  // In “Of the sensors, 41 sent 83 packets”, 41 names the senders.
  // Test the active verb before stripping “packets were” from a count.
  if (/\bsensors?\s*[:,=]\s*$/i.test(before) && /^(?:sent|transmitted|dispatched)\b/i.test(suffix)) {
    return 'sensors'
  }
  const verb = suffix.replace(/^(?:packets?\s+)?(?:(?:was|were)\s+)?/i,'')
  if (cues.received.exec(verb)?.index === 0) return 'received'
  if (cues.sent.exec(verb)?.index === 0) return 'sent'
  // "Median (ms): 16.4", "RX: 94", "latency of 35" and similar labels.
  const label = before.trimEnd().replace(/[:=]$/,'').trimEnd()
    .replace(/\s+(?:was|is|of|to|were|at)$/i,'').replace(/\)$/,'')
  const role = labels.find(({ending}) => ending.test(label))?.key
  // "received 94" can be a packet count. "received 94 consent forms"
  // supplies a different noun. Let the author review an ambiguous reuse.
  if ((role === 'sent' || role === 'received') && /^\p{L}/u.test(suffix) &&
      !/^(?:packets?|of|out of|from|to|and|in|at|during|through|by|on|after|before|successfully)\b/i.test(suffix)) return
  return role
}

const identifierPattern = /(?:\s+(?:id|number|no\.?)(?![\w-]))?(?:\s+(?:is|was)(?![\w-]))?(?:\s*[:=])?(?:\s*#)?\s*["'“‘(\[]?([a-z0-9][a-z0-9_-]*)/i
const sourceValue = new RegExp('^'+identifierPattern.source,'i')

function sourceConflict(p: Session, text: string) {
  if (!p.sourceHistory?.length) return
  // Scan labels separately so "from log X" still considers "log X".
  // The label and linking words ignore case, but the whole ID must match.
  const labels = /\b(csv\s+row|row|run|log|from)\b/gi
  for (const label of text.matchAll(labels)) {
    const name = label[0].toLowerCase()
    const after = text.slice(label.index+name.length)
    const found = sourceValue.exec(after)
    if (!found) continue
    const id = found[1]
    if (name.endsWith('row')) {
      // "row 2 of the CSV" names the source. "row 2 of a table" does not.
      const rest = after.slice(found[0].length)
      if (name === 'row' && !/^\s+(?:of|in)\s+(?:the\s+)?csv\b/i.test(rest)) continue
      if (!/^\d+$/.test(id) || /^\.\d/.test(rest)) continue
      const row = Number(id)
      if (row !== p.log?.csvRow && p.sourceHistory.some(s => s.row === row)) return 'CSV row'
    } else if (name === 'run') {
      if (id !== p.log?.recordedRun?.trim() && p.sourceHistory.some(s => s.run === id)) return 'run ID'
    } else {
      if (name === 'from') {
        const context = text.slice(0,label.index)
        if (!/\b(?:readings?|measurements?|results?|run\s+[\w-]+|csv\s+row\s+\d+)\s+$/i.test(context)) continue
        if (/^\s+(?:a|an|the)\s+\p{L}/iu.test(after)) continue
        if (/^(?:run|csv|log)$/i.test(id)) continue
      }
      if (id !== p.log?.id?.trim() && p.sourceHistory.some(s => s.id === id)) return 'log ID'
    }
  }
}

function proseNumber(token: string) {
  const scale = scaleWord.exec(token)
  const plain = token.slice(0,scale?.index).replaceAll('−','-').replace(/[\s,]/g,'')
  const [coefficient,exponent='0'] = plain.split(/[Ee]/)
  // Shift the decimal before converting to Number. Multiplying 1.15 by
  // 100000 in binary can otherwise miss the exact count 115000.
  const power = Number(exponent) + (scale ? /^crore/i.test(scale[1]) ? 7 : 5 : 0)
  const num = Number(coefficient+'e'+power)
  // A huge exponent must neither expand a string nor turn a tiny value into
  // a stale zero. Only up to six decimal places can match an input spelling.
  if (!Number.isFinite(num) || (num === 0 && /[1-9]/.test(coefficient))) return
  const places = Math.max(0,(coefficient.split('.')[1]?.length ?? 0) - power)
  const sign = Object.is(num,-0) ? '-' : ''
  const spelling = places <= 6 ? sign+num.toFixed(places) : ''
  return {num,spelling}
}

// A matching log can already disagree with prose on the first draft. Only
// compare the named run and the same quantity, not every number in a section.
const namedRun = new RegExp(String.raw`\b(?:(?:for|in|on|from)\s+)?run\b`+identifierPattern.source+String.raw`["'”’)\]]?`, 'i')

// Compare only stated measurement units. For example, "24.6 seconds" is
// not the same reading as "24.6 ms", even with the same numeral.
function statedUnit(text: string) {
  const unit = text.trimStart().replace(/^\(\s*/,'')
  if (/^(?:ms|milliseconds?)\b/i.test(unit)) return 'ms'
  if (/^(?:db|decibels?)\b/i.test(unit)) return 'db'
  if (/^(?:%|(?:percent(?:age)?|s|secs?|seconds?|min(?:ute)?s?|[µμun]s|(?:micro|nano)seconds?|dbm|dbw|dbfs)\b)/i.test(unit)) return 'other'
}

function runConflict(text: string, log: LogEntry) {
  const {kind,values} = log.reading
  let prior: string | undefined
  // Normalize only a quality label immediately followed by its numeric
  // field. Keep run headings, device IDs and unrelated quantities separate.
  if (kind==='quality') text=text.replace(/(\b(?:PSNR|SSIM)(?:[ \t]*\((?:dB|unitless)\))?[ \t]*[:=]?)[ \t]*\r?\n[ \t]*(?=[-+.\d])/gi,'$1 ')
  let qualityRun=false
  let priorMetric: 'ms'|'db'|undefined
  for (const raw of text.split(/(?<=[.!?])\s+|\n+|(?:;\s*|,\s+|\s+(?:and|while|whereas|but)\s+)(?=(?:(?:for|in|on|from)\s+)?run\b)/i)) {
    const line = raw.trim()
    const reference = namedRun.exec(line)
    if (kind==='quality') {
      if (reference) qualityRun=reference[1]===log.recordedRun.trim()
      if (!qualityRun) continue
      const claim=reference ? line.replace(namedRun,' ') : line
      const numbers=[...claim.matchAll(numberToken)]
      for (const [i,match] of numbers.entries()) {
        const prev=numbers[i-1]
        const before=claim.slice(prev ? prev.index+prev[0].length : 0, match.index)
        const after=claim.slice(match.index+match[0].length,numbers[i+1]?.index)
        const context=before.split(/[,;]|\b(?:but|while|whereas)\b/i).at(-1)!
        if (/\b(?:target|goal|baseline|desired|threshold|planned|minimum|maximum)\b/i.test(context)) continue
        const key=qualityRole(context,after)
        if (!key) continue
        const unit=statedUnit(after) ?? statedUnit(/\(([^()]+)\)\s*(?:[:=]|was|is|of)?\s*$/i.exec(context)?.[1] ?? '')
        if (match[0]!==values[key] || (unit && (key==='ssim' || unit!=='db'))) {
          return ' conflicts with the matched measurement for run '+log.recordedRun.trim()+'. Check '+key.toUpperCase()+' before downloading.'
        }
      }
      continue
    }
    // A heading may be followed by key/value metadata before its reading.
    // Never carry that context into a different explicit run.
    if (reference || prior === undefined) priorMetric = undefined
    if (reference ? reference[1] !== log.recordedRun.trim() : prior === undefined) {
      prior = undefined
      continue
    }
    // Exclude the identifier itself even when it consists entirely of digits.
    const claim = reference ? line.replace(namedRun,' ') : splitValue.test(line) ? prior+' '+line : line
    const metadata = /^[\p{L}][\p{L} _-]*\s*[:=]\s*\S/u.test(line)
    prior = reference || metricLabel(line) ? claim : metadata ? '' : undefined
    // Never let a different number's qualifier exempt this observation,
    // e.g. "40 dB output SNR exceeded the 20 dB minimum SNR".
    const numbers = [...claim.matchAll(quantity)]
    for (const [index,match] of numbers.entries()) {
      const previous = numbers[index-1]
      const before = claim.slice(previous ? previous.index+previous[0].length : 0,match.index)
      const after = claim.slice(match.index+match[0].length,numbers[index+1]?.index)
      const context = before.split(/[,;]|\b(?:and|but|while|whereas)\b/i).at(-1)!
      if (/\b(?:baseline|input|psnr|peak signal|mean|average|maximum|minimum|threshold)\b/i.test(context)) continue
      const role = measurementRole(before,after)
      // A unit may be in the label instead of following the number.
      const unitLabel = /\(([^()]+)\)\s*(?:[:=]|was|is|of)?\s*$/i.exec(context)
      const prefixUnit = unitLabel && statedUnit(unitLabel[1])
      const label = measurementRole(prefixUnit && unitLabel ? context.slice(0,unitLabel.index) : before,'')
      // "The target SNR was 30 dB, the actual value was 18 dB." Only
      // inherit the subject for an explicit continuation, never a bare unit.
      const suffixUnit = statedUnit(after)
      const continued = (suffixUnit || !/^\s*\p{L}/u.test(after)) &&
        /(?:\bactual|\b(?:actual|observed|recorded|measured) (?:value|result|reading|figure))\s*(?:was|is|of|[:=])?\s*$/i.test(context)
        ? priorMetric : undefined
      const key = label === 'db' || label === 'ms' ? label : continued ?? role
      if (!key || !Object.hasOwn(values,key)) continue
      // A value may also precede its subject, e.g. "20 dB output SNR".
      // A bare unit on a timer or an unrelated signal is insufficient.
      const following = after.split(/[,;]|\b(?:and|but|while|whereas)\b/i,1)[0]
      if (!label && /\b(?:input|baseline|psnr|peak signal|minimum|maximum|threshold)\b/i.test(following)) continue
      const subject = context+' '+following
      if (key === 'ms' && (kind === 'booking' ? /\b(?:packet|sensor)\b/i : /\bbooking\b/i).test(subject)) continue
      if (key === 'ms' && !label && !continued && !/\b(?:latency|response time|median|delay)\b/i.test(subject)) continue
      if (key === 'db' && !label && !continued && !/\b(?:snr|signal[- ]to[- ]noise ratio)\b/i.test(subject)) continue
      if (key === 'ms' || key === 'db') priorMetric = key
      if (/\b(?:target|goal|planned|expected|unmeasured|desired|proposed)\b/i.test(context) ||
          (!label && /\b(?:target|goal|desired|proposed)\b/i.test(following))) continue
      const wrongUnit = (key === 'ms' || key === 'db') &&
        ((prefixUnit && prefixUnit !== key) || (suffixUnit && suffixUnit !== key))
      if (wrongUnit || proseNumber(match[0])?.num !== Number(values[key])) {
        const field = metrics[kind].fields.find(field=>field.key === key)!
        return ' conflicts with the matched measurement for run '+log.recordedRun.trim()+
          '. Check '+field.label+' = '+values[key]+' before downloading.'
      }
    }
  }
  return ''
}

export type ReviewTarget = {kind:'title'; heading:string} | (Heading & {kind:'heading'|'section'})
const titleTarget: ReviewTarget = {kind:'title',heading:'Project title'}

// A manual answer can outlive a reading. Leave that text editable, but
// prevent either exporter from silently copying a superseded measurement.
export function measurementReview(p: Session) {
  const uncertain = new Set<string>()
  const review = {conflict:'', uncertain, target:undefined as ReviewTarget | undefined}
  // A changed quantity retires every equivalent numeric spelling. If only
  // precision changed, retire just the old spelling for that specific role.
  const retired = new Map<string, Set<number | string>>()
  function retire(key: string, value: string) {
    const current = p.reading?.values?.[key]
    if (current === value) return
    if (!retired.has(key)) retired.set(key,new Set())
    const precisionOnly = current && Number(current) === Number(value)
    retired.get(key)!.add(precisionOnly ? value : Number(value))
  }
  for (const previous of p.readingHistory ?? []) {
    for (const [key, value] of Object.entries(previous.values)) retire(key,value)
  }
  for (const [key,value] of p.partialHistory ?? []) retire(key,value)
  const matched = p.reading && reviewEvidence(p.reading,p.log).state === 'matched' ? p.log : undefined
  if (!retired.size && !p.sourceHistory?.length && !matched) return review
  const allRetired = new Set([...retired.values()].flatMap(values => [...values]))
  function check(location: string, text: string) {
    const source = sourceConflict(p,text)
    if (source) return location+' still references an earlier '+source+'. Check the selected test log before downloading.'
    const lines = retired.size ? sentences(text) : []
    for (const [i,line] of lines.entries()) {
      for (const match of line.matchAll(quantity)) {
        const value = proseNumber(match[0])
        if (!value) continue
        const {spelling,num} = value
        const matches = (values?: Set<number | string>) => values?.has(num) || values?.has(spelling)
        if (!matches(allRetired)) continue
        const role = measurementRole(line.slice(0,match.index),line.slice(match.index+match[0].length))
        const key = role ?? (i > 0 && continuation.test(line)
          ? [...retired].find(([k,values])=>matches(values) && cues[k].test(lines[i-1]))?.[0]
          : undefined)
        if (key && matches(retired.get(key))) {
          const current = p.reading?.values?.[key]
          if (current && Number(current) === num) {
            return location+' still reports '+match[0]+'. The current measurement is written as '+current+
              '. Check the decimal places before downloading.'
          }
          return location+' still mentions '+match[0]+' from an earlier measurement. Correct or clarify the wording before downloading.'
        }
        // A paraphrase or unrelated count may have no recognizable role.
        // Ask the student before download instead of rewriting their text.
        if (!role) uncertain.add(location+' ('+match[0]+')')
      }
    }
    const conflict = matched && runConflict(text,matched)
    return conflict ? location+conflict : ''
  }
  function checkAt(target: ReviewTarget, text: string) {
    const location = target.kind === 'heading' ? 'Heading “'+target.heading+'”' : target.heading
    review.conflict = check(location,text)
    if (review.conflict) review.target = target
  }
  checkAt(titleTarget,p.title)
  for (const {id,heading,body,edited} of p.sections) {
    if (review.conflict) break
    checkAt({kind:'heading',id,heading},heading)
    // Current structured notes or an accepted, validated sentence can reuse
    // the same numeral for a different role. Check free text separately.
    if (review.conflict || (id === 'results' && p.reading && !edited)) continue
    checkAt({kind:'section',id,heading},body)
  }
  return review
}

function exportBody(p: Session, section: Section) {
  const {id,source,body,locator,edited,accepted,gap} = section
  if (!accepted && locator === undefined) return body.trim()
  if (accepted && id === 'results' && p.reading && !edited && !gap) {
    const review = reviewEvidence(p.reading,p.log)
    const matches = source === notesSource && !!review.locator && body === readingNotes(p.reading) ||
      source === modelSource && matchesReading(p.reading,body)
    if (!review.issue && matches && locator === (review.locator || undefined)) {
      return locator ? body+'\n'+locator : body.trim()
    }
  }
  throw new Error('Check the accepted Results text and student log before downloading.')
}

type Attribution = 'omitted'|'missing'|'invalid'|'unlinked'|'proposed'|'checked'|'local'|'detached'
function attribution(p: Session, results?: Section): Attribution {
  if (!results) return 'omitted'
  if (results.edited && p.log) return 'detached'
  if (results.accepted) return results.source === notesSource ? 'checked' : 'local'
  if (p.reading && !results.edited) {
    const review = reviewEvidence(p.reading,p.log)
    if (review.state === 'matched') return 'proposed'
    if (review.state === 'conflict') return 'invalid'
    if (review.issue) return 'missing'
  }
  return results.gap ? 'missing' : 'unlinked'
}

// Validate the same section text for the visible review and both exporters.
// Never infer an attached reference from a proposed match or a pasted copy.
const pasted = /\bStudent\s+log\s*·\s*[\w-]+\s*·\s*Run\s+[\w-]+/i
const pastedIssue = 'Remove the copied student log reference. Add it by accepting the checked Results instead.'
function prepareDraft(p: Session) {
  const sections: ReportSnapshot['sections'] = []
  const gaps: Heading[] = []
  const approved = currentDraft(p)
  const results = approved ? p.sections.find(s=>s.id==='results') : undefined
  const review = {
    ...measurementReview(p), gaps, locator:'', resultsHeading:results?.heading,
    attribution:attribution(p,results),
  }
  if (!approved) {
    return {sections,review:{...review,conflict:approvalIssue,target:undefined,attribution:'invalid' as const}}
  }
  function block(issue: string, target: ReviewTarget) {
    if (!review.conflict) {
      review.conflict = issue
      review.target = target
    }
  }
  if (pasted.test(p.title)) block(pastedIssue,titleTarget)
  for (const section of p.sections) {
    const {id,heading,body} = section
    const field = {kind:'section' as const,id,heading}
    if (pasted.test(heading)) block(pastedIssue,{kind:'heading',id,heading})
    if (pasted.test(body)) block(pastedIssue,field)
    if (!body.trim()) block('Fill in each empty section before exporting.',field)
    if (body.includes('[Add details.')) gaps.push({id,heading})
    try {
      sections.push({heading,body:exportBody(p,section)})
      if (id === 'results' && section.locator) review.locator = section.locator
    } catch (error) {
      if (id === 'results') review.attribution = 'invalid'
      block(error instanceof Error ? error.message : 'Check the student log.',field)
    }
  }
  return {sections,review}
}

export function draftReview(p: Session) {
  return prepareDraft(p).review
}

export function snapshot(p: Session): ReportSnapshot {
  const {sections,review} = prepareDraft(p)
  if (review.conflict) throw new Error(review.conflict)
  return {
    title: p.title.trim(), program: p.program, semester: p.semester, revision: p.revision, example: p.example,
    sections,
  }
}
