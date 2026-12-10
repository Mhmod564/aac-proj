import type { Label } from '../core/i18n'
// Navigation groups refer to the stable seeded entry IDs. Labels, speech and availability come from the API.
const seed = 'd9374de5-8621-48a6-bf91-b62f0ba824'
export const collections: { slug: string; label: Label; ids: string[] }[] = [
  {
    slug: 'basics',
    label: 'Everyday words',
    ids: [
      'a6b94808-c38d-4658-be37-aca057f4a581',
      '434a530c-fecf-4882-a8bf-63703c5af28d',
      '86851e39-7311-4b73-b770-4a8f1a240602',
    ],
  },
  { slug: 'food', label: 'Food & drink', ids: ['01', '02', '03'].map((n) => seed + n) },
  { slug: 'feelings', label: 'Feelings', ids: ['04', '05'].map((n) => seed + n) },
  { slug: 'people', label: 'People', ids: [seed + '07'] },
  { slug: 'places', label: 'Places', ids: [seed + '06'] },
  { slug: 'actions', label: 'Actions', ids: ['01', '02'].map((n) => seed + n) },
]
