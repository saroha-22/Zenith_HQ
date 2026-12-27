import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers } from '../utils/webrtc';

export default function VoiceChatPanel({ socket, players }) {
  const [micEnabled, setMicEnabled] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micError, setMicError] = useState('');
  const [connectedPeers, setConnectedPeers] = useState(0);

  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map()); // peerId -> RTCPeerConnection
  const audioElsRef = useRef(new Map()); // peerId -> HTMLAudioElement
  const audioContainerRef = useRef(null);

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

  const ensurePeer = useCallback(
    (peerId) => {
      if (!socket || !peerId || peerId === socket.id) return null;
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });

      const localStream = localStreamRef.current;
      if (localStream) {
        for (const track of localStream.getAudioTracks()) {
          pc.addTrack(track, localStream);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc-ice-candidate', {
            to: peerId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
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
    [socket, closePeer, updatePeerCount],
  );

  // Set up signalling listeners once per socket
  useEffect(() => {
    if (!socket) return;

    const handleOffer = async ({ from, offer }) => {
      if (!from || !offer) return;
      try {
        const pc = ensurePeer(from);
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-answer', { to: from, answer });
      } catch (err) {
        console.warn('WebRTC offer error:', err.message);
      }
    };

    const handleAnswer = async ({ from, answer }) => {
      const pc = peersRef.current.get(from);
      if (!pc || !answer) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.warn('WebRTC answer error:', err.message);
      }
    };

    const handleIce = async ({ from, candidate }) => {
      const pc = peersRef.current.get(from);
      if (!pc || !candidate) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('WebRTC ICE error:', err.message);
      }
    };

    const handlePlayerLeft = (id) => closePeer(id);

    socket.on('webrtc-offer', handleOffer);
    socket.on('webrtc-answer', handleAnswer);
    socket.on('webrtc-ice-candidate', handleIce);
    socket.on('playerLeft', handlePlayerLeft);

    return () => {
      socket.off('webrtc-offer', handleOffer);
      socket.off('webrtc-answer', handleAnswer);
      socket.off('webrtc-ice-candidate', handleIce);
      socket.off('playerLeft', handlePlayerLeft);
      for (const id of Array.from(peersRef.current.keys())) {
        closePeer(id);
      }
    };
  }, [socket, ensurePeer, closePeer]);

  // Stop microphone when unmounting
  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          track.stop();
        }
        localStreamRef.current = null;
      }
    };
  }, []);

  // Connect to other online players using deterministic offerer selection
  useEffect(() => {
    if (!socket || !socket.id || !micEnabled) return;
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
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('webrtc-offer', { to: peerId, offer });
          })
          .catch((err) => console.warn('Could not create WebRTC offer:', err.message));
      }
    }
  }, [socket, players, micEnabled, ensurePeer, closePeer]);

  const handleEnableMic = async () => {
    setMicError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Your browser does not support microphone access.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      localStreamRef.current = stream;
      setMicEnabled(true);
      setMuted(false);

      // Attach audio tracks to any already-open peer connections
      for (const pc of peersRef.current.values()) {
        for (const track of stream.getAudioTracks()) {
          pc.addTrack(track, stream);
        }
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

  return (
    <section className="panel">
      <h2 className="panel-title">
        Voice Chat
        <span className="count-pill">{micEnabled ? (muted ? 'Muted' : 'Live') : 'Off'}</span>
      </h2>

      {!micEnabled ? (
        <div className="voice-controls">
          <p className="voice-hint">
            Allow microphone access to talk with classmates on campus.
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
            {connectedPeers === 0
              ? 'Waiting for classmates...'
              : `Connected to ${connectedPeers} peer${connectedPeers === 1 ? '' : 's'}`}
          </p>
        </div>
      )}

      {micError && <p className="voice-error">{micError}</p>}
      <div ref={audioContainerRef} hidden />
    </section>
  );
}
