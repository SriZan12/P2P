import test from 'node:test'
import assert from 'node:assert/strict'
import { approve, questions, revise, snapshot, start, useSuggestion } from '../src/report.ts'

function project(program, description) {
  return revise(start(),{program,semester:program==='BCA'?'8th Semester':'7th Semester',
    title:'Synthetic trial',description:'A synthetic experiment.\n'+description})
}
const result = p => questions(p).find(q=>q.id==='results').suggestion
const bodies = p => snapshot(approve(p)).sections.map(s=>s.body)

for (const [program,label,amount,unit,target] of [
  ['BCA','Output SNR (dB)','-18.50','dB','SSIM = 0.91.'],
  ['BSc CSIT','Median response time (ms)','23.4','ms','Delivery success = 97%.'],
]) {
  test(program+' leaves the count with its noun when a blank label precedes a test outcome',()=>{
    const missing = 'No quality or timing scores were measured.'
    for (const observation of ['7 Functional tests passed.','12 API tests passed.','14 user checks passed.']) {
      const p = project(program,label+':\n'+observation+'\n'+missing)
      assert.equal(result(p),missing)
      for (const draft of [p,useSuggestion(p,'results')]) {
        const [intro,,results] = bodies(draft)
        assert.ok(intro.includes(observation))
        assert.ok(!intro.includes(label))
        assert.equal(bodies(draft).join(' ').split(observation).length,2)
        if (draft===p) {
          assert.match(results,/^\[Add details\./)
          assert.ok(results.includes(label))
        } else assert.equal(results,missing)
      }
    }
  })

  test(program+' preserves genuine split values including their signs, precision and units',()=>{
    for (const value of [amount,amount+' '+unit,amount+'\n'+unit+'.',amount+'.']) {
      const p = project(program,label+':\n'+value)
      const expected = label+': '+value.replace('\n',' ')
      assert.equal(result(p),expected)
      assert.equal(bodies(useSuggestion(p,'results'))[2],expected)
      assert.ok(!bodies(p).join(' ').includes(amount))
    }
  })

  test(program+' keeps targets with their qualification and genuine observations separate',()=>{
    const observation = 'I measured '+amount+' '+unit+'.'
    const plan = ['Future work: target only.',target,'This metric has not been measured.']
    const p = project(program,[observation,...plan].join('\n'))
    assert.equal(result(p),observation)
    assert.ok(!bodies(p).join(' ').includes(target))
    const accepted = bodies(useSuggestion(useSuggestion(p,'results'),'next'))
    assert.equal(accepted[2],observation)
    assert.equal(accepted[3],plan.join(' '))
    assert.ok(!accepted[0].includes(target))
  })

  test(program+' preserves numbered instructions after an unanswered label',()=>{
    const list = '1. Open the tool.\n2. Upload a scan.\n3. Check the export.'
    const p = project(program,label+':\n'+list+'\nScoring was not performed.')
    for (const draft of [p,useSuggestion(p,'results')]) {
      assert.ok(bodies(draft)[0].includes(list.replaceAll('\n',' ')))
      assert.doesNotMatch(bodies(draft)[2],/\d/)
    }
    assert.equal(result(project(program,label+':\n1.\nI repeated the test.')),label+': 1.')
  })

  test(program+' keeps a sequence of planned scores together without swallowing the next result',()=>{
    for (const qualifier of ['Neither metric was measured.','Both are proposed goals.']) {
      const plan = ['Future work: targets only.',unit==='ms'?'Latency = 9 ms.':'PSNR = 31 dB.',target,qualifier]
      const observed = 'I measured '+amount+' '+unit+'.'
      const p = project(program,[...plan,observed].join('\n'))
      assert.equal(result(p),observed)
      assert.equal(bodies(useSuggestion(p,'next'))[3],plan.join(' '))
      assert.ok(!bodies(useSuggestion(p,'results')).join(' ').includes(target))
    }
  })

  test(program+' treats split planned readings the same with and without a colon',()=>{
    const metric = unit==='ms'?'Median response time (ms)':'PSNR (dB)'
    const planned = unit==='ms'?'23.4':'31.'
    for (const suffix of ['',':','=']) {
      const prefix = 'Future work: target only.'
      const claim = metric+suffix+'\n'+planned
      const observed = 'I measured 18.75 '+unit+'.'
      const p = project(program,[prefix,claim,observed].join('\n'))
      assert.equal(result(p),observed)
      assert.ok(!bodies(useSuggestion(p,'results')).join(' ').includes(planned))
      assert.equal(bodies(useSuggestion(p,'next'))[3],prefix+' '+claim.replace('\n',' '))
      assert.equal(result(project(program,claim)),claim.replace('\n',' '))
    }
  })
}

test('an unmeasured assignment stays qualified even without a future work heading',()=>{
  const p = project('BCA','Recognition accuracy = 92%.\nThis metric has not been measured.')
  assert.ok(!bodies(p).join(' ').includes('92%'))
  assert.match(bodies(useSuggestion(p,'next'))[3],/92%\. This metric has not been measured\./)
})

test('bare labels stay apart from counts while standalone quality scores remain available',()=>{
  for (const label of ['Median latency','PSNR','SSIM:']) {
    const p = project('BCA',label+'\n17 Integration tests passed.')
    const [intro,,results] = bodies(p)
    assert.ok(!intro.includes(label))
    assert.match(intro,/17 Integration tests passed\./)
    assert.match(results,/^\[Add details\./)
    const measured = project('BCA',label+'\n0.94')
    assert.equal(result(measured),label+' 0.94')
  }
})
