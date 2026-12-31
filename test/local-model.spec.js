// Separate opt-in test. Requires the installed Day 2 runtime, verified GGUF
// and a production build. No route mocks, downloads of weights, or online APIs.
import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import mammoth from 'mammoth'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { localServer } from '../tools/local-results.mjs'

test.use({
  serviceWorkers:'block',
  launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH},
})

async function downloads(page, info, name) {
  async function download(label, ext) {
    const [file] = await Promise.all([page.waitForEvent('download'),
      page.getByRole('button',{name:label,exact:true}).click()])
    const path = info.outputPath(name+'.'+ext)
    await file.saveAs(path)
    return readFile(path)
  }
  const docx = await mammoth.extractRawText({buffer:await download('Word (.docx)','docx')})
  const task = getDocument({data:new Uint8Array(await download('PDF','pdf')), useSystemFonts:true})
  try {
    const pdf = await task.promise
    const pages = []
    for (let i=1; i<=pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent()
      pages.push(content.items.map(s => s.str).join(' ').replace(/Page\s+\d+\s*$/,''))
    }
    const tidy = s => s.replace(/\s+/g,' ').trim()
    expect(tidy(pages.join(' '))).toBe(tidy(docx.value))
    return tidy(docx.value)
  } finally { await task.destroy() }
}

for (const program of ['BCA','BSc CSIT']) {
  test(program+' real local model, approval and matching downloads', async ({page}, info) => {
    test.setTimeout(115000)
    const server = localServer().listen(0,'127.0.0.1')
    await once(server,'listening')
    try {
      const origin = 'http://127.0.0.1:' + server.address().port
      const calls = []
      const errors = []
      page.on('pageerror',err => errors.push(err.message))
      await page.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin) {
          errors.push('unexpected origin')
          return route.abort()
        }
        if (route.request().method() === 'POST') calls.push(route.request().postDataJSON())
        return route.continue()
      })
      const mobile = program === 'BCA'
      await page.setViewportSize(mobile ? {width:375,height:812} : {width:1320,height:920})
      const button = name => page.getByRole('button',{name,exact:true})
      const field = name => page.getByLabel(name)
      const result = field('Results and Discussion')
      const click = label => button(label).click()
      const fit = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      const approve = async () => {
        await click('Review outline')
        await expect(button('Generate suggestion')).toHaveCount(0)
        await click('Approve & draft')
      }
      await page.goto(origin)
      await field('Program').selectOption(program)
      if (!mobile) await field('Semester').selectOption('7th Semester')
      await field('Project title').fill(mobile ? 'Packet delivery in a simulated network' : 'Latency in a sensor network')
      await field('Project description').fill(mobile ?
        'A simulated network tracks the delivery of sensor readings.' :
        'This simulation measures communication delays. I used 3 sensors to send 120 packets with a median latency of 42 ms. I compared the transmission log with the receiver log.')
      await click('Continue')
      const method = 'I compared the transmission log with the receiver log.'
      if (mobile) await field('How did you carry out the project?').fill(method)
      else {
        await button('Use text from brief').first().click()
        await expect(field('How did you carry out the project?')).toHaveValue(method)
      }
      await field('What would you change next?').fill('Repeat the test under different traffic conditions.')
      await field('Results format').selectOption(mobile ? 'delivery' : 'latency')
      await field('Packets sent').fill(mobile ? '100' : '120')
      if (mobile) {
        await field('Packets received').fill('73')
      } else {
        await field('Sensors').fill('3')
        await approve()
        await expect(result).toHaveValue(/Add details.*median packet latency.*\?/i)
        await expect(button('Generate suggestion')).toHaveCount(0)
        await click('Follow-up')
        await field('Median packet latency (ms)').fill('42')
      }
      await fit()
      const generate = async () => {
        const [reply] = await Promise.all([
          page.waitForResponse(r => r.url() === origin+'/api/results',{timeout:45000}),
          click('Generate suggestion'),
        ])
        expect(reply.status()).toBe(200)
        const {text,mode} = await reply.json()
        console.log(program,mode,text)
        await expect(page.locator('.resultPreview')).toHaveText(text)
        await expect(result).not.toHaveValue(text)
        await fit()
        return text
      }
      await approve()
      expect(calls).toEqual([])
      if (!mobile) {
        expect(await generate()).toContain('42 ms')
        await click('Follow-up')
        await field('Median packet latency (ms)').fill('35')
        await approve()
        await expect(button('Use suggestion')).toHaveCount(0)
        await expect(result).toHaveValue(/35 ms/)
      }
      const manual = 'Repeat the test with a longer sampling interval.'
      await field('Conclusion and Future Work').fill(manual)
      const text = await generate()
      if (mobile) {
        expect(text).toMatch(/100 packets sent/)
        expect(text).toMatch(/73 (?:packets |were )received/)
        expect(text).not.toMatch(/sensor/i)
      } else {
        expect(text).toContain('3 sensors')
        expect(text).toContain('120 packets')
        expect(text).toContain('35 ms')
      }
      const expectedReadings = mobile ? [{kind:'delivery',values:{sent:'100',received:'73'}}] :
        ['42','35'].map(ms => ({kind:'latency',values:{sensors:'3',sent:'120',ms}}))
      expect(calls).toEqual(expectedReadings.map(reading => ({approved:true,reading})))
      await page.screenshot({path:info.outputPath('preview.png'),fullPage:true})
      const before = await downloads(page,info,'unaccepted')
      expect(before).not.toContain(text)
      expect(before).not.toContain('42 ms')
      expect(before).toContain(method)
      await click('Use suggestion')
      await expect(result).toHaveValue(text)
      await expect(field('Conclusion and Future Work')).toHaveValue(manual)
      const output = await downloads(page,info,'accepted')
      expect(output).toContain('Results and Discussion '+text)
      expect(output).toContain(manual)
      expect(output).toContain(method)
      expect(output).not.toContain('42 ms')
      expect(output).not.toContain('Add details')
      expect(errors).toEqual([])
    } finally {
      server.close()
      server.closeAllConnections()
    }
  })
}

