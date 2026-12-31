import test from 'node:test'
import assert from 'node:assert/strict'
import { start, revise, approve, snapshot, editSection, issue, questions, useSuggestion } from '../src/report.ts'

function project() {
  return revise(start(), { title:'Library queue', description:'The project tracks waiting times at the library.' })
}

test('a brief needs a title, description, program and student-confirmed semester', () => {
  assert.throws(() => approve(start()))
  assert.throws(() => approve(revise(project(), { title:' ' })))
  assert.throws(() => approve(revise(project(), { description:' ' })))
  assert.throws(() => approve(revise(project(), { program:'BIT' })))
  const csit = revise(project(), { program:'BSc CSIT', semester:'' })
  assert.ok(issue(csit))
  const report = snapshot(approve(revise(csit, { semester:'7th Semester' })))
  assert.equal(report.program,'BSc CSIT')
  assert.equal(report.semester,'7th Semester')
})

test('skipped details generate explicit gaps, with no invented results or examples', () => {
  const p = project()
  assert.throws(() => snapshot(p))
  assert.throws(() => editSection(p, 'results', 'success'))
  const draft = approve(p)
  assert.equal(draft.sections.find(s => s.id === 'results').gap,true)
  assert.match(snapshot(draft).sections.find(s => /Results/.test(s.heading)).body, /\[Add/)
  assert.doesNotMatch(JSON.stringify(snapshot(draft)), /TensorFlow|accuracy|PSNR|%/)
})

test('method and results suggestions stay separate and require confirmation', () => {
  const description = 'I built a queue counter. I used a camera. I measured 12 arrivals.'
  const p = revise(project(), {description})
  assert.ok(questions(p).find(q => q.id === 'method').suggestion.includes('camera'))
  assert.equal(questions(p).find(q => q.id === 'results').suggestion, 'I measured 12 arrivals.')
  assert.equal(approve(p).sections.find(s => s.id === 'results').gap,true)
})

test('same approved inputs produce the same draft in approved order', () => {
  const p = project()
  const q = revise(p, { outline:[...p.outline].reverse(), answers:{ ...p.answers,
    method:'I used a camera to record visitor counts.', results:'We recorded 42 arrivals.' } })
  assert.deepEqual(snapshot(approve(q)),snapshot(approve(q)))
  const {sections} = snapshot(approve(q))
  assert.deepEqual(sections.map(s=>s.heading), q.outline.map(s=>s.heading))
  assert.ok(sections.some(s=>s.body.includes('42 arrivals')))
  assert.ok(sections.some(s=>s.body.includes('camera')))
})

test('moving text from the brief and correcting it leaves no stale or repeated claim', () => {
  const description = 'Study of queues. I used a camera. I measured 12 arrivals.'
  const p = useSuggestion(useSuggestion(revise(project(), {description}), 'method'), 'results')
  const updated = revise(p, {answers:{...p.answers, results:'I measured 11 arrivals.'}})
  const report = snapshot(approve(updated))
  const text = report.sections.map(s=>s.body).join(' ')
  assert.equal(text.split('camera').length,2)
  assert.match(text,/Study of queues/)
  assert.match(text,/11 arrivals/)
  assert.doesNotMatch(text,/12 arrivals/)
  assert.equal(useSuggestion(updated,'results'),updated)
  const fresh = revise(updated, {description:'I measured 13 arrivals.'})
  assert.match(questions(fresh)[1].suggestion,/13 arrivals/)
  assert.doesNotMatch(JSON.stringify(snapshot(approve(fresh))),/13 arrivals/)
  assert.match(snapshot(approve(useSuggestion(fresh,'results'))).sections[2].body,/13 arrivals/)
})

test('a long method sentence is kept whole, never offered as a clipped quote', () => {
  const description = 'I used ' + 'detailed notes '.repeat(130) + 'for this test.'
  const p = revise(project(), {description})
  assert.equal(questions(p)[0].suggestion,description)
  assert.equal(snapshot(approve(useSuggestion(p,'method'))).sections[1].body,description)
})

test('manual answers override matched brief text, even if the answer is later cleared', () => {
  const brief = revise(project(), {description:'Arrival counts. I measured 12 arrivals.'})
  const corrected = revise(brief, {answers:{...brief.answers, results:'I measured 11 arrivals.'}})
  const report = JSON.stringify(snapshot(approve(corrected)))
  assert.match(report,/11 arrivals/)
  assert.match(report,/Arrival counts/)
  assert.doesNotMatch(report,/12 arrivals/)
  const cleared = revise(corrected,{answers:brief.answers})
  assert.doesNotMatch(JSON.stringify(snapshot(approve(cleared))),/12 arrivals|11 arrivals/)
  assert.equal(approve(cleared).sections.find(s=>s.id==='results').gap,true)
})

test('skipped or corrected evidence never returns through a draft edit, title change or removed section', () => {
  const brief = revise(project(), {description:'I measured 12 arrivals.'})
  const skipped = approve(brief)
  assert.ok(skipped.sections[0].gap)
  const direct = editSection(skipped,'results','I measured 11 arrivals.')
  const corrected = revise(brief,{answers:{...brief.answers,results:'I measured 11 arrivals.'}})
  const renamed = revise(approve(corrected),{title:'Entrance study'})
  const noResults = revise(brief,{outline:brief.outline.filter(s=>s.id!=='results')})
  for (const report of [skipped, direct, approve(renamed), approve(noResults)]) {
    assert.doesNotMatch(JSON.stringify(snapshot(report)),/12 arrivals/)
  }
  assert.match(JSON.stringify(snapshot(direct)),/11 arrivals/)
  assert.ok(approve(renamed).sections.find(s=>s.id==='results').gap)
})

test('a correction revokes approval and prevents stale evidence and edits from leaking', () => {
  const p = approve(revise(project(), {answers: { ...project().answers, results:'We observed 42 arrivals.' }}))
  const manual = editSection(p, 'method', 'Edited method')
  const prior = snapshot(manual)
  const changed = revise(manual, {description:'A different project.'})
  assert.throws(() => snapshot(changed))
  assert.ok(prior.sections.some(s=>s.body.includes('Edited method')))
  assert.ok(changed.sections.some(s=>s.body==='Edited method'))
  const next = snapshot(approve(changed))
  assert.equal(next.revision,prior.revision+1)
  assert.doesNotMatch(JSON.stringify(next), /42 arrivals|Edited method/)
})

test('renaming a heading revokes approval, blank and duplicate headings fail', () => {
  const p = approve(project())
  const rename = heading=>revise(p,{outline:p.outline.map((s,i)=>i ? s : {...s, heading})})
  assert.throws(()=>snapshot(rename('Aim')))
  assert.throws(()=>approve(rename(' ')))
  assert.throws(()=>approve(rename(p.outline[1].heading.toUpperCase())))
  assert.throws(()=>snapshot(editSection(p,'method','  ')))
})
