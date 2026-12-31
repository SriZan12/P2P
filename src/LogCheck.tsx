import { useRef, useState, type ComponentProps } from 'react'
import { ArrowLeft, Check, ChevronDown, ClipboardCheck, FileSpreadsheet, TriangleAlert } from 'lucide-react'
import { CsvImport } from './CsvImport.tsx'
import { logIssue, logUnit, reviewEvidence, type LogEntry } from './evidence.ts'
import { metrics, type Reading, type Metric } from './measurements.ts'
import type { EditMode } from './report.ts'

export function blankReading(kind: Metric): Reading {
  return {kind, values:Object.fromEntries(metrics[kind].fields.map(({key}) => [key,'']))}
}

export function blankLog(kind: Metric): LogEntry {
  return {id:'', run:'', recordedRun:'', unit:'', reading:blankReading(kind)}
}

type ChangeReading = (reading: Reading, mode?: EditMode) => void

// Some mobile numeric keyboards have no minus key for signed readings.
function inputMode(key: string) {
  if (key === 'db' || key === 'psnr' || key === 'ssim') return 'text'
  return key === 'ms' ? 'decimal' : 'numeric'
}

// An edit retires the original value once. A new focus or a whole-field
// replacement starts a new edit, even when the field never loses focus.
function TrackedInput({change,...props}: ComponentProps<'input'> & {change:(value:string,mode:EditMode)=>void}) {
  const editing = useRef(false)
  return <input autoComplete="off" {...props}
    onBlur={()=>{editing.current=false}}
    onSelect={e=>{
      const input=e.currentTarget
      if (input.selectionStart===0 && input.selectionEnd===input.value.length) editing.current=false
    }}
    onChange={e=>{
      const value=e.currentTarget.value
      const replaced=!editing.current || (e.nativeEvent as InputEvent).data===value
      editing.current=true
      change(value,replaced?'replace':'typing')
    }}/>
}

export function ReadingInput({reading,field,label,changeReading}:{
  reading: Reading
  field: string
  label?: string
  changeReading: ChangeReading
}) {
  return <TrackedInput aria-label={label} placeholder={label ? 'Enter value' : undefined}
    inputMode={inputMode(field)} value={reading.values[field]}
    change={(value,mode)=>changeReading({...reading,values:{...reading.values,[field]:value}},mode)}/>
}

// Source IDs appear in linked downloads. Only the student reading can go to inference.
type Props = {
  reading: Reading
  log: LogEntry
  example?: boolean
  changeLog: (log: LogEntry | undefined, mode?: EditMode) => void
  changeReading: ChangeReading
}

export function LogCheck({reading,log,example,changeLog,changeReading}:Props) {
  const [importing,setImporting] = useState(false)
  const imported = log.csvRow !== undefined
  const {state,issue} = reviewEvidence(reading,log)
  const matched = state === 'matched'
  const unit = logUnit(reading.kind)
  const canCopy = !logIssue(reading.kind,log)
  return <div className="logCheck">
    <div className="logHead">
      <b><ClipboardCheck aria-hidden="true"/> Compare a test log</b>
      <button type="button" className="link" onClick={()=>changeLog(undefined)}>Remove log</button>
    </div>
    <div className="csvBar">
      <div>
        <b>{imported ? 'CSV row '+log.csvRow+' · Read only' : 'One test run'}</b>
        {imported ? <button type="button" className="link" onClick={()=>{
          changeLog({...blankLog(reading.kind),run:log.run})
        }}>Clear row and enter manually</button> : <p>Import a CSV or type the log below.</p>}
      </div>
      <button type="button" className="secondary" onClick={()=>setImporting(true)}>
        <FileSpreadsheet/> {imported ? 'Replace CSV' : 'Import CSV'}
      </button>
    </div>
    {importing && <CsvImport key={JSON.stringify([reading,log])} kind={reading.kind} intendedRun={log.run}
      example={example} close={()=>setImporting(false)}
      apply={row=>{setImporting(false);changeLog({...row,run:log.run})}}/>}
    <p>{!imported && 'Use up to 32 English letters or digits per ID. Hyphens and underscores are allowed after the first character. '}Linked downloads show both IDs, so leave out personal details.</p>
    <div className="logColumns">
      <label>Log ID
        <TrackedInput readOnly={imported} placeholder="BENCH-A" value={log.id}
          change={(id,mode)=>changeLog({...log,id},mode)}/>
      </label>
      <label>{reading.kind==='quality'?'Logged PSNR unit':reading.kind==='latency'?'Logged latency unit':'Logged unit'}
        <span className="select"><select disabled={imported} value={log.unit} onChange={e=>changeLog({...log,unit:e.target.value})}>
          <option value="">Select unit</option>
          {['packets','ms','s','dB'].map(u=><option key={u} value={u}>{u}</option>)}
        </select><ChevronDown/></span>
      </label>
    </div>
    <div className="logCompare">
      <div className="logColumns logLabels"><span>Your result</span><span>Test log</span></div>
      <div className="logLine">
        <b>Run ID</b>
        <div className="logColumns">
          <input aria-label="Your run ID" placeholder="R7" autoComplete="off" value={log.run} onChange={e=>changeLog({...log,run:e.target.value})}/>
          <TrackedInput readOnly={imported} aria-label="Logged run ID" placeholder="R7" value={log.recordedRun}
            change={(recordedRun,mode)=>changeLog({...log,recordedRun},mode)}/>
        </div>
      </div>
      {metrics[reading.kind].fields.map(({key,label})=>{
        const differs = reading.values[key] && log.reading.values[key] && reading.values[key] !== log.reading.values[key]
        return <div key={key} className={'logLine'+(differs?' differs':'')}>
          <b>{label}</b>
          <div className="logColumns">
            <ReadingInput reading={reading} field={key} label={label} changeReading={changeReading}/>
            <input aria-label={'Logged '+(reading.kind==='quality'?label:label.charAt(0).toLowerCase()+label.slice(1))}
              inputMode={inputMode(key)} autoComplete="off"
              readOnly={imported} placeholder="Enter value" value={log.reading.values[key]}
              onChange={e=>{
                if (imported) return
                const values={...log.reading.values,[key]:e.target.value}
                changeLog({...log,reading:{...log.reading,values}})
              }}/>
          </div>
        </div>
      })}
    </div>
    <div className={'logStatus '+state} aria-live="polite">
      {matched?<Check aria-hidden="true"/>:<TriangleAlert aria-hidden="true"/>}
      <div>
        <b>{matched?'Entries match':state==='conflict'?'Check the difference':'Complete the comparison'}</b>
        <p>{matched?'Review the outline, then choose whether to include the log reference in your draft.':issue}</p>
        {!matched && <p>Continue without resolving this to leave a question in Results.</p>}
      </div>
    </div>
    {!matched && canCopy && <button type="button" className="secondary copyLog"
      onClick={()=>changeReading({...log.reading,values:{...log.reading.values}})}><ArrowLeft/> Use logged values</button>}
    <p className="logHint">{reading.kind === 'latency'
      ? 'Use whole numbers for sensors and packets. Enter only the median latency in ms.'
      : reading.kind === 'quality' ? 'The logged unit applies only to PSNR. Enter SSIM without a unit.'
      : unit === 'packets' ? 'Enter whole packet counts.' : 'Enter the measurement in '+unit+'.'}
      {' '}P2P compares entries. It cannot verify that a run took place.</p>
  </div>
}
