import { crc32, deflateSync } from 'node:zlib'

// Original one-pixel indexed PNG. The automated suites make no requests to ARASAAC.
function chunk(name,payload) {
  const buffer = Buffer.alloc(payload.length+12)
  buffer.writeUInt32BE(payload.length)
  buffer.write(name,4,4,'ascii')
  payload.copy(buffer,8)
  buffer.writeUInt32BE(crc32(buffer.subarray(4,-4)),buffer.length-4)
  return buffer
}
export function png(color=0, width=1, pixels=Buffer.from([0,0])) {
  const header = Buffer.from([0,0,0,1,0,0,0,1,8,3,0,0,0])
  header.writeUInt32BE(width)
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('PLTE',Buffer.from([color,0,0])),
    chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))])
}
export function record(id,labels) { return {_id:id,sex:false,violence:false,keywords:labels.map(keyword=>({keyword}))} }
export const json = value => Response.json(value)
