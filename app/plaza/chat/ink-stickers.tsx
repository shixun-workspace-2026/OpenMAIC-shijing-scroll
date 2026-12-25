'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Pause, Play, Volume2 } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { readChatShare } from '@/lib/poetry/chat-share';
import { SharedContentCard } from './shared-content-card';
import sharing from './content-sharing.module.css';
import {
  parseImageToken,
  parsePoemCardMessage,
  parseQuoteMessage,
  parseVoiceToken,
} from '@/lib/poetry/social-message-format';
import styles from './chat.module.css';

// Original inline art. Only exact, known tokens can render an illustration.
export const stickers = ['好诗', '收到', '多谢', '晚安', '喝茶', '妙啊', '想想', '再会'];
export function token(name: string) {
  return '[墨团·' + name + ']';
}

function VoiceNoteBubble({ url, durationSec }: { url: string; durationSec: number }) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  function togglePlay() {
    if (!audioRef.current) {
      const audio = new Audio(url);
      audio.onended = () => setPlaying(false);
      audio.onerror = () => {
        setPlaying(false);
        setError(true);
      };
      audioRef.current = audio;
    }
    const el = audioRef.current;
    if (playing) {
      el.pause();
      el.currentTime = 0;
      setPlaying(false);
      return;
    }
    setError(false);
    void el.play().then(
      () => setPlaying(true),
      () => {
        setPlaying(false);
        setError(true);
      },
    );
  }

  const widthPx = Math.min(220, 108 + durationSec * 3);
  return (
    <button
      type="button"
      className={styles.voicePill}
      data-playing={playing}
      style={{ minWidth: `${widthPx}px` }}
      onClick={togglePlay}
      aria-label={playing ? '暂停语音消息' : `播放 ${durationSec} 秒语音消息`}
    >
      {playing ? <Pause size={15} /> : <Play size={15} />}
      <span className={styles.voiceBars} aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className={styles.voiceDuration}>{error ? '播放失败' : `${durationSec}"`}</span>
      <Volume2 size={14} className={styles.voiceIcon} aria-hidden="true" />
    </button>
  );
}

function renderPlainOrLinks(text: string) {
  return (
    <>
      {text.split('\n').map((line, index) => {
        const poem = /^\/poems\/cp-[a-f0-9]{24}$/.test(line);
        const work = /^\/plaza\/pub_[a-f0-9]{24}$/.test(line);
        return (
          <span key={index}>
            {index ? '\n' : ''}
            {poem || work ? (
              <ShijingLink href={line}>{poem ? '读原诗' : '查看作品'} ↗</ShijingLink>
            ) : (
              line
            )}
          </span>
        );
      })}
    </>
  );
}

