import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({
  offline:true, serviceWorkers:'block',
  launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH},
})

const origin = 'http://127.0.0.1:3923'
const suggestion = ms => '3 sensors sent 120 packets. The median packet latency was ' + ms + ' ms.'
const latencyField = 'Median packet latency (ms)'
const resultField = 'Results and Discussion'

// Serve the built assets from disk and intercept every model call offline.
async function open(page, replies = [], {enabled = true, example = false} = {}) {
  const posts = []
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) {
      if (url.pathname === '/api/results' && request.method() === 'POST') {
        posts.push(request.postDataJSON())
        const reply = replies.shift()
        if (reply) return route.fulfill(await reply)
      }
      if (url.pathname === '/') {
        const html = await readFile('dist/index.html', 'utf8')
        const meta = '<meta name="p2p-local-model" content="enabled">'
        return route.fulfill({contentType:'text/html', body:enabled ? html.replace('<head>', '<head>'+meta) : html})
      }
      if (/^\/(mark\.svg|kathmandu\.png|assets\/[\w.-]+)$/.test(url.pathname)) {
        return route.fulfill({path:'dist'+url.pathname})
      }
    }
    errors.push('Unexpected request')
    return route.abort()
  })
  const click = name => page.getByRole('button',{name,exact:true}).click()
  const check = async () => {
    expect(errors).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.goto(origin)
  if (example) {
    await click('Use example')
    await expect(page.getByLabel('Project title')).toHaveValue(/Packet delivery/)
  } else {
    await page.getByLabel('Project title').fill('Synthetic sensors')
    await page.getByLabel('Project description').fill('A network simulation. Median packet latency was 42 ms.')
  }
  await click('Continue')
  return {click, check, posts}
}

async function enterLatency(page, ms) {
  await page.getByLabel('Results format').selectOption('latency')
  await page.getByLabel('Sensors').fill('3')
  await page.getByLabel('Packets sent').fill('120')
  await page.getByLabel(latencyField).fill(ms)
}

test('the local packet example requires approval, explicit generation and acceptance', async ({page}) => {
  await page.setViewportSize({width:375,height:812})
  const text = 'Of the 100 packets sent, 73 were received.'
  const {click, posts, check} = await open(page,[{json:{text,mode:'direct'}}],{example:true})
  await expect(page.getByLabel('Results format')).toHaveValue('delivery')
  await expect(page.getByLabel('Packets sent')).toHaveValue('100')
  await expect(page.getByLabel('Packets received')).toHaveValue('73')
  const method = page.getByLabel('How did you carry out the project?')
  await expect(method).not.toHaveValue('')
  await method.fill('I checked both logs.')
  await expect(page.getByLabel('What would you change next?')).not.toHaveValue('')
  await click('Review outline')
  await click('Approve & draft')
  await expect(page.getByLabel(resultField)).toHaveValue('Packets sent = 100\nPackets received = 73')
  expect(posts).toEqual([])
  await click('Generate suggestion')
  await expect(page.locator('.resultPreview')).toHaveText(text)
  await expect(page.getByRole('button',{name:'Try again'})).toHaveCount(0)
  await expect(page.getByLabel(resultField)).not.toHaveValue(text)
  await check()
  await click('Use suggestion')
  await expect(page.getByLabel(resultField)).toHaveValue(text)
  await expect(page.getByLabel('Methodology')).toHaveValue('I checked both logs.')
  expect(posts).toEqual([{approved:true,reading:{kind:'delivery',values:{sent:'100',received:'73'}}}])
})

test('only the configured loopback build offers measurement suggestions', async ({page}) => {
  const {click, posts, check} = await open(page,[],{enabled:false})
  await expect(page.getByLabel('Results format')).toHaveCount(0)
  await page.getByLabel('What did you observe when you tested it?').fill('Manual result')
  await click('Review outline')
  await click('Approve & draft')
  await expect(page.getByLabel(resultField)).toHaveValue('Manual result')
  await expect(page.getByText('Generate suggestion')).toHaveCount(0)
  expect(posts).toEqual([])
  await check()
})

