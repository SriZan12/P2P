import { useEffect, useRef, useState } from 'react'
import { ArrowDown, BookmarkCheck, CircleAlert, Sparkles } from 'lucide-react'
import { applyPlan, intake, missingSections, outlineChanges } from './intake.ts'
import { matchesPlan, planChoices, type PlanChoice } from './plan.ts'
import { revise, start, type Session } from './report.ts'
import { loaderPrompt } from './observations.ts'
import { localModelEnabled } from './Results.tsx'

type Props = { value: Session; update: (next: Session) => void }

// A key on this component ties in-flight work to a single edit. No proposal
// is retained if the user changes a fact, navigates back or starts over.
export function Interview({value,update,version}:Props & {version:number}) {
  const {training}=intake(value)
  return <>
    <Guide key={version} value={value} update={update}/>
    {training && <label>{loaderPrompt}
      <textarea id="loader-note" rows={2} maxLength={700} value={value.loaderNote??''}
        placeholder="Check the sampler, epoch length and training log, or leave this open."
        onChange={e=>update(revise(value,{loaderNote:e.target.value}))}/>
    </label>}
  </>
}

function Guide({value,update}:Props) {
  const {input,training,tests,facts}=intake(value)
  const [preview,setPreview]=useState<PlanChoice>()
  const [pending,setPending]=useState(false)
  const [failed,setFailed]=useState(false)
  const controller=useRef<AbortController|null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  function cancel() {
    controller.current?.abort()
    controller.current=null
    setPreview(undefined)
    setPending(false)
    setFailed(false)
  }
  async function ask() {
    if(!localModelEnabled() || controller.current) return
    const request=new AbortController()
    controller.current=request
    setPending(true)
    setFailed(false)
    const timer=window.setTimeout(()=>{
      if(controller.current===request){ cancel(); setFailed(true) }
    },65000)
    try {
      const response=await fetch('/api/plan',{method:'POST',credentials:'omit',cache:'no-store',
        mode:'same-origin',redirect:'error',signal:request.signal,
        headers:{'Content-Type':'application/json'},body:JSON.stringify(input)})
      if(!response.ok)throw new Error()
      const result:unknown=await response.json()
      if(!matchesPlan(input,result))throw new Error()
      if(!request.signal.aborted)setPreview(result)
    } catch {
      if(!request.signal.aborted)setFailed(true)
    } finally {
      window.clearTimeout(timer)
      if(controller.current===request){controller.current=null;setPending(false)}
    }
  }
  const chosen=value.plan?.input
  const adopted=chosen && input.topic===chosen.topic && input.need===chosen.need ? value.plan?.choice : undefined
  const focus=input.need==='method' || input.need==='next' ? input.need :
    input.need==='loader' ? 'loader' : 'results'
  function jump() {
    const target=focus==='loader'?'#loader-note':'#answer-'+focus
    const field=document.querySelector<HTMLElement>(target+' textarea, '+target+' select, '+target+' input, textarea'+target)
    field?.focus()
    field?.scrollIntoView({block:'center'})
  }
  const labels={method:'Method',results:'Results',next:'Future work'}
  const question=preview?.question ?? adopted?.question ?? planChoices(input)[0].question
  return <>
    <section className="guide" aria-label="Evidence and next question">
      <div className="guideTag"><BookmarkCheck aria-hidden="true"/>
        {preview?'Local AI proposal':adopted?'Your chosen question':'Suggested starting point'}</div>
      {training && <p className="caution">{training}</p>}
      {tests.text && <p>{tests.text}</p>}
      {tests.issue && <p className="caution">{tests.issue}</p>}
      <h3>{question}</h3>
      <div className="factList">{facts.map(({id,status,source})=>
        <span key={id}>{labels[id]} · <b>{status}</b><small>{source}</small></span>)}</div>
      {preview && <div className="proposal">
        <b>Proposed outline</b>
        <ol>{value.outline.map(row=><li key={row.id}>
          {row.id==='method'||row.id==='results'?preview[row.id]:row.heading}
        </li>)}</ol>
        <p>This replaces the titles of existing method and results sections only. You can edit them before approval.</p>
      </div>}
      {failed && <p className="caution" role="alert">The local proposal was unavailable or invalid. Continue with the guide or try again.</p>}
      <div className="guideActions" aria-live="polite">
        {!pending && !preview && <button type="button" className="link" onClick={jump}>Review answer <ArrowDown/></button>}
        {localModelEnabled() && !pending && !preview && <button type="button" className="secondary" onClick={ask}>
          <Sparkles aria-hidden="true"/> {failed?'Retry local plan':'Suggest a local plan'}</button>}
        {pending && <span>Preparing a question and outline…</span>}
        {preview && <button type="button" className="primary" onClick={()=>update(applyPlan(value,preview))}>Use local plan</button>}
        {(pending || preview) && <button type="button" className="link" onClick={cancel}>{pending?'Cancel plan':'Dismiss plan'}</button>}
      </div>
      {!preview && !pending && <small>{localModelEnabled()?
        'Optional local AI uses only your program, topic and type of question. It chooses from reviewed wording.':
        'Offline guide based on your notes. No model is running.'} Skip any answer to leave it open.</small>}
    </section>
  </>
}

export function OutlineCheck({value,update}:Props) {
  const missing=missingSections(value)
  const changes=outlineChanges(value)
  const approved=start().outline
  function restore(row:Session['outline'][number]){
    const position=(id:string)=>approved.findIndex(s=>s.id===id)
    const rows=[...value.outline]
    const at=rows.findIndex(s=>position(s.id)>position(row.id))
    rows.splice(at<0?rows.length:at,0,row)
    update(revise(value,{outline:rows}))
  }
  return <>
    {value.plan && <p className="planNote">Local proposal applied. Check the headings and evidence before approval.</p>}
    {missing.length>0 && <div className="omission" role="alert">
      <b><CircleAlert aria-hidden="true"/> Missing core sections</b>
      <p>These sections are part of the prototype outline. Continuing will omit their content from both files. Check your campus requirements.</p>
      {missing.map(row=><button type="button" className="link" key={row.id}
        disabled={value.outline.length>=10} onClick={()=>restore(row)}>Restore {row.heading}</button>)}
      {value.outline.length>=10 && <p>Remove another section to make room.</p>}
    </div>}
    {changes.length>0 && <div className="planNote">
      <b>Changes since revision {value.revision-1}</b>
      <ul>{changes.map((s,i)=><li key={i}>{s}</li>)}</ul>
      Review this structure before approving the new draft.
    </div>}
  </>
}
