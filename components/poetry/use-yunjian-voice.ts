'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTTSSelection } from '@/lib/audio/use-tts-selection';
import { useBrowserTTS } from '@/lib/hooks/use-browser-tts';
import type { YunjianPersonaProfile } from '@/lib/poetry/yunjian';
import { useShijingBgmDuck } from './shijing-bgm-provider';

export function useYunjianVoice(profile: YunjianPersonaProfile, topic: string | null) {
  const selection = useTTSSelection();
  const [reading, setReading] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState('');
  const request = useRef<AbortController | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const { speak, cancel } = useBrowserTTS({
    getSettings: () => ({ locale: 'zh-CN', rate: selection?.speed }),
    onEnd: () => setReading(null),
    onError: () => setVoiceError('当前设备无法完整朗读，请检查中文语音设置。'),
  });
  useShijingBgmDuck('yunjian-study', Boolean(reading));

  const stop = useCallback(() => {
    request.current?.abort();
    request.current = null;
    if (audio.current) {
      audio.current.onended = audio.current.onerror = null;
      audio.current.pause();
      audio.current = null;
    }
    cancel();
    setReading(null);
    setVoiceError('');
  }, [cancel]);

  useEffect(() => stop, [stop, topic, profile.id]);

  const read = async (id: string, content: string) => {
    stop();
    if (reading === id || !topic) return;
    const text = content
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*#_~`>|]/g, '')
      .trim();
    if (!text) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setReading(id);
    const fallback = async () => {
      if (signal.aborted) return;
      const voice = window.speechSynthesis
        ?.getVoices()
        .find((v) => /zh[-_]CN/i.test(v.lang) && profile.browserVoicePattern.test(v.name));
      const started = await speak(text, voice?.name).catch(() => false);
      if (!started && !signal.aborted) {
        setReading(null);
        setVoiceError('暂时无法朗读，请检查语音设置。');
      }
    };

    if (selection && selection.providerId !== 'browser-native-tts') {
      try {
        const response = await fetch('/api/generate/tts', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            audioId: 'yunjian-' + id,
            ttsSpeed: selection.speed,
            ttsVoice: selection.providerId === 'qwen-tts' ? profile.qwenVoice : selection.voice,
          }),
        });
        const result = response.ok ? await response.json() : null;
        if (signal.aborted) return;
        if (result?.base64) {
          const player = new Audio(
            'data:audio/' + (result.format || 'mp3') + ';base64,' + result.base64,
          );
          audio.current = player;
          player.onended = () => {
            if (!signal.aborted) setReading(null);
          };
          await player.play();
          if (!signal.aborted) player.onerror = () => void fallback();
          return;
        }
      } catch {
        // Fall through to the same browser voice used for classroom recitation.
      }
    }
    await fallback();
  };
  return { reading, read, stop, voiceError };
}
