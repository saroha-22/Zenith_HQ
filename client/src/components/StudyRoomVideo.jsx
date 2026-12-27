import { useCallback, useEffect, useRef, useState } from 'react';
import { getIceServers } from '../utils/webrtc';
import { STUDY_ROOM_NAMES } from '../utils/spatialAudio';

function RemoteVideoTile({ stream, name }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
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
  const [remoteStreams, setRemoteStreams] = useState({}); // peerId -> MediaStream

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const peersRef = useRef(new Map());

  const stopCameraAndPeers = useCallback(() => {
    for (const pc of peersRef.current.values()) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    }
    peersRef.current.clear();
    setRemoteStreams({});

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
    setCamOn(false);
  }, []);

  const closePeer = useCallback((peerId) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const ensurePeer = useCallback(
    (peerId) => {
      if (!socket || !peerId || peerId === socket.id) return null;
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: getIceServers() });
      const localStream = localStreamRef.current;
      if (localStream) {
        for (const track of localStream.getVideoTracks()) {
          pc.addTrack(track, localStream);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('video-ice-candidate', {
            to: peerId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;
        setRemoteStreams((prev) => ({ ...prev, [peerId]: stream }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerId);
        }
      };

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [socket, closePeer],
  );

  // Stop camera automatically when leaving study room
  useEffect(() => {
    if (!inStudyRoom) {
      stopCameraAndPeers();
    }
  }, [inStudyRoom, stopCameraAndPeers]);

  // Clean up on unmount
  useEffect(() => stopCameraAndPeers, [stopCameraAndPeers]);

  // Video signalling listeners (only active while in a study room)
  useEffect(() => {
    if (!socket || !inStudyRoom) return;
    const peersMap = peersRef.current;

    const handleOffer = async ({ from, offer }) => {
      if (!from || !offer) return;
      try {
        const pc = ensurePeer(from);
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('video-answer', { to: from, answer });
      } catch (err) {
        console.warn('Video offer error:', err.message);
      }
    };

    const handleAnswer = async ({ from, answer }) => {
      const pc = peersMap.get(from);
      if (!pc || !answer) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
      } catch (err) {
        console.warn('Video answer error:', err.message);
      }
    };

    const handleIce = async ({ from, candidate }) => {
      const pc = peersMap.get(from);
      if (!pc || !candidate) return;
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('Video ICE error:', err.message);
      }
    };

    const handlePlayerLeft = (id) => closePeer(id);

    socket.on('video-offer', handleOffer);
    socket.on('video-answer', handleAnswer);
    socket.on('video-ice-candidate', handleIce);
    socket.on('playerLeft', handlePlayerLeft);

    return () => {
      socket.off('video-offer', handleOffer);
      socket.off('video-answer', handleAnswer);
      socket.off('video-ice-candidate', handleIce);
      socket.off('playerLeft', handlePlayerLeft);
      for (const id of Array.from(peersMap.keys())) {
        closePeer(id);
      }
    };
  }, [socket, inStudyRoom, ensurePeer, closePeer]);

  // Connect video peers inside the same study room when camera is on
  useEffect(() => {
    if (!socket || !socket.id || !inStudyRoom || !camOn) return;
    const roommates = players.filter(
      (p) => p.id && p.id !== socket.id && p.room === currentRoom,
    );
    const roommateIds = new Set(roommates.map((p) => p.id));

    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!roommateIds.has(existingId)) closePeer(existingId);
    }

    for (const peerId of roommateIds) {
      if (peersRef.current.has(peerId)) continue;
      if (socket.id < peerId) {
        const pc = ensurePeer(peerId);
        if (!pc) continue;
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('video-offer', { to: peerId, offer });
          })
          .catch((err) => console.warn('Could not create video offer:', err.message));
      }
    }
  }, [socket, inStudyRoom, camOn, players, currentRoom, ensurePeer, closePeer]);

  const handleToggleCamera = async () => {
    setCamError('');
    if (camOn) {
      stopCameraAndPeers();
      if (socket) socket.emit('media-status', { camEnabled: false });
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamError('Your browser does not support camera access.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setCamOn(true);

      for (const pc of peersRef.current.values()) {
        for (const track of stream.getVideoTracks()) {
          pc.addTrack(track, stream);
        }
      }

      if (socket) socket.emit('media-status', { camEnabled: true });
    } catch (err) {
      setCamError(
        err.name === 'NotAllowedError'
          ? 'Camera permission denied. Please allow camera access in your browser.'
          : `Could not access camera: ${err.message}`,
      );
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
