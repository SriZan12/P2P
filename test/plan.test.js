import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { isPlanInput, matchesPlan, planChoices } from '../src/plan.ts'
import { selectPlan } from '../lm/suggest.mjs'
import { localServer } from '../tools/local-results.mjs'

const input = { program:'BCA', topic:'quality', need:'scores' }
const other = { program:'BSc CSIT', topic:'training', need:'loader' }
const [first, second] = planChoices(input)

test('each planning category allows either question with either coherent heading pair', () => {
  for (const program of ['BCA','BSc CSIT']) {
    for (const topic of ['quality','training','functional','network','software','general']) {
      for (const need of ['scores','loader','outcomes','method','observations','next','confirm']) {
        const item = {program, topic, need}
        const choices = planChoices(item)
        assert.equal(choices.length, 4)
        const prompts = new Set(choices.map(option => option.question))
        const pairs = new Set(choices.map(option => option.method + '\n' + option.results))
        assert.equal(prompts.size, 2)
        assert.equal(pairs.size, 2)
        for (const question of prompts) for (const pair of pairs) {
          const [method,results] = pair.split('\n')
          assert.ok(matchesPlan(item,{question,method,results}))
        }
        for (const field of ['question','method','results']) {
          assert.notEqual(choices[0][field], choices[1][field])
        }
        for (const option of choices) {
          assert.ok(matchesPlan(item, option))
          assert.match(option.question, /\?$/)
          assert.notEqual(option.method, option.results)
          if (need === 'scores') assert.match(option.question, /aggregate PSNR \(dB\) and SSIM.*r[ua]n/)
          if (need === 'loader') assert.match(option.question, /sampler and data loader.*(executed|actually ran)/)
        }
      }
    }
  }
})

test('mock constrained decode requires a complete question and matched pair in three lines', async () => {
  const grammar = { marker:'mock grammar' }
  const decode = (response, stopReason = 'eogToken') => selectPlan(input, {
    llama:{createGrammar: async options => {
      assert.ok(options.grammar.startsWith('root ::= question "\\n" headings\n'))
      for (const option of [first,second]) {
        assert.ok(options.grammar.includes(JSON.stringify(option.question)))
        assert.ok(options.grammar.includes(JSON.stringify(option.method + '\n' + option.results)))
      }
      return grammar
    }},
    model:{tokenize: prompt => {
      for (const value of Object.values(input)) assert.ok(prompt.includes(value))
      return [42]
    }},
    completion:{generateCompletionWithMeta: async (tokens, options) => {
      assert.deepEqual(tokens,[42])
      assert.equal(options.grammar,grammar)
      return {response,metadata:{stopReason}}
    }},
  })
  const lines = c => [c.question, c.method, c.results].join('\n')
  for (const choice of planChoices(input)) assert.deepEqual(await decode(lines(choice)),choice)
  for (const response of ['', 'A','B',first.question,lines(first).slice(0,-1),lines(first)+'\n',
    lines(first)+'\nextra',lines({...first,results:second.results}),lines(planChoices(other)[0])]) {
    await assert.rejects(decode(response),/No verified plan/)
  }
  await assert.rejects(decode(lines(first),'maxTokens'),/No verified plan/)
})

// Simulate Node HTTP messages without opening a socket or loading weights.
function request(server, data = input, options = {}) {
  const host = '127.0.0.1:4174'
  const payload = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))
  const req = Object.assign(Readable.from([payload]), {
    method: options.method ?? 'POST', url: options.path ?? '/api/plan',
    socket: {localAddress:'127.0.0.1',localPort:4174},
    headers: {host, origin:'http://' + host, 'content-type':'application/json',
      'content-length':String(payload.length), ...options.headers},
  })
  const res = new EventEmitter()
  const headers = {}
  res.setHeader = (key, value) => { headers[key] = value }
  res.writeHead = status => { res.status = status; return res }
  res.end = body => { res.json = JSON.parse(body) }
  const pending = server.listeners('request')[0](req, res)
  return {done:pending.then(() => ({status:res.status, body:res.json, headers})),
    cancel() { res.destroyed = true; res.emit('close') }}
}

test('planning accepts only a direct categories object from the loopback origin', async () => {
  const seen = []
  const server = localServer(assert.fail, async data => { seen.push(data); return first })
  for (const bad of [null, [], {input}, {...input,approved:true}, {...input,brief:'private'},
    {...input,program:'Other'}, {...input,topic:'constructor'}, {...input,need:['method']},
    {...input,need:'__proto__'}, {program:'BCA',topic:'quality'}]) {
    assert.equal(isPlanInput(bad),false)
    assert.deepEqual(planChoices(bad),[])
    assert.equal((await request(server,bad).done).status,422)
  }
  for (const [options, status] of [
    [{method:'GET'},404], [{path:'/api/plan?x=1'},404], [{headers:{host:'other'}},403],
    [{headers:{origin:'null'}},403], [{headers:{'content-type':'text/plain'}},415],
  ]) assert.equal((await request(server,input,options).done).status,status)
  assert.equal((await request(server,'invalid').done).status,400)
  assert.equal((await request(server,'x'.repeat(1025)).done).status,413)
  assert.deepEqual(seen,[])
  const reply = await request(server).done
  assert.equal(reply.headers['Cache-Control'],'no-store')
  assert.equal(reply.status,200)
  assert.deepEqual(reply.body,first)
  assert.deepEqual(seen,[input])
})

test('mixed, extra, unrelated and unavailable worker replies fail closed', async () => {
  const replies = [null, {...first, results:second.results}, {...second,debug:'private'},
    planChoices(other)[0], {question:'Invented?',method:'X',results:'Y'}]
  const server = localServer(assert.fail, async () => {
    if (!replies.length) throw new Error('private native failure')
    return replies.shift()
  })
  for (const status of [502,502,502,502,502,503]) {
    const result = await request(server).done
    assert.equal(result.status,status)
    assert.deepEqual(result.body,{})
  }
})

test('planning shares the Results lock and cancellation releases it', async () => {
  const started = Promise.withResolvers()
  const reading = {approved:true, reading:{kind:'signal',values:{db:'18'}}}
  const result = {text:'The output signal-to-noise ratio was 18 dB.',mode:'direct'}
  const server = localServer(async () => result, (_, signal) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')))
    started.resolve(signal)
  }))
  const pending = request(server)
  const signal = await started.promise
  const results = () => request(server,reading,{path:'/api/results'}).done
  assert.equal((await results()).status,429)
  assert.equal((await request(server,other).done).status,429)
  pending.cancel()
  assert.equal(signal.aborted,true)
  assert.equal((await pending.done).status,undefined)
  assert.deepEqual((await results()).body,result)
})
