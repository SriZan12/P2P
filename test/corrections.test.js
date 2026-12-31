import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptCheckedNotes, approve, editSection, measurementReview, revise, snapshot, start, suggestionReading } from '../src/report.ts'
import { parseLogRows } from '../src/logCsv.ts'
import { readingIssue } from '../src/measurements.ts'

const csv = (kind,text) => parseLogRows(kind,new TextEncoder().encode(text))
const claim = 'I measured only run Alpha from CALIB, using CSV row 2.'
const signal = db => ({kind:'signal',values:{db}})
const latency = (sensors,sent,ms) => ({kind:'latency',values:{sensors,sent,ms}})
const booking = ms => ({kind:'booking',values:{ms}})

function project(method,reading,log) {
  const base = revise(start(),{title:'Simulated test',description:'A synthetic experiment.',
    program:reading.kind === 'latency'?'BSc CSIT':'BCA'})
  return revise(base,{reading,log,answers:{...base.answers,method}})
}
function blocked(p,pattern=/Methodology/) {
  const {conflict} = measurementReview(p)
  assert.match(conflict,pattern)
  assert.throws(()=>snapshot(p),{message:conflict})
}
function clean(p) {
  assert.equal(measurementReview(p).conflict,'')
  return snapshot(p)
}

for (const [kind,header,values] of [
  ['signal','snr','dB,27.6'],
  ['latency','sensors,packets_sent,median_latency','ms,9,263,12.40'],
]) {
  test(kind+' identical readings cannot conceal a moved row or switched run',()=>{
    const rows = names=>csv(kind,'log_id,run_id,unit,'+header+'\n'+
      names.map(name=>'CALIB,'+name+','+values).join('\n'))
    const before = rows(['Alpha','Beta','UNSELECTED'])
    const after = rows(['Beta','Alpha','UNSELECTED'])
    const log = {...before[0],run:'Alpha'}
    const original = acceptCheckedNotes(approve(project(claim,log.reading,log)))
    assert.match(clean(original).sections[2].body,/Run Alpha · CSV row 2/)
    for (const [source,run] of [[after[1],'Alpha'],[before[1],'Beta']]) {
      const draft = approve(revise(original,{log:{...source,run}}))
      assert.deepEqual(suggestionReading(draft),log.reading)
      blocked(draft)
      const checked = acceptCheckedNotes(draft)
      blocked(checked)
      const fixed = clean(editSection(checked,'method',claim.replace('Alpha',run).replace('row 2','row 3')))
      assert.doesNotMatch(JSON.stringify(fixed),/UNSELECTED|row 2/)
      assert.equal(fixed.sections[2].body.split('Student log').length,2)
      assert.match(fixed.sections[2].body,/CSV row 3$/)
      assert.doesNotThrow(()=>clean(approve(revise(checked,{log}))))
    }
  })
}

test('explicit references use exact case-sensitive IDs and row numbers, not prefixes or bare counts',()=>{
  const log = {id:'CALIB-A',recordedRun:'R7_v2',run:'R7_v2',unit:'dB',reading:signal('3'),csvRow:2,csvLastRow:3}
  const p = project('An observation.',log.reading,log)
  const updated = approve(revise(p,{log:{...log,id:'NEW',recordedRun:'R8',run:'R8',csvRow:3}}))
  for (const text of [
    'RUN ID: R7_v2.', 'Run “R7_v2”.', 'Log ID = CALIB-A.', 'CSV row #2.',
    'Run R8 from CALIB-A, CSV row 3.',
    'Measurements came from run R7_v2.', 'Checked from log CALIB-A.', 'Taken from CSV row 2.',
  ]) blocked(editSection(updated,'method',text))
  for (const text of [
    'run R7_v20, log CALIB-A-2, CSV row 20.', 'Run r7_v2, log calib-a.',
    'I tested 2 files and used row 2 of a table.', 'Run R8 from NEW, CSV row 3.',
  ]) clean(editSection(updated,'method',text))
  blocked(editSection(updated,'next','We used log CALIB-A.'),/Conclusion/)
  const sameRow = approve(revise(p,{log:{...log,recordedRun:'R8',run:'R8'}}))
  blocked(editSection(sameRow,'method','Run ID: R7_v2, CSV row 2.'))
  clean(editSection(sameRow,'method','Run ID: R8, CSV row 2.'))
  blocked(editSection(approve(revise(p,{log:undefined})),'method','Run R7_v2.'))
  const fresh = approve(revise(updated,{description:'A different experiment.'}))
  clean(editSection(fresh,'method','I measured run R7_v2.'))
})

