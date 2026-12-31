import test from 'node:test'
import assert from 'node:assert/strict'
import { start, revise, approve, acceptCheckedNotes, draftReview, editSection, snapshot } from '../src/report.ts'
import { logUnit } from '../src/evidence.ts'

function project(reading, method, run='R_4-A') {
  const log = {id:'TRIAL', run, recordedRun:run, unit:logUnit(reading.kind), reading}
  const p = revise(start(),{title:'Synthetic test', description:'A controlled experiment.'})
  return revise(p,{reading,log,answers:{...p.answers,method}})
}
const signal = {kind:'signal', values:{db:'-12.50'}}
const packets = sent => ({kind:'delivery',values:{sent,received:'900'}})

function blocked(p, target='method') {
  const {conflict,target:where} = draftReview(p)
  assert.ok(conflict)
  assert.equal(where.id,target)
  assert.throws(()=>snapshot(p),{message:conflict})
}

test('a first-entry mismatch pauses both exports while leaving the source and text editable',()=>{
  const method = 'Run ID: R_4-A, output SNR was -11.2 dB.'
  const proposed = approve(project(signal,method))
  blocked(proposed)
  const accepted = acceptCheckedNotes(proposed)
  blocked(accepted)
  assert.equal(accepted.sections[1].body,method)
  const repaired = editSection(accepted,'method','The SNR for run R_4-A was -12.50 dB.')
  assert.match(snapshot(repaired).sections[2].body,/Student log · TRIAL · Run R_4-A/)
  blocked(editSection(repaired,'results','Output SNR = 20 dB for run R_4-A.'),'results')
  blocked(editSection(repaired,'next','Repeat run R_4-A. Its output SNR was 11 dB.'),'next')
})

test('a named run uses the correct measurement, subject and unit',()=>{
  for (const [reading,method] of [
    [signal,'For run “R_4-A”, output signal-to-noise ratio was −1.35e1 dB.'],
    [signal,'Run R_4-A: SNR (dB)\n-15.2'],
    [signal,'We recorded 13 dB output SNR for run R_4-A.'],
    [signal,'For run R_4-A the output SNR was -12.50 ms.'],
    [{kind:'booking',values:{ms:'33.5'}},'Run #R_4-A recorded a median response time of 12 milliseconds.'],
    [{kind:'latency',values:{sensors:'8',sent:'347',ms:'6.25'}},'Run R_4-A: 7 sensors sent 347 packets.'],
    [packets('1000'),'Run R_4-A: 1000 packets sent, 901 received.'],
  ]) blocked(acceptCheckedNotes(approve(project(reading,method))))
})

test('adjacent run headings and sentences cover the next reading without crossing into another run',()=>{
  for (const [reading,claim] of [
    [signal,'Output SNR = 13.5 dB.'],
    [{kind:'booking',values:{ms:'17.00'}},'Median booking response time = 13.5 ms.'],
  ]) {
    for (const prefix of ['Run R_4-A:\n','For run R_4-A, I checked the output. The ']) {
      blocked(approve(project(reading,prefix+claim)))
    }
    const other = 'Run R_4-A:\nRun R_4-A2: '+claim
    assert.doesNotThrow(()=>snapshot(approve(project(reading,other))))
  }
})

test('unrelated measurements, other runs, plans and exact values still export',()=>{
  for (const method of [
    'Run R_4-A2 had SNR of 20 dB. Run r_4-A had SNR of 12 dB.',
    'For run R_4-A, input SNR was 4 dB and output SNR was -12.50 dB.',
    'Run R_4-A had 4 dB input SNR and -12.50 dB output SNR.',
    'Run R_4-A had a PSNR of 31 dB. Its SNR was -12.50 dB.',
    'Run R_4-A used 17 samples. The target SNR was 25 dB.',
    'Run R_4-A: SNR = -12.50 dB. Run R_4-B: SNR = 13 dB.',
    'For run R_4-A, I used a 3 ms timer and compared 23 files.',
    'Run R_4-A used Python 3.12 and 12.5 sample images per second.',
  ]) assert.doesNotThrow(()=>snapshot(acceptCheckedNotes(approve(project(signal,method)))),method)
  const p = project(packets('1000'),'Run R_4-A: 1,000 packets sent, 900 received. We received 94 consent forms.')
  assert.doesNotThrow(()=>snapshot(acceptCheckedNotes(approve(p))))
})

test('a comparison threshold is distinct from a reported value on the same run',()=>{
  for (const [reading,metric,unit,threshold] of [
    [{kind:'signal',values:{db:'45.8'}},'output SNR','dB','20 dB minimum SNR'],
    [{kind:'booking',values:{ms:'45.8'}},'median response time','ms','75 ms maximum response time'],
  ]) {
    const method = 'Run K7: the '+metric+' was 45.8 '+unit+'. We checked the '+threshold+'.'
    const p = acceptCheckedNotes(approve(project(reading,method,'K7')))
    assert.equal(snapshot(p).sections[1].body,method)
    blocked(editSection(p,'method',method.replace('45.8','40.2')))
  }
})

test('a separate threshold in the same sentence cannot hide a conflicting observed value',()=>{
  for (const [reading,claim] of [
    [{kind:'signal',values:{db:'45.8'}},'Run K7: we measured 45.8 dB output SNR which exceeded the 20 dB minimum SNR.'],
    [{kind:'booking',values:{ms:'45.8'}},'Run K7: 45.8 ms median response time was below the 75 ms maximum response time.'],
  ]) {
    const p = acceptCheckedNotes(approve(project(reading,claim,'K7')))
    assert.equal(snapshot(p).sections[1].body,claim)
    blocked(editSection(p,'method',claim.replace('45.8','40.2')))
  }
})

test('retired South Asian and Western grouped counts are checked by role even without a log',()=>{
  for (const [old,grouped] of [['120000','1,20,000'],['120000','120,000'],['12345678','1,23,45,678']]) {
    const p = approve(revise(project(packets(old),'We sent '+grouped+' packets.'),{log:undefined}))
    const current = approve(revise(p,{reading:packets('130000')}))
    blocked(current)
    assert.doesNotThrow(()=>snapshot(editSection(current,'method','We sent 1,30,000 packets after testing '+grouped+' files.')))
  }
})
