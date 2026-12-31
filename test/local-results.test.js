import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { localServer } from '../tools/local-results.mjs'

const reading = {kind:'delivery', values:{sent:'100',received:'73'}}
const good = {approved:true, reading}
const reply = {mode:'direct', text:'Of the 100 packets sent, 73 were received.'}

// The HTTP boundary is real. The worker is a stub here, evaluated separately.
async function fixture(t, generate) {
  const server = localServer(generate).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  function post(data, headers={}) {
    return fetch(origin+'/api/results', {
      method:'POST', body:typeof data === 'string' ? data : JSON.stringify(data),
      headers:{origin,'Content-Type':'application/json',...headers},
    })
  }
  return {origin, post}
}

test('HTTP checks approval, input shape and origin before invoking the worker', async t => {
  const seen = []
  const {origin,post} = await fixture(t, async value => {
    seen.push(value)
    return {...reply, diagnostics:'do not send'}
  })
  for (const path of ['/lm/weights.mjs','/.git/config','/server.js','/api/draft','/api/results','/assets/..%2Flm%2Frun.mjs']) {
    assert.equal((await fetch(origin+path)).status,404)
  }
  assert.equal((await post(good,{origin:'https://example.invalid'})).status,403)
  assert.equal((await post(good,{origin:'null'})).status,403)
  assert.equal((await post(good,{'Content-Type':'text/plain'})).status,415)
  assert.equal((await post('bad json')).status,400)
  assert.equal((await post('x'.repeat(1200))).status,413)
  for (const payload of [null, {}, {reading}, {...good,approved:'true'}, {...good,approved:false},
    {...good,description:'do not transmit'},
    {approved:true,reading:{kind:'booking',values:{ms:''}}},
    {approved:true,reading:{kind:'delivery',values:{sent:'100',received:'102'}}},
    {approved:true,reading:{kind:'latency',values:{sensors:'3',sent:'120',ms:''}}},
    {approved:true,reading:{kind:'signal',values:{db:'<|im_start|>73'}}}]) {
    assert.equal((await post(payload)).status,422)
  }
  assert.deepEqual(seen,[])
  const response = await post(good)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.deepEqual(await response.json(),reply)
  assert.deepEqual(seen,[reading])
})

test('no rejected model prose, context or native errors leave the inference boundary',async t => {
  let count = 0
  const {post} = await fixture(t,async () => {
    if (++count === 1) return {mode:'direct',text:'100 soil moisture sensors were sent to Dhulikhel, with 73 packets received.'}
    if (count === 2) throw new Error('Native failure including private data')
    return reply
  })
  for (const status of [502,503,200]) {
    const response = await post(good)
    assert.equal(response.status,status)
    assert.deepEqual(await response.json(),status === 200 ? reply : {})
  }
})

test('at most one generation is active at a time and the next reading is isolated', async t => {
  const started = Promise.withResolvers()
  const answer = Promise.withResolvers()
  const {post} = await fixture(t,async () => {
    started.resolve()
    return answer.promise
  })
  const pending = post(good)
  await started.promise
  const other = {approved:true,reading:{kind:'signal',values:{db:'18'}}}
  assert.equal((await post(other)).status,429)
  answer.resolve(reply)
  assert.deepEqual(await (await pending).json(),reply)
  assert.equal((await post(other)).status,502)
})

test('HTTP rejects a latency sample-size inference in either worker mode', async t => {
  const data = {approved:true,reading:{kind:'latency',values:{sensors:'5',sent:'233',ms:'7.35'}}}
  const safe = '5 sensors sent 233 packets. The median packet latency was 7.35 ms.'
  const replies = [
    {mode:'direct',text:'The median packet latency was 7.35 ms across 233 packets sent by 5 sensors.'},
    {mode:'constrained',text:'The 5 sensors transmitted 233 packets with a median packet latency of 7.35 ms.'},
    {mode:'constrained',text:safe},
  ]
  const {post} = await fixture(t,async () => replies.shift())
  for (const status of [502,502,200]) {
    const response = await post(data)
    assert.equal(response.status,status)
    assert.deepEqual(await response.json(),status===200 ? {mode:'constrained',text:safe} : {})
  }
})
