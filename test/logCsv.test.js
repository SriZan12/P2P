import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CSV_BYTES, parseLogCsv, parseLogRows, sampleCsv, sampleRunsCsv } from '../src/logCsv.ts'
import { logIssue, reviewEvidence } from '../src/evidence.ts'
import { acceptCheckedNotes, acceptResults, approve, editSection, revise, snapshot, start, suggestionReading } from '../src/report.ts'

const encode = text => new TextEncoder().encode(text)
const parse = (kind,text) => parseLogCsv(kind,encode(text))
const signal = 'log_id,run_id,unit,snr\nCOLOR-A,C5,dB,27.6'
const latency = 'log_id,run_id,unit,sensors,packets_sent,median_latency\nSENSOR-B,L5,ms,9,263,12.40'
const delivery = 'log_id,run_id,unit,packets_sent,packets_received\nBENCH-A,R7,packets,162,89'
const booking = 'log_id,run_id,unit,median_response\nBOOK-A,B5,ms,184.5'

test('each template maps a single row to named roles without retaining the CSV or supplying the intended run', () => {
  for (const [kind, csv, id, recordedRun, unit, values] of [
    ['signal',signal,'COLOR-A','C5','dB',{db:'27.6'}],
    ['latency',latency,'SENSOR-B','L5','ms',{sensors:'9',sent:'263',ms:'12.40'}],
    ['delivery',delivery,'BENCH-A','R7','packets',{sent:'162',received:'89'}],
    ['booking',booking,'BOOK-A','B5','ms',{ms:'184.5'}],
  ]) {
    assert.equal(sampleCsv(kind),csv)
    for (const input of [csv,csv+'\n','\ufeff'+csv.replace('\n','\r\n')+'\r\n']) {
      assert.deepEqual(parse(kind,input), {id,recordedRun,unit,reading:{kind,values},csvRow:2})
    }
  }
})

test('signed dB, zeros, reported precision and valid IDs survive unchanged', () => {
  const id = '9_a-'+'B'.repeat(28)
  const source = parse('signal',signal.replace('27.6','-4.000').replace('COLOR-A',id))
  assert.equal(source.id,id)
  assert.equal(source.reading.values.db,'-4.000')
  assert.equal(parse('delivery',delivery.replace('89','0')).reading.values.received,'0')
  assert.equal(parse('booking',booking.replace('184.5','0.00')).reading.values.ms,'0.00')
})

test('reject oversized, malformed UTF-8, control characters, whitespace, quotes and ambiguous rows', () => {
  assert.equal(MAX_CSV_BYTES,4096)
  assert.throws(() => parseLogCsv('signal',new Uint8Array(4097)),/4096|4,096|4 KB/)
  assert.throws(() => parseLogCsv('signal',new Uint8Array([...encode(signal),0xc3])),/UTF-8/)
  const [header,row] = signal.split('\n')
  for (const text of [
    '',header,header+'\n',signal+'\n'+row,signal+'\n\n',signal+'\r\n\r\n','\n'+signal,
    header+'\n\n'+row, header+'\r'+row, signal+'\r', '\ufeff\ufeff'+signal,
    ...[' ', '\t', '\r', '\0', '\u001f', '\u007f', '\u00a0', '\ufeff', '"', "'"].map(c=>header+'\n'+c+row),
    signal.replace('C5','"C5"'), signal.replace('C5','"C\n5"'), signal.replace('C5','C5 '),
  ]) assert.throws(() => parse('signal',text))
})

test('reject wrong metrics, changed headers, field-count errors, unsafe identifiers and invalid measurements', () => {
  for (const text of [
    booking,signal.replace('snr','SNR'),signal.replace('snr','unit'),signal.replace('snr','snr,snr'),
    signal.replace('run_id,unit','unit,run_id'),signal.replace('COLOR-A,',''),signal+',',
    signal.replace('dB','db'),signal.replace('C5',''),signal.replace('COLOR-A','A'.repeat(33)),
    ...['=A1','-A','_A','@A','1/1','A.B','ने'].map(id=>signal.replace('C5',id)),
    ...['','1e2','2.','9999999999','-0.1234567','NaN','+12','07','1,8'].map(v=>signal.replace('27.6',v)),
  ]) assert.throws(() => parse('signal',text))
  assert.throws(() => parse('latency',latency.replace('9,263','263,9')))
  assert.throws(() => parse('latency',latency.replace('ms','s')))
  assert.throws(() => parse('delivery',delivery.replace('162,89','89,162')))
  assert.throws(() => parse('delivery',delivery.replace('89','0.5')))
  assert.throws(() => parse('booking',booking.replace('184.5','-1')))
})

