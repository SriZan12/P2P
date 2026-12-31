import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptCheckedNotes, acceptResults, approve, editSection, measurementReview, revise, snapshot, start, suggestionReading, useSuggestion } from '../src/report.ts'
import { parseLogCsv } from '../src/logCsv.ts'
import { readingNotes, readingIssue } from '../src/measurements.ts'

const latency = ms => ({kind:'latency', values:{sensors:'3', sent:'120', ms}})
const verified = '3 sensors sent 120 packets. The median packet latency was 42 ms.'
const result = p => p.sections.find(s => s.id === 'results')
const signalReading = db => ({kind:'signal',values:{db}})

function brief(reading, program = 'BCA') {
  const p = revise(start(), {program, semester:program === 'BCA' ? '8th Semester' : '7th Semester',
    title:'Synthetic network', description:'A simulated network. I measured 400 packets.'})
  return revise(p, {reading})
}

function withMethod(p,method) {
  return revise(p,{answers:{...p.answers,method}})
}

function checkStaleMethod(p,corrected) {
  const {conflict} = measurementReview(p)
  assert.match(conflict,/Methodology/)
  assert.throws(() => snapshot(p),{message:conflict})
  const fixed = editSection(p,'method',corrected)
  assert.equal(measurementReview(fixed).conflict,'')
  assert.equal(snapshot(fixed).sections[1].body,corrected)
}

test('BCA signal correction protects both downloads before or after approval for CSV and manual sources', () => {
  const csv = 'log_id,run_id,unit,snr\nSCANS,Z7,dB,23.9'
  const imported = parseLogCsv('signal',new TextEncoder().encode(csv))
  const {csvRow,...manual} = imported
  const method = 'For run Z7 the output signal-to-noise ratio was 18.4 dB.'
  for (const source of [manual,imported]) {
    for (const approved of [false,true]) {
      const p = withMethod(brief(signalReading('18.4')),method)
      const pending = revise(p,{log:{...source,run:'Z7'}})
      const changed = revise(approved ? approve(pending) : pending,{reading:signalReading('23.9')})
      const accepted = acceptCheckedNotes(approve(changed))
      assert.equal(accepted.sections[1].body,method)
      assert.match(result(accepted).body,/23\.9 dB/)
      checkStaleMethod(accepted,method.replace('18.4','23.9'))
    }
  }
})

test('CSIT delivery correction from 1 to 0 received leaves 1 sent valid after accepting a suggestion', () => {
  const csv = 'log_id,run_id,unit,packets_sent,packets_received\nTEST,T4,packets,1,0'
  const log = {...parseLogCsv('delivery',new TextEncoder().encode(csv)),run:'T4'}
  const before = {kind:'delivery',values:{sent:'1',received:'1'}}
  const method = 'For run T4, 1 packet was sent. 1 packet was received.'
  for (const approved of [false,true]) {
    const p = revise(withMethod(brief(before,'BSc CSIT'),method),{log})
    const changed = revise(approved ? approve(p) : p,{reading:log.reading})
    const accepted = acceptResults(approve(changed),'Of the 1 packet sent, 0 were received.')
    checkStaleMethod(accepted,'For run T4, 1 packet was sent. 0 packets were received.')
  }
})

test('manual corrections, clears, metric switches and log removal retain earlier complete student readings', () => {
  const method = 'Median latency was 33.670 ms.'
  const p = withMethod(brief(latency('33.67')),method)
  const log = {id:'TEST',run:'Z7',recordedRun:'Z7',unit:'ms',reading:latency('8.700')}
  const withLog = revise(p,{log})
  const noLog = revise(withLog,{log:undefined})
  for (const change of [
    revise(p,{reading:latency('8.700')}),
    revise(p,{reading:undefined}),
    revise(p,{reading:latency('')}),
    revise(p,{reading:signalReading('18.4')}),
    revise(noLog,{reading:latency('8.700')}),
    revise(revise(withLog,{reading:log.reading}),{log:undefined}),
  ]) checkStaleMethod(approve(change),'I ran version 33.670 of this simulation.')
  const booking = ms => ({kind:'booking',values:{ms}})
  const old = withMethod(brief(booking('180')),'The response time was 180.0 ms.')
  const current = approve(revise(old,{reading:booking('168')}))
  checkStaleMethod(current,'I made 180 requests. The response time was 168 ms.')
})