// Reproduce the founder audit with real suggestions and both document formats.
for (const program of ['BCA','BSc CSIT']) {
  test(program+' corrected and cleared observations cannot return through other sections',async ({page},info)=>{
    test.setTimeout(120000)
    const server = localServer().listen(0,'127.0.0.1')
    await once(server,'listening')
    try {
      const origin = 'http://127.0.0.1:'+server.address().port
      const posts = []
      const errors = []
      page.on('pageerror',error=>errors.push(error.message))
      await page.route('**/*',route=>{
        const req = route.request()
        if (new URL(req.url()).origin !== origin) {
          errors.push('unexpected origin')
          return route.abort()
        }
        if (req.method()==='POST') posts.push(req.postDataJSON())
        return route.continue()
      })
      const bca = program === 'BCA'
      const field = name=>page.getByLabel(name)
      const button = name=>page.getByRole('button',{name,exact:true})
      const click = name=>button(name).click()
      const observed = field(bca ? 'Packets received' : 'Median packet latency (ms)')
      const method = bca ? 'I compared paired log entries by timestamp.' :
        'I calculated the latency median using only the 189 packets that arrived.'
      const title = bca ? 'Parcel terminal telemetry' : 'Timed radio burst'
      const semester = bca ? '8th Semester' : '7th Semester'
      const oldValue = bca ? '94' : '16.4'
      const newValue = bca ? '117' : '7.25'
      const approve = async () => {
        await click('Review outline')
        await expect(button('PDF')).toHaveCount(0)
        await expect(button('Generate suggestion')).toHaveCount(0)
        await click('Approve & draft')
      }
      const generate = async () => {
        const [response] = await Promise.all([
          page.waitForResponse(r=>r.url()===origin+'/api/results',{timeout:45000}),
          click('Generate suggestion'),
        ])
        expect(response.status()).toBe(200)
        const {text,mode} = await response.json()
        console.log(program,mode,text)
        await expect(page.locator('.resultPreview')).toHaveText(text)
        await click('Use suggestion')
        await expect(field('Results and Discussion')).toHaveValue(text)
        return text
      }
      const compare = async (name,revision) => {
        const body = await page.locator('.section > label').evaluateAll(labels =>
          labels.flatMap(label=>[label.firstChild.textContent,label.querySelector('textarea').value]))
        const expected = ['Project report draft',title,'Tribhuvan University ·',program,'·',semester,
          'Outline revision',revision,...body].join(' ').replace(/\s+/g,' ').trim()
        const document = await downloads(page,info,name)
        expect(document).toBe(expected)
        expect(document).toContain(method)
        expect(document).not.toContain(oldValue)
        await page.screenshot({path:info.outputPath(name+'.png'),fullPage:true})
        return document
      }
      await page.setViewportSize(bca ? {width:390,height:844} : {width:1350,height:930})
      await page.goto(origin)
      await field('Program').selectOption(program)
      await field('Semester').selectOption(semester)
      await field('Project title').fill(title)
      await field('Project description').fill(bca ?
        'This test checks packet delivery. 143 packets were sent. 94 were received.' :
        'This experiment tests a radio link. Median (ms): 16.4.')
      await click('Continue')
      await field('How did you carry out the project?').fill(method)
      await field('What would you change next?').fill('Repeat the experiment on another day.')
      await field('Results format').selectOption(bca ? 'delivery' : 'latency')
      if (!bca) await field('Sensors').fill('5')
      await field('Packets sent').fill(bca ? '143' : '233')
      await observed.fill(oldValue)
      await approve()
      expect(await generate()).toContain(oldValue)
      await click('Follow-up')
      await observed.fill(newValue)
      await approve()
      await expect(button('Use suggestion')).toHaveCount(0)
      const text = await generate()
      if (bca) expect(text).toMatch(/117 (?:packets |were )received/)
      else expect(text.split(/\. /).map(s=>s.replace(/\.$/,'')).sort()).toEqual([
        '5 sensors sent 233 packets','The median packet latency was 7.25 ms'])
      expect(await compare('corrected',2)).toContain(text)
      await click('Follow-up')
      await observed.fill('')
      await approve()
      await expect(button('Generate suggestion')).toHaveCount(0)
      const empty = await compare('cleared',3)
      expect(empty).toContain(bca ? 'How many of those packets were received?' : 'What was the median packet latency in milliseconds?')
      expect(empty).not.toContain(newValue)
      expect(posts).toEqual([oldValue,newValue].map(value=>({approved:true,reading:bca ?
        {kind:'delivery',values:{sent:'143',received:value}} :
        {kind:'latency',values:{sensors:'5',sent:'233',ms:value}}})))
      expect(errors).toEqual([])
    } finally {
      server.close()
      server.closeAllConnections()
    }
  })
}

