import test from 'node:test'
import assert from 'node:assert/strict'
import { logIssue, logUnit, resultNotes, reviewEvidence } from '../src/evidence.ts'
import { readingNotes } from '../src/measurements.ts'
import { acceptCheckedNotes, acceptResults, approve, editSection, revise, snapshot, start, suggestionReading } from '../src/report.ts'

const delivery = (received = '89') => ({kind:'delivery', values:{sent:'162', received}})
const latency = (ms = '15.25') => ({kind:'latency', values:{sensors:'7',sent:'251',ms}})
const log = (reading = delivery()) => ({
  id:'BENCH-A', run:'R7', recordedRun:'R7', unit:logUnit(reading.kind), reading,
})
const locator = 'Student log · BENCH-A · Run R7'
const results = p => p.sections.find(s => s.id === 'results')
const proposal = 'Of the 162 packets sent, 89 were received.'

function brief(reading, source) {
  const p = revise(start(), {title:'Simulated network', description:'A synthetic communications project.'})
  return revise(p, {reading, log:source})
}

test('no log retains the draft and model path without claiming a source', () => {
  const r = delivery()
  assert.deepEqual(reviewEvidence(r), {state:'unchecked',issue:'',locator:''})
  assert.equal(resultNotes(r), readingNotes(r))
  assert.equal(resultNotes(delivery('')), readingNotes(delivery('')))
  const p = approve(brief(r))
  assert.throws(() => acceptCheckedNotes(p))
  assert.equal(snapshot(acceptResults(p,proposal)).sections[2].body, proposal)
})

test('BCA checked notes stay editable and the locator appears once, only after acceptance', () => {
  const p = brief(delivery(), log())
  assert.throws(() => acceptCheckedNotes(p))
  const draft = editSection(approve(p),'method','I counted unique sequence numbers.')
  assert.equal(results(draft).locator, undefined)
  assert.equal(snapshot(draft).sections[2].body, readingNotes(delivery()))
  assert.deepEqual(suggestionReading(draft), delivery())
  const accepted = acceptCheckedNotes(draft)
  assert.equal(results(accepted).body, readingNotes(delivery()))
  assert.equal(results(accepted).locator, locator)
  assert.equal(results(accepted).accepted, true)
  assert.equal(results(accepted).source, 'Checked measurements')
  assert.throws(() => acceptCheckedNotes(accepted))
  assert.throws(() => acceptResults(accepted,proposal))
  for (const report of [snapshot(accepted), snapshot(approve(accepted))]) {
    assert.equal(report.sections[2].body, readingNotes(delivery())+'\n'+locator)
    assert.equal(report.sections[1].body, 'I counted unique sequence numbers.')
    assert.equal(JSON.stringify(report).split(locator).length, 2)
  }
})

test('CSIT verified suggestion follows the renamed, reordered Results section and loses its locator on edit', () => {
  const p = brief(latency(),log(latency()))
  const outline = p.outline.map(s => s.id === 'results' ? {...s,heading:'Latency'} : s).reverse()
  const draft = approve(revise(p,{program:'BSc CSIT', semester:'7th Semester', outline}))
  const text = '7 sensors sent 251 packets. The median packet latency was 15.25 ms.'
  assert.deepEqual(suggestionReading(draft), latency())
  assert.throws(() => acceptResults(draft, text.replace('7 sensors','251 sensors')))
  const accepted = acceptResults(draft,text)
  assert.equal(results(accepted).source, 'Local Qwen3 suggestion')
  assert.deepEqual(snapshot(accepted).sections[1], {heading:'Latency',body:text+'\n'+locator})
  const edited = editSection(accepted,'results','Independent wording.')
  assert.equal(results(edited).locator,undefined)
  assert.doesNotMatch(JSON.stringify(snapshot(edited)), /BENCH-A|R7/)
  assert.throws(() => acceptCheckedNotes(edited))
})

test('log and run identifiers are short, case sensitive and safe to include in plain text', () => {
  const source = {...log(),id:'  BENCH-A ',run:' R7',recordedRun:'R7 '}
  assert.deepEqual(reviewEvidence(delivery(),source), {state:'matched',issue:'',locator})
  assert.equal(logIssue('delivery',{...source,id:'A'.repeat(32),run:'9_a',recordedRun:'9_a'}),'')
  for (const key of ['id','run','recordedRun']) {
    for (const invalid of ['', '   ', '-start', '_start', 'log/path', 'a b', 'a\nb', 'ने', 'A'.repeat(33)]) {
      const bad = {...source,[key]:invalid}
      assert.ok(logIssue('delivery',bad))
      assert.equal(reviewEvidence(delivery(),bad).state,'incomplete')
    }
  }
})