test('malformed runtime entries leave gaps without crashing or saving invalid history',()=>{
  const reading = signal('3')
  const badLog = {id:'CALIB',run:'A',recordedRun:'A',unit:'dB'}
  const p = approve(project('A test.',reading,badLog))
  assert.ok(p.sections[2].gap)
  assert.equal(p.sourceHistory,undefined)
  assert.throws(()=>suggestionReading(p))
  for (const malformed of [{kind:'signal'}, {kind:'missing',values:{db:'3'}}]) {
    const next = revise(project('A test.',malformed),{reading})
    assert.equal(next.partialHistory,undefined)
    clean(approve(next))
  }
})

for (const reading of [signal('-1.2500'),latency('3','102','7.34')]) {
  test(reading.kind+' source labels support ordinary English phrasing while unrelated text stays silent',()=>{
    const original = {id:'LAB_A',run:'Alpha',recordedRun:'Alpha',csvRow:2,csvLastRow:3,
      unit:reading.kind==='signal'?'dB':'ms',reading}
    const p = acceptCheckedNotes(approve(project('A test.',reading,original)))
    const replaced = patch => acceptCheckedNotes(approve(revise(p,{log:{...original,...patch}})))
    for (const [patch,claims] of [
      [{csvRow:3},[
        'I used CSV row 2.', 'CSV row #2.', 'CSV row: 2.', 'The CSV row was 2.',
        'I used row 2 of the CSV.', 'I used CSV row number 2.', 'I used CSV row No. 2.',
        'I used row 2 in the CSV file.', 'The CSV row number is 2.',
      ]],
      [{run:'Beta',recordedRun:'Beta'},[
        'I used run Alpha.', 'I used run ID: Alpha.', 'The run ID was Alpha.',
        'My run was Alpha.', 'Run #Alpha.', 'I used Run (Alpha).', 'The run is Alpha.',
      ]],
      [{id:'LAB_B'},[
        'I used log LAB_A.', 'I used log ID: LAB_A.', 'The log ID was LAB_A.',
        'I took this reading from LAB_A.', 'I used run Alpha from LAB_A.', 'The log is LAB_A.',
      ]],
    ]) {
      const next = replaced(patch)
      for (const claim of claims) blocked(editSection(next,'method',claim))
    }
    const other = replaced({id:'LAB_B',run:'Beta',recordedRun:'Beta',csvRow:3})
    for (const claim of [
      'CSV row 20.', 'Run AlphaB.', 'Run alpha.', 'Run Alph.', 'Log LAB_A2.',
      'Row 2 of a table.', 'I performed 2 runs.', 'Alpha and LAB_A were used as labels.',
      'CSV row 2a.', 'CSV row 2.5.', 'Run Alpha-2.', 'Reading from LAB_A_2.',
      'I counted 2 rows in the CSV.', 'I selected run Beta from LAB_B, row 3 of the CSV.',
    ]) {
      const updated = editSection(other,'method',claim)
      assert.equal(measurementReview(updated).uncertain.size,0,claim)
      clean(updated)
    }
  })
}