test('mobile incomplete measurements stay explicit from follow-up to editable gaps', async ({page}) => {
  await page.setViewportSize({width:375,height:812})
  const {click, posts, check} = await open(page)
  await enterLatency(page, '')
  const question = 'What was the median packet latency in milliseconds?'
  await expect(page.getByText(question,{exact:false})).toBeVisible()
  await check()
  await click('Review outline')
  await expect(page.getByText(question,{exact:false})).toBeVisible()
  await check()
  await click('Approve & draft')
  await expect(page.getByLabel(resultField)).toHaveValue('[Add details. '+question+']')
  await expect(page.getByText('Generate suggestion')).toHaveCount(0)
  await page.getByLabel(resultField).fill('Manual fallback')
  expect(posts).toEqual([])
  await check()
})

test('handles failure, rejects transposed counts and discards previews on any edit', async ({page}) => {
  await page.setViewportSize({width:375,height:812})
  const good = {json:{text:suggestion('42'),mode:'constrained'}}
  const {click, posts, check} = await open(page,[
    {status:503,body:'Unavailable'},
    {json:{text:'120 sensors sent 3 packets. The median packet latency was 42 ms.'}},
    good, good,
  ])
  await enterLatency(page,'42')
  await click('Review outline')
  await click('Approve & draft')
  expect(posts).toEqual([])
  await click('Generate suggestion')
  await expect(page.getByText(/could not prepare a suggestion/)).toBeVisible()
  await click('Try again')
  await expect(page.getByText(/did not match your measurements/)).toBeVisible()
  await expect(page.getByText(/120 sensors/)).toHaveCount(0)
  await click('Try again')
  await expect(page.getByText(/Constrained wording/)).toBeVisible()
  await expect(page.getByLabel(resultField)).toHaveValue(/latency = 42 ms/)
  await check()
  await page.getByLabel('Methodology').fill('Edited method')
  await expect(page.getByText('Use suggestion')).toHaveCount(0)
  await click('Generate suggestion')
  await expect(page.getByText('Use suggestion')).toBeVisible()
  await page.getByLabel(resultField).fill('Manual result')
  await expect(page.getByText('Use suggestion')).toHaveCount(0)
  await expect(page.getByText('Generate suggestion')).toHaveCount(0)
  await expect(page.getByLabel(resultField)).toHaveValue('Manual result')
  expect(posts).toHaveLength(4)
  await check()
})

test('late responses cannot overwrite a corrected reading after cancellation or reapproval', async ({page}) => {
  const cancelled = Promise.withResolvers()
  const obsolete = Promise.withResolvers()
  const {click, posts, check} = await open(page,[cancelled.promise, obsolete.promise,
    {json:{text:suggestion('35'),mode:'direct'}}])
  await enterLatency(page,'42')
  await click('Review outline')
  await click('Approve & draft')
  await click('Generate suggestion')
  await expect.poll(() => posts.length).toBe(1)
  await click('Cancel')
  await click('Generate suggestion')
  await expect.poll(() => posts.length).toBe(2)
  cancelled.resolve({json:{text:suggestion('42')}})
  await click('Follow-up')
  await page.getByLabel(latencyField).fill('35')
  await click('Review outline')
  await click('Approve & draft')
  await expect(page.getByLabel('Introduction')).not.toHaveValue(/42 ms/)
  await expect(page.getByLabel(resultField)).toHaveValue(/latency = 35 ms/)
  await click('Generate suggestion')
  await expect(page.getByText(/Direct wording/)).toBeVisible()
  obsolete.resolve({json:{text:suggestion('42')}})
  await click('Use suggestion')
  await expect(page.getByLabel(resultField)).toHaveValue(suggestion('35'))
  expect(posts[2]).toEqual({approved:true,reading:{kind:'latency',values:{sensors:'3',sent:'120',ms:'35'}}})
  await check()
})

