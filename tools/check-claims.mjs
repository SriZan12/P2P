// Run separately with node --test tools/check-claims.mjs. Synthetic inputs only.
import test from 'node:test'
import assert from 'node:assert/strict'
import mammoth from 'mammoth'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { acceptCheckedNotes, approve, draftReview, revise, snapshot, start, useSuggestion } from '../src/report.ts'
import { renderReport } from '../src/export.ts'

async function extract(report, format) {
  const bytes = await (await renderReport(report,format)).arrayBuffer()
  if (format === 'docx') return (await mammoth.extractRawText({buffer:Buffer.from(bytes)})).value
  const task = getDocument({data:new Uint8Array(bytes), useSystemFonts:true, isEvalSupported:false})
  try {
    const pdf = await task.promise
    const pages = []
    for (let n=1; n<=pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      pages.push(content.items.map(item=>item.str).join(' ').replace(/Page\s+\d+\s*$/,''))
    }
    return pages.join(' ')
  } finally {
    await task.destroy()
  }
}

// Each format has to satisfy the fixture independently. Two identical files
// can both be wrong. A conflict is protective only when it prevents export.
async function check(p, verify, allowedBlock) {
  const {conflict} = draftReview(p)
  if (conflict && allowedBlock) {
    assert.match(conflict,allowedBlock)
    assert.throws(()=>snapshot(p),{message:conflict})
    return
  }
  const report = snapshot(p)
  const failures = []
  for (const format of ['docx','pdf']) {
    const text = (await extract(report,format)).replace(/\s+/g,' ').trim()
    try {
      assert.ok(text.includes('Tribhuvan University · '+p.program+' · '+p.semester),'Wrong program or semester')
      const body = text.match(/\bIntroduction (.+)$/)?.[1]
      const results = body?.match(/Results and Discussion (.+?) Conclusion and Future Work/)?.[1]
      assert.ok(results,'Missing report sections')
      verify(body,results)
    } catch (error) {
      failures.push(format.toUpperCase()+' — '+error.message)
    }
  }
  if (failures.length) assert.fail(failures.join('\n'))
}

for (const program of ['BCA','BSc CSIT']) {
  const bca = program==='BCA'
  const semester = bca?'8th Semester':'7th Semester'
  const title = bca?'Scan restoration':'Sensor response'
  const label = bca?'Output SNR (dB)':'Median booking response time (ms)'
  const metric = bca?'PSNR (dB)':'Median response time (ms)'
  const unit = bca?'dB':'ms'
  const old = bca?'20.1':'40.2'
  const measured = bca?'45.8':'23.4'
  const expected = bca?'Output signal-to-noise ratio = 45.8 dB':'Median booking response time = 23.4 ms'
  const reading = number=>bca?{kind:'signal',values:{db:number}}:{kind:'booking',values:{ms:number}}
  function project(description, method='I ran the functional checks only.', results='') {
    const brief = revise(start(),{program,semester,title,description})
    assert.equal(brief.program,program)
    assert.equal(brief.semester,semester)
    return revise(brief,{answers:{method,results,next:'Repeat on a larger dataset.'}})
  }
  function checked(p, value, loggedUnit=unit) {
    const log = {id:'SYNTH',run:'K7',recordedRun:'K7',unit:loggedUnit,reading:value}
    return acceptCheckedNotes(approve(revise(p,{reading:value,log})))
  }
  function currentOnly(body,results) {
    assert.equal(results,expected+' Student log · SYNTH · Run K7')
    assert.ok(!body.includes(old),'Earlier '+old+' '+unit+' contradicts the accepted measurement')
  }

  test(program+' / supported measurement and run survive both exports',async ()=>{
    const p = project('The prototype processes a request.','I compared the recorded values.')
    await check(checked(p,reading(measured)),currentOnly)
  })

  test(program+' / a genuine split-line measurement survives accepting the suggestion',async ()=>{
    const p = project('The prototype prepares a report.\n'+metric+':\n'+measured,
      'I took the measurement after the first trial.')
    await check(approve(useSuggestion(p,'results')),(body,results)=>{
      assert.equal(results,metric+': '+measured)
      assert.doesNotMatch(body,/Student log/)
    })
  })

  test(program+' / missing measurement stays an unanswered question',async ()=>{
    const p = project('The prototype processes a request.')
    await check(approve(revise(p,{reading:reading('')})),(body,results)=>{
      assert.match(results,bca?/signal-to-noise ratio .*decibels\?/i:/booking response time .*milliseconds\?/i)
      assert.doesNotMatch(body,/\d|Student log/i)
    })
  })

  for (const accept of [true,false]) {
    test(program+' / blank metric followed by 7 functional tests / '+(accept?'accept':'skip'),async ()=>{
      const p = project('The prototype prepares a report.\n'+metric+':\n7 Functional tests passed.\nNo quality or timing scores were measured.')
      const draft = approve(accept?useSuggestion(p,'results'):p)
      await check(draft,(body,results)=>{
        // The only number in the brief belongs to the functional tests.
        const other = body.replace(/\b(?:7|seven) functional tests passed\b/i,'')
        assert.doesNotMatch(other,/\d/,'A functional test count became a measurement: '+results)
        assert.doesNotMatch(other,/functional tests passed/i,'Test outcome lost its count of 7')
        assert.match(body,/\b(?:7|seven) functional tests passed\b/i,'Functional evidence was omitted')
        assert.match(results,/\[Add details\.|no .* measured|not measured/i)
      },/measurement|functional|results/i)
    })
  }

  test(program+' / unmeasured target cannot become an observed result',async ()=>{
    const target = bca?'SSIM = 0.91.':'Delivery success = 97%.'
    const p = project('The application handles a file.\nFuture work: target only.\n'+target+
      '\nThis metric has not been measured.',undefined,'Seven functional tests passed.')
    await check(approve(p),(body,results)=>{
      assert.match(results,/seven functional tests passed/i)
      // Omitting a skipped target is fine. If retained, keep its qualification
      // in the same section, not a different chapter of the report.
      for (const section of body.split(/Methodology|Results and Discussion|Conclusion and Future Work/)) {
        if (/\d/.test(section)) {
          assert.match(section,/\btarget\b|not (?:been )?measured/i,'Unqualified target in exported text: '+section)
          assert.match(section,bca?/\bSSIM\b.*\b0\.91\b/i:/\bdelivery success\b.*\b97%/i)
        }
      }
    },/target|measur|result/i)
  })

  for (const corrected of [false,true]) {
    test(program+' / same-run conflict / '+(corrected?'previously recorded':'first entry'),async ()=>{
      const p = project('A prototype under test.','For run K7 the '+label+' was '+old+' '+unit+'.')
      const before = corrected?checked(p,reading(old)):p
      await check(checked(before,reading(measured)),currentOnly,/methodology|measurement/i)
    })
  }

  test(program+' / corrected count retires 1,20,000 in prose',async ()=>{
    const delivery = sent=>({kind:'delivery',values:{sent,received:'800'}})
    const p = project('A synthetic campus service.','For run K7, 1,20,000 packets were sent.')
    const before = checked(p,delivery('120000'),'packets')
    await check(checked(before,delivery('130000'),'packets'),(body,results)=>{
      assert.equal(results,'Packets sent = 130000 Packets received = 800 Student log · SYNTH · Run K7')
      assert.doesNotMatch(body.replaceAll(',',''),/\b120000\b/,'Old packet count contradicts corrected delivery')
    },/methodology|measurement/i)
  })
}
