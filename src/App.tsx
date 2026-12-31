import { Interview, OutlineCheck } from './Interview.tsx'
import { intake, missingSections } from './intake.ts'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, ChevronDown, CircleHelp,
  FileDown, FileText, GraduationCap, Info, LockKeyhole, NotebookTabs, Plus, Trash2, X,
} from 'lucide-react'
import { sample } from './model.ts'
import { DraftReview } from './DraftReview.tsx'
import { localModelEnabled, ResultsFields, ResultsSuggestion } from './Results.tsx'
import { blankLog } from './LogCheck.tsx'
import { resultNotes, reviewEvidence } from './evidence.ts'
import {
  approve, draftReview, editSection, issue, overview, programs, questions, revise, snapshot, start, terms, useSuggestion, type ReviewTarget, type Session,
} from './report.ts'

const steps = [
  ['Project brief', 'Explain your project'],
  ['Follow-up', 'Fill in the details'],
  ['Outline', 'Review your structure'],
  ['Report draft', 'Edit and export'],
]
const packetExample = {
  title:'Packet delivery in a simulated network',
  description:'This project checks whether packets reach their destination in a network simulation.',
  answers:{
    method:'I matched packet sequence numbers in the sender and receiver logs and counted each packet once.',
    results:'',
    next:'I would repeat the simulation with heavier traffic to see how delivery changes.',
  },
  reading:{kind:'delivery' as const, values:{sent:'100', received:'73'}},
}
const logExample = {
  ...packetExample,
  title:'Packet delivery on a campus test network',
  reading:{kind:'delivery' as const,values:{sent:'162',received:'98'}},
  log:{id:'BENCH-A',run:'R7',recordedRun:'R7',unit:'packets',
    reading:{kind:'delivery' as const,values:{sent:'162',received:'89'}}},
}
type Modal = { title: string; message: string; action?: string; confirm?: () => void }