async function withLocalReport(page, run) {
  test.setTimeout(95000)
  const server = localServer().listen(0,'127.0.0.1')
  await once(server,'listening')
  try {
    const origin = 'http://127.0.0.1:'+server.address().port
    const calls = []
    const errors = []
    page.on('pageerror',err=>errors.push(err.message))
    await page.route('**/*',route=>{
      const request = route.request()
      if (new URL(request.url()).origin !== origin) {
        errors.push('unexpected origin')
        return route.abort()
      }
      if (request.method()==='POST') calls.push(request.postDataJSON())
      return route.continue()
    })
    await run(origin,calls)
    expect(errors).toEqual([])
  } finally {
    server.close()
    server.closeAllConnections()
  }
}

for (const program of ['BCA','BSc CSIT']) {
  test(program+' Day 4 test log through real model, accepted Results and both exports',async ({page},info)=>{
    await withLocalReport(page,async (origin,calls)=>{
      const delivery = program==='BCA'
      const reference = delivery?'Student log · BENCH-A · Run R7':'Student log · TELEMETRY · Run T8'
      const field = name=>page.getByLabel(name)
      const set = (name,v)=>page.getByRole('textbox',{name,exact:true}).fill(v)
      const button = name=>page.getByRole('button',{name,exact:true})
      const click = name=>button(name).click()
      const results = page.getByRole('textbox',{name:'Results and Discussion',exact:true})
      const approve = async ()=>{await click('Review outline'); await click('Approve & draft')}
      await page.setViewportSize({width:1280,height:920})
      await page.goto(origin)
      if (delivery) {
        await click('Try log example')
        await click('Continue')
        await expect(page.locator('.logStatus')).toContainText('Packets received')
      } else {
        await field('Program').selectOption(program)
        await field('Semester').selectOption('7th Semester')
        await set('Project title','Latency across a simulated sensor network')
        await set('Project description','The project measures communication delays on a simulated sensor network.')
        await click('Continue')
        await page.getByLabel('How did you carry out the project?').fill('I compared timestamps for packets that arrived.')
        await page.getByLabel('What would you change next?').fill('Repeat the simulation with a different topology.')
        await click('Compare a test log')
        await field('Results format').selectOption('latency')
        await set('Log ID','TELEMETRY')
        await set('Your run ID','T8')
        await set('Logged run ID','T8')
        await page.getByLabel('Logged latency unit').selectOption('s')
        for (const [label,value] of [['Sensors','7'],['Packets sent','251'],['Median packet latency (ms)','15.25']]) {
          await set(label,value)
          await set('Logged '+label.toLowerCase(),value)
        }
        await expect(page.locator('.logStatus')).toContainText('units differ')
        await expect(button('Use logged values')).toHaveCount(0)
      }
      await page.screenshot({path:info.outputPath('difference.png'),fullPage:true})
      await approve()
      await expect(results).toHaveValue(/Add details/)
      await expect(button('Generate suggestion')).toHaveCount(0)
      await expect(button('Use checked notes')).toHaveCount(0)
      const gap = await downloads(page,info,'gap')
      expect(gap).not.toMatch(/Student log ·|BENCH-A|TELEMETRY|98|89|15\.25/)
      expect(calls).toEqual([])
      await click('Follow-up')
      if (delivery) await click('Use logged values')
      else await page.getByLabel('Logged latency unit').selectOption('ms')
      await expect(page.locator('.logStatus')).toContainText('Entries match')
      await page.screenshot({path:info.outputPath('matched.png'),fullPage:true})
      await approve()
      expect(calls).toEqual([])
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.url()===origin+'/api/results',{timeout:45000}),
        click('Generate suggestion'),
      ])
      expect(response.status()).toBe(200)
      const {mode,text} = await response.json()
      console.log(program,mode,text,reference)
      await expect(page.locator('.resultPreview')).toHaveText(text)
      if (delivery) {
        expect(text).toContain('162 packets sent')
        expect(text).toMatch(/89 (?:packets |were )received/)
      } else {
        expect(text).toContain('7 sensors sent 251 packets.')
        expect(text).toContain('The median packet latency was 15.25 ms.')
      }
      const reading = delivery?{kind:'delivery',values:{sent:'162',received:'89'}}:
        {kind:'latency',values:{sensors:'7',sent:'251',ms:'15.25'}}
      expect(calls).toEqual([{approved:true,reading}])
      const pending = await downloads(page,info,'pending')
      expect(pending).not.toContain(text)
      expect(pending).not.toContain(reference)
      await click('Use suggestion')
      await expect(results).toHaveValue(text)
      await expect(page.locator('.logRef')).toHaveText(reference)
      const linked = await downloads(page,info,'linked')
      expect(linked).toContain(text+' '+reference)
      expect(linked.split(reference)).toHaveLength(2)
      expect(linked).not.toContain('[Add details.')
      await page.screenshot({path:info.outputPath('linked.png'),fullPage:true})
      const replacement = 'These observations need another run.'
      await results.fill(replacement)
      await expect(page.locator('.logRef')).toHaveCount(0)
      const detached = await downloads(page,info,'detached')
      expect(detached).toContain(replacement)
      expect(detached).not.toContain(reference)
      expect(detached).not.toContain(text)
    })
  })
}

