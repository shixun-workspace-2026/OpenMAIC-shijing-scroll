'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Phone, PhoneOff, Video, VideoOff } from 'lucide-react';
import type { ChatCall } from '@/lib/poetry/social-types';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import type { usePeerCall } from './use-peer-call';
import styles from './chat.module.css';

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, []);
  return (
    <time>
      {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
    </time>
  );
}

function MediaView({
  stream,
  local,
  video,
}: {
  stream: MediaStream | null;
  local?: boolean;
  video: boolean;
}) {
  const [blocked, setBlocked] = useState(false);
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current && stream) {
      ref.current.srcObject = stream;
      const el = ref.current;
      void el.play().then(
        () => setBlocked(false),
        () => setBlocked(true),
      );
      return () => {
        el.srcObject = null;
      };
    }
  }, [stream, video]);
  if (!stream || (!video && local)) return null;
  return (
    <>
      {video ? (
        <video
          ref={ref}
          autoPlay
          playsInline
          muted={local}
          aria-label={local ? '本机画面' : '好友画面'}
        />
      ) : (
        <audio ref={ref} autoPlay aria-label="好友声音" />
      )}
      {blocked && !local && (
        <button
          type="button"
          className={styles.primary}
          onClick={() =>
            void ref.current?.play().then(
              () => setBlocked(false),
              () => setBlocked(true),
            )
          }
        >
          播放好友声音
        </button>
      )}
    </>
  );
}

export function CallCard({
  call,
  controls,
}: {
  call: ChatCall;
  controls: ReturnType<typeof usePeerCall>;
}) {
  const video = call.mode === 'video';
  const incoming = !call.mine && call.status === 'ringing';
  const connected = controls.connection === 'connected';
  const status = incoming
    ? '邀请你接听'
    : controls.connection === 'disconnected'
      ? '网络不稳，正在恢复连接'
      : connected
        ? '通话中'
        : call.status === 'ringing'
          ? '等待好友接听'
          : controls.local
            ? '正在连接媒体'
            : '通话已在另一页面接听';
  return (
    <section
      className={styles.call}
      aria-label="实时通话"
      data-connection={controls.connection}
      data-call-status={call.status}
      data-mode={call.mode}
    >
      <header>
        <img
          src={normalizeLearnerAvatar(call.person.avatar)}
          alt=""
          className={styles.callAvatar}
        />
        {video ? <Video size={17} /> : <Phone size={17} />}
        <strong>
          {call.person.displayName} · {video ? '视频通话' : '语音通话'}
        </strong>
        <span className={styles.callBadge} data-connected={connected} role="status">
          {status}
        </span>
        {connected && <Elapsed />}
      </header>
      {video ? (
        <div className={styles.videosStage} data-has-remote={!!controls.remote}>
          {controls.remote && (
            <figure className={styles.remoteVideoBox}>
              <MediaView stream={controls.remote} video />
              <figcaption>好友画面</figcaption>
            </figure>
          )}
          {controls.local && (
            <figure className={controls.remote ? styles.localPipBox : styles.remoteVideoBox}>
              <MediaView stream={controls.local} local video />
              <figcaption>{controls.cameraOff ? '画面已暂停' : '我的画面'}</figcaption>
            </figure>
          )}
        </div>
      ) : (
        <MediaView stream={controls.remote} video={false} />
      )}
      <div className={styles.actions}>
        {incoming && (
          <button
            type="button"
            className={styles.primary}
            disabled={controls.busy}
            onClick={() => void controls.answer(call)}
          >
            接听
          </button>
        )}
        {controls.local && (
          <button type="button" onClick={controls.toggleMute} aria-pressed={controls.muted}>
            {controls.muted ? <MicOff size={16} /> : <Mic size={16} />}
            {controls.muted ? '打开麦克风' : '静音'}
          </button>
        )}
        {video && controls.local && (
          <button type="button" onClick={controls.toggleCamera} aria-pressed={controls.cameraOff}>
            {controls.cameraOff ? <VideoOff size={16} /> : <Video size={16} />}
            {controls.cameraOff ? '恢复画面' : '暂停画面'}
          </button>
        )}
        <button
          type="button"
          className={styles.danger}
          disabled={controls.busy}
          onClick={() => void controls.hangUp(call.id)}
        >
          <PhoneOff size={16} />
          {incoming ? '拒绝' : '挂断'}
        </button>
      </div>
    </section>
  );
}
