import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedResults, matchesReading, readingIssue, readingNotes, validReadingField } from '../src/measurements.ts'
import { logIssue, logUnit, reviewEvidence } from '../src/evidence.ts'
import { parseLogCsv, parseLogRows, sampleCsv, sampleRunsCsv } from '../src/logCsv.ts'
import { acceptCheckedNotes, acceptResults, approve, editSection, revise, snapshot, start, suggestionReading } from '../src/report.ts'

const quality = (psnr='23.7',ssim='0.81') => ({kind:'quality',values:{psnr,ssim}})
const log = {id:'EVAL-A',recordedRun:'R4',run:'R4',unit:'dB',reading:quality()}
const sample = 'log_id,run_id,unit,psnr,ssim\nEVAL-A,R4,dB,23.7,0.81'
const encode = text=>new TextEncoder().encode(text)
const notes = 'PSNR = 23.7 dB\nSSIM = 0.81'
const wording = 'The PSNR was 23.7 dB and the SSIM was 0.81.'

function draft(program,reading,source) {
  const p = revise(start(),{program,title:'Synthetic reconstruction',description:'A test of image reconstruction.'})
  return approve(revise(p,{reading,log:source}))
}

test('paired image quality notes retain signs and precision and attach dB only to PSNR',()=>{
  assert.equal(logUnit('quality'),'dB')
  assert.equal(readingNotes(quality()),notes)
  for (const [psnr,ssim] of [['0','0'],['23.700','0.810000'],['-2.010','-1.000000'],['42','1']]) {
    assert.equal(readingIssue(quality(psnr,ssim)),'')
    assert.equal(readingNotes(quality(psnr,ssim)),'PSNR = '+psnr+' dB\nSSIM = '+ssim)
  }
})