test('a single edit remembers its initial reading, never numeric typing prefixes or incomplete inputs', () => {
  const first = revise(brief(latency('42')),{reading:latency('3')},'replace')
  const second = revise(first,{reading:latency('35')},'typing')
  const final = revise(second,{reading:latency('350')},'typing')
  assert.deepEqual(final.readingHistory,[latency('42')])
  const p = approve(withMethod(final,'I set 3 ms and 35 ms timers. Median latency was 350 ms.'))
  assert.doesNotThrow(() => snapshot(p))
  checkStaleMethod(editSection(p,'method','Median latency was 42 ms.'),'Median latency was 350 ms.')
  const incomplete = revise(brief(latency('')),{reading:latency('350')})
  assert.equal(incomplete.readingHistory?.length ?? 0,0)
  const duplicate = approve(revise(revise(p,{reading:latency('42')}),{reading:latency('350')}))
  assert.deepEqual(duplicate.readingHistory,[latency('42'),latency('350')])
  assert.equal(revise(duplicate,{description:'A different project.'}).readingHistory,undefined)
})

test('precision-only changes block the superseded spelling by role and preserve corrected or unrelated text', () => {
  for (const [make,from,to,oldText,newText] of [
    [latency,'12.000000','12','Median latency was 12.000000 ms.','I ran 12 trials. Median latency was 12 ms.'],
    [latency,'12.000000','12','Median latency was +12.000000 ms.','Median latency was +12 ms.'],
    [latency,'0.00','0','Median latency was 00.00 ms.','Median latency was 0 ms.'],
    [latency,'12','12.000000','Latency (ms)\n12','I ran 12 trials. Latency (ms)\n12.000000'],
    [latency,'12.000000','12','The median was 12.000000\nms.','The median was 12\nms.'],
    [signalReading,'-12.00','-12','Output SNR (dB)\n−12.00','Output SNR (dB)\n−12'],
    [signalReading,'-12','-5','The result was −12.00\ndB.','The result was −5\ndB.'],
    [signalReading,'-4','-4.0','The SNR was −4 dB.','The SNR was −4.0 dB.'],
  ]) {
    for (const approved of [false,true]) {
      const p = withMethod(brief(make(from)),oldText)
      const next = approve(revise(approved ? approve(p) : p,{reading:make(to)}))
      checkStaleMethod(next,newText)
    }
  }
})

test('BCA results retain approved evidence until acceptance and leave other edits alone', () => {
  const p = brief(latency('42'))
  assert.throws(() => suggestionReading(p))
  assert.equal(useSuggestion(p, 'results'), p)
  const draft = editSection(approve(p), 'method', 'I tested three devices.')
  assert.deepEqual(suggestionReading(draft), p.reading)
  assert.equal(snapshot(draft).sections[2].body, readingNotes(p.reading))
  assert.doesNotMatch(JSON.stringify(snapshot(draft)), /400 packets/)
  const accepted = acceptResults(draft, verified)
  assert.equal(snapshot(accepted).sections[2].body, verified)
  assert.equal(snapshot(accepted).sections[1].body, 'I tested three devices.')
  assert.equal(result(accepted).accepted, true)
  assert.throws(() => suggestionReading(accepted))
  assert.throws(() => acceptResults(accepted, verified))
})

