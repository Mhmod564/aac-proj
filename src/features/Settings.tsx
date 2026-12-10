import { AudioLines } from 'lucide-react'
import { Language } from '../components/Common'
import { browserSpeech } from '../core/speech'
import { translate } from '../core/i18n'
import { useUi } from '../core/ui'
const sliders = [
  ['rate', 'Rate', 0.5, 2, 0.1],
  ['pitch', 'Pitch', 0, 2, 0.1],
  ['volume', 'Volume', 0, 1, 0.1],
  ['text', 'Text size', 90, 145, 5],
  ['tile', 'Tile size', 75, 170, 5],
  ['symbol', 'Pictogram size', 32, 96, 4],
] as const
export function Settings() {
  const { prefs, setPrefs, t, voices, speak, stop } = useUi()
  const range = ([key, label, min, max, step]: (typeof sliders)[number]) => (
    <label key={key}>
      {t(label)} · {prefs[key]}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={prefs[key]}
        onChange={(e) => setPrefs((p) => ({ ...p, [key]: Number(e.target.value) }))}
      />
    </label>
  )
  return (
    <>
      <h1>{t('Settings')}</h1>
      <section className="panel">
        <h2>{t('Appearance')}</h2>
        <div className="fields">
          <Language
            label="App language"
            value={prefs.ui}
            onChange={(ui) => setPrefs((p) => ({ ...p, ui }))}
          />
          <Language
            label="Word language"
            value={prefs.words}
            onChange={(words) => setPrefs((p) => ({ ...p, words }))}
          />
        </div>
        <div className="fields">{sliders.slice(3).map(range)}</div>
        <label className="check">
          <input
            type="checkbox"
            checked={prefs.contrast}
            onChange={(e) => setPrefs((p) => ({ ...p, contrast: e.target.checked }))}
          />
          {t('High contrast')}
        </label>
      </section>
      <section className="panel">
        <h2>{t('Voice preferences')}</h2>
        <div className="voices">
          {(['Man', 'Woman', 'Boy', 'Girl'] as const).map((category) => {
            const voice = voices.find((v) => browserSpeech.categories(v).includes(category))
            return (
              <button
                className="voice-card"
                key={category}
                disabled={!voice}
                onClick={() => voice && setPrefs((p) => ({ ...p, voice: voice.voiceURI }))}
              >
                <AudioLines />
                <span>
                  <b>{t(category)}</b>
                  <small>{voice?.name ?? t('Unavailable')}</small>
                </span>
              </button>
            )
          })}
        </div>
        <p className="muted">{t('Device voices do not specify age or gender.')}</p>
        <div className="fields">
          <Language
            label="Speech language"
            value={prefs.speech}
            onChange={(speech) => setPrefs((p) => ({ ...p, speech, voice: '' }))}
          />
          <label>
            {t('System voice')}
            <select
              disabled={!voices.length}
              value={prefs.voice || voices.find((v) => v.default)?.voiceURI || voices[0]?.voiceURI || ''}
              onChange={(e) => setPrefs((p) => ({ ...p, voice: e.target.value }))}
            >
              {!voices.length && <option>{t('No local voice for this language.')}</option>}
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="fields">{sliders.slice(0, 3).map(range)}</div>
        <div className="actions">
          <button
            className="primary"
            disabled={!voices.length}
            onClick={() => speak(translate(prefs.speech, 'Hello'))}
          >
            {t('Preview voice')}
          </button>
          <button onClick={stop}>{t('Stop')}</button>
        </div>
      </section>
    </>
  )
}
