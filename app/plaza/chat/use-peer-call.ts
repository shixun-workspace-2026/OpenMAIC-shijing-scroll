'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallMode, ChatCall } from '@/lib/poetry/social-types';
import { socialPost, socialRequest } from './social-client';

type CallRun = {
  id: string | null;
  peer: RTCPeerConnection;
  stream: MediaStream;
  answerSet: boolean;
  seen: boolean;
};

async function localDescription(peer: RTCPeerConnection, description: RTCSessionDescriptionInit) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const onceReady = () => {
        window.clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', change);
        resolve();
      };
      const change = () => {
        if (peer.iceGatheringState === 'complete') onceReady();
      };
      const timer = window.setTimeout(onceReady, 4500);
      peer.addEventListener('icegatheringstatechange', change);
      change();
    });
  }
  if (!peer.localDescription || peer.signalingState === 'closed') throw new Error('通话已经取消。');
  return peer.localDescription.toJSON();
}

export function usePeerCall(
  call: ChatCall | null,
  refresh: () => Promise<void>,
  report: (error: string) => void,
) {
  const run = useRef<CallRun | null>(null);
  const operation = useRef(false);
  const mounted = useRef(false);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState<RTCPeerConnectionState>('new');
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);

  const stop = useCallback(() => {
    const current = run.current;
    run.current = null;
    if (!current) return;
    current.peer.onconnectionstatechange = null;
    current.peer.ontrack = null;
    current.peer.close();
    current.stream.getTracks().forEach((track) => track.stop());
    setLocal(null);
    setRemote(null);
    setMuted(false);
    setCameraOff(false);
    setConnection('new');
  }, []);

  useEffect(() => {
    mounted.current = true;
    const endSilently = () => {
      if (run.current?.id) {
        void fetch('/api/poetry/social', {
          method: 'POST',
          keepalive: true,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'end', callId: run.current.id }),
        }).catch(() => {});
      }
      stop();
    };
    window.addEventListener('pagehide', endSilently);
    return () => {
      mounted.current = false;
      window.removeEventListener('pagehide', endSilently);
      endSilently();
    };
  }, [stop]);

  useEffect(() => {
    const current = run.current;
    if (!current?.id || busy) return;
    if (call?.id !== current.id) {
      if (current.seen) stop();
      return;
    }
    current.seen = true;
    if (call.mine && call.answer && !current.answerSet) {
      current.answerSet = true;
      void current.peer.setRemoteDescription(call.answer).catch(() => {
        if (run.current !== current) return;
        report('无法接通，通话已结束。');
        stop();
        void socialPost({ action: 'end', callId: current.id }).then(refresh, refresh);
      });
    }
  }, [busy, call, refresh, report, stop]);

  async function prepare(mode: CallMode): Promise<CallRun> {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('浏览器当前无法使用麦克风或摄像头。');
    const { iceServers } = await socialRequest<{ iceServers: RTCIceServer[] }>(
      '/api/poetry/social/ice',
    );
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: mode === 'video',
    });
    if (!mounted.current) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error('通话页面已关闭。');
    }
    let peer: RTCPeerConnection;
    try {
      peer = new RTCPeerConnection({ iceServers });
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
    const current: CallRun = { id: null, peer, stream, answerSet: false, seen: false };
    run.current = current;
    peer.ontrack = (event) => {
      if (run.current === current) setRemote(event.streams[0] ?? new MediaStream([event.track]));
    };
    peer.onconnectionstatechange = () => {
      if (run.current !== current) return;
      setConnection(peer.connectionState);
      if (peer.connectionState === 'failed') {
        report('媒体连接中断，请检查网络后重新拨打。');
        stop();
        if (current.id)
          void socialPost({ action: 'end', callId: current.id }).then(refresh, refresh);
      }
    };
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));
    setLocal(stream);
    return current;
  }

  // A media prompt or ICE gathering can outlive the owning workspace. Re-read
  // the current ref rather than narrowing it to null across an await.
  const owns = (candidate: CallRun) => run.current === candidate;

  async function open(mode: CallMode, target: string, incoming?: ChatCall) {
    if (operation.current || run.current) return;
    operation.current = true;
    setBusy(true);
    report('');
    try {
      const current = await prepare(mode);
      if (incoming?.offer) {
        await current.peer.setRemoteDescription(incoming.offer);
        current.answerSet = true;
        const answer = await localDescription(current.peer, await current.peer.createAnswer());
        await socialPost({ action: 'answer', callId: incoming.id, answer });
        current.id = incoming.id;
      } else {
        const offer = await localDescription(current.peer, await current.peer.createOffer());
        const result = await socialPost<{ id: string }>({ action: 'call', target, mode, offer });
        current.id = result.id;
      }
      if (!owns(current)) {
        void socialPost({ action: 'end', callId: current.id }).catch(() => {});
        return;
      }
      // Keep the new connection alive until its first committed server state has been read.
      await refresh();
      // A rejection can arrive before the first snapshot. Confirm the same call
      // once more before releasing the device, never close a newer call.
      window.setTimeout(async () => {
        if (!owns(current) || current.seen) return;
        try {
          const data = await socialRequest('/api/poetry/social');
          if (owns(current) && !current.seen && data.call?.id !== current.id) stop();
        } catch {
          /* network recovery will retry via SSE */
        }
      }, 3500);
    } catch (error) {
      stop();
      report(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? '请允许浏览器使用麦克风或摄像头后重试。'
          : error instanceof Error
            ? error.message
            : '通话未能建立。',
      );
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function hangUp(callId: string) {
    if (operation.current) return;
    operation.current = true;
    stop();
    try {
      await socialPost({ action: 'end', callId });
      await refresh();
    } catch (error) {
      report(error instanceof Error ? error.message : '未能结束通话。');
    } finally {
      operation.current = false;
    }
  }

  return {
    local,
    remote,
    busy,
    connection,
    muted,
    cameraOff,
    toggleCamera: () => {
      const stream = run.current?.stream;
      if (!stream?.getVideoTracks().length) return;
      const next = !cameraOff;
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !next;
      });
      setCameraOff(next);
    },
    dial: (target: string, mode: CallMode) => open(mode, target),
    answer: (incoming: ChatCall) => open(incoming.mode, incoming.person.id, incoming),
    hangUp,
    toggleMute: () => {
      if (!run.current) return;
      const next = !muted;
      run.current.stream.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
      setMuted(next);
    },
  };
}