test('articles in ordinary prose do not imply a retired log with the same short ID',()=>{
  for (const id of ['a','an','the']) {
    const log = {id,recordedRun:'Beta',run:'Beta',unit:'dB',reading:signal('9')}
    const p = approve(project('A test.',log.reading,log))
    const changed = approve(revise(p,{log:{...log,id:'b'}}))
    clean(editSection(changed,'method','I recorded run Beta from '+id+' new test.'))
    blocked(editSection(changed,'method','I recorded run Beta from '+id+'.'))
    blocked(editSection(changed,'method','I used log '+id+' for this reading.'))
  }
})

test('approved manual source changes matter, intermediate ID keystrokes do not',()=>{
  const log = {id:'TEST',recordedRun:'ABC',run:'ABC',unit:'dB',reading:signal('9')}
  const p = approve(project('I checked run ABC.',log.reading,log))
  let changed = p
  for (const id of ['A','AB','ABC2']) changed = revise(changed,{log:{...log,recordedRun:id,run:id}})
  blocked(approve(changed))
  clean(editSection(approve(changed),'method','I checked run AB against run ABC2.'))
})

test('grouped packet counts and small or signed measurements stay tied to the correct role',()=>{
  const packet = sent => ({kind:'delivery',values:{sent,received:'800'}})
  for (const [old,next,obsolete,corrected] of [
    [packet('1200'),packet('1300'),'1,200 packets were sent in this test.','1,300 packets were sent in this test.'],
    [booking('0.015'),booking('0.025'),'The response time was .015 ms.','The response time was .025 ms.'],
    [booking('0.015'),booking('0.025'),'The median was 1.5e-2 ms.','The median was 2.5e-2 ms.'],
    [signal('-0.015'),signal('1'),'SNR was −1.5E−2 dB.','Output SNR was 1 dB.'],
    [signal('0.0150'),signal('0.015'),'SNR (dB)\n+1.50e-2','SNR (dB)\n1.5e-2'],
    [booking('0.0150'),booking('0.015'),'The response was .0150 ms.','The response was .015 ms.'],
    [signal('-1200.50'),signal('-1200.5'),'SNR was -1,200.50 dB.','SNR was -1,200.5 dB.'],
  ]) {
    const p = approve(revise(project(obsolete,old),{reading:next}))
    blocked(p)
    clean(editSection(p,'method',corrected))
  }
  const other = approve(revise(project('I tested 1,200 forms.',packet('1200')),{reading:packet('1300')}))
  clean(other)
  assert.ok(measurementReview(other).uncertain.size)
  const huge = '9'.repeat(2000)
  const zero = project('Response time was 1e-'+huge+' ms.',booking('0'))
  clean(approve(revise(zero,{reading:booking('1')})))
  for (const invalid of ['.015','1.5e-2','1,200']) assert.ok(readingIssue(booking(invalid)))
})

test('valid fields of partial readings are retired only on replacement, with per-field precision',()=>{
  const [source] = csv('latency','log_id,run_id,unit,sensors,packets_sent,median_latency\nTEST,P2,ms,11,308,12.50')
  for (const ms of ['12.05','12.5000']) {
    const p = project('The median packet latency was '+ms+' ms.',latency('','308',ms),{...source,run:'P2'})
    for (const start of [p,approve(p)]) {
      const checked = acceptCheckedNotes(approve(revise(start,{reading:source.reading})))
      blocked(checked)
      assert.deepEqual(checked.readingHistory,[source.reading])
      clean(editSection(checked,'method','308 packets were sent. The median packet latency was 12.50 ms.'))
    }
  }
  const first = project('Latency was 1 ms.',latency('','',''))
  const typed = revise(revise(first,{reading:latency('','','1')}),{reading:latency('','','12')},'typing')
  const edited = revise(typed,{reading:source.reading})
  clean(approve(edited))
  blocked(editSection(approve(edited),'method','Latency was 12 ms.'))
  clean(editSection(approve(revise(edited,{description:'A new trial.'})),'method','Latency was 12 ms.'))
})
