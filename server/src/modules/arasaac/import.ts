import { createHash } from 'node:crypto'
import type { Locale, PrismaClient } from '../../../generated/prisma/client.js'
import { arasaacProvider } from './provider.js'
import { approvedReleases, starterWords, type Release } from './starter.js'
import { validatePng } from './png.js'
import { providerName } from './assets.js'
export function candidate(id: number) {
  const word = starterWords.find(item => item.providerId === id)
  if (!word) throw Error('Unknown starter candidate')
  return word
}
function provenance(id: number, hash: string) {
  return { source: providerName, externalId: String(id), assetKey: 'sha256/'+hash+'.png', sha256: hash,
    creator: 'Sergio Palao', rightsHolder: 'Government of Aragón', license: 'CC BY-NC-SA 4.0',
    sourceUrl: 'https://arasaac.org/pictograms/en/'+id, modificationNote: 'Original artwork, unmodified.' }
}
export async function stage(db: PrismaClient, id: number, provider = arasaacProvider()) {
  const word = candidate(id)
  const translations: {locale: Locale, label: string}[] = []
  for (const language of ['en','ar','he'] as const) {
    const labels = await provider.lookup(language, id)
    if (language === 'en' && !labels.some(label => label.toLowerCase() === word.labels.en.toLowerCase())) {
      throw Error('Candidate meaning requires review')
    }
    if (labels.length) translations.push({locale:language, label:labels[0]})
  }
  const content = await provider.image(id)
  validatePng(content)
  const hash = createHash('sha256').update(content).digest('hex')
  return db.$transaction(async tx => {
    const targets = await tx.$queryRaw<{pictogram_id: string | null}[]>`SELECT pictogram_id FROM vocabulary_entries
      WHERE id=${word.id}::uuid AND owner_id IS NULL FOR UPDATE`
    if (!targets.length) throw Error('Seed the starter vocabulary first')
    const meta = provenance(id,hash)
    const existing = await tx.pictogram.findFirst({where:{ownerId:null,source:providerName,externalId:String(id)},
      select:{id:true,sha256:true,assetKey:true,creator:true,rightsHolder:true,license:true,sourceUrl:true,modificationNote:true}})
    if (existing && existing.sha256 !== hash) throw Error('Provider bytes changed. A new review is required.')
    if (targets[0].pictogram_id && targets[0].pictogram_id !== existing?.id) throw Error('Word already has another pictogram')
    const picture = existing ?? await tx.pictogram.create({data:meta,select:{id:true}})
    const stored = await tx.pictogramAsset.findUnique({where:{pictogramId:picture.id},
      select:{entryId:true,approvedAt:true,sha256:true}})
    if (stored && (stored.entryId !== word.id || stored.sha256 !== hash)) throw Error('Candidate binding conflict')
    if (!stored) await tx.pictogramAsset.create({data:{pictogramId:picture.id,entryId:word.id,content,sha256:hash}})
    if (!stored?.approvedAt) {
      if (existing && (existing.assetKey !== meta.assetKey || existing.creator !== meta.creator ||
        existing.rightsHolder !== meta.rightsHolder || existing.license !== meta.license ||
        existing.sourceUrl !== meta.sourceUrl || existing.modificationNote !== meta.modificationNote)) {
        await tx.pictogram.update({where:{id:picture.id},data:meta})
      }
      const previous = await tx.pictogramTranslation.findMany({where:{pictogramId:picture.id},select:{locale:true,label:true}})
      await tx.pictogramTranslation.deleteMany({where:{pictogramId:picture.id,locale:{notIn:translations.map(t=>t.locale)}}})
      for (const row of translations) {
        if (previous.some(t=>t.locale === row.locale && t.label === row.label)) continue
        await tx.pictogramTranslation.upsert({where:{pictogramId_locale:{pictogramId:picture.id,locale:row.locale}},
          create:{pictogramId:picture.id,...row}, update:{label:row.label}})
      }
    }
    return { entryId:word.id, pictogramId:picture.id, sha256:hash, approved:Boolean(stored?.approvedAt) }
  })
}

// Only called by the trusted operator CLI. The application role has SELECT access subject to RLS.
export async function publish(db: PrismaClient, id: number, releases: readonly Release[] = approvedReleases) {
  const word = candidate(id)
  const approval = releases.find(row => row.providerId === id && row.entryId === word.id && row.decision.trim())
  if (!approval || !/^[a-f0-9]{64}$/.test(approval.sha256)) throw Error('No approved release for this candidate')
  await db.$transaction(async tx => {
    const targets = await tx.$queryRaw<{pictogram_id:string|null}[]>`SELECT pictogram_id FROM vocabulary_entries
      WHERE id=${word.id}::uuid AND owner_id IS NULL AND published FOR UPDATE`
    const asset = await tx.pictogramAsset.findUnique({where:{entryId:word.id},
      select:{pictogramId:true,sha256:true,pictogram:{select:{source:true,externalId:true,sha256:true,ownerId:true}}}})
    if (!targets.length || !asset || asset.sha256 !== approval.sha256 || asset.pictogram.sha256 !== approval.sha256 ||
      asset.pictogram.source !== providerName || asset.pictogram.ownerId !== null || asset.pictogram.externalId !== String(id) ||
      (targets[0].pictogram_id && targets[0].pictogram_id !== asset.pictogramId)) throw Error('Release does not match staged artwork')
    await tx.pictogramAsset.updateMany({where:{entryId:word.id,approvedAt:null},data:{approvedAt:new Date()}})
    if (!targets[0].pictogram_id) await tx.vocabularyEntry.update({where:{id:word.id},data:{pictogramId:asset.pictogramId}})
  })
}
export async function withdraw(db: PrismaClient, id: number) {
  const word = candidate(id)
  await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM vocabulary_entries WHERE id=${word.id}::uuid AND owner_id IS NULL FOR UPDATE`
    const asset = await tx.pictogramAsset.findUnique({where:{entryId:word.id},select:{pictogramId:true}})
    if (!asset) return
    await tx.pictogramAsset.update({where:{entryId:word.id},data:{approvedAt:null}})
    await tx.vocabularyEntry.updateMany({where:{id:word.id,ownerId:null,pictogramId:asset.pictogramId},data:{pictogramId:null}})
  })
}
