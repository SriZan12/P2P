import { useEffect, useRef, useState } from 'react'
import { ChevronDown, NotebookTabs } from 'lucide-react'
import { blankLog, blankReading, LogCheck, ReadingInput } from './LogCheck.tsx'
import { reviewEvidence } from './evidence.ts'
import { matchesReading, metrics, readingIssue, readingNotes, type Metric } from './measurements.ts'
import { acceptCheckedNotes, acceptResults, revise, suggestionReading, type Session } from './report.ts'

export function localModelEnabled() {
  return location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
    document.querySelector('meta[name="p2p-local-model"]')?.getAttribute('content') === 'enabled'
}

type Props = { value: Session; update: (next: Session) => void }

export function ResultsFields({value, update}: Props) {
  const {reading,log} = value
  function select(kind: Metric | 'manual') {
    update(revise(value,kind === 'manual' ? {reading:undefined,log:undefined} :
      {reading:blankReading(kind),log:log?blankLog(kind):undefined}))
  }
  const compare = <button className="link logToggle" type="button" onClick={()=>{
    const entry = reading ?? blankReading('delivery')
    update(revise(value,{reading:entry,log:blankLog(entry.kind)}))
  }}><NotebookTabs/> Compare a test log</button>
  if (!localModelEnabled() && !reading) return compare
  return <div className="measurements">
    <label>Results format
      <span className="select">
        <select value={reading?.kind || 'manual'} onChange={e => select(e.target.value as Metric | 'manual')}>
          <option value="manual">Write in your own words</option>
          {Object.entries(metrics).map(([key, metric]) => <option key={key} value={key}>{metric.label}</option>)}
        </select>
        <ChevronDown/>
      </span>
    </label>
    {reading?.kind==='quality' && <p>Use both scores from the same evaluation run. Enter the peak signal-to-noise ratio (PSNR) in dB and the structural similarity index (SSIM) from -1 to 1.</p>}
    {!reading ? <><p>Choose a measurement for an optional local AI suggestion after approval.</p>{compare}</> :
      log ? <LogCheck key={reading.kind} reading={reading} log={log} example={value.example}
        changeLog={(next,mode)=>update(revise(value,{log:next},mode))}
        changeReading={(next,mode)=>update(revise(value,{reading:next},mode))}/> : <>
      <p>Enter numbers only. These measurements replace any written answer in the draft.</p>
      <div className={metrics[reading.kind].fields.length > 1 ? 'pair' : ''}>
        {metrics[reading.kind].fields.map(({key, label}) => <label key={key}>{label}
          <ReadingInput reading={reading} field={key}
            changeReading={(next,mode)=>update(revise(value,{reading:next},mode))}/>
        </label>)}
      </div>
      <p aria-live="polite">{readingIssue(reading) ?
        <span className="gap">{readingIssue(reading)} Skip for now to leave a gap in the draft.</span> :
        'Check your measurements before approving the outline.'}</p>
      {compare}
    </>}
  </div>
}

type ResponseState =
  | { phase: 'idle' | 'busy' }
  | { phase: 'error'; message: string }
  | { phase: 'preview'; text: string; constrained: boolean }

// This component is remounted on every report edit. A pending or unaccepted
// suggestion belongs to one draft view and never enters the exported snapshot.
export function ResultsSuggestion({value, update}: Props) {
  const [state, set] = useState<ResponseState>({phase:'idle'})
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function generate() {
    if (!localModelEnabled() || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    set({phase:'busy'})
    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return
      controller.abort()
      pending.current = null
      set({phase:'error', message:'The local model timed out.'})
    }, 40000)
    try {
      const reading = suggestionReading(value)
      const response = await fetch('/api/results', {
        method:'POST', mode:'same-origin', credentials:'omit', redirect:'error', cache:'no-store',
        headers:{'Content-Type':'application/json'}, signal:controller.signal,
        body:JSON.stringify({approved:true, reading}),
      })
      if (response.status !== 200) throw new Error()
      const data = await response.json()
      if (controller.signal.aborted) return
      if (typeof data?.text !== 'string' || !matchesReading(reading, data.text)) {
        set({phase:'error', message:'The suggestion did not match your measurements.'})
      } else {
        set({phase:'preview', text:data.text, constrained:data.mode !== 'direct'})
      }
    } catch {
      if (!controller.signal.aborted) set({phase:'error', message:'The local model could not prepare a suggestion.'})
    } finally {
      window.clearTimeout(timer)
      if (pending.current === controller) pending.current = null
    }
  }
  function dismiss() {
    pending.current?.abort()
    pending.current = null
    set({phase:'idle'})
  }
  const section = value.sections.find(s => s.id === 'results')
  if (!section || !value.reading) return null
  const review = reviewEvidence(value.reading,value.log)
  if (review.issue) return null
  if (section.edited && value.log) return <p className="detached">Manual Results edits do not carry a log reference.</p>
  const canUse = !section.edited && !section.accepted
  const local = localModelEnabled()
  if (!local && !value.log) return null
  return <div className="resultsPanel">
    <b id="approved-measurements">Approved measurements</b>
    <ul className="readingList" aria-labelledby="approved-measurements">
      {readingNotes(value.reading).split('\n').map(note => <li key={note}>{note}</li>)}
    </ul>
    {canUse && <>
      {review.locator && <div className="logPreview">
        <b>Proposed reference</b><p>{review.locator}</p>
        <p>{local?'Use the checked notes or accept a suggestion to include this reference in both files.':
          'Use the checked notes to include this reference in both files.'}</p>
      </div>}
      <div aria-live="polite">
        {local && state.phase === 'idle' && <p>Only these measurements go to the local Qwen3 model. You choose whether to use its wording.</p>}
        {state.phase === 'busy' && <p>Generating a suggestion locally…</p>}
        {state.phase === 'error' && <p className="gap">{state.message} Your draft is unchanged. Try again or edit it yourself.</p>}
        {state.phase === 'preview' && <>
          <b>Local Qwen3 suggestion</b>
          <p>{state.constrained ? 'Constrained wording' : 'Direct wording'} · Check against your measurements before use.</p>
          <p className="resultPreview">{state.text}</p>
        </>}
      </div>
      <div className="actions">
        {state.phase === 'preview' && <button type="button" className="primary"
          onClick={() => update(acceptResults(value, state.text))}>Use suggestion</button>}
        {review.locator && (state.phase === 'idle' || state.phase === 'error') && <button type="button"
          className="primary" onClick={()=>update(acceptCheckedNotes(value))}>Use checked notes</button>}
        {local && (state.phase === 'idle' || state.phase === 'error') && <button type="button" className="secondary" onClick={generate}>
          {state.phase === 'idle' ? 'Generate suggestion' : 'Try again'}
        </button>}
        {state.phase !== 'idle' && <button type="button" className="link" onClick={dismiss}>
          {state.phase === 'busy' ? 'Cancel' : 'Dismiss'}
        </button>}
      </div>
    </>}
  </div>
}
