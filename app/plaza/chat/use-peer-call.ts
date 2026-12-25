'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallMode, ChatCall } from '@/lib/poetry/social-types';
import { socialPost, socialRequest } from './social-client';

type CallRun = {
  id: string | null;
  peer: RTCPeerConnection;
  stream: MediaStream;
  remoteStream: MediaStream;
  answerSet: boolean;
  seen: boolean;
};

function describeMediaError(error: unknown, mode: CallMode): string {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return '浏览器未获得麦克风或摄像头权限，请在地址栏允许后重试。';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return mode === 'video'
          ? '未检测到可用的摄像头或麦克风，请检查设备连接，或改用语音通话。'
          : '未检测到可用的麦克风设备，请检查设备连接后重试。';
      case 'NotReadableError':
      case 'TrackStartError':
        return '麦克风或摄像头正被其他程序占用，请关闭占用程序后重试。';
      case 'OverconstrainedError':
      case 'ConstraintNotSatisfiedError':
        return '当前设备不支持所选通话画质，请尝试语音通话或检查设备。';
      case 'SecurityError':
        return '当前页面环境不允许访问音视频设备，请使用 HTTPS 或 localhost 访问。';
      default:
        break;
    }
  }
  return error instanceof Error ? error.message : '通话未能建立。';
}

function resolveConnectionState(peer: RTCPeerConnection): RTCPeerConnectionState {
  if (
    peer.connectionState === 'connected' ||
    peer.iceConnectionState === 'connected' ||
    peer.iceConnectionState === 'completed'
  ) {
    return 'connected';
  }
  if (peer.connectionState === 'failed' || peer.iceConnectionState === 'failed') {
    return 'failed';
  }
  if (peer.connectionState === 'disconnected' || peer.iceConnectionState === 'disconnected') {
    return 'disconnected';
  }
  return peer.connectionState;
}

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
    current.peer.oniceconnectionstatechange = null;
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
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      throw new Error('语音/视频通话需要在 HTTPS 或 localhost 安全环境下使用。');
    }
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('当前浏览器不支持调用麦克风或摄像头，请更换现代浏览器重试。');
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
    const remoteStream = new MediaStream();
    const current: CallRun = {
      id: null,
      peer,
      stream,
      remoteStream,
      answerSet: false,
      seen: false,
    };
    run.current = current;
    peer.ontrack = (event) => {
      if (run.current !== current) return;
      const incomingStream = event.streams[0];
      if (incomingStream) {
        setRemote(incomingStream);
        return;
      }
      if (!current.remoteStream.getTracks().some((t) => t.id === event.track.id)) {
        current.remoteStream.addTrack(event.track);
      }
      setRemote(new MediaStream(current.remoteStream.getTracks()));
    };
    const syncState = () => {
      if (run.current !== current) return;
      const effective = resolveConnectionState(peer);
      setConnection(effective);
      if (effective === 'failed') {
        report('媒体连接中断，如双方不在同一局域网请确认已配置 STUN/TURN 穿透服务。');
        stop();
        if (current.id)
          void socialPost({ action: 'end', callId: current.id }).then(refresh, refresh);
      }
    };
    peer.onconnectionstatechange = syncState;
    peer.oniceconnectionstatechange = syncState;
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
      report(describeMediaError(error, mode));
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
