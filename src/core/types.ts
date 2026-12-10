import type { Locale } from './i18n'
export type User = { id: string; roles: string[] }
export type Page<T> = { items: T[]; nextOffset: number | null }
export type Localized = {
  label: string | null
  spokenText: string | null
  requestedLocale: Locale
  resolvedLocale: Locale | null
}
export type Word = Localized & { id: string; kind: 'CORE' | 'FRINGE'; pictogram: { id: string } | null }
export type Category = Localized & { id: string; parentId: string | null }
export type Tile = { id?: string; row: number; column: number; entry: Word | null }
export type Board = {
  id: string
  title: string
  rows: number
  columns: number
  direction: 'LTR' | 'RTL'
  locale: Locale
  revision: number
}
export type BoardView = Board & { tiles: Tile[] }
export type Phrase = { id: string; text: string; locale: Locale; revision: number }
export type Favorite = {
  id: string
  entry: Word | null
  entryId: string | null
  phraseId: string | null
  position: number
}
export type Asset = {
  imageUrl: string | null
  attribution: string
  licenseUrl: string | null
  sourceUrl: string | null
}
export type Preferences = {
  ui: Locale
  words: Locale
  speech: Locale
  voice: string
  rate: number
  pitch: number
  volume: number
  text: number
  tile: number
  symbol: number
  contrast: boolean
}
export const defaults: Preferences = {
  ui: 'en',
  words: 'en',
  speech: 'en',
  voice: '',
  rate: 1,
  pitch: 1,
  volume: 1,
  text: 100,
  tile: 88,
  symbol: 56,
  contrast: false,
}
