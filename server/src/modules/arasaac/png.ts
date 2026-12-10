import { crc32, inflateSync } from 'node:zlib'

export const maxAssetBytes = 512 * 1024
const signature = Buffer.from('89504e470d0a1a0a', 'hex')
const invalid = () => { throw Error('Unsupported or damaged provider PNG') }

// The reviewed 300px provider originals are non-interlaced, indexed, 8-bit PNG.
// Accept that bounded profile and its palette, transparency and physical-size chunks.
export function validatePng(bytes: Buffer) {
  if (bytes.length > maxAssetBytes || !bytes.subarray(0, 8).equals(signature)) invalid()
  let offset = 8, width = 0, height = 0, colors = 0
  const data: Buffer[] = []
  const seen = new Set<string>()
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const end = offset + 8 + length
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) invalid()
    const type = bytes.toString('latin1', offset + 4, offset + 8)
    const payload = bytes.subarray(offset + 8, end)
    offset = end + 4
    if ((!width && type !== 'IHDR') || (type !== 'IDAT' && seen.has(type))) invalid()
    seen.add(type)
    switch (type) {
      case 'IHDR':
        if (length !== 13 || !payload.subarray(8).equals(Buffer.from([8,3,0,0,0]))) invalid()
        width = payload.readUInt32BE(0)
        height = payload.readUInt32BE(4)
        if (!width || !height || width > 300 || height > 300) invalid()
        break
      case 'pHYs':
        if (length !== 9 || payload[8] > 1 || data.length) invalid()
        break
      case 'PLTE':
        if (!length || length > 768 || length % 3 || data.length) invalid()
        colors = length / 3
        break
      case 'tRNS':
        if (!colors || !length || length > colors || data.length) invalid()
        break
      case 'IDAT':
        if (!colors || data.length >= 1024) invalid()
        data.push(payload)
        break
      case 'IEND': {
        if (length || offset !== bytes.length || !data.length) invalid()
        const size = (width + 1) * height
        const pixels = inflateSync(Buffer.concat(data), { maxOutputLength: size })
        if (pixels.length !== size) invalid()
        for (let row = 0; row < size; row += width + 1) if (pixels[row] > 4) invalid()
        return
      }
      default: invalid()
    }
  }
  invalid()
}