test('timed out model leaves the current draft editable', async ({page}) => {
  const pending = Promise.withResolvers()
  await page.clock.install()
  const {click, posts, check} = await open(page,[pending.promise])
  await enterLatency(page,'42')
  await click('Review outline')
  await click('Approve & draft')
  await click('Generate suggestion')
  await expect.poll(() => posts.length).toBe(1)
  await page.clock.fastForward(41000)
  await expect(page.getByText(/timed out/)).toBeVisible()
  pending.resolve({json:{text:suggestion('42')}})
  await page.getByLabel(resultField).fill('Student revision')
  await expect(page.getByLabel(resultField)).toHaveValue('Student revision')
  await expect(page.getByText('Use suggestion')).toHaveCount(0)
  await check()
})

test('latency wording cannot imply how many packets contributed to the median', async ({page}) => {
  const {click,posts,check} = await open(page,[
    {json:{mode:'direct',text:'The median packet latency was 35 ms across 120 packets sent by 3 sensors.'}},
    {json:{mode:'constrained',text:'The 3 sensors transmitted 120 packets with a median packet latency of 35 ms.'}},
    {json:{mode:'direct',text:suggestion('35')}},
  ])
  await enterLatency(page,'35')
  const method = 'I timed the 100 packets that arrived.'
  await page.getByLabel('How did you carry out the project?').fill(method)
  await click('Review outline')
  await click('Approve & draft')
  const initial = await page.getByLabel(resultField).inputValue()
  for (const [index,button] of ['Generate suggestion','Try again'].entries()) {
    await click(button)
    await expect.poll(()=>posts.length).toBe(index+1)
    await expect(page.getByText(/did not match your measurements/)).toBeVisible()
    await expect(page.getByText('Use suggestion')).toHaveCount(0)
    await expect(page.getByLabel(resultField)).toHaveValue(initial)
  }
  await click('Try again')
  await click('Use suggestion')
  await expect(page.getByLabel(resultField)).toHaveValue(suggestion('35'))
  await expect(page.getByLabel('Methodology')).toHaveValue(method)
  await check()
})

test('a previous measurement in manual text stays editable but blocks both downloads until resolved', async ({page}) => {
  await page.setViewportSize({width:375,height:812})
  const {click,check} = await open(page)
  await enterLatency(page,'42')
  await page.getByLabel('How did you carry out the project?').fill('I used a logger. Median (ms): 42.')
  await click('Review outline')
  await click('Approve & draft')
  await click('Follow-up')
  await page.getByLabel(latencyField).fill('35')
  await click('Review outline')
  await click('Approve & draft')
  const method = page.getByLabel('Methodology')
  await expect(method).toHaveValue('I used a logger. Median (ms): 42.')
  await expect(page.getByRole('status')).toContainText(/Methodology.*42/)
  for (const name of ['PDF','Word (.docx)']) await expect(page.getByRole('button',{name,exact:true})).toBeDisabled()
  await check()
  await method.fill('I used a logger for 42 tests. Median (ms): 35.')
  for (const name of ['PDF','Word (.docx)']) await expect(page.getByRole('button',{name,exact:true})).toBeEnabled()
  await expect(page.getByRole('status')).toHaveCount(0)
  await check()
})

test('unclear repeated numbers require an explicit decision for each download',async ({page})=>{
  const {click,check} = await open(page)
  await enterLatency(page,'42')
  await click('Review outline')
  await click('Approve & draft')
  await click('Follow-up')
  await page.getByLabel(latencyField).fill('35')
  await click('Review outline')
  await click('Approve & draft')
  const method = page.getByLabel('Methodology')
  await method.fill('The final tally came to 42.')
  const downloads = []
  page.on('download', d=>downloads.push(d.suggestedFilename()))
  for (const name of ['PDF','Word (.docx)']) {
    await click(name)
    await expect(page.getByRole('dialog')).toContainText('Methodology (42)')
    await click('Cancel')
  }
  expect(downloads).toEqual([])
  await method.fill('I repeated the test 42 times.')
  await click('PDF')
  const [file] = await Promise.all([page.waitForEvent('download'), click('Keep unrelated numbers')])
  expect(await file.failure()).toBeNull()
  expect(downloads).toHaveLength(1)
  await method.fill('Median (ms): 42.')
  await expect(page.getByRole('button',{name:'PDF',exact:true})).toBeDisabled()
  await check()
})

