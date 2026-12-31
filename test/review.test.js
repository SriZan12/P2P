import test from 'node:test'
import assert from 'node:assert/strict'
import * as report from '../src/report.ts'

const {start, revise, approve, editSection, acceptCheckedNotes, acceptResults, snapshot, draftReview} = report
const packets = {kind:'delivery',values:{sent:'162',received:'89'}}
const log = {id:'BENCH-A',recordedRun:'R7',run:'R7',unit:'packets',reading:packets}
const wording = 'Of the 162 packets sent, 89 were received.'
const reference = 'Student log · BENCH-A · Run R7'

function project(program = 'BCA') {
  const base = revise(start(),{program,title:'Test network',description:'A synthetic network simulation.'})
  return revise(base,{reading:packets,log,answers:{method:'I matched packets.',next:'Repeat the trial.',results:''}})
}

function blocked(p, kind, id) {
  const review = draftReview(p)
  assert.ok(review.conflict)
  assert.equal(review.target.kind,kind)
  assert.equal(review.target.id,id)
  assert.throws(()=>snapshot(p),{message:review.conflict})
}

for (const program of ['BCA','BSc CSIT']) {
  test(program+' remembers manual source replacements before first approval, including a clear and a revert',()=>{
    const original = project(program)
    for (const [patch,claim] of [
      [{id:'BENCH-B'},'I used log BENCH-A.'],
      [{recordedRun:'R70',run:'R70'},'I used run R7.'],
      [{recordedRun:''},'I used run R7.'],
      [{id:''},'I used log BENCH-A.'],
    ]) {
      const changed = revise(original,{log:{...log,...patch}},'replace')
      const p = editSection(approve(changed),'method',claim)
      assert.throws(()=>snapshot(p),/Methodology.*earlier/)
      blocked(p,'section','method')
      assert.doesNotThrow(()=>snapshot(editSection(approve(revise(p,{log})),'method',claim)))
    }
    const mismatched = revise(original,{log:{...log,run:'Intent'}})
    const changed = approve(revise(mismatched,{log:{...log,recordedRun:'New',run:'New'}}))
    blocked(editSection(changed,'method','I used run R7.'),'section','method')
    assert.doesNotThrow(()=>snapshot(editSection(changed,'method','Run Intent, run R70 and log BENCH-AX.')))
    const fresh = approve(revise(changed,{description:'A separate experiment.'}))
    assert.doesNotThrow(()=>snapshot(editSection(fresh,'method','Run R7 from BENCH-A.')))
  })
}

test('manual log and recorded run edits retire completed values, never typing prefixes',()=>{
  for (const key of ['id','recordedRun']) {
    const label = key==='id'?'log':'run'
    let p = project()
    for (const value of ['A','AB','ABC']) {
      p = revise(p,{log:{...p.log,[key]:value}},value==='A'?'replace':'typing')
    }
    const changed = approve(revise(p,{log:{...p.log,[key]:'ABCD'}},'replace'))
    blocked(editSection(changed,'method','I used '+label+' ABC.'),'section','method')
    assert.doesNotThrow(()=>snapshot(editSection(changed,'method','I used '+label+' A and '+label+' AB.')))
  }
})

test('draft review follows the current outline and keeps bracketed gaps downloadable',()=>{
  const p = project()
  const outline = [{id:'custom-1',heading:'Appendix'},...p.outline.filter(h=>h.id!=='results')]
  const draft = approve(revise(p,{outline}))
  assert.equal(draftReview(draft).attribution,'omitted')
  assert.deepEqual(draftReview(draft).gaps,[outline[0]])
  assert.match(snapshot(draft).sections[0].body,/Add details/)
  const fixed = editSection(draft,'custom-1','Details from my project.')
  assert.deepEqual(draftReview(fixed).gaps,[])
  blocked(editSection(fixed,'custom-1','  '),'section','custom-1')
  blocked(editSection(fixed,'next',reference),'section','next')
  blocked(approve(revise(p,{title:reference})),'title')
  blocked(approve(revise(p,{outline:[{id:'method',heading:reference}]})),'heading','method')
})

test('only the accepted, validated Results reference is displayed, even for renamed and reordered sections',()=>{
  const p = project()
  const outline = p.outline.map(h=>h.id==='results'?{...h,heading:'Observations'}:h).reverse()
  const draft = approve(revise(p,{outline}))
  const unlinked = approve(revise(draft,{log:undefined}))
  for (const [state,attribution,locator] of [
    [approve(revise(p,{log:{...log,id:''}})),'missing',''],
    [approve(revise(p,{log:{...log,recordedRun:'B'}})),'invalid',''],
    [unlinked,'unlinked',''],
    [draft,'proposed',''],
    [acceptCheckedNotes(draft),'checked',reference],
    [acceptResults(draft,wording),'local',reference],
    [acceptResults(unlinked,wording),'local',''],
    [editSection(acceptCheckedNotes(draft),'results','My description.'),'detached',''],
  ]) {
    const review = draftReview(state)
    assert.equal(review.attribution,attribution)
    assert.equal(review.locator,locator)
    assert.equal(JSON.stringify(snapshot(state)).split(reference).length,locator?2:1)
  }
  const accepted = acceptCheckedNotes(draft)
  for (const patch of [{locator:'Invented reference'},{body:'Different claim.'},{accepted:false}]) {
    const forged = {...accepted,sections:accepted.sections.map(s=>s.id==='results'?{...s,...patch}:s)}
    assert.equal(draftReview(forged).locator,'')
    assert.equal(draftReview(forged).attribution,'invalid')
    blocked(forged,'section','results')
  }
})

test('the draft flags ambiguous numbers separately from hard conflicts and clears either after edits',()=>{
  const p = project()
  const reading = {...packets,values:{...packets.values,received:'90'}}
  const draft = approve(revise(p,{reading,log:undefined}))
  const ambiguous = editSection(draft,'next','Use 89 different examples.')
  assert.equal(draftReview(ambiguous).uncertain.size,1)
  assert.doesNotThrow(()=>snapshot(ambiguous))
  blocked(editSection(draft,'next','89 packets arrived.'),'section','next')
  assert.equal(draftReview(draft).uncertain.size,0)
  assert.equal(draftReview(draft).conflict,'')
})
