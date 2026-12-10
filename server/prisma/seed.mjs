import { connectDatabase } from '../dist/src/infrastructure/database.js'
import { starterWords } from '../dist/src/modules/arasaac/starter.js'

const database = connectDatabase(process.env.DATABASE_URL)
const categoryId = '8cfd7647-54fe-4797-aabc-719100d43f21'
const localized = labels => Object.entries(labels).map(([locale, label]) => ({ locale, label }))

try {
  await database.prisma.$transaction(async tx => {
    const category = await tx.category.upsert({
      where: { id: categoryId }, update: {}, create: { id: categoryId, published: true },
    })
    if (category.ownerId !== null) throw Error('Starter category ID is in use')
    await tx.categoryTranslation.createMany({ skipDuplicates: true,
      data: localized({ ar: 'أساسيات', he: 'מילים בסיסיות', en: 'Basics' }).map(row => ({ ...row, categoryId })) })
    for (const { id, kind, labels } of starterWords) {
      const entry = await tx.vocabularyEntry.upsert({ where: { id }, update: {}, create: { id, kind, published: true } })
      if (entry.ownerId !== null) throw Error('Starter entry ID is in use')
      await tx.vocabularyTranslation.createMany({ skipDuplicates: true,
        data: localized(labels).map(row => ({ ...row, entryId: id })) })
      await tx.categoryEntry.createMany({ data: [{ categoryId, entryId: id }], skipDuplicates: true })
    }
  })
  console.log('Starter vocabulary available.')
} finally { await database.close() }