test('a different noun after a repeated count can be reviewed and kept in Word and PDF',async ({page})=>{
  const {click,check} = await open(page,[],{example:true})
  const method = 'We received 73 consent forms.'
  await page.getByLabel('How did you carry out the project?').fill(method)
  await click('Review outline')
  await click('Approve & draft')
  await click('Follow-up')
  await page.getByLabel('Packets received').fill('81')
  await click('Review outline')
  await click('Approve & draft')
  await expect(page.getByLabel('Methodology')).toHaveValue(method)
  for (const label of ['Word (.docx)','PDF']) {
    await click(label)
    await expect(page.getByRole('dialog')).toContainText('Methodology (73)')
    const [file] = await Promise.all([page.waitForEvent('download'),click('Keep unrelated numbers')])
    expect(await file.failure()).toBeNull()
  }
  await check()
})

test('a log must agree by run, unit and field, and changing only the log invalidates a pending suggestion', async ({page})=>{
  await page.setViewportSize({width:375,height:812})
  const pending = Promise.withResolvers()
  const text = '7 sensors sent 251 packets. The median packet latency was 15.25 ms.'
  const response = {json:{mode:'direct',text}}
  const {click,check,posts} = await open(page,[pending.promise,response])
  const set = (label,v) => page.getByLabel(label,{exact:true}).fill(v)
  const status = page.locator('.logStatus')
  const approve = async () => { await click('Review outline'); await click('Approve & draft') }
  await enterLatency(page,'15.25')
  await set('Sensors','7')
  await set('Packets sent','251')
  await click('Compare a test log')
  await expect(page.locator('.logHint')).toContainText('Use whole numbers for sensors and packets. Enter only the median latency in ms.')
  await set('Log ID','RF-OLD')
  await set('Your run ID','T8')
  await set('Logged run ID','T9')
  await expect(status).toContainText('run IDs differ')
  await expect(page.getByText('Use logged values')).toHaveCount(0)
  await set('Logged run ID','T8')
  await expect(status).toContainText('What unit')
  const unit = page.getByLabel('Logged latency unit')
  await unit.selectOption('s')
  await set('Logged sensors','251')
  await set('Logged packets sent','7')
  await set('Logged median packet latency (ms)','15.25')
  await expect(status).toContainText('units differ')
  await unit.selectOption('ms')
  await expect(status).toContainText('Each transmitting sensor')
  await check()
  await approve()
  await expect(page.getByLabel(resultField)).toHaveValue(/Add details.*transmitting sensor/)
  await expect(page.getByText('Generate suggestion')).toHaveCount(0)
  await expect(page.getByText('Use checked notes')).toHaveCount(0)
  expect(posts).toEqual([])
  await click('Follow-up')
  await set('Logged sensors','7')
  await set('Logged packets sent','251')
  await expect(status).toContainText('Entries match')
  await approve()
  await click('Generate suggestion')
  await expect.poll(()=>posts.length).toBe(1)
  await click('Follow-up')
  await set('Log ID','RF-NEW')
  await approve()
  pending.resolve(response)
  await expect(page.getByText('Use suggestion')).toHaveCount(0)
  await click('Generate suggestion')
  await click('Use suggestion')
  await expect(page.getByLabel(resultField)).toHaveValue(text)
  await expect(page.locator('.logRef')).toHaveText('Student log · RF-NEW · Run T8')
  await expect(page.getByText(/RF-OLD/)).toHaveCount(0)
  const expected = {approved:true,reading:{kind:'latency',values:{sensors:'7',sent:'251',ms:'15.25'}}}
  expect(posts).toEqual([expected,expected])
  await check()
  await click('Follow-up')
  await click('Remove log')
  await approve()
  await expect(page.locator('.logRef')).toHaveCount(0)
  await expect(page.getByText('Use checked notes')).toHaveCount(0)
  await expect(page.getByText('Generate suggestion')).toBeVisible()
  await check()
})