test('unresolved checks create targeted gaps and block model and notes acceptance', () => {
  for (const [patch, state, message] of [
    [{id:''},'incomplete',/log/i], [{run:''},'incomplete',/run/i],
    [{recordedRun:''},'incomplete',/run/i], [{recordedRun:'r7'},'conflict',/run/i],
    [{unit:''},'incomplete',/unit/i], [{unit:'ms'},'conflict',/packets/i],
    [{reading:latency()},'conflict',/measurement|metric/i],
    [{reading:delivery('')},'incomplete',/received/i],
    [{reading:delivery('163')},'conflict',/sent/i],
    [{reading:delivery('88')},'conflict',/received/i],
  ]) {
    const source = {...log(),...patch}
    const review = reviewEvidence(delivery(),source)
    assert.equal(review.state,state)
    assert.match(review.issue,message)
    assert.equal(review.locator,'')
    const p = approve(brief(delivery(),source))
    assert.equal(results(p).gap,true)
    assert.equal(results(p).body,'[Add details. '+review.issue+']')
    assert.doesNotMatch(JSON.stringify(snapshot(p)),/BENCH-A|R7|162|89/)
    assert.throws(() => suggestionReading(p))
    assert.throws(() => acceptResults(p,proposal))
    assert.throws(() => acceptCheckedNotes(p))
  }
})

test('log replacement needs a valid source, not a matching student value, and respects units, roles and zero', () => {
  assert.equal(logIssue('delivery',log(delivery('0'))),'')
  assert.ok(logIssue('delivery',{...log(),recordedRun:'R8'}))
  assert.ok(logIssue('delivery',{...log(),unit:'Packets'}))
  assert.ok(logIssue('delivery',log(delivery(''))))
  assert.equal(reviewEvidence(delivery(''),log()).state,'incomplete')
  assert.equal(reviewEvidence(delivery('0'),log(delivery('0'))).state,'matched')
  assert.match(reviewEvidence(latency(),log(latency('15.250'))).issue,/latency/i)
  const changed = {kind:'latency', values:{sensors:'6',sent:'251',ms:'15.25'}}
  assert.match(reviewEvidence(latency(),log(changed)).issue,/sensors/i)
  for (const [r,unit] of [
    [{kind:'signal',values:{db:'-4.00'}},'dB'], [{kind:'booking',values:{ms:'0'}},'ms'],
    [latency(),'ms'], [delivery(),'packets'],
  ]) {
    assert.equal(logUnit(r.kind),unit)
    assert.equal(reviewEvidence(r,log(r)).state,'matched')
    assert.equal(reviewEvidence(r,{...log(r),unit:'s'}).state,'conflict')
  }
})

test('source-only changes revoke approval, same metric retains log and new metric or brief clears it', () => {
  const p = acceptCheckedNotes(approve(brief(delivery(),log())))
  const nextLog = {...log(),id:'BENCH-B'}
  const changed = revise(p,{log:nextLog})
  assert.throws(() => snapshot(changed))
  assert.throws(() => snapshot({...p,log:nextLog}))
  const updated = approve(changed)
  assert.equal(updated.revision,2)
  assert.equal(results(updated).locator,undefined)
  assert.doesNotMatch(JSON.stringify(snapshot(updated)), /BENCH-/)
  assert.match(results(acceptCheckedNotes(updated)).locator, /BENCH-B/)
  assert.deepEqual(revise(p,{reading:delivery('81')}).log,log())
  for (const patch of [{reading:latency()}, {reading:undefined}, {title:'Revised'}, {description:'New project.'}]) {
    assert.equal(revise(p,patch).log, undefined)
  }
  assert.deepEqual(revise(p,{reading:latency(),log:log(latency())}).log,log(latency()))
})

test('snapshot rejects stale, duplicate, misplaced and unaccepted locators', () => {
  const draft = approve(brief(delivery(),log()))
  const accepted = acceptResults(draft,proposal)
  function forge(p,id,patch) {
    return {...p, sections:p.sections.map(s => s.id === id ? {...s,...patch} : s)}
  }
  for (const forged of [
    forge(draft,'results',{locator}), forge(accepted,'method',{locator}),
    forge(accepted,'results',{locator:'Student log · OTHER · Run R7'}),
    forge(accepted,'results',{body:proposal+'\n'+locator}),
    forge(accepted,'results',{body:'Changed claim.'}),
    forge(accepted,'results',{locator:undefined}),
    editSection(accepted,'method','I matched the logs.\n'+locator),
    editSection(accepted,'results',proposal+'\n'+locator),
  ]) assert.throws(() => snapshot(forged))
})
