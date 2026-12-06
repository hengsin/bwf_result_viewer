import { mkdir, readdir, readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'

/**
 * Generates Android launcher icons and splash screens from `public/favicon.svg`.
 * Outputs are committed, so this only needs to run when the artwork changes:
 *
 *   node scripts/generate-android-icons.mjs
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const resDir = resolve(rootDir, 'android/app/src/main/res')
const svgSource = await readFile(resolve(rootDir, 'public/favicon.svg'), 'utf8')
const backgroundColor = '#0b100e'
const iconColor = '#0a6c4e'

// The favicon draws its own rounded-rect background; adaptive icons use a solid
// background colour instead, so the glyph is rendered without that rect.
const glyph = svgSource.replace(/<rect width="48" height="48"[^>]*\/>/, '')
if (glyph === svgSource) {
  throw new Error('Expected outer 48x48 background <rect> in public/favicon.svg was not found.')
}

const densityScale = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }

const readPngSize = async (path) => {
  const data = await readFile(path)
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
}

const renderPng = async (page, { out, width, height, body }) => {
  await mkdir(dirname(out), { recursive: true })
  await page.setViewport({ width, height, deviceScaleFactor: 1 })
  await page.setContent(
    `<!doctype html><html><body style="margin:0;padding:0;background:transparent;width:${width}px;height:${height}px;overflow:hidden;">${body}</body></html>`,
  )
  await page.screenshot({ path: out, omitBackground: true })
  return out
}

const fullIconMarkup = (size) =>
  svgSource.replace('<svg ', `<svg width="${size}" height="${size}" `)

const glyphMarkup = (size) =>
  glyph.replace('<svg ', `<svg width="${size}" height="${size}" `)

const centeredGlyph = (canvas, size) =>
  `<div style="width:${canvas}px;height:${canvas}px;display:flex;align-items:center;justify-content:center;">${glyphMarkup(size)}</div>`

const roundIconMarkup = (size) =>
  `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${iconColor};overflow:hidden;display:flex;align-items:center;justify-content:center;">${glyphMarkup(size)}</div>`

const chromiumPath = process.env.CHROMIUM_PATH ?? '/usr/sbin/chromium-browser'
const browser = await puppeteer.launch({
  executablePath: chromiumPath,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--disable-crash-reporter'],
})

let generated = 0
try {
  const page = await browser.newPage()

  // Legacy launcher icons (pre-Android 8) and adaptive-icon foregrounds.
  for (const [density, scale] of Object.entries(densityScale)) {
    const legacy = Math.round(48 * scale)
    const adaptive = Math.round(108 * scale)
    const foregroundGlyph = Math.round(72 * scale)

    await renderPng(page, {
      out: resolve(resDir, `mipmap-${density}/ic_launcher.png`),
      width: legacy,
      height: legacy,
      body: fullIconMarkup(legacy),
    })
    generated += 1

    await renderPng(page, {
      out: resolve(resDir, `mipmap-${density}/ic_launcher_round.png`),
      width: legacy,
      height: legacy,
      body: roundIconMarkup(legacy),
    })
    generated += 1

    await renderPng(page, {
      out: resolve(resDir, `mipmap-${density}/ic_launcher_foreground.png`),
      width: adaptive,
      height: adaptive,
      body: centeredGlyph(adaptive, foregroundGlyph),
    })
    generated += 1
  }

  // Splash screens: reuse the template's pixel dimensions so every density stays in place.
  const splashDirs = (await readdir(resDir, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && /^(drawable|drawable-(land|port)-)/.test(entry.name))
    .map((entry) => entry.name)
    .sort()

  for (const dir of splashDirs) {
    const splashPath = resolve(resDir, `${dir}/splash.png`)
    let size
    try {
      size = await readPngSize(splashPath)
    } catch {
      continue
    }
    const glyphSize = Math.round(Math.min(size.width, size.height) * 0.3)
    await renderPng(page, {
      out: splashPath,
      width: size.width,
      height: size.height,
      body: `<div style="width:${size.width}px;height:${size.height}px;background:${backgroundColor};display:flex;align-items:center;justify-content:center;">${fullIconMarkup(glyphSize)}</div>`,
    })
    generated += 1
  }
} finally {
  await browser.close()
}

console.log(`Generated ${generated} Android icon/splash images.`)