test('when the local model is unavailable, checked notes remain optional and a new report clears the log',async ({page})=>{
  const {click,check,posts} = await open(page,[{status:503,json:{}}],{example:true})
  await click('Compare a test log')
  const input = name=>page.getByLabel(name,{exact:true})
  await input('Your run ID').fill('SIM-01')
  await input('Logged run ID').fill('SIM-01')
  await input('Log ID').fill('LOCAL-TEST')
  await page.getByLabel('Logged unit').selectOption('packets')
  await input('Logged packets sent').fill('100')
  await input('Logged packets received').fill('73')
  await click('Review outline')
  await click('Approve & draft')
  await click('Generate suggestion')
  await expect(page.getByText(/could not prepare a suggestion/)).toBeVisible()
  await expect(page.locator('.logRef')).toHaveCount(0)
  await expect(page.getByLabel(resultField)).toHaveValue('Packets sent = 100\nPackets received = 73')
  await click('Use checked notes')
  await expect(page.locator('.logRef')).toHaveText('Student log · LOCAL-TEST · Run SIM-01')
  await click('New report')
  await click('Start new report')
  await click('Use example')
  await click('Continue')
  await expect(page.locator('.logCheck')).toHaveCount(0)
  await click('Compare a test log')
  await expect(input('Log ID')).toHaveValue('')
  await expect(input('Your run ID')).toHaveValue('')
  expect(posts).toEqual([{approved:true,reading:{kind:'delivery',values:{sent:'100',received:'73'}}}])
  await check()
})

const deliveryCsv = 'log_id,run_id,unit,packets_sent,packets_received\nRELAY-A,S8,packets,100,73'
const selectCsv = (page, data, name='log.csv')=>page.locator('input[type=file]').setInputFiles({
  name, mimeType:'text/csv', buffer:Buffer.from(data),
})

test('a cancelled or invalid replacement leaves the approved CSV entry and draft intact',async ({page})=>{
  const {click,check,posts}=await open(page,[],{example:true})
  const button = name=>page.getByRole('button',{name,exact:true})
  const id = page.getByLabel('Log ID',{exact:true})
  await click('Compare a test log')
  await page.getByLabel('Your run ID').fill('S8')
  await click('Import CSV')
  await selectCsv(page,deliveryCsv)
  await click('Use CSV entry')
  await click('Review outline')
  await click('Approve & draft')
  await click('Use checked notes')
  const ref='Student log · RELAY-A · Run S8 · CSV row 2'
  await expect(page.locator('.logRef')).toHaveText(ref)
  await click('Follow-up')
  await click('Replace CSV')
  await selectCsv(page,deliveryCsv.replace('RELAY-A','RELAY-B'))
  await expect(button('Use CSV entry')).toBeEnabled()
  for (const [data, name, message] of [
    [deliveryCsv,'hidden-name.xlsx',/extension/],
    [Buffer.alloc(4097),'hidden-name.csv',/4 KB/],
    [Buffer.from([0xc3]),'hidden-name.csv',/UTF-8/],
    [deliveryCsv+'\nRELAY-C,S8,packets,100,70','hidden-name.csv',/Duplicate run ID on CSV row 3/],
    [deliveryCsv.replace('packets,','ms,'),'hidden-name.csv',/units differ/],
    [deliveryCsv.replace('RELAY-A','=BAD'),'hidden-name.csv',/unquoted/],
  ]) {
    await selectCsv(page,data,name)
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(button('Use CSV entry')).toBeDisabled()
    await expect(page.getByRole('dialog')).not.toContainText(/hidden-name|RELAY-B|=BAD/)
    await expect(id).toHaveValue('RELAY-A')
  }
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await click('Review outline')
  await click('Return to draft')
  await expect(page.locator('.logRef')).toHaveText(ref)
  await click('Follow-up')
  await click('Replace CSV')
  await selectCsv(page,deliveryCsv)
  await click('Use CSV entry')
  await click('Review outline')
  await click('Approve & draft')
  await expect(page.locator('.logRef')).toHaveCount(0)
  await expect(button('Use checked notes')).toBeEnabled()
  await click('Follow-up')
  await click('Clear row and enter manually')
  await expect(id).toHaveValue('')
  await expect(id).toBeEditable()
  await expect(page.getByLabel('Your run ID')).toHaveValue('S8')
  await expect(page.getByLabel('Packets received',{exact:true})).toHaveValue('73')
  expect(posts).toEqual([])
  await check()
})

