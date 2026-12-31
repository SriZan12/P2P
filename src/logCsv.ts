import { logIssue, MAX_CSV_BYTES, type LogEntry } from './evidence.ts'
import type { Metric } from './measurements.ts'

export { MAX_CSV_BYTES }
export type CsvEntry = Omit<LogEntry,'run'> & { csvRow: number }

// Pair each column with its internal role. Keep the order independent of
// presentation on the form, and never take object keys from an input file.
const formats = {
  signal: {
    columns:{snr:'db'},
    sample:'COLOR-A,C5,dB,27.6',
    before:['COLOR-A,C4,dB,24.8'], after:['COLOR-A,C6,dB,29.3'],
  },
  quality: {
    columns:{psnr:'psnr',ssim:'ssim'},
    sample:'EVAL-A,R4,dB,23.7,0.81',
    before:['EVAL-A,R3,dB,21.4,0.76'], after:['EVAL-A,R5,dB,24.2,0.83'],
  },
  latency: {
    columns:{sensors:'sensors', packets_sent:'sent', median_latency:'ms'},
    sample:'SENSOR-B,L5,ms,9,263,12.40',
    before:['SENSOR-B,L3,ms,6,180,18.05','SENSOR-B,L4,ms,8,221,14.85'], after:[],
  },
  delivery: {
    columns:{packets_sent:'sent', packets_received:'received'},
    sample:'BENCH-A,R7,packets,162,89',
    before:['BENCH-A,R6,packets,130,87'], after:['BENCH-A,R8,packets,186,109'],
  },
  booking: {
    columns:{median_response:'ms'},
    sample:'BOOK-A,B5,ms,184.5',
    before:['BOOK-A,B4,ms,182.2'], after:['BOOK-A,B6,ms,194.6'],
  },
}

function header(kind: Metric) {
  if (!Object.hasOwn(formats,kind)) throw new Error('Select a supported measurement first.')
  return 'log_id,run_id,unit,'+Object.keys(formats[kind].columns).join(',')
}

export function sampleCsv(kind: Metric): string {
  return header(kind)+'\n'+formats[kind].sample
}

export function sampleRunsCsv(kind: Metric): string {
  const {before,sample,after} = formats[kind]
  return [header(kind),...before,sample,...after].join('\n')
}

// Validate the entire file before returning any selectable entries. Row
// numbers refer to physical lines, including the header on the first line.
export function parseLogRows(kind: Metric, bytes: Uint8Array): CsvEntry[] {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_CSV_BYTES) {
    throw new Error('Choose a CSV file of at most 4096 bytes.')
  }
  let text: string
  try {
    // The UTF-8 decoder consumes a single optional leading BOM.
    text = new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n/g,'\n')
  } catch {
    throw new Error('Save the CSV with UTF-8 encoding.')
  }
  const rows = text.split('\n')
  if (rows.at(-1) === '') rows.pop()
  if (rows[0] !== header(kind)) {
    throw new Error('Use the exact header from the CSV sample on row 1.')
  }
  if (rows.length < 2) throw new Error('Include at least one test run below the header.')
  const roles = Object.values(formats[kind].columns)
  const runs = new Set<string>()
  return rows.slice(1).map((line,index)=>{
    const csvRow = index+2
    const prefix = 'Check CSV row '+csvRow+'. '
    if (!line) throw new Error(prefix+'Remove blank lines.')
    if (/[^A-Za-z0-9_,.-]/.test(line)) {
      throw new Error(prefix+'Use unquoted CSV fields without spaces, control characters or special symbols.')
    }
    const [id,recordedRun,unit,...numbers] = line.split(',')
    if (numbers.length !== roles.length) throw new Error(prefix+'Provide one value for each column.')
    const values = Object.fromEntries(roles.map((role,i) => [role,numbers[i]]))
    const entry: CsvEntry = {id,recordedRun,unit,reading:{kind,values},csvRow}
    if (rows.length > 2) entry.csvLastRow = rows.length
    // Validate the source in isolation, without setting the intended run.
    const issue = logIssue(kind,{...entry,run:recordedRun})
    if (issue) throw new Error(prefix+issue)
    if (runs.has(recordedRun)) throw new Error('Duplicate run ID on CSV row '+csvRow+'. Use a unique ID for every run.')
    runs.add(recordedRun)
    return entry
  })
}

export function parseLogCsv(kind: Metric, bytes: Uint8Array): CsvEntry {
  const rows = parseLogRows(kind,bytes)
  if (rows.length !== 1) throw new Error('Include only the header and one test run on row 2.')
  return rows[0]
}
