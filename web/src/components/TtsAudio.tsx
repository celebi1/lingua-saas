import { useEffect, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { mediaUrl } from '../api/client';

const TTS_LOCALE: Record<string, string> = {
  EN: 'en-US',
  DE: 'de-DE',
  FR: 'fr-FR',
  RU: 'ru-RU',
  AR: 'ar-SA',
  ES: 'es-ES',
};

export function speakText(text: string, lang?: string | null, onEnd?: () => void): boolean {
  if (!text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.trim());
  u.lang = TTS_LOCALE[(lang ?? 'EN').toUpperCase()] ?? 'en-US';
  if (onEnd) {
    u.onend = onEnd;
    u.onerror = onEnd;
  }
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Plays cached MP3 when audioUrl is present; falls back to browser Web Speech API
 * when no audioUrl exists (or if the MP3 fails to load).
 */
export function TtsAudio({
  audioUrl,
  text,
  lang,
  label = 'Sesli Dinle (TTS)',
}: {
  audioUrl?: string | null;
  text?: string | null;
  lang?: string | null;
  label?: string;
}) {
  const [audioFailed, setAudioFailed] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    setAudioFailed(false);
    setSpeaking(false);
    return () => stopSpeaking();
  }, [audioUrl, text]);

  if (audioUrl && !audioFailed) {
    return (
      <audio
        controls
        src={mediaUrl(audioUrl)}
        onError={() => setAudioFailed(true)}
        className="w-full"
      />
    );
  }

  const canSpeak = Boolean(text?.trim()) && typeof window !== 'undefined' && 'speechSynthesis' in window;
  if (!canSpeak) return null;

  function toggle() {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
    } else {
      const ok = speakText(text!, lang, () => setSpeaking(false));
      setSpeaking(ok);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      {speaking ? <Square className="h-3.5 w-3.5 text-indigo-600" /> : <Volume2 className="h-3.5 w-3.5 text-indigo-600" />}
      {speaking ? 'Durdur' : label}
    </button>
  );
}
