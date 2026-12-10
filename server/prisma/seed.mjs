import { connectDatabase } from '../dist/src/infrastructure/database.js'

const database = connectDatabase(process.env.DATABASE_URL)
const categoryId = '8cfd7647-54fe-4797-aabc-719100d43f21'
const entries = [
  ['a6b94808-c38d-4658-be37-aca057f4a581', { ar: 'نعم', he: 'כן', en: 'Yes' }],
  ['434a530c-fecf-4882-a8bf-63703c5af28d', { ar: 'لا', he: 'לא', en: 'No' }],
  ['86851e39-7311-4b73-b770-4a8f1a240602', { ar: 'مساعدة', he: 'עזרה', en: 'Help' }],
]
const localized = labels => Object.entries(labels).map(([locale, label]) => ({ locale, label }))

try {
  await database.prisma.$transaction(async tx => {
    const category = await tx.category.upsert({
      where: { id: categoryId }, update: {}, create: { id: categoryId, published: true },
    })
    if (category.ownerId !== null) throw Error('Starter category ID is in use')
    await tx.categoryTranslation.createMany({ skipDuplicates: true,
      data: localized({ ar: 'أساسيات', he: 'מילים בסיסיות', en: 'Basics' }).map(row => ({ ...row, categoryId })) })
    for (const [id, labels] of entries) {
      const entry = await tx.vocabularyEntry.upsert({ where: { id }, update: {}, create: { id, kind: 'CORE', published: true } })
      if (entry.ownerId !== null) throw Error('Starter entry ID is in use')
      await tx.vocabularyTranslation.createMany({ skipDuplicates: true,
        data: localized(labels).map(row => ({ ...row, entryId: id })) })
      await tx.categoryEntry.createMany({ data: [{ categoryId, entryId: id }], skipDuplicates: true })
    }
  })
  console.log('Starter vocabulary available.')
} finally { await database.close() }