for (const multiple of [false,true]) for (const program of ['BCA','BSc CSIT']) {
  const scenario = multiple ? 'Day 6 multi-run CSV' : 'Day 5 CSV comparison'
  test(program+' '+scenario+' through real model and both exports',async ({page},info)=>{
    await withLocalReport(page,async (origin,calls)=>{
      const bca = program==='BCA'
      const single = bca ? 'log_id,run_id,unit,snr\nCOLOR-A,C5,dB,27.6' :
        'log_id,run_id,unit,sensors,packets_sent,median_latency\r\nSENSOR-B,L5,ms,9,263,12.40\r\n'
      const csv = !multiple ? single : bca ?
        'log_id,run_id,unit,snr\nDECOY,C4,dB,24.8\nCOLOR-A,C5,dB,27.6\nDECOY,C6,dB,29.3' :
        '\ufefflog_id,run_id,unit,sensors,packets_sent,median_latency\r\nDECOY,L3,ms,6,180,18.05\r\nDECOY,L4,ms,8,221,14.85\r\nSENSOR-B,L5,ms,9,263,12.40\r\n'
      const row = !multiple ? '2' : bca ? '3' : '4'
      const reading = bca ? {kind:'signal',values:{db:'27.6'}} :
        {kind:'latency',values:{sensors:'9',sent:'263',ms:'12.40'}}
      const expected = bca ? '27.6 dB' : '12.40 ms'
      const old = bca ? '26.7' : '12.04'
      const reference = 'Student log · '+(bca?'COLOR-A · Run C5':'SENSOR-B · Run L5')+' · CSV row '+row
      const exportPair = async phase=>{
        const text = await downloads(page,info,(multiple?'multi-':'csv-')+phase)
        expect(text).not.toMatch(/DECOY|24\.8|29\.3|18\.05|14\.85|private-source|log_id/)
        return text
      }
      const button = name=>page.getByRole('button',{name,exact:true})
      const click = name=>button(name).click()
      const approve = async ()=>{await click('Review outline'); await click('Approve & draft')}
      const result = page.getByRole('textbox',{name:'Results and Discussion',exact:true})
      const save = name=>page.screenshot({path:info.outputPath(name+'.png'),fullPage:true})
      await page.setViewportSize({width:1280,height:920})
      await page.goto(origin)
      if (!bca) {
        await page.getByLabel('Program').selectOption(program)
        await page.getByLabel('Semester').selectOption('7th Semester')
      }
      await click('Try CSV example')
      await click('Continue')
      await click('Import CSV')
      await page.locator('input[type=file]').setInputFiles({
        name:'private-source-never-print.csv',mimeType:'text/csv',buffer:Buffer.from(csv),
      })
      if (multiple) {
        const select = page.getByRole('combobox',{name:'Choose a run'})
        await expect(select).toHaveValue('')
        await expect(button('Use CSV entry')).toBeDisabled()
        await select.selectOption(row)
      }
      await expect(button('Use CSV entry')).toBeEnabled()
      await expect(page.getByRole('dialog')).toContainText('CSV row '+row)
      await page.screenshot({path:info.outputPath('preview.png')})
      await click('Use CSV entry')
      await expect(page.locator('.csvBar')).toContainText('CSV row '+row+' · Read only')
      await expect(page.locator('.logStatus')).toContainText('difference')
      await expect(page.getByLabel('Your run ID')).toHaveValue(bca?'C5':'L5')
      await save('difference')
      await approve()
      await expect(result).toHaveValue(/Add details/)
      await expect(button('Generate suggestion')).toHaveCount(0)
      await expect(button('Use checked notes')).toHaveCount(0)
      const gap = await exportPair('gap')
      expect(gap).not.toMatch(/CSV row|COLOR-A|SENSOR-B|private-source|26\.7|27\.6|12\.04|12\.40/)
      await click('Follow-up')
      await click('Use logged values')
      await expect(page.locator('.logStatus')).toContainText('Entries match')
      await save('matched')
      await approve()
      expect(calls).toEqual([])
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.url()===origin+'/api/results',{timeout:45000}),
        click('Generate suggestion'),
      ])
      expect(response.status()).toBe(200)
      const {mode,text}=await response.json()
      console.log(program,mode,text,reference)
      await expect(page.locator('.resultPreview')).toHaveText(text)
      expect(text).toContain(expected)
      if (!bca) expect(text).toContain('9 sensors sent 263 packets.')
      expect(calls).toEqual([{approved:true,reading}])
      const pending = await exportPair('pending')
      expect(pending).toContain(expected)
      expect(pending).not.toContain(text)
      expect(pending).not.toMatch(/CSV row|private-source|COLOR-A|SENSOR-B/)
      await click('Use suggestion')
      await expect(result).toHaveValue(text)
      await expect(page.locator('.logRef')).toHaveText(reference)
      const linked = await exportPair('linked')
      expect(linked).toContain(text+' '+reference)
      expect(linked.split(reference)).toHaveLength(2)
      expect(linked).not.toContain(old)
      expect(linked).not.toMatch(/private-source|log_id|Add details/)
      await save('linked')
      await result.fill('I will repeat the measurement.')
      const detached = await exportPair('detached')
      expect(detached).toContain('I will repeat the measurement.')
      expect(detached).not.toMatch(/CSV row|private-source|COLOR-A|SENSOR-B/)
      expect(detached).not.toContain(text)
      expect(calls).toEqual([{approved:true,reading}])
    })
  })
}
