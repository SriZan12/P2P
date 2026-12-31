import { test } from 'node:test'
import assert from 'node:assert/strict'
import { documentVersion } from '../src/export.ts'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

test('one immutable Word blob supplies PDF content despite later input changes', async () => {
  const s={title:'A & B',program:'BCA',semester:'8th Semester',revision:4,
    sections:[{heading:'Results',body:'Version <4> & the final test.\nUnchanged.'}]}
  const download=documentVersion(s)
  const word=await download('docx')
  s.sections[0].body='Replacement data.'
  const task=getDocument({data:new Uint8Array(await (await download('pdf')).arrayBuffer()),useSystemFonts:true})
  try {
    const pdf=await task.promise
    const text=(await (await pdf.getPage(1)).getTextContent()).items.map(t=>t.str).join(' ')
    assert.match(text,/Version <4> & the final test\./)
    assert.doesNotMatch(text,/Replacement/)
    assert.equal(await download('docx'),word)
  } finally {await task.destroy()}
})
