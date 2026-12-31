import assert from 'node:assert/strict'
import test from 'node:test'
import {approve,revise,questions,start,snapshot,editSection,useSuggestion,acceptCheckedNotes} from '../src/report.ts'
import {intake,applyPlan,missingSections,outlineChanges} from '../src/intake.ts'
import {planChoices} from '../src/plan.ts'

for (const program of ['BCA','BSc CSIT']) {
  const project = description => revise(start(),{program,semester:program==='BCA'?'8th Semester':'7th Semester',title:'Image restoration',description})
  const missing = 'I wrote PSNR and SSIM functions. No aggregate evaluation scores were saved. A smoke test opened the output image. Fill in the scores.'
  test(program+' asks for measured scores, preserves the functional result and keeps a skipped gap',()=>{
    const p=project(missing)
    assert.equal(intake(p).input.need,'scores')
    assert.match(questions(p)[1].prompt,/aggregate.*PSNR.*SSIM/i)
    const d=snapshot(approve(p))
    assert.match(d.sections[2].body,/smoke test opened/i)
    assert.match(d.sections[2].body,/\[Add details\..*PSNR.*SSIM/)
    assert.doesNotMatch(JSON.stringify(d),/Fill in|[0-9] dB/)
    const number=project('Log R2 measured PSNR of 23.7 dB and SSIM of 0.81.')
    assert.equal(intake(number).input.need,'confirm')
    assert.doesNotMatch(snapshot(approve(number)).sections[0].body,/23.7/)
    assert.match(snapshot(approve(useSuggestion(number,'results'))).sections[2].body,/23.7/)
  })
  test(program+' distinguishes a planned pair from executed results',()=>{
    const target=project('Planned results: PSNR of 29 dB and SSIM of 0.94. No aggregate scores saved.')
    assert.equal(intake(target).input.need,'scores')
    assert.doesNotMatch(snapshot(approve(target)).sections[2].body,/29|0\.94/)
  })
  test(program+' preserves inconsistent training evidence and asks for the sampler',()=>{
    const p=project('8,000 training examples, 2,000 validation examples, batch size 8 and 1,250 training batches per epoch are reported. Check this summary.')
    assert.equal(intake(p).input.need,'loader')
    const text=snapshot(approve(p)).sections[1].body
    for(const pat of [/1,250/,/1,000/,/sampler/i,/data loader/i,/\[Add details/])assert.match(text,pat)
    assert.doesNotMatch(JSON.stringify(snapshot(approve(p))),/Check this summary/)
    assert.notEqual(intake(project('8,000 samples, batch size 8 and 1,000 steps per epoch.')).input.need,'loader')
    const q=project('102 training samples at batch size 10, 14 steps per epoch.')
    assert.match(intake(q).training,/11 batches/)
    const corrected=revise(p,{loaderNote:'The execution log shows a sampler with replacement.'})
    assert.doesNotMatch(snapshot(approve(corrected)).sections[1].body,/\[Add details/)
    assert.equal(revise(corrected,{description:'A different project.'}).loaderNote,undefined)
  })
  test(program+' counts unique system tests and never infers a pass from a range',()=>{
    const d=snapshot(approve(project('Table 16 lists ST-01 to ST-07. Appendix D repeats ST-01 through ST-07. How many distinct tests?')))
    assert.match(d.sections[2].body,/7 distinct system tests/)
    assert.doesNotMatch(d.sections[2].body,/passed/i)
    assert.doesNotMatch(JSON.stringify(d),/How many distinct/)
    const mixed=project('ST-01 passed. ST-02 passed. ST-01 failed.')
    assert.match(snapshot(approve(mixed)).sections[2].body,/conflict.*ST-01/i)
    assert.equal(intake(mixed).input.need,'outcomes')
    assert.doesNotMatch(snapshot(approve(project('Planned tests: ST-01 to ST-03.'))).sections[2].body,/distinct system tests/)
  })
  test(program+' applies only relevant choices and retains custom structure with reapproval',()=>{
    const p=project(missing), input=intake(p).input
    const a=approve(p)
    const custom=revise(a,{outline:[{id:'custom-1',heading:'Review'},...a.outline.filter(s=>s.id!=='method')]})
    const next=applyPlan(custom,planChoices(input)[0])
    assert.equal(next.outline[0].heading,'Review')
    assert.deepEqual(missingSections(next).map(x=>x.id),['method'])
    assert.ok(outlineChanges(next).length>=3)
    assert.throws(()=>snapshot(next))
    assert.throws(()=>applyPlan(next,{...planChoices(input)[0],question:'Arbitrary wording'}))
    assert.equal(approve(next).revision,2)
  })
  test(program+' rejects stale or contradictory quality claims while leaving ordinary SNR alone',()=>{
    const reading={kind:'quality',values:{psnr:'23.7',ssim:'0.81'}}
    const log={id:'EVAL-A',run:'R4',recordedRun:'R4',unit:'dB',reading}
    const d=acceptCheckedNotes(approve(revise(project(missing),{reading,log})))
    assert.match(snapshot(d).sections[2].body,/Student log · EVAL-A · Run R4/)
    for(const claim of ['Run R4: PSNR was 28.7 dB.','Run R4: SSIM = 0.8.','Run R4: SSIM = 0.81 dB.','Run R4: PSNR was 23.7%.'])
      assert.throws(()=>snapshot(editSection(d,'method',claim)),/conflict/)
    assert.doesNotThrow(()=>snapshot(editSection(d,'method','Run R4: SNR was 17 dB.')))
    assert.doesNotThrow(()=>snapshot(editSection(d,'method','Run R5: PSNR was 24.7 dB.')))
    const stale=approve(revise(d,{reading:{kind:'quality',values:{psnr:'24.1',ssim:'0.91'}},log:undefined}))
    for(const line of ['PSNR = 23.7 dB','SSIM was 0.81'])assert.throws(()=>snapshot(editSection(stale,'method',line)),/earlier/)
  })
}

for (const program of ['BCA','BSc CSIT']) {
  const project=description=>revise(start(),{title:'Synthetic evaluation',description,program})
  test(program+' exceptions, skipped and negated ST outcomes cannot certify the full range',()=>{
    for(const text of ['ST-01 to ST-07 passed except ST-04.',
      'ST-01 through ST-07 passed. ST-04 did not pass.',
      'ST-01 through ST-07 passed. ST-04 was not executed.',
      'ST-01 through ST-07 passed. ST-04 failed as expected.',
      'ST-01 through ST-07 passed. ST-02 was skipped.',
      'ST-01 through ST-07 passed. However, ST-06 was inconclusive.']){
      const p=project(text)
      const r=snapshot(approve(p)).sections[2].body
      assert.match(r,/7 distinct system tests/)
      assert.match(r,/Add details/)
      assert.doesNotMatch(r,/7 passed|0 failed/)
      assert.equal(intake(p).input.need,'outcomes')
    }
  })
  test(program+' paired claims must be observed, valid and from a single trial',()=>{
    for(const text of ['PSNR of 23.7 dB and SSIM of 81%.','PSNR of 23.7 dB and SSIM of 0.81 were never measured.',
      'PSNR of 23.7 dB and SSIM of 0.81 were our targets.', 'Run R4 measured PSNR of 23.7 dB and run R5 measured SSIM of 0.81.',
      'Run R4 measured PSNR of 23.7 dB. Run R5 measured SSIM of 0.81.', 'PSNR of 23.7 dB and SSIM of 0.81 dB.']){
      const p=project(text)
      assert.equal(intake(p).input.need,'scores',text)
      const r=snapshot(approve(useSuggestion(p,'results'))).sections[2].body
      assert.doesNotMatch(r,/23\.7|0\.81|81%/,text)
      assert.match(r,/Add details/)
    }
  })
  test(program+' quality conflicts recognize additional score wording in a matched run',()=>{
    const reading={kind:'quality',values:{psnr:'23.7',ssim:'0.81'}}
    const log={id:'EVAL-A',run:'R4',recordedRun:'R4',unit:'dB',reading}
    const d=acceptCheckedNotes(approve(revise(project('A restoration test.'),{reading,log})))
    for(const claim of ['PSNR measured 29 dB.', 'PSNR score = 29 dB.', 'SSIM value was 0.61.', 'PSNR was measured at 31 dB.']){
      assert.throws(()=>snapshot(editSection(d,'method','Run R4: '+claim)),/conflict/,claim)
    }
  })
}

test('paired run evidence survives page wrapping without ignoring or confusing thresholds',()=>{
  const reading={kind:'quality',values:{psnr:'23.7',ssim:'0.81'}}
  const log={id:'EVAL-A',run:'R4',recordedRun:'R4',unit:'dB',reading}
  const p=revise(start(),{title:'Image trial',description:'The evaluation compared paired images.'})
  const d=acceptCheckedNotes(approve(revise(p,{reading,log})))
  for(const text of ['Run R4:\nPSNR:\n29 dB.','Run R4:\nSSIM:\n0.93.', 'Run R4:\nPSNR (dB):\n29.',
    'Run R4: target PSNR was 31 dB, measured PSNR was 26 dB.']){
    assert.throws(()=>snapshot(editSection(d,'method',text)),/conflict/,text)
  }
  assert.doesNotThrow(()=>snapshot(editSection(d,'method','Run R4: minimum PSNR was 21 dB and measured PSNR was 23.7 dB.')))
})
test('planned tests do not yield executed evidence and validation images are excluded',()=>{
  for(const text of ['Planned tests:\nA smoke test opened the output image.\nNo PSNR and SSIM were measured.',
    'Planned tests:\nST-01 to ST-03 passed.', 'ST-01 to ST-07 are planned but have not been executed.']){
    const p=revise(start(),{title:'Test plan',description:text})
    assert.doesNotMatch(snapshot(approve(p)).sections[2].body,/opened|distinct system tests|passed/)
  }
  const p=revise(start(),{title:'Two sets',description:'We trained using 8000 examples and 2,000 validation examples, a batch size of 8, and 1250 steps per epoch. We evaluated 20 images.'})
  assert.equal(intake(p).input.need,'loader')
})

test('aggregate exceptions and incomplete rows never count as a unanimous outcome',()=>{
  for(const description of ['ST-01, ST-02, ST-03, ST-04, ST-05, ST-06 and ST-07: only 6 passed.',
    'ST-01 through ST-07 passed 6 out of 7 tests.', 'ST-01 to ST-07 passed. ST-04 has failed.',
    'ST-01 to ST-07 passed. ST-04 had no result.']){
    const q=revise(start(),{title:'Test results',description})
    assert.doesNotMatch(snapshot(approve(q)).sections[2].body,/7 passed|0 failed/)
    assert.equal(intake(q).input.need,'outcomes')
  }
})
test('spoken batch size and totals across epochs are separate',()=>{
  const check=description=>intake(revise(start(),{description})).input.need
  assert.equal(check('8,000 samples at batch size eight yield 1,250 reported steps.'),'loader')
  assert.notEqual(check('8,000 training samples, batch 8, 10,000 training steps in total across 10 epochs.'),'loader')
})
