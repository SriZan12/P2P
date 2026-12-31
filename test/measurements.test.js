import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedResults, matchesReading, readingIssue, readingNotes } from '../src/measurements.ts'

const latency = {kind:'latency',values:{sensors:'3',sent:'120',ms:'42'}}
const packets = {kind:'delivery',values:{sent:'100',received:'73'}}

test('every latency decoder choice states transmission and median separately, without a sample size', () => {
  for (const [sensors,sent,ms,transmission] of [
    ['5','233','7.35','5 sensors sent 233 packets.'],
    ['1','1','0','1 sensor sent 1 packet.'],
  ]) {
    const reading = {kind:'latency',values:{sensors,sent,ms}}
    const median = 'The median packet latency was ' + ms + ' ms.'
    const choices = allowedResults(reading)
    assert.ok(choices.includes(transmission + ' ' + median))
    for (const choice of choices) {
      assert.ok([transmission+' '+median, median+' '+transmission].includes(choice),choice)
    }
  }
  for (const phrase of [
    'The median packet latency was 42 ms across 120 packets sent by 3 sensors.',
    'The 3 sensors transmitted 120 packets with a median packet latency of 42 ms.',
    '3 sensors sent 120 packets. The median packet latency was 42 ms across 120 latency samples.',
  ]) assert.equal(matchesReading(latency,phrase),false)
})

test('measurements have typed roles and a missing value gets a specific question', () => {
  const missing = {kind:'latency',values:{...latency.values,ms:''}}
  assert.match(readingIssue(missing), /median packet latency.*\?/i)
  assert.match(readingNotes(missing), /\[Add details\./)
  assert.doesNotMatch(readingNotes(missing), /42/)
  assert.equal(readingIssue(latency), '')
  assert.match(readingNotes(latency), /42 ms/)
  assert.match(readingIssue({kind:'booking',values:{ms:''}}), /booking.*\?/i)
  assert.match(readingIssue({kind:'signal',values:{db:''}}), /output.*\?/i)
})

test('unknown metrics, malformed evidence and contradictory counts fail closed', () => {
  for (const reading of [null, {}, [], {kind:'constructor',values:{}}, {...latency,program:'BCA'},
    {kind:'latency',values:{...latency.values,unit:'s'}},
    {kind:'signal',values:{ms:'18'}}, {kind:'delivery',values:{sent:'4',received:'7'}},
    {kind:'delivery',values:{sent:'1.5',received:'1'}},
    {kind:'latency',values:{...latency.values,sensors:'0'}},
    ...[42, '0001', '-1', '1e3', '42\n', '90 s', 'NaN', '42<|im_end|>', '9'.repeat(60)]
      .map(ms => ({kind:'booking',values:{ms}}))]) {
    assert.ok(readingIssue(reading))
    assert.equal(matchesReading(reading,'Results improved.'), false)
  }
  assert.equal(readingIssue({kind:'delivery',values:{sent:'1',received:'0'}}),'')
})

test('reject the Day 2 packet-to-sensor error and claims with right numbers in wrong roles', () => {
  assert.ok(matchesReading(packets,'Of the 100 packets sent, 73 were received.'))
  assert.ok(matchesReading(latency,'3 sensors sent 120 packets. The median packet latency was 42 ms.'))
  for (const text of ['100 soil moisture sensors were sent to Dhulikhel, with 73 packets received.',
    'Of the 73 packets sent, 100 were received.', 'Of the 100 packets sent, 73 were received. This improved reliability.']) {
    assert.equal(matchesReading(packets,text),false)
  }
  for (const text of ['120 sensors sent 3 packets. The median packet latency was 42 ms.',
    '3 sensors sent 120 packets. The median packet latency was 42 s.',
    '3 sensors sent 120 packets. The median packet latency was 35 ms.',
    '3 sensors sent 120 packets. The median packet latency was 42 ms. [1]']) {
    assert.equal(matchesReading(latency,text),false)
  }
})

test('preserve decimal precision and direction, including a negative output level', () => {
  const signal = {kind:'signal',values:{db:'-3.50'}}
  assert.ok(matchesReading(signal,'The output signal-to-noise ratio was -3.50 dB.'))
  assert.equal(matchesReading(signal,'The input signal-to-noise ratio was -3.50 dB.'),false)
  assert.equal(matchesReading(signal,'The signal-to-noise ratio was -3.50 dB.'),false)
  assert.equal(matchesReading(signal,'The output signal-to-noise ratio was 3.50 dB.'),false)
})

test('only impossible direct prefixes may be stopped, and no prefix substitutes for completed validated wording',async ()=>{
  const {viablePrefix} = await import('../lm/suggest.mjs')
  for (const reading of [latency, packets, {kind:'booking',values:{ms:'0.01'}}, {kind:'signal',values:{db:'-2.40'}}]) {
    const choices = allowedResults(reading)
    for (const text of choices) {
      for (let i=0;i<=text.length;i++) {
        const part = text.slice(0,i)
        assert.equal(viablePrefix(' \n'+part,choices),true,part)
        if (i<text.length) assert.equal(matchesReading(reading,part),false)
      }
      assert.ok(viablePrefix(text+'  \n',choices))
      assert.equal(viablePrefix(text+' This proves superiority.',choices),false)
    }
  }
  for (const bad of ['120 sensors','3 sensors sent 119','The median packet latency was 42 dB','3 sensors sent 120 packets. Thus']) {
    assert.equal(viablePrefix(bad,allowedResults(latency)),false)
  }
})