test('out-of-order file reads, a cancelled read and a failed read cannot confirm stale data',async ({page})=>{
  const {click,check,posts}=await open(page,[],{example:true})
  await page.evaluate(()=>{
    const original=File.prototype.arrayBuffer
    File.prototype.arrayBuffer=async function(){
      if (this.name==='delayed.csv') await new Promise(resolve=>{window.releaseRead=resolve})
      if (this.name==='broken.csv') throw new Error('An error including the private filename')
      return original.call(this)
    }
  })
  const preview=page.locator('.csvPreview')
  const choose=page.getByRole('button',{name:'Use CSV entry'})
  await click('Compare a test log')
  await click('Import CSV')
  await selectCsv(page,deliveryCsv,'delayed.csv')
  await expect(page.getByText('Reading locally…')).toBeVisible()
  await expect(choose).toBeDisabled()
  await selectCsv(page,deliveryCsv.replace('RELAY-A','CURRENT'))
  await expect(preview).toContainText('CURRENT')
  await page.evaluate(()=>window.releaseRead())
  await expect(preview).toContainText('CURRENT')
  await selectCsv(page,deliveryCsv,'broken.csv')
  await expect(page.getByRole('alert')).toContainText('Could not read')
  await expect(page.getByRole('alert')).not.toContainText('private filename')
  await expect(choose).toBeDisabled()
  await selectCsv(page,deliveryCsv,'delayed.csv')
  await expect(page.getByText('Reading locally…')).toBeVisible()
  await click('Cancel')
  await click('Import CSV')
  await page.evaluate(()=>window.releaseRead())
  await expect(choose).toBeDisabled()
  await expect(preview).toHaveCount(0)
  await click('Preview sample')
  await expect(preview).toContainText('BENCH-A')
  await click('Use CSV entry')
  await expect(page.getByLabel('Your run ID')).toHaveValue('')
  await expect(page.getByLabel('Packets sent',{exact:true})).toHaveValue('100')
  await expect(page.getByText('Use logged values')).toHaveCount(0)
  expect(posts).toEqual([])
  await check()
})

test('a wrong run blocks inference and a source change discards pending AI wording',async ({page})=>{
  const pending=Promise.withResolvers()
  const {click,check,posts}=await open(page,[pending.promise],{example:true})
  const approve=async()=>{await click('Review outline');await click('Approve & draft')}
  await click('Compare a test log')
  await page.getByLabel('Your run ID').fill('S9')
  await click('Import CSV')
  await selectCsv(page,deliveryCsv)
  await expect(page.getByRole('dialog')).toContainText('Run IDs differ')
  await click('Use CSV entry')
  await expect(page.getByLabel('Your run ID')).toHaveValue('S9')
  await expect(page.getByText('Use logged values')).toHaveCount(0)
  await approve()
  await expect(page.getByLabel(resultField)).toHaveValue(/run IDs differ/)
  await expect(page.getByText('Generate suggestion')).toHaveCount(0)
  expect(posts).toEqual([])
  await click('Follow-up')
  await page.getByLabel('Your run ID').fill('S8')
  await approve()
  await click('Generate suggestion')
  await expect.poll(()=>posts.length).toBe(1)
  await click('Follow-up')
  await click('Replace CSV')
  await selectCsv(page,deliveryCsv.replace('RELAY-A','RELAY-B'))
  await click('Use CSV entry')
  await approve()
  pending.resolve({json:{mode:'direct',text:'Of the 100 packets sent, 73 were received.'}})
  await expect(page.getByText('Use suggestion')).toHaveCount(0)
  await click('Use checked notes')
  await expect(page.locator('.logRef')).toHaveText('Student log · RELAY-B · Run S8 · CSV row 2')
  expect(posts).toEqual([{approved:true,reading:{kind:'delivery',values:{sent:'100',received:'73'}}}])
  await check()
})
