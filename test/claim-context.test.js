// The 11 previously failing audit scenarios per program. Check the shared
// download boundary and allow a student to correct a conflict without losing work.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acceptCheckedNotes, approve, draftReview, editSection, questions, revise,
  snapshot, start, useSuggestion,
} from '../src/report.ts'

const suggestion = (p,id) => questions(p).find(q=>q.id===id).suggestion
const text = p => snapshot(p).sections.map(s=>s.body).join(' ').replace(/\s+/g,' ')
function fixMethod(p, replacement) {
  const {conflict,target} = draftReview(p)
  assert.match(conflict,/Methodology/)
  assert.equal(target.id,'method')
  assert.throws(()=>snapshot(p),{message:conflict})
  const fixed = editSection(p,'method',replacement)
  assert.equal(snapshot(fixed).sections[1].body,replacement)
  return fixed
}

for (const program of ['BCA','BSc CSIT']) {
  const bca = program==='BCA'
  const label = bca?'PSNR (dB)':'Median response time (ms)'
  const target = bca?'SSIM = 0.96.':'Median response time = 28 ms.'
  function project(description,method='I compared the trial records.',results='') {
    const brief = revise(start(),{program,semester:bca?'8th Semester':'7th Semester',
      title:bca?'Reconstructing archival scans':'Campus service response',
      description:'The prototype processes requests.\n'+description})
    return revise(brief,{answers:{method,results,next:'Repeat the exercise.'}})
  }

  for (const choice of ['accept','skip']) {
    test(program+' blank-wrapped-'+choice+' preserves the numerator and leaves the score missing',()=>{
      const p = project(label+':\n7\nof 9 API tests passed.\nThe test suite did not collect any quality or timing scores.')
      const draft = approve(choice==='accept'?useSuggestion(p,'results'):p)
      assert.equal(text(draft).split('7 of 9 API tests passed.').length,2)
      assert.ok(!text(draft).includes(label+': 7'))
      assert.ok(!suggestion(p,'results').includes(label+': 7'))
      assert.ok(draft.sections[2].gap && draft.sections[2].body.includes(label))
    })
  }

  for (const [name,heading] of [['planned','Planned outcomes (not tested):'],['objective','Next step: evaluate this goal.']]) {
    test(program+' '+name+' keeps the score with its qualification',()=>{
      const p = project(heading+'\n'+target)
      assert.ok(!text(approve(useSuggestion(p,'results'))).includes(target))
      assert.equal(suggestion(p,'next'),heading+' '+target)
      assert.equal(suggestion(p,'results'),'')
    })
  }

  test(program+' goal-words cannot leak into the introduction beside real results',()=>{
    const goal = bca?'SSIM of 0.96.':'Delivery success of 96 percent.'
    const p = project('Future work: target only.\n'+goal,undefined,'Seven API tests passed.')
    assert.ok(!text(approve(p)).includes(goal))
    assert.equal(suggestion(p,'next'),'Future work: target only. '+goal)
    assert.equal(snapshot(approve(p)).sections[2].body,'Seven API tests passed.')
  })

  test(program+' actual-after-goal restores the observed result only',()=>{
    const actual = bca?'Actual SSIM = 0.82.':'Actual median response time = 51 ms.'
    const p = project('Target only.\n'+target+'\n'+actual)
    const draft = approve(useSuggestion(p,'results'))
    assert.equal(snapshot(draft).sections[2].body,actual)
    assert.equal(suggestion(p,'next'),'Target only. '+target)
    assert.ok(!text(draft).includes(target))
  })

  test(program+' an upcoming plan heading cannot disclaim the previous observation',()=>{
    const actual = bca?'Actual SSIM = 0.82.':'Actual median response time = 51 ms.'
    const heading = 'Planned outcomes (not tested):'
    const p = project(actual+'\n'+heading+'\n'+target)
    assert.equal(suggestion(p,'results'),actual)
    assert.equal(suggestion(p,'next'),heading+' '+target)
    assert.equal(snapshot(approve(useSuggestion(p,'results'))).sections[2].body,actual)
  })

  test(program+' an expected or proposed score stays out of observed Results',()=>{
    for (const plan of ['Expected '+target,'Proposed score: '+target,'Planned performance:\n'+target]) {
      const p = project(plan)
      assert.equal(suggestion(p,'results'),'')
      assert.equal(suggestion(p,'next'),plan.replace('\n',' '))
      assert.ok(!text(approve(useSuggestion(p,'results'))).includes(target))
    }
  })

  test(program+' the denominator can occupy its own pasted line',()=>{
    for (const count of ['7\nof\n9','7 of\n9','7\nout\nof\n9','7\n/\n9','7\nof nine','7\nout of nine']) {
      const p = project(label+':\n'+count+'\nAPI tests passed.')
      for (const draft of [approve(p),approve(useSuggestion(p,'results'))]) {
        const normalized = text(draft).replace(/\s*\/\s*/g,'/')
        const expected = count.replace(/\n/g,' ').replace(/\s*\/\s*/g,'/')+' API tests passed.'
        assert.equal(normalized.split(expected).length,2)
        assert.ok(draft.sections[2].gap && draft.sections[2].body.includes(label))
      }
    }
  })

  test(program+' a project description is not a target heading',()=>{
    const description = 'The proposed project displays the traffic count.'
    const p = project(description)
    assert.ok(snapshot(approve(p)).sections[0].body.includes(description))
    assert.equal(suggestion(p,'next'),'')
  })

  const metric = bca?'Output SNR':'Median booking response time'
  const unit = bca?'dB':'ms'
  const reading = bca?{kind:'signal',values:{db:'24.6'}}:{kind:'booking',values:{ms:'24.6'}}
  for (const [name,claim] of [
    ['same-run-heading','Run A7:\nDevice: Tablet\n'+metric+' was 18.2 '+unit+'.'],
    ['same-run-actual','Run A7: the target '+metric+' was 30 '+unit+', the actual value was 18.2 '+unit+'.'],
    ['different-unit','Run A7: '+metric+' was 24.6 '+(bca?'percent':'seconds')+'.'],
  ]) {
    test(program+' '+name+' must block both downloads until the contradiction is fixed',()=>{
      const log = {id:'AUDIT',run:'A7',recordedRun:'A7',unit,reading}
      const draft = acceptCheckedNotes(approve(revise(project('A device trial.',claim),{reading,log})))
      const replacement = claim.replace('18.2','24.6').replace(/percent|seconds/,unit)
      const fixed = fixMethod(draft,replacement)
      assert.match(text(fixed),/Student log · AUDIT · Run A7/)
    })
  }

  test(program+' current and confirmed readings terminate a list of goals',()=>{
    for (const prefix of ['Current','Confirmed']) {
      const actual = prefix+(bca?' SSIM = 0.82.':' median response time = 51 ms.')
      const p = project('Target only.\n'+target+'\n'+actual)
      assert.equal(suggestion(p,'results'),actual)
      assert.equal(suggestion(p,'next'),'Target only. '+target)
    }
  })

  test(program+' desired and proposed values are distinct from the logged observation',()=>{
    const log = {id:'AUDIT',run:'A7',recordedRun:'A7',unit,reading}
    for (const prefix of ['Desired','Proposed']) {
      const method = 'Run A7: '+prefix+' '+metric+' was 30 '+unit+'. Observed '+metric+' was 24.6 '+unit+'.'
      const draft = acceptCheckedNotes(approve(revise(project('A device trial.',method),{reading,log})))
      assert.equal(snapshot(draft).sections[1].body,method)
      fixMethod(editSection(draft,'method',method.replace('24.6','18.2')),method)
    }
  })

  const delivery = sent => ({kind:'delivery',values:{sent,received:'99117'}})
  for (const [name,old,correct] of [['space','120 000','130 000'],['lakh','1.2 lakh','1.3 lakh']]) {
    test(program+' '+name+' retires equivalent packet quantities without a source log',()=>{
      const p = project('An offline packet test.','We sent '+old+' packets.')
      const first = approve(revise(p,{reading:delivery('120000')}))
      assert.ok(text(first).includes(old))
      const draft = approve(revise(first,{reading:delivery('130000')}))
      const fixed = fixMethod(draft,'We sent '+correct+' packets.')
      assert.ok(!text(fixed).includes(old))
      assert.ok(text(fixed).includes('130000'))
    })
  }
}
