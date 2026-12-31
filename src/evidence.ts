import { metrics, readingIssue, readingNotes, type Metric, type Reading } from './measurements.ts'

export const MAX_CSV_BYTES = 4096
// Each run needs at least one newline, two IDs, three separators, a
// two-letter unit and a number, even in the shortest supported schema.
const maxCsvRow = 1 + Math.floor((MAX_CSV_BYTES-'log_id,run_id,unit,snr'.length)/'\nA,B,dB,0'.length)

// The student supplies the intended run independently of the recorded run.
// A match checks consistency of these inputs, not authenticity of the log.
export type LogEntry = {
  id: string
  run: string
  recordedRun: string
  unit: string
  reading: Reading
  csvRow?: number
  csvLastRow?: number
}

type Review = {
  state: 'unchecked' | 'incomplete' | 'conflict' | 'matched'
  issue: string
  locator: string
}

export function logUnit(kind: Metric): string {
  return {booking:'ms', signal:'dB', delivery:'packets', latency:'ms', quality:'dB'}[kind]
}

function identifier(value: string) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(value.trim())
}

function incomplete(issue: string): Review {
  return {state:'incomplete', issue, locator:''}
}

function conflict(issue: string): Review {
  return {state:'conflict', issue, locator:''}
}

function readingProblem(reading: Reading, fromLog: boolean): Review | undefined {
  const issue = readingIssue(reading)
  if (!issue) return
  const message = fromLog ? 'Check the student log. '+issue : issue
  const values = reading?.values
  if (values && ((reading.kind === 'delivery' && Number(values.received) > Number(values.sent)) ||
      (reading.kind === 'latency' && Number(values.sensors) > Number(values.sent)))) return conflict(message)
  return incomplete(message)
}

// Check the independent source first. A valid source may be used to correct
// a missing or conflicting student value, never to change the intended run.
function sourceProblem(kind: Metric, log: LogEntry): Review | undefined {
  if (!identifier(log?.id)) return incomplete('Enter a short log ID.')
  if (Object.hasOwn(log,'csvLastRow')) {
    const {csvRow,csvLastRow} = log
    if (csvRow === undefined || csvLastRow === undefined ||
        !Number.isSafeInteger(csvRow) || !Number.isSafeInteger(csvLastRow) ||
        csvLastRow < 3 || csvLastRow > maxCsvRow || csvRow < 2 || csvRow > csvLastRow) {
      return incomplete('Import the CSV again and choose a valid run.')
    }
  } else if (Object.hasOwn(log,'csvRow') && log.csvRow !== 2) {
    return incomplete('Import a test log with one run on CSV row 2.')
  }
  if (!identifier(log.run)) return incomplete('Which run did you measure? Enter its run ID.')
  if (!identifier(log.recordedRun)) return incomplete('What run ID appears in the student log?')
  if (log.run.trim() !== log.recordedRun.trim()) return conflict('The run IDs differ. Which log entry belongs to this run?')
  if (!log.reading) return incomplete('Enter the recorded measurements from the student log.')
  if (log.reading.kind !== kind) return conflict('Which log entry records this measurement type?')
  if (kind === 'quality' && log.unit !== 'dB') {
    return log.unit ? conflict('The units differ. Check the log for PSNR in dB and a unitless SSIM.') :
      incomplete('What unit is recorded for PSNR in the student log?')
  }
  if (!log.unit) return incomplete('What unit is recorded in the student log?')
  if (log.unit !== logUnit(kind)) return conflict('The units differ. Check the log for a value in '+logUnit(kind)+'.')
  return readingProblem(log.reading,true)
}

export function logIssue(kind: Metric, log: LogEntry): string {
  return sourceProblem(kind,log)?.issue ?? ''
}

export function reviewEvidence(reading: Reading, log?: LogEntry): Review {
  const problem = readingProblem(reading,false)
  if (log === undefined) return problem ?? {state:'unchecked',issue:'',locator:''}
  if (problem) return problem
  const source = sourceProblem(reading.kind,log)
  if (source) return source
  // Compare the exact strings by role. Do not round, convert units, or
  // silently treat two different reported precisions as identical.
  for (const {key,label} of metrics[reading.kind].fields) {
    if (reading.values[key] !== log.reading.values[key]) {
      return conflict('Check “'+label+'”. Which value belongs to this run?')
    }
  }
  const row = log.csvRow === undefined ? '' : ' · CSV row '+log.csvRow
  return {state:'matched',issue:'',locator:'Student log · '+log.id.trim()+' · Run '+log.run.trim()+row}
}

export function resultNotes(reading: Reading, log?: LogEntry): string {
  const {issue} = reviewEvidence(reading,log)
  return issue ? '[Add details. '+issue+']' : readingNotes(reading)
}
