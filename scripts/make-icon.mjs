// Makes the app's window icon, resources\icon.ico, from the two drawings of Keys next to it: icon-small.svg up to
// 48 px (the taskbar shows the 32 px one, shrunk), where icon.svg's details would blur, and icon.svg from 64 px up.
// Chrome draws each size (through Playwright, already a dependency), and the PNGs go into one .ico, which Windows
// reads since Vista. Run it with `npm run icon` after changing either drawing.
import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = fileURLToPath(new URL('..', import.meta.url))
const resources = join(root, 'resources')
const SIZES = [
  { file: 'icon-small.svg', sizes: [16, 20, 24, 32, 40, 48] },
  { file: 'icon.svg', sizes: [64, 128, 256] },
]

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ deviceScaleFactor: 1 })
const images = []
for (const { file, sizes } of SIZES) {
  const svg = await readFile(join(resources, file), 'utf8')
  for (const size of sizes) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`)
    images.push({ size, png: await page.screenshot({ omitBackground: true }) })
  }
}
await browser.close()

// An .ico file: a 6-byte header, a 16-byte entry per image (a size of 256 is written as 0), then the images.
const header = Buffer.alloc(6)
header.writeUInt16LE(1, 2) // an icon, not a cursor
header.writeUInt16LE(images.length, 4)
let offset = 6 + 16 * images.length
const entries = images.map(({ size, png }) => {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(size % 256, 0)
  entry.writeUInt8(size % 256, 1)
  entry.writeUInt16LE(1, 4) // colour planes
  entry.writeUInt16LE(32, 6) // bits per pixel
  entry.writeUInt32LE(png.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += png.length
  return entry
})
const output = join(resources, 'icon.ico')
await writeFile(output, Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]))
console.log(`Saved ${relative(root, output)}: ${images.map(({ size }) => size).join(', ')} px`)
