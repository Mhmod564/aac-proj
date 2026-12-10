import { z } from 'zod'
import type { Locale } from '../../../generated/prisma/client.js'
import { validatePng, maxAssetBytes } from './png.js'

const api = 'https://api.arasaac.org'
const assets = 'https://static.arasaac.org'
const locale = z.enum(['en','ar','he'])
const providerId = z.int().min(1).max(2147483647)
const term = z.string().trim().min(1).max(64).regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’-]*$/u)
const keyword = z.object({ keyword: z.string().trim().min(1).max(160) })
const record = z.object({ _id: providerId, keywords: z.array(keyword).max(256).optional(),
  sex: z.boolean(), violence: z.boolean() })
type Failure = 'unavailable' | 'rate_limited' | 'invalid_response' | 'not_found' | 'timeout'
export class ProviderError extends Error {
  constructor(readonly reason: Failure, readonly retryAfterSeconds?: number) { super(reason) }
}
function retryDelay(value: string | null) {
  if (!value) return undefined
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000)
  return Number.isFinite(seconds) ? Math.min(3600, Math.max(1, seconds)) : undefined
}
export function arasaacProvider(transport: typeof fetch = fetch, timeoutMs = 5000) {
  async function read(origin: typeof api | typeof assets, path: string, format: string, limit: number) {
    const url = new URL(path, origin)
    if (url.origin !== origin || ![api, assets].includes(url.origin)) throw new ProviderError('invalid_response')
    const deadline = AbortSignal.timeout(timeoutMs)
    let response: Response | undefined
    try {
      response = await transport(url, { method: 'GET', redirect: 'error', credentials: 'omit',
        headers: { Accept: format }, signal: deadline })
      if (response.status === 429) throw new ProviderError('rate_limited', retryDelay(response.headers.get('retry-after')))
      if (response.status === 404) throw new ProviderError('not_found')
      if (response.status !== 200) throw new ProviderError('unavailable')
      if (response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== format ||
          Number(response.headers.get('content-length')) > limit || !response.body) throw new ProviderError('invalid_response')
      const chunks: Uint8Array[] = []
      let bytes = 0
      for await (const chunk of response.body) {
        bytes += chunk.byteLength
        if (bytes > limit) throw new ProviderError('invalid_response')
        chunks.push(chunk)
      }
      return Buffer.concat(chunks, bytes)
    } catch (error) {
      if (error instanceof ProviderError) throw error
      throw new ProviderError(deadline.aborted ? 'timeout' : 'unavailable')
    } finally {
      if (response?.body && !response.bodyUsed) await response.body.cancel().catch(() => undefined)
    }
  }
  async function json(path: string, limit: number): Promise<unknown> {
    const bytes = await read(api, path, 'application/json', limit)
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) }
    catch { throw new ProviderError('invalid_response') }
  }
  return {
    async search(language: Locale, query: string) {
      const path = '/v1/pictograms/' + locale.parse(language) + '/search/' + encodeURIComponent(term.parse(query))
      const result = z.array(record).max(5000).safeParse(await json(path, 2 * 1024 * 1024))
      if (!result.success) throw new ProviderError('invalid_response')
      return result.data.filter(row => !row.sex && !row.violence && row.keywords?.length).slice(0, 25)
        .map(row => ({ providerId: row._id, labels: row.keywords!.map(k => k.keyword) }))
    },
    async lookup(language: Locale, id: number) {
      const path = '/v1/pictograms/' + locale.parse(language) + '/' + providerId.parse(id)
      try {
        const row = record.safeParse(await json(path, 128 * 1024))
        if (!row.success || row.data._id !== id) throw new ProviderError('invalid_response')
        if (row.data.sex || row.data.violence) throw new ProviderError('invalid_response')
        return row.data.keywords?.map(k => k.keyword) ?? []
      } catch (error) {
        if (error instanceof ProviderError && error.reason === 'not_found') return []
        throw error
      }
    },
    async image(id: number) {
      providerId.parse(id)
      const bytes = await read(assets, '/pictograms/' + id + '/' + id + '_300.png', 'image/png', maxAssetBytes)
      try { validatePng(bytes) } catch { throw new ProviderError('invalid_response') }
      return bytes
    },
  }
}