function Dialog({ modal, close }: { modal: Modal; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={close}>
    <button className="icon close" aria-label="Close" onClick={close}><X /></button>
    <h2 id="dialog-title">{modal.title}</h2>
    <p>{modal.message}</p>
    <div className="actions">
      {modal.confirm && <button type="button" className="secondary" onClick={close}>Cancel</button>}
      <button className="primary" onClick={() => { close(); modal.confirm?.() }}>{modal.action || 'Got it'}</button>
    </div>
  </dialog>
}

function Program({ value, update }: { value: Session; update: (p: Session) => void }) {
  return <div className="pair">
    <label>Program
      <span className="select">
        <select value={value.program} onChange={e => update(revise(value,
          {program: e.target.value as Session['program'], semester: e.target.value === 'BCA' ? terms[7] : ''}))}>
          {programs.map(program => <option key={program}>{program}</option>)}
        </select>
        <ChevronDown />
      </span>
    </label>
    <label>Semester
      <span className="select">
        <select required value={value.semester} onChange={e => update(revise(value, {semester:e.target.value}))}>
          <option value="" disabled>Select semester</option>
          {terms.map(term => <option key={term}>{term}</option>)}
        </select>
        <ChevronDown />
      </span>
    </label>
  </div>
}

function Outline({ value, update }: { value: Session; update: (p: Session) => void }) {
  const rows = value.outline
  const check = intake(value)
  function move(index: number, by: number) {
    const next = rows.slice()
    next.splice(index + by, 0, ...next.splice(index, 1))
    update(revise(value, {outline: next}))
  }
  const purposes: Record<string, string> = {
    intro: 'Project brief', method: 'Approach and tools', results: 'Test observations', next: 'Limitations and next steps',
  }
  return <>
    <OutlineCheck value={value} update={update}/>
    <div className="outline">{rows.map(({id, heading}, i) => {
      const reading = id === 'results' ? value.reading : undefined
      const review = reading && reviewEvidence(reading,value.log)
      const gap = (id==='method' && !!check.training && !value.loaderNote?.trim()) || (review ? !!review.issue :
        id === 'intro' ? !overview(value) : !value.answers[id as keyof Session['answers']]?.trim())
      return <div key={id} className="row">
        <span className="rowNumber">{String(i+1).padStart(2,'0')}</span>
        <div className="rowContent">
          <input id={'heading-'+id} required aria-label={'Heading ' + (i+1)} value={heading} maxLength={100}
            onChange={e => update(revise(value, {outline:rows.map(r => r.id === id ? {...r,heading:e.target.value} : r)}))}/>
          <small>{purposes[id] || 'Custom section'}{gap && <span className="gap"> · Needs details</span>}</small>
          {reading && <p className="evidence">{resultNotes(reading,value.log)}</p>}
          {review?.locator && <p className="logRef"><NotebookTabs/>{review.locator}</p>}
        </div>
        <div className="tools">
          <button type="button" className="icon" disabled={i===0} aria-label={'Move ' + heading + ' up'} onClick={()=>move(i,-1)}><ArrowUp/></button>
          <button type="button" className="icon" disabled={i===rows.length-1} aria-label={'Move ' + heading + ' down'} onClick={()=>move(i,1)}><ArrowDown/></button>
          <button type="button" className="icon" disabled={rows.length===1} aria-label={'Remove ' + heading}
            onClick={()=>update(revise(value,{outline:rows.filter(r=>r.id!==id)}))}><Trash2/></button>
        </div>
      </div>
    })}</div>
    {rows.length < 10 && <button className="link" type="button"
      onClick={() => {
        let n = 1
        while (rows.some(row => row.id === 'custom-' + n)) n++
        update(revise(value,{outline:[...rows,{id:'custom-' + n,heading:'New section'}]}))
      }}>
      <Plus/> Add section</button>}
    {!value.approved && value.sections.some(s=>s.edited) && <details>
      <summary>View edits from the previous draft</summary>
      {value.sections.filter(s=>s.edited).map(s=><p key={s.id}><b>{s.heading}</b><br/>{s.body}</p>)}
    </details>}
  </>
}

function Draft({ value, update, editVersion }: { value: Session; update: (p: Session) => void; editVersion:number }) {
  return <div className="draft">
    <div className="paperHeading"><small>{value.program} · {value.semester} · Outline v{value.revision}</small>
      <h3>{value.title}</h3></div>
    {value.sections.map(s => <div className="section" key={s.id}>
      <label>{s.heading}
        <textarea id={'section-'+s.id} value={s.body} rows={Math.max(3,Math.min(11,Math.ceil(s.body.length/70)+2))}
          maxLength={10000} onChange={e => update(editSection(value, s.id, e.target.value))}/>
      </label>
      <small className={s.gap?'gap':''}>{s.gap?'Details needed':s.edited?'Edited by you':
        (s.accepted?'Accepted · ':'Source · ')+s.source}</small>
      {s.id === 'results' && value.reading &&
        <ResultsSuggestion key={editVersion} value={value} update={update}/>}
    </div>)}
  </div>
}

export default function App() {
  const [p, set] = useState(start)
  const [editVersion, setEditVersion] = useState(0)
  const local = localModelEnabled()
  const [step, setStep] = useState(0)
  const [modal, setModal] = useState<Modal>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const task = useRef(0)
  const documentFile = useRef<ReturnType<typeof import('./export.ts').documentVersion> | undefined>(undefined)
  const draft = step === 3
  const review = draft ? draftReview(p) : undefined
  const conflict = review?.conflict
  const dirty = !!(p.title || p.description || p.sections.length)
  function update(next: Session) {
    documentFile.current=undefined
    task.current++
    setEditVersion(version => version+1)
    setBusy(false)
    setNotice('')
    set(next)
  }
  function go(index: number) {
    task.current++
    setBusy(false)
    setNotice('')
    setStep(index)
    requestAnimationFrame(()=>{
      heading.current?.focus({preventScroll:true})
      document.querySelector('.workspace')?.scrollIntoView({block:'start'})
    })
  }
  function jump(target: ReviewTarget) {
    if (target.kind !== 'section') go(target.kind === 'title' ? 0 : 2)
    const id = target.kind === 'title' ? 'project-title' : target.kind+'-'+target.id
    requestAnimationFrame(()=>{
      const field = document.getElementById(id)
      field?.focus({preventScroll:true})
      field?.scrollIntoView({block:'center'})
    })
  }
  function reset() {
    setModal({title:'Start a new report?',message:'This clears the current brief, outline and draft from this tab. Download any work you want to keep first.',
      action:'Start new report', confirm:()=>{update(start());go(0)}})
  }
  function tryCsv() {
    const example: Pick<Session,'title'|'description'|'answers'|'reading'|'log'> = p.program === 'BCA' ? {
      title:'Image colorization quality',
      description:'This project adds color to grayscale photographs and evaluates the reconstructed images.',
      answers:{
        method:'I compared the colorized image with its reference and measured the output signal-to-noise ratio.',
        results:'',
        next:'Repeat the comparison on more images under different lighting conditions.',
      },
      reading:{kind:'signal',values:{db:'26.7'}},
      log:{...blankLog('signal'),run:'C5'},
    } : {
      title:'Latency in a simulated sensor network',
      description:'This project studies communication delays in a simulated sensor network.',
      answers:{
        method:'I paired send and receive timestamps to measure the delay of packets that arrived.',
        results:'',
        next:'Repeat the simulation with a different network topology.',
      },
      reading:{kind:'latency',values:{sensors:'9',sent:'263',ms:'12.04'}},
      log:{...blankLog('latency'),run:'L5'},
    }
    update({...start(),...example,example:true,program:p.program,semester:p.semester})
  }
  function example(withLog = false) {
    const load = () => {
      update({...start(),...(withLog ? logExample : local ? packetExample : sample),example:true,program:p.program,semester:p.semester})
      if (!local && !withLog) setNotice('Illustrative example loaded. You can change any detail.')
    }
    const name = withLog ? 'test log' : local ? 'packet delivery' : 'image colorization'
    if (dirty) setModal({title:'Load the example?', message:'The '+name+' example will replace your current report, including edits.', action:'Load example',confirm:load})
    else load()
  }
  function changeBrief(patch: {title?:string;description?:string}) {
    const apply = () => update(revise(p,patch))
    if (p.reading || p.loaderNote || p.plan || Object.values(p.answers).some(Boolean)) {
      setModal({title:'Update the brief?', message:'Changing the title or description clears the follow-up answers so details from an older project cannot carry over.', action:'Clear answers and edit', confirm:apply})
    } else apply()
  }
  function advance(e: FormEvent) {
    e.preventDefault()
    const problem = issue(p, step === 2)
    if ((step === 2 || step === 0) && problem) { setNotice(problem); return }
    if (step < 2) {go(step+1);return}
    const apply = () => {update(approve(p));go(3)}
    if (!p.approved && p.sections.some(s=>s.edited)) {
      setModal({title:'Replace the previous draft?',message:'Approving a new revision replaces your earlier section edits. You can cancel and copy them from the previous draft first.',
        action:'Approve and replace', confirm:apply})
    } else apply()
  }
  function requestDownload(format: 'docx' | 'pdf') {
    if (review?.uncertain.size) {
      setModal({title:'Check repeated numbers',
        message:'Earlier measurements also appear in '+[...review.uncertain].join(', ')+'. Cancel to correct these sections. Continue only if the numbers describe different facts.',
        action:'Keep unrelated numbers',confirm:()=>download(format)})
    } else download(format)
  }
  async function download(format: 'docx' | 'pdf') {
    const id = ++task.current
    setBusy(true)
    setNotice('')
    try {
      const content = snapshot(p)
      const {documentVersion} = await import('./export.ts')
      if (id !== task.current) return
      documentFile.current ??= documentVersion(content)
      const blob = await documentFile.current(format)
      if (id !== task.current) return
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = (p.title.trim().replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,70) || 'Project report') + '.' + format
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      setNotice(format.toUpperCase()+' prepared. Check your downloads.')
    } catch (error) {
      if (task.current===id) {
        documentFile.current=undefined
        setNotice(error instanceof Error ? error.message : 'Could not prepare the download. Try again.')
      }
    } finally { if (task.current===id) setBusy(false) }
  }

  return <>
    <header><div className="wrap bar">
      <div className="brand"><img src="./mark.svg" width="34" height="34" alt=""/>Prompt2Page</div>
      <div className="barActions">
        <span className="status">{local ? 'Local AI test' : 'Offline mode'}</span>
        <button className="help" aria-label="How it works" onClick={()=>setModal({
          title:'How it works',message:local ?
            'Use synthetic examples only. Approve the outline to draft from your notes. For complete measurements you can ask the local Qwen3 model for a Results suggestion. Local planning sends only program and topic categories and the type of question. Results generation sends the approval flag, selected metric and numbers. Review the suggestion before adding it.\n\nCheck all bracketed gaps and your campus guidelines. Refreshing clears the draft, so download it first.' :
            'Describe your final-year project, answer any follow-ups and approve the outline. Prompt2Page organizes your statements using local rules. No AI model or university rules are applied.\n\nCheck every section before downloading. Missing details appear in brackets. Your text stays in this tab and is cleared on refresh. Downloaded files stay on your device.',
        })}><CircleHelp/> <span>How it works</span></button>
        {dirty && <button className="new" onClick={reset}><Plus/> New report</button>}
      </div>
    </div></header>
    <main className="wrap">
      <section className="hero">
        <div className="landscape" aria-hidden="true"/>
        <div className="university"><GraduationCap/> Tribhuvan University</div>
        <h1>Final-year project report</h1>
      </section>
      <div className="workspace">
        <aside>
          <nav aria-label="Report steps">
            {steps.map(([name, detail],i)=>
              <button key={name} className={'step '+(step===i?'current':step>i?'done':'')} disabled={i>=step}
                aria-label={name} aria-current={i===step?'step':undefined} onClick={()=>go(i)}>
                <span className="num">{i<step?<Check/>:i+1}</span>
                <span className="stepText"><b>{name}</b><small>{detail}</small></span>
              </button>)}
          </nav>
          <div className="privacy"><LockKeyhole/><div>
            {local ? <><b>Synthetic data only</b><p>The local model receives planning categories or approved measurements. Your files stay in this tab. Download your draft before refreshing.</p></> :
              <><b>Private by default</b><p>Your work stays in this tab. Download it before closing or refreshing.</p></>}
          </div></div>
        </aside>
        <form className="card" onSubmit={advance}>
          <div className="cardHead">
            <h2 tabIndex={-1} ref={heading}>{steps[step][0]}</h2>
            {step===0 && <button type="button" className="sample" onClick={()=>example()}><BookOpen/> Use example</button>}
            {step===2 && <span className="revision">Revision {p.revision}</span>}
          </div>
          <p className="intro">{[
            local ? 'Use synthetic data only for this local model test. Start with a sample project.' :
              'Start with what you know. We’ll ask for the missing details next.',
            'Confirm or replace suggested text from your brief. Skipped suggestions stay out of the draft.',
            'Edit and reorder these suggested sections. Check your campus guidelines before approval.',
            'Review your facts and campus guidelines. You can edit each section before downloading.',
          ][step]}</p>
          {p.example && <div className="exampleNote"><BookOpen/> Illustrative example.
            {!local && ' Start a new report for your own project.'}
            {step===0 && p.log && ' Continue to Follow-up to compare your result with the log.'}
            {step===1 && p.log && !p.log.id && ' Choose Import CSV, then Preview multiple runs to find your run.'}
            {local && step===0 && p.reading && !p.log && ' Check the values in Follow-up, approve the outline, then choose Generate suggestion in the draft.'}
          </div>}
          {!step && <>
            <Program value={p} update={update}/>
            <label>Project title
              <input id="project-title" required maxLength={180} placeholder="e.g. Image Colorization" value={p.title}
                onChange={e=>changeBrief({title:e.target.value})}/>
            </label>
            <label>Project description
              <span className="description">
                <textarea required rows={5} maxLength={4000} value={p.description}
                  placeholder="What problem did you solve? Describe your approach, the tools you used and what you found."
                  onChange={e=>changeBrief({description:e.target.value})}/>
                <span className="count" aria-hidden="true">{p.description.length.toLocaleString('en-US')} / 4,000</span>
              </span>
            </label>
            {!dirty && <div className="logDemo">
              <NotebookTabs aria-hidden="true"/>
              <div><b>Check a result against a test log</b>
                <p>Choose a run from a CSV or enter the log by hand.</p>
                <div className="demoLinks">
                  <button type="button" className="link" onClick={tryCsv}>Try CSV example <ArrowRight/></button>
                  <button type="button" className="link" onClick={()=>example(true)}>Try log example</button>
                </div>
              </div>
            </div>}
          </>}
          {step===1 && <Interview version={editVersion} value={p} update={update}/>}
          {step===1 && questions(p).map(({id,prompt,hint,suggestion})=>
            <div id={'answer-'+id} key={id} className="question">
              {id==='results' && <ResultsFields value={p} update={update}/>}
              {(id!=='results' || !p.reading) && <>
              <label>{id==='method' && intake(p).training ? 'How did you carry out the project?' : prompt}
                <textarea rows={3} maxLength={4000} placeholder={hint} value={p.answers[id]}
                  onChange={e=>update(revise(p,{answers:{...p.answers,[id]:e.target.value}}))}/>
              </label>
              {suggestion && <details className="match">
                <summary>Suggested text from your brief</summary>
                <p>{suggestion}</p>
              </details>}
              {suggestion && !p.answers[id] && <button type="button" className="link" onClick={()=>
                update(useSuggestion(p, id))}><FileText/> Use text from brief</button>}
              </>}
            </div>)}
          {step===2 && <Outline value={p} update={update}/>}
          {review && <>
            {missingSections(p).length>0 && <p className="omission">Omitted from this draft · {missingSections(p).map(s=>s.heading).join(', ')}. Return to Outline to restore sections.</p>}
            <DraftReview review={review} jump={jump}/>
            <Draft value={p} update={update} editVersion={editVersion}/>
          </>}
          {notice && !conflict && <div role="status" className="notice"><Info/>{notice}</div>}
          <div className="bottom">
            {step===0 ? <span className="counter">Step 1 of 4</span> :
              <button type="button" className="back" onClick={()=>go(step-1)}><ArrowLeft/> Back</button>}
            {draft ? <div className="actions">
              <button type="button" className="secondary" disabled={busy || !!conflict} onClick={()=>requestDownload('pdf')}><FileDown/> PDF</button>
              <button type="button" className="primary" disabled={busy || !!conflict} onClick={()=>requestDownload('docx')}><FileText/> Word (.docx)</button>
            </div> : <button className="primary" type="submit">{['Continue','Review outline',p.approved?'Return to draft':'Approve & draft'][step]} <ArrowRight/></button>}
          </div>
        </form>
      </div>
    </main>
    {modal && <Dialog modal={modal} close={()=>setModal(undefined)}/>}
  </>
}
