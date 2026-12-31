import JSZip from 'jszip'
import { DOMParser } from '@xmldom/xmldom'
import { AlignmentType, Document, Footer, HeadingLevel, Packer, PageNumber, Paragraph, TextRun } from 'docx'
import { jsPDF } from 'jspdf'

export type ReportSnapshot = {
  example?: boolean
  title: string
  program: string
  semester: string
  revision: number
  sections: { heading: string; body: string }[]
}

// Shared text and typography in points. The Word processor handles its own page breaks.
const styles = {
  label:   { size: 10, before: 0,  after: 8, bold: true,  color: 'A13F19' },
  title:   { size: 24, before: 0,  after: 8, bold: true,  color: '172438' },
  program: { size: 12, before: 0,  after: 4, bold: false, color: '38495E' },
  version: { size: 10, before: 0,  after: 8, bold: false, color: '546278' },
  heading: { size: 16, before: 12, after: 6, bold: true,  color: '172438' },
  body:    { size: 12, before: 0,  after: 7, bold: false, color: '202632' },
}
type Block = { kind: keyof typeof styles; text: string }
const margin = 68

function blocks(report: ReportSnapshot): Block[] {
  const list: Block[] = [
    { kind: 'label', text: report.example ? 'Illustrative example · Project report draft' : 'Project report draft' },
    { kind: 'title', text: report.title },
    { kind: 'program', text: ['Tribhuvan University', report.program, report.semester].filter(Boolean).join(' · ') },
    { kind: 'version', text: 'Outline revision ' + report.revision },
  ]
  for (const section of report.sections) {
    list.push({ kind: 'heading', text: section.heading })
    for (const line of section.body.split(/\r\n?|\n/)) {
      if (line.trim()) list.push({ kind: 'body', text: line })
    }
  }
  return list.map(({ kind, text }) => ({ kind, text: text.trim().replace(/[\t\r\n]/g, ' ') }))
}

function word(list: Block[]) {
  const children = list.map(({ kind, text }) => {
    const { size, bold, color, before, after } = styles[kind]
    return new Paragraph({
      heading: kind === 'heading' ? HeadingLevel.HEADING_1 : kind === 'title' ? HeadingLevel.TITLE : undefined,
      keepNext: kind !== 'body',
      widowControl: true,
      spacing: { before: before * 20, after: after * 20, line: kind === 'body' ? 360 : 276 },
      children: [new TextRun({ text, font: 'Times New Roman', size: size * 2, bold, color })],
    })
  })
  const footer = new Footer({ children: [new Paragraph({
    alignment: AlignmentType.RIGHT,
    children: [new TextRun({
      children: ['Page ', PageNumber.CURRENT], font: 'Times New Roman', size: 19, color: '546278',
    })],
  })] })
  const edge = margin * 20
  return Packer.toBlob(new Document({
    creator: 'Prompt2Page',
    sections: [{
      properties: { page: {
        size: { width: 11906, height: 16838 },
        margin: { top: edge, bottom: edge, left: edge, right: edge, footer: 720 },
      } },
      footers: { default: footer },
      children,
    }],
  }))
}

function pdf(list: Block[]) {
  // Standard PDF fonts use WinAnsi. Never silently replace unsupported student text.
  if (list.some(({ text }) => /[^\x20-\x7E\u00A0-\u00FF‘’“”–—•…]/u.test(text))) {
    throw new Error('The offline PDF font cannot display some characters. Download DOCX to keep all text.')
  }
  const doc = new jsPDF({ format: 'a4', unit: 'pt' })
  const { width, height } = doc.internal.pageSize
  let y = margin
  function nextPage() {
    doc.addPage()
    y = margin
  }
  for (const { kind, text } of list) {
    const style = styles[kind]
    doc.setFont('times', style.bold ? 'bold' : 'normal').setFontSize(style.size)
    doc.setTextColor('#' + style.color)
    const lines: string[] = doc.splitTextToSize(text, width - 2 * margin)
    const step = style.size * (kind === 'body' ? 1.5 : 1.2)
    // Reserve room for the first two lines of the paragraph below a heading.
    const needed = kind === 'heading' ? lines.length * step + style.after + 36 : step
    if (y > margin && y + style.before + needed > height - margin) nextPage()
    if (y > margin) y += style.before
    for (const line of lines) {
      if (y + step > height - margin) nextPage()
      doc.text(line, margin, y + style.size)
      y += step
    }
    y += style.after
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i)
    doc.setDrawColor('#DADFE7').line(margin, height - 53, width - margin, height - 53)
    doc.setFont('times', 'normal').setFontSize(9.5).setTextColor('#546278')
    doc.text('Page ' + i, width - margin, height - 37, { align: 'right' })
  }
  return doc.output('blob')
}

// Only parse the DOCX we just produced. No arbitrary uploads or external
// resources. The portable PDF reflows the Word paragraphs with our own
// typography. Reject any missing, changed or reordered content before PDF.
async function wordParagraphs(file: Blob, expected: Block[]): Promise<Block[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer(), {checkCRC32:true})
  const xml = await zip.file('word/document.xml')?.async('string')
  const mismatch = 'Word content did not match the approved draft. Check DOCX before trying PDF again.'
  if (!xml) throw new Error(mismatch)
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const paragraphs = Array.from(doc.getElementsByTagName('w:p'))
  if (paragraphs.length !== expected.length) throw new Error(mismatch)
  return paragraphs.map((paragraph,i) => {
    const text = Array.from(paragraph.getElementsByTagName('w:t')).map(node=>node.textContent).join('')
    const kind = expected[i].kind
    if (text !== expected[i].text) throw new Error(mismatch)
    return {kind,text}
  })
}

// Share one exact file for the lifetime of an unchanged, in-memory draft.
// Keep this closure in the editor. A new report must release the old one.
export function documentVersion(snapshot: ReportSnapshot) {
  const list = blocks(snapshot)
  const file = word(list)
  return async (format:'docx'|'pdf') => {
    const source = await file
    if (format==='docx') return source
    return pdf(await wordParagraphs(source,list))
  }
}

export function renderReport(snapshot: ReportSnapshot, format: 'docx' | 'pdf'): Promise<Blob> {
  return documentVersion(snapshot)(format)
}
