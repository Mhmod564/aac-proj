import { useEffect, useState } from 'react'
import type { Preferences } from './types'
import type { Label } from './i18n'
export type VoiceCategory = 'Man' | 'Woman' | 'Boy' | 'Girl'
export interface SpeechProvider {
  categories(voice: SpeechSynthesisVoice): readonly VoiceCategory[]
  speak(text: string, voice: SpeechSynthesisVoice, prefs: Preferences, failed: () => void): void
  stop(): void
}
export const browserSpeech: SpeechProvider = {
  categories: () => [], // The browser supplies neither age nor gender metadata.
  speak(text, voice, prefs, failed) {
    this.stop()
    const message = new SpeechSynthesisUtterance(text)
    Object.assign(message, {
      voice,
      lang: voice.lang,
      rate: prefs.rate,
      pitch: prefs.pitch,
      volume: prefs.volume,
    })
    message.onerror = (e) => {
      if (!['interrupted', 'canceled'].includes(e.error)) failed()
    }
    window.speechSynthesis.speak(message)
  },
  stop() {
    window.speechSynthesis?.cancel()
  },
}
export function useSpeech(prefs: Preferences, notice: (key: Label) => void) {
  const [available, setAvailable] = useState<SpeechSynthesisVoice[]>([])
  useEffect(() => {
    const engine = window.speechSynthesis
    if (!engine) return
    const update = () => setAvailable(engine.getVoices().filter((v) => v.localService))
    update()
    engine.addEventListener('voiceschanged', update)
    return () => {
      engine.removeEventListener('voiceschanged', update)
      engine.cancel()
    }
  }, [])
  const voices = available.filter((v) => v.lang.split(/[-_]/)[0].toLowerCase() === prefs.speech)
  function speak(text: string) {
    const voice =
      voices.find((v) => v.voiceURI === prefs.voice) ?? voices.find((v) => v.default) ?? voices[0]
    if (!voice) {
      notice('No local voice for this language.')
      return
    }
    if (text.trim()) browserSpeech.speak(text, voice, prefs, () => notice('Unavailable'))
  }
  return { voices, speak, stop: () => browserSpeech.stop() }
}
