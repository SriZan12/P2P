import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Download, FileSpreadsheet, FolderOpen, X } from 'lucide-react'
import { MAX_CSV_BYTES, parseLogRows, sampleCsv, sampleRunsCsv, type CsvEntry } from './logCsv.ts'
import { metrics, type Metric } from './measurements.ts'

type Props = {
  kind: Metric
  intendedRun: string
  example?: boolean
  close: () => void
  apply: (row: CsvEntry) => void
}

// A pending file is never part of a report. Only the validated row can
// leave this dialog, and only through the explicit confirmation button.
export function CsvImport({kind,intendedRun,example,close,apply}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const selector = useRef<HTMLSelectElement>(null)
  const [rows,setRows] = useState<CsvEntry[]>([])
  const [selected,setSelected] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const sample = sampleCsv(kind)
  const filename = 'P2P-'+kind+'-sample.csv'
  const run = intendedRun.trim()
  const row = rows.length === 1 ? rows[0] : rows.find(r=>String(r.csvRow)===selected)

  useLayoutEffect(()=>{
    const element = dialog.current!
    element.showModal()
    return ()=>{
      request.current++
      element.close()
    }
  },[])

  useLayoutEffect(()=>{
    if (rows.length > 1) selector.current?.focus()
  },[rows])

  function clearPreview() {
    request.current++
    setRows([])
    setSelected('')
    setError('')
    setBusy(false)
  }

  async function read(file: File) {
    clearPreview()
    const ticket = request.current
    if (!/\.csv$/i.test(file.name)) return setError('Choose a file with a .csv extension.')
    if (file.size > MAX_CSV_BYTES) return setError('Choose a CSV file of 4 KB or less.')
    setBusy(true)
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await file.arrayBuffer())
    } catch {
      if (ticket === request.current) {
        setBusy(false)
        setError('Could not read this file. Choose a local CSV and try again.')
      }
      return
    }
    if (ticket !== request.current) return
    setBusy(false)
    try {
      setRows(parseLogRows(kind,bytes))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the CSV format and try again.')
    }
  }

  function download() {
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([sample],{type:'text/csv;charset=utf-8'}))
    link.href = url
    link.download = filename
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }

  return createPortal(<dialog ref={dialog} className="csvDialog" aria-labelledby="csvTitle" onCancel={close}>
    <button type="button" aria-label="Close CSV import" className="close icon" onClick={close}><X/></button>
    <h2 id="csvTitle">Import a test run</h2>
    <p>Choose a UTF-8 CSV up to 4 KB with one run per row and unique run IDs. Use synthetic data only. The file stays in this tab.</p>
    <div className="csvFormat">
      <b>{metrics[kind].label}</b>
      <button className="link" onClick={download} type="button"><Download/> Download sample CSV</button>
      <code>{sample.split('\n')[0]}</code>
    </div>
    <input type="file" hidden ref={picker} accept=".csv" aria-label="CSV test log"
      onChange={e=>{
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) void read(file)
      }}/>
    <div className="csvTools">
      <button className="secondary" type="button" onClick={()=>{clearPreview();picker.current?.click()}}>
        <FolderOpen/> Choose CSV
      </button>
      {example && <button className="link" type="button"
        onClick={()=>void read(new File([sample],filename,{type:'text/csv'}))}>Preview sample</button>}
      {example && <button className="link" type="button"
        onClick={()=>void read(new File([sampleRunsCsv(kind)],filename,{type:'text/csv'}))}>Preview multiple runs</button>}
    </div>
    {error && <p role="alert" className="csvError">{error} Your current log is unchanged.</p>}
    {rows.length > 1 && <div className="csvChoice">
      <label htmlFor="csvRun">Choose a run</label>
      <span id="csvRunHint">{rows.length} runs{run && ' · Your run '+run}</span>
      <span className="select">
        <select id="csvRun" ref={selector} value={selected} aria-describedby="csvRunHint"
          onChange={e=>setSelected(e.target.value)}>
          <option value="">Select a run to preview</option>
          {rows.map(r=><option key={r.csvRow} value={r.csvRow}>
            {r.recordedRun+' · Row '+r.csvRow+' · '+r.id}
          </option>)}
        </select>
        <ChevronDown aria-hidden="true"/>
      </span>
    </div>}
    <div aria-live="polite">
      {busy && <p>Reading locally…</p>}
      {row && <div className="csvPreview">
        <b><FileSpreadsheet/> CSV row {row.csvRow}</b>
        <dl>
          <dt>Log ID</dt><dd>{row.id}</dd>
          <dt>Run ID</dt><dd>{row.recordedRun}</dd>
          <dt>Unit</dt><dd>{row.unit}</dd>
          {metrics[kind].fields.map(({key,label})=><div key={key}>
            <dt>{label}</dt><dd>{row.reading.values[key]}</dd>
          </div>)}
        </dl>
        {!run ? <p>Enter your own run ID after import to compare.</p> :
          run === row.recordedRun ? <p>Run IDs match.</p> :
          <p className="csvError">Run IDs differ. Results will have a question until you resolve this.</p>}
      </div>}
    </div>
    <p>Only the chosen row replaces the log. Your run ID and measurements stay unchanged. Linked downloads include both IDs and the row number.</p>
    <div className="actions">
      <button type="button" className="secondary" onClick={close}>Cancel</button>
      <button type="button" className="primary" disabled={!row || busy}
        onClick={()=>{if (row && !busy) apply(row)}}>Use CSV entry</button>
    </div>
  </dialog>,document.body)
}