test('validation errors never quote untrusted field values', () => {
  for (const field of ['snr','dB','C5','COLOR-A','27.6']) {
    assert.throws(() => parse('signal',signal.replace(field,'PRIVATE_FIXTURE.')), error =>
      error instanceof Error && !!error.message && !error.message.includes('PRIVATE_FIXTURE'))
  }
})

function draft(reading,log,program='BCA') {
  const project = revise(start(),{program,semester:program==='BCA'?'8th Semester':'7th Semester',
    title:'Synthetic measurement',description:'A simulated test.'})
  return approve(revise(project,{reading,log}))
}

test('BCA signal trace requires acceptance, disappears on manual edit and resets on a source-only change', () => {
  const log = {...parse('signal',signal),run:'C5'}
  const reading = {kind:'signal',values:{db:'27.6'}}
  const p = draft(reading,log)
  assert.deepEqual(suggestionReading(p),reading)
  assert.doesNotMatch(JSON.stringify(snapshot(p)),/COLOR-A|CSV row/)
  const accepted = acceptCheckedNotes(p)
  const locator = 'Student log · COLOR-A · Run C5 · CSV row 2'
  assert.equal(snapshot(accepted).sections[2].body,'Output signal-to-noise ratio = 27.6 dB\n'+locator)
  assert.equal(JSON.stringify(snapshot(accepted)).split(locator).length,2)
  assert.doesNotMatch(JSON.stringify(snapshot(editSection(accepted,'results','Edited result.'))),/COLOR-A|CSV row/)
  const changed = revise(accepted,{log:{...parse('signal',signal.replace('COLOR-A','COLOR-B')),run:'C5'}})
  assert.throws(() => snapshot(changed))
  assert.equal(changed.revision,2)
  assert.doesNotMatch(JSON.stringify(snapshot(approve(changed))),/COLOR-|CSV row/)
  const {csvRow,...manual} = log
  const manualDraft = revise(accepted,{log:manual})
  assert.throws(() => snapshot(manualDraft))
  assert.equal(snapshot(acceptCheckedNotes(approve(manualDraft))).sections[2].body,
    'Output signal-to-noise ratio = 27.6 dB\nStudent log · COLOR-A · Run C5')
})