test('CSIT results follow the renamed section and respect manual edits', () => {
  const p = brief({kind:'delivery', values:{sent:'100', received:'73'}}, 'BSc CSIT')
  const outline = p.outline.map(s => s.id === 'results' ? {...s,heading:'Packets'} : s).reverse()
  const draft = approve(revise(p,{outline}))
  const text = 'Of the 100 packets sent, 73 were received.'
  assert.deepEqual(snapshot(acceptResults(draft, text)).sections[1], {heading:'Packets',body:text})
  const manual = editSection(draft, 'results', 'My own wording.')
  assert.throws(() => acceptResults(manual,text))
  assert.equal(snapshot(manual).sections[1].body, 'My own wording.')
  assert.equal(result(editSection(acceptResults(draft,text), 'results', 'Rewritten')).accepted, false)
  assert.throws(() => suggestionReading(approve(revise(p, {outline:outline.filter(s => s.id !== 'results')}))))
})

test('incomplete or skipped readings retain a targeted gap with no manual or generated fallback', () => {
  for (const reading of [latency(''), {kind:'booking', values:{ms:''}}]) {
    const p = brief(reading)
    const draft = approve(revise(p, {answers:{...p.answers, results:'Hidden notes'}}))
    assert.ok(result(draft).gap)
    assert.ok(readingIssue(reading))
    assert.ok(result(draft).body.includes(readingIssue(reading)))
    assert.match(result(draft).body, /\[Add details\./)
    assert.doesNotMatch(JSON.stringify(snapshot(draft)), /Hidden notes|400 packets|42 ms/)
    assert.throws(() => suggestionReading(draft))
    assert.throws(() => acceptResults(draft, verified))
    assert.equal(result(approve(revise(draft, {reading:undefined}))).body, 'Hidden notes')
  }
})

test('rejects swapped sensors and packets, stale approval and obsolete results after a 42 to 35 ms change', () => {
  const draft = approve(brief(latency('42')))
  assert.throws(() => acceptResults(draft, '120 sensors sent 3 packets. The median packet latency was 42 ms.'))
  assert.throws(() => suggestionReading({...draft, reading:latency('35')}))
  const changed = revise(acceptResults(draft,verified), {reading:latency('35')})
  assert.throws(() => snapshot(changed))
  assert.throws(() => acceptResults(changed, verified))
  const updated = approve(changed)
  assert.equal(snapshot(updated).revision, 2)
  assert.equal(result(updated).body, readingNotes(latency('35')))
  assert.doesNotMatch(JSON.stringify(snapshot(updated)), /42/)
  assert.throws(() => acceptResults(updated, verified))
  assert.equal(revise(updated, {title:'Another test'}).reading, undefined)
  assert.equal(revise(updated, {description:'A different experiment.'}).reading, undefined)
  assert.throws(() => suggestionReading(approve(brief(undefined))))
})

test('the sensor subject and the packets sent have separate roles in the same sentence', () => {
  const reading = (sensors,sent) => ({kind:'latency',values:{sensors,sent,ms:'17'}})
  const prior = brief(reading('41','83'))
  const current = approve(revise(prior,{reading:reading('2','83')}))
  for (const claim of [
    'Of the sensors, 41 sent 83 packets in total.',
    'Sensors: 41 transmitted 83 packets.',
    'Sensors = 41 sent 83 packets.',
    '41 of the sensors sent 83 packets.',
  ]) checkStaleMethod(editSection(current,'method',claim),claim.replace('41','2'))
  const packets = 'Of the sensors, 41 packets were sent.'
  assert.doesNotThrow(() => snapshot(editSection(current,'method',packets)))
  const switched = approve(revise(prior,{reading:reading('2','41')}))
  checkStaleMethod(editSection(switched,'method','Of the sensors, 2 sent 83 packets.'),
    'Of the sensors, 2 sent 41 packets.')
  assert.doesNotThrow(() => snapshot(editSection(switched,'method',packets)))
})

test('measurements written in the brief cannot bypass corrections through the introduction', () => {
  for (const [description, reading, stale] of [
    ['Three sensors sent 120 packets. Median packet latency was 42 ms.', latency('35'), /42 ms/],
    ['An audio filter reduces background noise. Output signal-to-noise ratio: 18 dB.',
      {kind:'signal', values:{db:'16'}}, /18 dB/],
  ]) {
    const p = revise(revise(brief(undefined), {description}), {reading})
    assert.doesNotMatch(JSON.stringify(snapshot(approve(p))), stale)
    assert.match(result(approve(p)).body, /=/)
  }
})

test('mixed measurement sentences stay out of method and next-step suggestions after reapproval', () => {
  const method = 'I compared the sender and receiver logs.'
  const next = 'My next step is to test during peak traffic.'
  const description = [
    'A network simulation.', method, 'I used 3 sensors to send 120 packets with a median latency of 42 ms.',
    'A limitation was the latency of 42 ms.', next,
  ].join(' ')
  const p = revise(brief(undefined), {description})
  const answers = useSuggestion(useSuggestion(p,'method'),'next')
  const draft = approve(revise(answers, {reading:latency('42')}))
  const corrected = approve(revise(draft, {reading:latency('35')}))
  const report = snapshot(corrected)
  assert.doesNotMatch(JSON.stringify(report), /42 ms/)
  assert.equal(report.sections[1].body, method)
  assert.equal(report.sections[2].body, readingNotes(latency('35')))
  assert.equal(report.sections[3].body, next)
})

test('split brief measurements stay out of every section after correction, clearing and reapproval', () => {
  const delivery = received => ({kind:'delivery',values:{sent:'143',received}})
  const signal = db => ({kind:'signal',values:{db}})
  for (const [claim,make,from,to] of [
    ['143 packets were sent. 94 were received.',delivery,'94','117'],
    ['TX: 143. RX: 94.',delivery,'94','117'],
    ['143 packets were sent. 94 made it to the receiver.',delivery,'94','117'],
    ['I used a receiver that got 94 of 143.',delivery,'94','117'],
    ['94 arrived. A limitation was that 94 were delivered.',delivery,'94','117'],
    ['Median (ms): 16.4.',latency,'16.4','7.25'],
    ['We measured latency. It was 16.4.',latency,'16.4','7.25'],
    ['Latency (ms)\n16.4',latency,'16.4','7.25'],
    ['I used a logger. Output SNR (dB): -18.50.',signal,'-18.50','-6.75'],
  ]) {
    const description = 'A radio trial. I used Python 3.12. ' + claim + ' I would improve the interface.'
    const p = revise(brief(undefined),{description})
    const confirmed = useSuggestion(useSuggestion(p,'method'),'next')
    const original = approve(revise(confirmed,{reading:make(from)}))
    const changed = revise(original,{reading:make(to)})
    assert.throws(() => snapshot(changed))
    const revised = approve(changed)
    const cleared = approve(revise(revised,{reading:make('')}))
    for (const d of [revised,cleared]) {
      const text = snapshot(d).sections.map(s=>s.body).join(' ')
      assert.ok(!text.includes(from),claim+' leaked into '+text)
      assert.match(text,/A radio trial\./)
      assert.match(text,/I used Python 3\.12\./)
      assert.match(text,/I would improve the interface\./)
    }
    assert.equal(result(revised).body,readingNotes(make(to)))
    assert.match(result(cleared).body,/^\[Add details\./)
    assert.throws(() => suggestionReading(cleared))
  }
})

test('acceptance rejects an inferred sample size and preserves the actual sample in Methodology', () => {
  const reading = {kind:'latency',values:{sensors:'5',sent:'233',ms:'7.35'}}
  const method = 'I calculated the latency median using only the 189 packets that arrived.'
  const draft = editSection(approve(brief(reading,'BSc CSIT')), 'method', method)
  assert.throws(() => acceptResults(draft,'The median packet latency was 7.35 ms across 233 packets sent by 5 sensors.'))
  const safe = '5 sensors sent 233 packets. The median packet latency was 7.35 ms.'
  const contents = snapshot(acceptResults(draft,safe))
  assert.equal(contents.sections[1].body,method)
  assert.equal(contents.sections[2].body,safe)
})

test('obsolete values in student text require correction, without losing unrelated numbers or edits', () => {
  const original = approve(brief(latency('42')))
  const method = 'I used release 42. The median (ms) was 42.0.'
  const p = approve(revise(original,{reading:latency('35'),answers:{...original.answers,method}}))
  assert.equal(p.sections[1].body,method)
  assert.throws(()=>snapshot(p),/Methodology.*42/)
  const fixed = editSection(p,'method','I used release 42. The median (ms) was 35.')
  assert.equal(snapshot(fixed).sections[1].body,'I used release 42. The median (ms) was 35.')
  const later = approve(revise(p,{reading:latency('')}))
  assert.throws(()=>snapshot(later),/Methodology.*42/)
  assert.throws(()=>snapshot(editSection(fixed,'next','We measured latency. It was 42.')),/Conclusion.*42/)
  assert.throws(()=>snapshot(editSection(fixed,'intro','The first response took 42ms.')),/Introduction.*42/)
  assert.doesNotThrow(()=>snapshot(editSection(fixed,'intro','The second response took 142 ms.')))
  assert.doesNotThrow(()=>snapshot(approve(revise(p,{reading:latency('42.00')}))))
})

test('a retired delivery count is checked by role, including zero, after a clear', () => {
  const d = received=>({kind:'delivery',values:{sent:'143',received}})
  const past = approve(brief(d('0')))
  const cleared = approve(revise(past,{reading:d('')}))
  const updated = approve(revise(cleared,{reading:d('117')}))
  for (const draft of [cleared,updated]) {
    assert.throws(()=>snapshot(editSection(draft,'results','0 were received.')),/Results.*0/)
    assert.doesNotThrow(()=>snapshot(editSection(draft,'method','I used 0 retries and checked 143 packets.')))
  }
})

test('a count can change roles without blocking the corrected text or an unrelated count', () => {
  const counts = (sent,received)=>({kind:'delivery',values:{sent,received}})
  const old = approve(brief(counts('120','73')))
  const current = approve(revise(old,{reading:counts('150','120')}))
  const sentence = 'Of the 150 packets sent, 120 were received.'
  const accepted = acceptResults(current,sentence)
  const touched = editSection(accepted,'results',sentence+' ')
  assert.deepEqual(snapshot(touched),snapshot(accepted))
  const swapped = editSection(accepted,'results','Of the 120 packets sent, 150 were received.')
  assert.throws(()=>snapshot(swapped),/Results.*120/)
  const timing = approve(revise(approve(brief(latency('42'))),{reading:latency('35')}))
  for (const text of ['I measured the latency with 42 trials.', 'I ran 42 trials and measured 35 ms.']) {
    assert.equal(snapshot(editSection(timing,'method',text)).sections[1].body,text)
  }
})

test('numeric sentences after completed method statements keep their numbers and original role', () => {
  const method = 'I compared the sent and received logs.'
  const observation = '3 Python scripts checked the logs.'
  const p = revise(brief(undefined),{description:method+' '+observation})
  const draft = snapshot(approve(useSuggestion(p,'method')))
  assert.ok(draft.sections[0].body.includes(observation))
  assert.equal(draft.sections[1].body,method)
})

test('a delivery verb elsewhere cannot turn a version or number of forms into a packet count', () => {
  const methods = [
    'I used Python 3.12 to compare the sent and received logs.',
    'I used 12 survey forms received by email.',
    'I compared the data after we received 94 consent forms.',
  ]
  const p = revise(brief(undefined),{description:methods.join(' ')+' 143 packets were sent. 94 were received.'})
  const delivery = received=>({kind:'delivery',values:{sent:'143',received}})
  const original = approve(revise(useSuggestion(p,'method'),{reading:delivery('94')}))
  const revised = approve(revise(original,{reading:delivery('117')}))
  assert.equal(snapshot(revised).sections[1].body,methods.join(' '))
  const other = editSection(revised,'method','We received 94 consent forms.')
  assert.equal(snapshot(other).sections[1].body,'We received 94 consent forms.')
  for (const claim of ['We received 94 packets.','We received 94.','94 were received.','RX: 94.']) {
    assert.throws(()=>snapshot(editSection(other,'method',claim)),/Methodology.*94/)
  }
})
