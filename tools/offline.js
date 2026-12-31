// Produce a portable document that can run from disk without a server.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'

const result = await build({
  logLevel: 'error',
  build: {
    write: false,
    assetsInlineLimit: 150000,
    cssCodeSplit: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const files = result.output
const js = files.find(file => file.type === 'chunk')
const css = files.find(file => file.fileName.endsWith('.css'))
if (!js || !css || files.length !== 3) throw new Error('Expected one script, one stylesheet and one HTML entry.')

async function inline(name, mime) {
  const data = await readFile('public/' + name)
  return 'data:' + mime + ';base64,' + data.toString('base64')
}
const mark = await inline('mark.svg', 'image/svg+xml')
const landscape = await inline('kathmandu.png', 'image/png')
const script = js.code.replaceAll('./mark.svg', mark).replace(/<\/script/gi, '<\\/script')
const style = String(css.source).replaceAll('../kathmandu.png', landscape)
const policy = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"
const page = (await readFile('index.html', 'utf8'))
  .replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="' + policy + '">')
  .replace('/mark.svg', mark)
  .replace('</head>', () => '<style>' + style + '</style></head>')
  .replace('<script type="module" src="/src/main.tsx"></script>', () => '<script type="module">' + script + '</script>')
if (page.includes('/src/main.tsx') || /url\((?!data:)/.test(style) || !page.includes(landscape) || !script.includes(mark)) {
  throw new Error('Found unexpected external assets in the portable build.')
}
await mkdir('dist', { recursive: true })
await writeFile('dist/Prompt2Page.html', page)
console.log('Saved dist/Prompt2Page.html')