test('incomplete or invalid pairs ask about the missing measurement and never produce a partial claim',()=>{
  for (const [key,invalid] of [
    ['psnr',['','NaN','2e2','02','23.7 dB','1.0000001','1\n',23.7]],
    ['ssim',['','0.81%','81','0.81 dB','-1.000001','1.000001','0.1234567','8.1e-1','0.81\n',0.81]],
  ]) for (const value of invalid) {
    const reading = quality()
    reading.values[key] = value
    assert.equal(validReadingField(key,value),false)
    assert.match(readingIssue(reading),new RegExp(key,'i'))
    assert.match(readingNotes(reading),/^\[Add details\./)
    assert.doesNotMatch(readingNotes(reading),/PSNR =|SSIM =/)
    assert.deepEqual(allowedResults(reading),[])
  }
  for (const values of [{db:'23.7',ssim:'0.81'},{psnr:'23.7'},{...quality().values,unit:'dB'}]) {
    assert.ok(readingIssue({kind:'quality',values}))
  }
})

test('an aggregate pair must match both roles, their exact spellings, the unit and the intended run',()=>{
  for (const [patch,reason] of [
    [{unit:'ms'},/unit/i], [{unit:'dB,%'},/unit/i], [{run:'r4'},/run/i],
    [{reading:{kind:'signal',values:{db:'23.7'}}},/measurement type/],
    [{reading:quality('23.70')},/PSNR/], [{reading:quality('23.7','0.810')},/SSIM/],
    [{reading:quality('','0.81')},/PSNR/], [{reading:quality('23.7','')},/SSIM/],
  ]) {
    const source = {...log,...patch}
    const review = reviewEvidence(quality(),source)
    assert.match(review.issue,reason)
    assert.equal(review.locator,'')
    const p = draft('BCA',quality(),source)
    assert.throws(()=>suggestionReading(p))
    assert.throws(()=>acceptCheckedNotes(p))
    assert.match(snapshot(p).sections[2].body,/^\[Add details\./)
  }
  assert.ok(logIssue('quality',{...log,reading:quality('23.7','81')}))
  assert.equal(reviewEvidence(quality('0.7','0.8'),{...log,reading:quality('0.8','0.7')}).state,'conflict')
})

test('quality CSV maps both measurements from one run and rejects invalid unselected rows',()=>{
  assert.equal(sampleCsv('quality'),sample)
  const entry = parseLogCsv('quality',encode(sample))
  assert.deepEqual(entry,{id:'EVAL-A',recordedRun:'R4',unit:'dB',reading:quality(),csvRow:2})
  assert.deepEqual(parseLogCsv('quality',encode(sample.replace('23.7,0.81','23.700,-0.50'))).reading,
    quality('23.700','-0.50'))
  for (const csv of [
    sample.replace('psnr,ssim','ssim,psnr'),sample.replace('psnr','snr'),sample.replace('dB','db'),
    sample.replace('0.81','81'),sample.replace('0.81',''),sample+'\nOTHER,R4,dB,24,0.9',
    sample+'\nOTHER,R5,dB,18,1.2',
  ]) assert.throws(()=>parseLogRows('quality',encode(csv)))
})

test('only complete, role-correct wording can be accepted without adding an average, sample size or interpretation',()=>{
  const r = quality('23.70','0.810')
  const choices = allowedResults(r)
  assert.ok(choices.includes('The PSNR was 23.70 dB and the SSIM was 0.810.'))
  for (const text of choices) {
    assert.match(text,/PSNR.*23\.70 dB/)
    assert.match(text,/SSIM.*0\.810\./)
    assert.doesNotMatch(text,/mean|average|images|improv|percent|%/i)
  }
  assert.equal(matchesReading(r,wording),false)
  for (const text of [
    wording.replace('PSNR','SNR'),wording.replace(' dB',''),wording.replace('0.81','81%'),
    wording.replace('0.81','0.81 dB'),wording.replace('23.7 dB','0.81 dB'),
    wording+' This improved the score.', 'The PSNR was 23.7 dB.',
  ]) assert.equal(matchesReading(quality(),text),false)
})

for (const program of ['BCA','BSc CSIT']) {
  test(program+' links only the accepted quality row and detaches it after editing Results',()=>{
    const rows = parseLogRows('quality',encode(sampleRunsCsv('quality')))
    const source = {...rows[1],run:'R4'}
    const p = draft(program,quality(),source)
    assert.deepEqual(suggestionReading(p),quality())
    assert.equal(snapshot(p).sections[2].body,notes)
    const reference = '\nStudent log · EVAL-A · Run R4 · CSV row 3'
    for (const [accepted,text] of [[acceptCheckedNotes(p),notes],[acceptResults(p,wording),wording]]) {
      assert.equal(snapshot(accepted).sections[2].body,text+reference)
      assert.equal(snapshot(editSection(accepted,'results','Further checks needed.')).sections[2].body,'Further checks needed.')
      assert.throws(()=>snapshot(revise(accepted,{reading:quality('23.7','0.82')})))
    }
    assert.throws(()=>acceptCheckedNotes(draft(program,quality(),undefined)))
  })
}

for (const program of ['BCA','BSc CSIT']) {
  test(program+' updates a superseded quality gap without rewriting the saved brief or other limitations',()=>{
    const title='Color restoration of archival scans'
    const gap='No aggregate scores were saved.'
    const other='No aggregate scores were saved for the validation set.'
    const smoke='A local smoke test successfully opened the output image.'
    const description=['The colorization project has draft functions for PSNR and SSIM.',gap,other,smoke].join(' ')
    const original=approve(revise(start(),{program,title,description}))
    const intro=s=>snapshot(s).sections[0].body
    assert.ok(intro(original).includes(gap))
    const updated=approve(revise(original,{reading:quality(),log}))
    assert.equal(updated.description,description)
    for(const state of [updated,acceptCheckedNotes(updated)]) {
      assert.ok(!intro(state).includes(gap))
      assert.ok(intro(state).includes(other))
      assert.ok(intro(state).includes(smoke))
      assert.match(intro(state),/initial brief/i)
      assert.match(snapshot(state).sections[2].body,/23\.7.*0\.81/s)
    }
    for(const reading of [quality('23.7',''),quality('24.0')]){
      const incomplete=approve(revise(updated,{reading}))
      assert.ok(intro(incomplete).includes(gap))
      assert.match(snapshot(incomplete).sections[2].body,/Add details/)
    }
  })
}
