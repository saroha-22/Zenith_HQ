import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers } from '../utils/webrtc';
import { computePeerGain, STUDY_ROOM_NAMES } from '../utils/spatialAudio';

export default function VoiceChatPanel({ socket, players, currentRoom }) {
  const [micEnabled, setMicEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micError, setMicError] = useState('');
  const [connectedPeers, setConnectedPeers] = useState(0);

  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map()); // peerId -> RTCPeerConnection
  const audioElsRef = useRef(new Map()); // peerId -> HTMLAudioElement
  const gainNodesRef = useRef(new Map()); // peerId -> { source, gain }
  const audioCtxRef = useRef(null);
  const audioContainerRef = useRef(null);
  const positionsRef = useRef(new Map()); // id -> { x, y, room }

  const getAudioContext = useCallback(() => {
    if (!audioCtxRef.current) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const applySpatialAudio = useCallback(() => {
    if (!socket || !socket.id) return;
    const me = positionsRef.current.get(socket.id);
    const ctx = audioCtxRef.current;

    for (const [peerId, audio] of audioElsRef.current.entries()) {
      const speaker = positionsRef.current.get(peerId);
      const gain = computePeerGain(me, speaker);
      const node = gainNodesRef.current.get(peerId);
      if (node && ctx) {
        node.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.08);
        audio.volume = 0;
      } else {
        audio.volume = gain;
      }
    }
  }, [socket]);

  // Keep positions cache in sync with server player list
  useEffect(() => {
    for (const p of players) {
      if (p && p.id) {
        positionsRef.current.set(p.id, { x: p.x, y: p.y, room: p.room });
      }
    }
    applySpatialAudio();
  }, [players, currentRoom, applySpatialAudio]);

  const updatePeerCount = useCallback(() => {
    setConnectedPeers(peersRef.current.size);
  }, []);

  const closePeer = useCallback(
    (peerId) => {
      const pc = peersRef.current.get(peerId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.onconnectionstatechange = null;
        pc.close();
        peersRef.current.delete(peerId);
      }
      const node = gainNodesRef.current.get(peerId);
      if (node) {
        try {
          node.source.disconnect();
          node.gain.disconnect();
        } catch {
          // already disconnected
        }
        gainNodesRef.current.delete(peerId);
      }
      const el = audioElsRef.current.get(peerId);
      if (el) {
        el.srcObject = null;
        el.remove();
        audioElsRef.current.delete(peerId);
      }
      updatePeerCount();
    },
    [updatePeerCount],
  );

  const attachMic = useCallback((pc) => {
    const track = localStreamRef.current?.getAudioTracks?.()[0] || null;
    const sender = pc?.getTransceivers?.()[0]?.sender;
    if (!sender) return;
    sender.replaceTrack(track).catch((err) => {
      console.warn('WebRTC replaceTrack error:', err.message);
    });
  }, []);

  const ensurePeer = useCallback(
    (peerId) => {
      if (!socket || !peerId || peerId === socket.id) return null;
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc-ice-candidate', {
            to: peerId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        if (!stream || !audioContainerRef.current) return;
        let audio = audioElsRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.playsInline = true;
          audioContainerRef.current.appendChild(audio);
          audioElsRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.play().catch(() => {
          // Browser may wait for a user gesture before auto-playing audio
        });

        const ctx = getAudioContext();
        if (ctx && !gainNodesRef.current.has(peerId)) {
          try {
            const source = ctx.createMediaStreamSource(stream);
            const gain = ctx.createGain();
            gain.gain.value = 0;
            source.connect(gain);
            gain.connect(ctx.destination);
            gainNodesRef.current.set(peerId, { source, gain });
            audio.volume = 0;
          } catch {
            // Fall back to HTMLAudioElement.volume
          }
        }
        applySpatialAudio();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      peersRef.current.set(peerId, pc);
      updatePeerCount();
      return pc;
    },
    [socket, closePeer, updatePeerCount, getAudioContext, applySpatialAudio],
  );

  // Set up signalling and movement listeners once per socket
  useEffect(() => {
    if (!socket) return;
    const peersMap = peersRef.current;

    const handleOffer = async ({ from, offer }) => {
      if (!from || !offer) return;
      try {
        const pc = ensurePeer(from);
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        if (pc.getTransceivers()[0]) {
          pc.getTransceivers()[0].direction = 'sendrecv';
        }
        attachMic(pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-answer', { to: from, answer });
      } catch (err) {
        console.warn('WebRTC offer error:', err.message);
      }
    };

    const handleAnswer = async ({ from, answer }) => {
      const pc = peersMap.get(from);
      if (!pc || !answer) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.warn('WebRTC answer error:', err.message);
      }
    };

    const handleIce = async ({ from, candidate }) => {
      const pc = peersMap.get(from);
      if (!pc || !candidate) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('WebRTC ICE error:', err.message);
      }
    };

    const handlePlayerMoved = ({ id, x, y, room }) => {
      if (!id) return;
      positionsRef.current.set(id, { x, y, room });
      applySpatialAudio();
    };

    const handlePlayerLeft = (id) => {
      positionsRef.current.delete(id);
      closePeer(id);
    };

    socket.on('webrtc-offer', handleOffer);
    socket.on('webrtc-answer', handleAnswer);
    socket.on('webrtc-ice-candidate', handleIce);
    socket.on('playerMoved', handlePlayerMoved);
    socket.on('playerLeft', handlePlayerLeft);

    return () => {
      socket.off('webrtc-offer', handleOffer);
      socket.off('webrtc-answer', handleAnswer);
      socket.off('webrtc-ice-candidate', handleIce);
      socket.off('playerMoved', handlePlayerMoved);
      socket.off('playerLeft', handlePlayerLeft);
      for (const id of Array.from(peersMap.keys())) {
        closePeer(id);
      }
    };
  }, [socket, ensurePeer, closePeer, applySpatialAudio, attachMic]);

  // Stop microphone and close AudioContext when unmounting
  useEffect(() => {
    const resumeOnFirstTap = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      for (const audio of audioElsRef.current.values()) {
        if (audio.paused && audio.srcObject) {
          audio.play().catch(() => {});
        }
      }
    };
    window.addEventListener('pointerdown', resumeOnFirstTap, { once: true, passive: true });
    window.addEventListener('touchstart', resumeOnFirstTap, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', resumeOnFirstTap);
      window.removeEventListener('touchstart', resumeOnFirstTap);
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          track.stop();
        }
        localStreamRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  // Connect to other online players using deterministic offerer selection
  useEffect(() => {
    if (!socket || !socket.id) return;
    const remoteIds = new Set(
      players.filter((p) => p.id && p.id !== socket.id).map((p) => p.id),
    );

    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!remoteIds.has(existingId)) closePeer(existingId);
    }

    for (const peerId of remoteIds) {
      if (peersRef.current.has(peerId)) continue;
      if (socket.id < peerId) {
        const pc = ensurePeer(peerId);
        if (!pc) continue;
        pc.addTransceiver('audio', { direction: 'sendrecv' });
        attachMic(pc);
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('webrtc-offer', { to: peerId, offer });
          })
          .catch((err) => console.warn('Could not create WebRTC offer:', err.message));
      }
    }
  }, [socket, players, ensurePeer, closePeer, attachMic]);

  const handleEnableMic = async () => {
    setMicError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Your browser does not support microphone access.');
      return;
    }
    try {
      getAudioContext();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setMicEnabled(true);
      setMuted(false);

      // Attach audio track to every already-open peer connection via replaceTrack
      for (const pc of peersRef.current.values()) {
        attachMic(pc);
      }

      if (socket) {
        socket.emit('media-status', { micEnabled: true, muted: false });
      }
    } catch (err) {
      setMicError(
        err.name === 'NotAllowedError'
          ? 'Microphone permission denied. Please allow mic access in your browser.'
          : `Could not access microphone: ${err.message}`,
      );
    }
  };

  const handleToggleMute = () => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const nextMuted = !muted;
    for (const track of stream.getAudioTracks()) {
      track.enabled = !nextMuted;
    }
    setMuted(nextMuted);
    if (socket) {
      socket.emit('media-status', { micEnabled: true, muted: nextMuted });
    }
  };

  const inStudyRoom = STUDY_ROOM_NAMES.has(currentRoom);

  return (
    <section className="panel">
      <h2 className="panel-title">
        Voice Chat
        <span className="count-pill">{micEnabled ? (muted ? 'Muted' : 'Live') : 'Off'}</span>
      </h2>

      {!micEnabled ? (
        <div className="voice-controls">
          <p className="voice-hint">
            Allow microphone access to talk. Nearby voices are louder; study room audio stays inside that room.
          </p>
          <button className="voice-btn primary" type="button" onClick={handleEnableMic}>
            Enable Mic
          </button>
        </div>
      ) : (
        <div className="voice-controls">
          <button
            className={`voice-btn${muted ? ' muted' : ' active'}`}
            type="button"
            onClick={handleToggleMute}
          >
            {muted ? 'Unmute Mic' : 'Mute Mic'}
          </button>
          <p className="voice-meta">
            {inStudyRoom
              ? `Private audio: ${currentRoom}`
              : 'Spatial audio active (nearby only)'}
            {connectedPeers > 0 ? ` · ${connectedPeers} peer${connectedPeers === 1 ? '' : 's'}` : ''}
          </p>
        </div>
      )}

      {micError && <p className="voice-error">{micError}</p>}
      <div ref={audioContainerRef} hidden />
    </section>
  );
}
