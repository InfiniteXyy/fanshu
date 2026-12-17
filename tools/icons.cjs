'use strict'
const { Resvg } = require('@resvg/resvg-js')
const fs = require('node:fs')
fs.copyFileSync('node_modules/lucide/LICENSE', 'app/LICENSE-lucide.txt')
// Resample in stages to preserve the eyes and tomato leaves at small Windows sizes.
function resized(bytes, size) {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' +
    size +
    '" height="' +
    size +
    '"><image width="100%" height="100%" xlink:href="data:image/png;base64,' +
    bytes.toString('base64') +
    '"/></svg>'
  return new Resvg(svg).render().asPng()
}
const file = 'app/ui/logo.png'
const logo = fs.readFileSync(file)
if (logo.readUInt32BE(16) !== 512 || logo.readUInt32BE(20) !== 512 || logo[25] !== 6)
  throw Error('Expected 512×512 RGBA logo')
const layers = new Map([[512, logo]])
for (let size = 256; size >= 16; size /= 2) layers.set(size, resized(layers.get(size * 2), size))

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const header = Buffer.alloc(6 + 16 * sizes.length)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(sizes.length, 4)
let pos = header.length
const images = sizes.map((size, i) => {
  const png = layers.get(size) || resized(layers.get(2 ** Math.ceil(Math.log2(size))), size)
  const start = 6 + 16 * i
  header[start] = header[start + 1] = size % 256
  header.writeUInt16LE(1, start + 4)
  header.writeUInt16LE(32, start + 6)
  header.writeUInt32LE(png.length, start + 8)
  header.writeUInt32LE(pos, start + 12)
  pos += png.length
  return png
})
fs.writeFileSync('app/ui/logo.ico', Buffer.concat([header, ...images]))
