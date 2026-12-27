import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers } from '../utils/webrtc';
import { STUDY_ROOM_NAMES } from '../utils/spatialAudio';

function logVideoDiagnostics(reason, videoEl, stream) {
  const track = stream?.getVideoTracks?.()[0] || null;
  const info = {
    reason,
    hasTrack: Boolean(track),
    label: track?.label ?? null,
    readyState: track?.readyState ?? null,
    enabled: track?.enabled ?? null,
    muted: track?.muted ?? null,
    settings: track?.getSettings?.() ?? null,
    videoWidth: videoEl?.videoWidth ?? null,
    videoHeight: videoEl?.videoHeight ?? null,
    paused: videoEl?.paused ?? null,
  };
  console.log('[StudyRoomVideo]', info);
  return info;
}

const NO_FRAMES_WARNING =
  'No camera frames detected. Please check your camera cover/shutter, close other apps using the camera, or pick another camera below.';

function RemoteVideoTile({ stream, name }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    el.play().catch((err) => {
      console.warn('[StudyRoomVideo] Remote video play() failed:', err.message);
    });
  }, [stream]);

  return (
    <div className="video-tile">
      <video ref={videoRef} autoPlay playsInline />
      <span className="video-name">{name}</span>
    </div>
  );
}

export default function StudyRoomVideo({ socket, players, currentRoom }) {
  const inStudyRoom = STUDY_ROOM_NAMES.has(currentRoom);
  const [camOn, setCamOn] = useState(false);
  const [camError, setCamError] = useState('');
  const [camWarning, setCamWarning] = useState('');
  const [streamVersion, setStreamVersion] = useState(0);
  const [cameras, setCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [remoteStreams, setRemoteStreams] = useState({}); // peerId -> MediaStream

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const frameTimerRef = useRef(null);
  // Each camera has its own one-way connection, so the two directions never clash
  const outgoingRef = useRef(new Map()); // my camera -> them
  const incomingRef = useRef(new Map()); // their camera -> me

  const clearFrameTimer = useCallback(() => {
    if (frameTimerRef.current) {
      clearTimeout(frameTimerRef.current);
      frameTimerRef.current = null;
    }
  }, []);

  const refreshCameras = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      setCameras(videoInputs);
    } catch (err) {
      console.warn('[StudyRoomVideo] enumerateDevices failed:', err.message);
    }
  }, []);

  const closePc = (map, peerId) => {
    const pc = map.get(peerId);
    if (!pc) return;
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
    map.delete(peerId);
  };

  const closeIncoming = useCallback((peerId) => {
    closePc(incomingRef.current, peerId);
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const createPeer = useCallback(
    (map, peerId, role) => {
      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('video-ice-candidate', {
            to: peerId,
            candidate: { role, ice: event.candidate },
          });
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') closePc(map, peerId);
      };
      map.set(peerId, pc);
      return pc;
    },
    [socket],
  );

  const stopCamera = useCallback(() => {
    clearFrameTimer();
    for (const id of Array.from(outgoingRef.current.keys())) {
      closePc(outgoingRef.current, id);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCamWarning('');
    setCamOn(false);
  }, [clearFrameTimer]);

  const stopAll = useCallback(() => {
    stopCamera();
    for (const id of Array.from(incomingRef.current.keys())) {
      closeIncoming(id);
    }
  }, [stopCamera, closeIncoming]);

  // Listen for camera plug/unplug changes
  useEffect(() => {
    if (!inStudyRoom || !navigator.mediaDevices?.addEventListener) return;
    refreshCameras();
    navigator.mediaDevices.addEventListener('devicechange', refreshCameras);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', refreshCameras);
    };
  }, [inStudyRoom, refreshCameras]);

  // Attach stream, explicitly call play(), log diagnostics, and watch for muted/no frames
  useEffect(() => {
    if (!camOn) return;
    const videoEl = localVideoRef.current;
    const stream = localStreamRef.current;
    if (!videoEl || !stream) return;

    const track = stream.getVideoTracks()[0];
    videoEl.srcObject = stream;
    logVideoDiagnostics('attached-srcObject', videoEl, stream);

    videoEl.play().catch((err) => {
      console.warn('[StudyRoomVideo] Local video play() failed:', err.message);
      setCamError(`Browser blocked video preview playback: ${err.message}`);
    });

    if (track?.muted) {
      setCamWarning(NO_FRAMES_WARNING);
    }

    const handleMute = () => {
      logVideoDiagnostics('track-muted', videoEl, stream);
      setCamWarning(NO_FRAMES_WARNING);
    };

    const handleUnmute = () => {
      logVideoDiagnostics('track-unmuted', videoEl, stream);
      if (videoEl.videoWidth > 0) setCamWarning('');
    };

    const handleLoadedData = () => {
      logVideoDiagnostics('loadeddata', videoEl, stream);
      if (videoEl.videoWidth > 0 && !track?.muted) {
        clearFrameTimer();
        setCamWarning('');
      }
    };

    track?.addEventListener('mute', handleMute);
    track?.addEventListener('unmute', handleUnmute);
    videoEl.addEventListener('loadeddata', handleLoadedData);

    clearFrameTimer();
    frameTimerRef.current = setTimeout(() => {
      const info = logVideoDiagnostics('3s-check', videoEl, stream);
      if (info.muted || !info.videoWidth || info.videoWidth === 0) {
        setCamWarning(NO_FRAMES_WARNING);
      } else if (info.paused) {
        videoEl.play().catch((err) => {
          console.warn('[StudyRoomVideo] Retry play() failed:', err.message);
        });
      }
    }, 3000);

    return () => {
      clearFrameTimer();
      track?.removeEventListener('mute', handleMute);
      track?.removeEventListener('unmute', handleUnmute);
      videoEl.removeEventListener('loadeddata', handleLoadedData);
    };
  }, [camOn, streamVersion, clearFrameTimer]);

  // Stop everything when leaving the study room
  useEffect(() => {
    if (!inStudyRoom) stopAll();
  }, [inStudyRoom, stopAll]);

  // Clean up on unmount
  useEffect(() => stopAll, [stopAll]);

  // Video signalling listeners (only active while in a study room)
  useEffect(() => {
    if (!socket || !inStudyRoom) return;

    const handleOffer = async ({ from, offer }) => {
      if (!from || !offer) return;
      // A new offer always means a fresh camera session
      closeIncoming(from);
      try {
        const pc = createPeer(incomingRef.current, from, 'viewer');
        pc.ontrack = (event) => {
          const [stream] = event.streams;
          if (stream) setRemoteStreams((prev) => ({ ...prev, [from]: stream }));
        };
        await pc.setRemoteDescription(offer);
        await pc.setLocalDescription(await pc.createAnswer());
        socket.emit('video-answer', { to: from, answer: pc.localDescription });
      } catch (err) {
        console.warn('Video offer error:', err.message);
      }
    };

    const handleAnswer = async ({ from, answer }) => {
      const pc = outgoingRef.current.get(from);
      if (!pc || !answer) return;
      try {
        await pc.setRemoteDescription(answer);
      } catch (err) {
        console.warn('Video answer error:', err.message);
      }
    };

    const handleIce = async ({ from, candidate }) => {
      if (!candidate) return;
      const map = candidate.role === 'sender' ? incomingRef.current : outgoingRef.current;
      const pc = map.get(from);
      if (!pc) return;
      try {
        await pc.addIceCandidate(candidate.ice);
      } catch (err) {
        console.warn('Video ICE error:', err.message);
      }
    };

    const handleStatus = ({ id, camEnabled }) => {
      if (!camEnabled) closeIncoming(id);
    };

    const handlePlayerLeft = (id) => {
      closePc(outgoingRef.current, id);
      closeIncoming(id);
    };

    socket.on('video-offer', handleOffer);
    socket.on('video-answer', handleAnswer);
    socket.on('video-ice-candidate', handleIce);
    socket.on('peerMediaStatus', handleStatus);
    socket.on('playerLeft', handlePlayerLeft);

    return () => {
      socket.off('video-offer', handleOffer);
      socket.off('video-answer', handleAnswer);
      socket.off('video-ice-candidate', handleIce);
      socket.off('peerMediaStatus', handleStatus);
      socket.off('playerLeft', handlePlayerLeft);
    };
  }, [socket, inStudyRoom, createPeer, closeIncoming]);

  // Send my camera to everyone in my study room, and drop people who left it
  useEffect(() => {
    if (!socket || !socket.id || !inStudyRoom) return;
    const roommateIds = new Set(
      players.filter((p) => p.id !== socket.id && p.room === currentRoom).map((p) => p.id),
    );

    for (const id of Array.from(outgoingRef.current.keys())) {
      if (!roommateIds.has(id)) closePc(outgoingRef.current, id);
    }
    for (const id of Array.from(incomingRef.current.keys())) {
      if (!roommateIds.has(id)) closeIncoming(id);
    }

    if (!camOn || !localStreamRef.current) return;
    for (const peerId of roommateIds) {
      if (outgoingRef.current.has(peerId)) continue;
      const pc = createPeer(outgoingRef.current, peerId, 'sender');
      for (const track of localStreamRef.current.getVideoTracks()) {
        pc.addTrack(track, localStreamRef.current);
      }
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => socket.emit('video-offer', { to: peerId, offer: pc.localDescription }))
        .catch((err) => console.warn('Could not create video offer:', err.message));
    }
  }, [socket, inStudyRoom, camOn, players, currentRoom, createPeer, closeIncoming]);

  const startStream = async (deviceId) => {
    const videoConstraints = deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 320 }, height: { ideal: 240 } }
      : { width: { ideal: 320 }, height: { ideal: 240 } };

    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });

    // Stop previous tracks before replacing
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
    }

    localStreamRef.current = stream;
    const newTrack = stream.getVideoTracks()[0];
    const activeDeviceId = newTrack?.getSettings?.().deviceId;
    if (activeDeviceId) setSelectedDeviceId(activeDeviceId);

    // Replace track on active outgoing peer connections so classmates see the new camera
    for (const pc of outgoingRef.current.values()) {
      const sender = pc.getSenders().find((s) => s.track && s.track.kind === 'video');
      if (sender && newTrack) {
        sender.replaceTrack(newTrack).catch((err) => {
          console.warn('[StudyRoomVideo] replaceTrack failed:', err.message);
        });
      }
    }

    await refreshCameras();
    setCamWarning('');
    setStreamVersion((v) => v + 1);
    return stream;
  };

  const handleToggleCamera = async () => {
    setCamError('');
    setCamWarning('');
    if (camOn) {
      stopCamera();
      if (socket) socket.emit('media-status', { camEnabled: false });
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamError('Your browser does not support camera access.');
      return;
    }

    try {
      await startStream(selectedDeviceId || undefined);
      // Announce first, so the offer that follows is not undone by an old status
      if (socket) socket.emit('media-status', { camEnabled: true });
      setCamOn(true);
    } catch (err) {
      setCamError(
        err.name === 'NotAllowedError'
          ? 'Camera permission denied. Please allow camera access in your browser.'
          : `Could not access camera: ${err.message}`,
      );
    }
  };

  const handleCameraChange = async (e) => {
    const nextDeviceId = e.target.value;
    setSelectedDeviceId(nextDeviceId);
    setCamError('');
    if (!camOn) return;
    try {
      await startStream(nextDeviceId);
    } catch (err) {
      setCamError(`Could not switch camera: ${err.message}`);
    }
  };

  if (!inStudyRoom) return null;

  const remoteEntries = Object.entries(remoteStreams);
  const nameById = new Map(players.map((p) => [p.id, p.name]));

  return (
    <section className="panel video-panel">
      <h2 className="panel-title">
        Study Room Video
        <span className="count-pill">{camOn ? 'On' : 'Off'}</span>
      </h2>

      <button
        className={`voice-btn${camOn ? ' active' : ' primary'}`}
        type="button"
        onClick={handleToggleCamera}
      >
        {camOn ? 'Camera Off' : 'Camera On'}
      </button>

      {cameras.length > 0 && (
        <label className="camera-picker">
          <span className="camera-picker-label">Camera</span>
          <select
            className="camera-select"
            value={selectedDeviceId}
            onChange={handleCameraChange}
          >
            {cameras.map((cam, index) => (
              <option key={cam.deviceId || index} value={cam.deviceId}>
                {cam.label || `Camera ${index + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}

      {camWarning && <p className="voice-warning">{camWarning}</p>}
      {camError && <p className="voice-error">{camError}</p>}

      {(camOn || remoteEntries.length > 0) && (
        <div className="video-grid">
          {camOn && (
            <div className="video-tile">
              <video ref={localVideoRef} autoPlay muted playsInline />
              <span className="video-name">You</span>
            </div>
          )}
          {remoteEntries.map(([peerId, stream]) => (
            <RemoteVideoTile
              key={peerId}
              stream={stream}
              name={nameById.get(peerId) || 'Classmate'}
            />
          ))}
        </div>
      )}
    </section>
  );
}
