import puppeteer from 'puppeteer-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')

const targets = [
  { out: resolve(rootDir, 'extension/icons/icon-16.png'), size: 16 },
  { out: resolve(rootDir, 'extension/icons/icon-48.png'), size: 48 },
  { out: resolve(rootDir, 'extension/icons/icon-128.png'), size: 128 },
  { out: resolve(rootDir, 'electron/icons/icon-256.png'), size: 256 },
  { out: resolve(rootDir, 'electron/icons/icon-512.png'), size: 512 },
]

const icoSizes = [16, 32, 48]
const icoOutputs = [
  resolve(rootDir, 'public/favicon.ico'),
  resolve(rootDir, 'favicon.ico'),
]

function buildIcoBuffer(frames) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(frames.length, 4)

  const entries = []
  let offset = 6 + frames.length * 16
  for (const { size, data } of frames) {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size === 256 ? 0 : size, 0)
    entry.writeUInt8(size === 256 ? 0 : size, 1)
    entry.writeUInt8(0, 2)
    entry.writeUInt8(0, 3)
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(data.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += data.length
  }

  return Buffer.concat([header, ...entries, ...frames.map((frame) => frame.data)])
}

const svg = await readFile(resolve(rootDir, 'public/favicon.svg'), 'utf8')
const chromiumPath = process.env.CHROMIUM_PATH ?? '/usr/sbin/chromium-browser'
const browser = await puppeteer.launch({
  executablePath: chromiumPath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-crash-reporter'],
})

async function renderPngBuffer(page, size) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 })
  await page.setContent(
    `<!doctype html><html><body style="margin:0;padding:0;background:transparent;width:${size}px;height:${size}px;overflow:hidden;">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  )
  const buffer = await page.screenshot({ omitBackground: true })
  return Buffer.from(buffer)
}

try {
  const page = await browser.newPage()
  for (const { out, size } of targets) {
    await mkdir(dirname(out), { recursive: true })
    const data = await renderPngBuffer(page, size)
    await writeFile(out, data)
  }

  const icoFrames = []
  for (const size of icoSizes) {
    icoFrames.push({ size, data: await renderPngBuffer(page, size) })
  }
  const icoBuffer = buildIcoBuffer(icoFrames)
  for (const out of icoOutputs) {
    await mkdir(dirname(out), { recursive: true })
    await writeFile(out, icoBuffer)
  }

  console.log(`Generated ${targets.length} PNG icons and ${icoOutputs.length} ICO files.`)
} finally {
  await browser.close()
}
