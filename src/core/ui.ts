import { createContext, useContext } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Label } from './i18n'
import type { Preferences, User, Word, Phrase } from './types'
import type { PendingEdit } from './operations'
export type Ui = {
  drafts: Record<string, PendingEdit>
  setDraft: (board: string, edit: PendingEdit | null) => void
  prefs: Preferences
  setPrefs: Dispatch<SetStateAction<Preferences>>
  t: (key: Label) => string
  user: User | null
  signIn: (user: User) => void
  subject: string | null
  switchSubject: (id: string | null) => void
  editable: boolean
  owner: boolean
  scope: string
  notice: (key: Label) => void
  words: Word[]
  compose: (words: Word[]) => void
  undo: () => void
  canUndo: boolean
  speak: (text: string) => void
  stop: () => void
  voices: SpeechSynthesisVoice[]
  remember: (phrase: Phrase) => void
  recent: Phrase[]
  version: number
  changed: () => void
}
export const UiContext = createContext<Ui | null>(null)
export const useUi = () => {
  const ui = useContext(UiContext)
  if (!ui) throw Error('Missing app provider')
  return ui
}