export function InkMessage({
  text,
  onPreviewImage,
}: {
  text: string;
  onPreviewImage?: (url: string) => void;
}) {
  // 3. Quoted reply message
  const quoted = parseQuoteMessage(text);
  if (quoted) {
    return (
      <div className={styles.quotedWrap}>
        <div className={styles.quotedBody}><InkMessage text={quoted.body} onPreviewImage={onPreviewImage} /></div>
        <div className={styles.quotedRef}>
          <strong>{quoted.author}</strong>：{quoted.snippet}
        </div>
      </div>
    );
  }

  const shared = readChatShare(text);
  if (shared.card) return <span className={sharing.message}>
    {shared.text && <span className={sharing.messageText}><InkMessage text={shared.text} onPreviewImage={onPreviewImage} /></span>}
    <SharedContentCard card={shared.card} />
  </span>;
  // 1. Image message
  const img = parseImageToken(text);
  if (img) {
    const displayW = Math.min(240, Math.max(120, img.width));
    const displayH = Math.min(240, Math.max(90, Math.round((displayW * img.height) / Math.max(1, img.width))));
    return (
      <button
        type="button"
        className={styles.chatImageBtn}
        onClick={() => onPreviewImage?.(img.url)}
        aria-label="查看大图"
      >
        <img
          src={img.url}
          alt="聊天图片"
          width={displayW}
          height={displayH}
          style={{ aspectRatio: `${img.width} / ${img.height}` }}
          className={styles.chatImage}
        />
      </button>
    );
  }

  // 2. Voice note message
  const voice = parseVoiceToken(text);
  if (voice) {
    return <VoiceNoteBubble url={voice.url} durationSec={voice.durationSec} />;
  }

  // 4. Poem or Plaza Work share card
  const card = parsePoemCardMessage(text);
  if (card) {
    return (
      <ShijingLink href={card.href} className={styles.poemShareCard}>
        <div className={styles.poemCardHead}>
          <span className={styles.poemCardSeal} aria-hidden="true">
            {card.kind === 'poem' ? '诗' : '作'}
          </span>
          <div className={styles.poemCardTitles}>
            <strong>《{card.title}》</strong>
            {card.author && <small>{card.author}</small>}
          </div>
        </div>
        {card.excerpt && <p className={styles.poemCardExcerpt}>{card.excerpt}</p>}
        <span className={styles.poemCardFoot}>
          <BookOpen size={13} aria-hidden="true" />
          {card.kind === 'poem' ? '点击品读原诗 ↗' : '点击查看广场作品 ↗'}
        </span>
      </ShijingLink>
    );
  }

  // 5. Ink sticker
  const i = stickers.findIndex((name) => token(name) === text);
  if (i < 0) return renderPlainOrLinks(text);

  const happy = [0, 2, 4, 7].includes(i);
  const ink = '#343d36',
    red = '#a24632';
  return (
    <svg
      width="108"
      height="108"
      viewBox="0 0 120 120"
      role="img"
      aria-label={'表情：' + stickers[i]}
    >
      <circle
        cx="60"
        cy="56"
        r="48"
        fill={
          ['#efd6b4', '#c4dbcb', '#f2d1c6', '#bfcdd9', '#ded8a8', '#eacfba', '#c8ddd8', '#edd5aa'][
            i
          ]
        }
      />
      <g
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="#fff9e8"
        transform={'rotate(' + [-7, 3, 9, 11, -4, 0, -8, 7][i] + ' 60 57)'}
      >
        <path d="M24 70Q16 61 24 45L22 19Q24 13 43 30Q57 26 71 31L90 18Q96 16 92 47Q105 77 77 81L43 82Q29 83 24 70Z" />
        <path d="M26 25L28 40L38 32ZM88 25L79 33L88 40Z" fill="#e6ae95" stroke="none" />
        <path d="M41 31Q50 43 59 30Q65 43 74 31Q56 24 41 31" stroke="none" fill={ink} />
        {[44, 72].map((x) => (
          <g key={x} transform={'translate(' + x + ' 51)'}>
            {i === 3 ? (
              <path d="M-5 0Q0 5 5 0" />
            ) : happy ? (
              <path d="M-5 1Q0 -6 5 1" fill="none" />
            ) : (
              <ellipse cx={i === 6 ? 3 : 0} cy="0" rx="1.5" ry="3" fill={ink} />
            )}
            <ellipse cx={x < 58 ? -8 : 8} cy="9" rx="6" ry="3" fill="#e8ac98" stroke="none" />
          </g>
        ))}
        {i === 5 || i === 3 ? (
          <ellipse cx="58" cy="62" rx="4" ry="5" fill={red} />
        ) : (
          <path d="M51 60Q54 65 58 60Q62 65 65 60" fill="none" />
        )}
        <path d="M16 56L28 59M17 66L28 64M90 59L102 56M90 64L101 66" />
        <ellipse cx="40" cy="79" rx="10" ry="8" />
        <ellipse
          cx={i === 7 || i === 1 ? 93 : 73}
          cy={i === 7 || i === 1 ? 67 : i === 6 ? 64 : 79}
          rx="10"
          ry="9"
        />
      </g>
      <g fill={red}>
        {i === 3 ? (
          <path d="M89 1A14 14 0 1 0 109 19Q87 23 89 1" />
        ) : i === 4 ? (
          <path d="M45 69H75Q73 88 60 88Q47 88 45 69M53 66Q48 63 55 56Q53 60 56 65" />
        ) : i === 2 ? (
          <path d="M98 24Q78 8 90 6Q96 4 98 10Q107 0 111 10Q113 15 98 24" />
        ) : i === 6 ? (
          <text x="87" y="26" fontSize="30">
            ?
          </text>
        ) : (
          <path d="M100 2L104 14L115 18L104 21L100 34L96 21L85 18L96 14ZM13 31L16 38L23 40L16 43L13 49L10 43L4 40L10 38Z" />
        )}
        <rect x="27" y="84" width="66" height="30" rx="9" />
      </g>
      <text
        x="60"
        y="106"
        fontSize="21"
        fontWeight="bold"
        textAnchor="middle"
        fontFamily="var(--shijing-serif)"
        fill="#fff9e9"
      >
        {stickers[i]}
      </text>
    </svg>
  );
}