test('CSIT keeps the intended run independent, blocks mismatches and links only accepted matching prose', () => {
  const log = {...parse('latency',latency),run:'L5'}
  const reading = {kind:'latency',values:{sensors:'9',sent:'263',ms:'12.40'}}
  const text = '9 sensors sent 263 packets. The median packet latency was 12.40 ms.'
  for (const [run,ms] of [['','12.40'],['l5','12.40'],['L5','12.4'],['L5','']]) {
    const p = draft({...reading,values:{...reading.values,ms}},{...log,run},'BSc CSIT')
    assert.throws(() => suggestionReading(p))
    assert.throws(() => acceptResults(p,text))
    assert.throws(() => acceptCheckedNotes(p))
    assert.match(snapshot(p).sections[2].body,/^\[Add details\./)
    assert.doesNotMatch(JSON.stringify(snapshot(p)),/SENSOR-B|CSV row/)
  }
  const p = draft(reading,log,'BSc CSIT')
  assert.equal(snapshot(acceptResults(p,text)).sections[2].body,
    text+'\nStudent log · SENSOR-B · Run L5 · CSV row 2')
})

test('invalid row markers cannot become valid manual or imported references', () => {
  const source = {...parse('delivery',delivery),run:'R7'}
  for (const csvRow of [0,1,3,'2',null,false]) {
    const log = {...source,csvRow}
    assert.ok(logIssue('delivery',log))
    assert.equal(reviewEvidence(log.reading,log).locator,'')
    assert.throws(() => acceptCheckedNotes(draft(log.reading,log)))
  }
})

test('multi-run templates retain the single-run samples, run order and precise recorded values', () => {
  for (const [kind,template,runs,index] of [
    ['signal',signal,['C4','C5','C6'],1],
    ['latency',latency,['L3','L4','L5'],2],
    ['booking',booking,['B4','B5','B6'],1],
    ['delivery',delivery,['R6','R7','R8'],1],
  ]) {
    const text = sampleRunsCsv(kind)
    const rows = parseLogRows(kind,encode('\ufeff'+text.replaceAll('\n','\r\n')+'\r\n'))
    assert.deepEqual(rows.map(row=>row.recordedRun),runs)
    assert.deepEqual(rows.map(row=>row.csvRow),[2,3,4])
    assert.deepEqual(rows[index],{...parse(kind,template),csvRow:index+2,csvLastRow:4})
    assert.deepEqual(parseLogRows(kind,encode(template)),[parse(kind,template)])
    assert.throws(()=>parse(kind,text))
  }
})

test('validate every run, reject ambiguous files and report physical row numbers without echoing data', () => {
  const three = signal+'\nSECRET,C6,dB,21\nSECRET,C7,dB,19'
  for (const [text,error] of [
    [three.replace('C7','C5'),/duplicate run ID.*row 4/i],
    [three.replace('C6','C5'),/duplicate run ID.*row 3/i],
    [three.replace('dB,21','ms,21'),/row 3.*units differ/i],
    [three.replace('dB,21','dB,"21"'),/row 3.*unquoted/i],
    [three.replace('C6','C 6'),/row 3/i],
    [three.replace('21','1e3'),/row 3/i],
    [three.replace('SECRET,C6,dB,21',''),/row 3/i],
    [three.replace('C7,dB','C7'),/row 4/i],
    [three+'\n\n',/row 5/i],
    [three.replace('COLOR-A','-BAD'),/row 2/i],
  ]) {
    assert.throws(()=>parseLogRows('signal',encode(text)),e=>
      error.test(e.message) && !/SECRET|COLOR-A|C[567]|BAD/.test(e.message))
  }
  const distinct = parseLogRows('signal',encode(three.replace('C7','c5')))
  assert.deepEqual(distinct.map(s=>s.recordedRun),['C5','C6','c5'])
  assert.throws(()=>parseLogRows('delivery',encode(delivery+'\nOTHER,T2,packets,1,2')),/row 3/i)
})

test('multi-run logs enforce the byte limit without an arbitrary smaller row cap', () => {
  const header = signal.split('\n')[0]
  const text = header+Array.from({length:378},(_,i)=>'\nA,'+i+',dB,0').join('')
  const input = text.replace('\nA,','\n'+'A'.repeat(1+MAX_CSV_BYTES-text.length)+',')
  assert.equal(encode(input).length,4096)
  assert.equal(parseLogRows('signal',encode(input)).at(-1).csvRow,379)
  assert.throws(()=>parseLogRows('signal',encode(input+'\n')),/4096/)
})

test('the selected physical row alone reaches accepted results and replacement always revokes approval', () => {
  const rows = parseLogRows('latency',encode(sampleRunsCsv('latency')))
  const log = {...rows[2],run:'L5'}
  const p = draft(log.reading,log,'BSc CSIT')
  assert.deepEqual(suggestionReading(p),{kind:'latency',values:{sensors:'9',sent:'263',ms:'12.40'}})
  assert.doesNotMatch(JSON.stringify(snapshot(p)),/SENSOR-B|CSV row/)
  const text = '9 sensors sent 263 packets. The median packet latency was 12.40 ms.'
  const accepted = acceptResults(p,text)
  const s = snapshot(accepted)
  assert.equal(s.sections[2].body,text+'\nStudent log · SENSOR-B · Run L5 · CSV row 4')
  assert.doesNotMatch(JSON.stringify(accepted),/L3|L4|14\.85|18\.05/)
  assert.doesNotMatch(JSON.stringify(snapshot(editSection(accepted,'results','Revised.'))),/CSV row/)
  const replaced = revise(accepted,{log:{...log}})
  assert.throws(()=>snapshot(replaced))
  assert.doesNotMatch(JSON.stringify(snapshot(approve(replaced))),/CSV row/)
  const wrongRun = approve(revise(accepted,{log:{...rows[0],run:'L5'}}))
  assert.throws(()=>suggestionReading(wrongRun))
  assert.throws(()=>acceptCheckedNotes(wrongRun))
  assert.doesNotMatch(JSON.stringify(snapshot(wrongRun)),/CSV row/)
})

test('invalid last-row metadata cannot authorize an imported reference', () => {
  const imported = parseLogRows('signal',encode(sampleRunsCsv('signal')))
  const entry = {...imported[1],run:'C5'}
  assert.match(snapshot(acceptCheckedNotes(draft(entry.reading,entry))).sections[2].body,/CSV row 3$/)
  for (const patch of [
    {csvRow:1},{csvRow:2.25},{csvRow:5},{csvRow:'3'},{csvRow:undefined},{csvLastRow:undefined},
    {csvLastRow:2,csvRow:2},{csvLastRow:1},{csvLastRow:4.5},{csvLastRow:'4'},
    {csvLastRow:Infinity},{csvLastRow:Number.MAX_SAFE_INTEGER},
  ]) {
    const bad = {...entry,...patch}
    assert.ok(logIssue('signal',bad))
    assert.equal(reviewEvidence(entry.reading,bad).locator,'')
  }
})
