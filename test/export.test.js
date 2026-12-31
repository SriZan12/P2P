import assert from 'node:assert/strict'
import test from 'node:test'
import mammoth from 'mammoth'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { renderReport } from '../src/export.ts'

const snapshot = {
  title: '“Optical scan” — prototype',
  program: 'BCA',
  semester: '8th Semester',
  revision: 3,
  sections: [
    { heading: 'Methodology', body: 'Students scanned 18 receipts in 45 seconds. [S1]\n\n• Manual review' },
    { heading: 'Results', body: '[Add measured results.]' },
  ],
}

async function extractDocx(input) {
  const file = await renderReport(input, 'docx')
  const { value } = await mammoth.extractRawText({ buffer: Buffer.from(await file.arrayBuffer()) })
  return value
}

async function extractPdf(input) {
  const file = await renderReport(input, 'pdf')
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useSystemFonts: true })
  try {
    const doc = await task.promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      pages.push(content.items.map(item => item.str).join(' ').replace(/\s+/g, ' ').trim())
    }
    return pages
  } finally {
    await task.destroy()
  }
}

test('DOCX and selectable PDF preserve the approved revision, source text and gaps', async () => {
  const word = await extractDocx(snapshot)
  const [pdf] = await extractPdf(snapshot)
  for (const text of [word, pdf]) {
    for (const phrase of ['Tribhuvan University', snapshot.program, snapshot.semester, snapshot.title,
      'Project report draft', 'Outline revision 3', 'Students scanned 18 receipts in 45 seconds. [S1]',
      '• Manual review', '[Add measured results.]']) {
      assert.ok(text.includes(phrase), phrase)
    }
    assert.ok(text.includes('Methodology') && text.indexOf('Results') > text.indexOf('Methodology'))
  }
})

test('a long PDF section wraps, paginates and keeps the last line and page numbers', async () => {
  const pages = await extractPdf({
    ...snapshot, title: 'A long synthetic title '.repeat(7),
    sections: [{ heading: 'Observations', body: 'Field note. '.repeat(600) + 'End of notes.' }],
  })
  assert.ok(pages.length >= 2)
  assert.ok(pages.at(-1).includes('End of notes.'))
  pages.forEach((page, i) => assert.ok(page.includes('Page ' + (i + 1))))
})

test('unsupported PDF script is flagged while Word preserves the original', async () => {
  const input = { ...snapshot, title: 'नेपाल' }
  await assert.rejects(renderReport(input, 'pdf'), /DOCX/)
  assert.ok((await extractDocx(input)).includes('नेपाल'))
})
