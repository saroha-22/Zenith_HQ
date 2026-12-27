// Free public STUN servers work on most home networks and same Wi-Fi.
// Optional TURN settings can be added via env vars later if needed for strict networks.
export function getIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    const turnEntry = { urls: turnUrl };
    if (import.meta.env.VITE_TURN_USERNAME) {
      turnEntry.username = import.meta.env.VITE_TURN_USERNAME;
    }
    if (import.meta.env.VITE_TURN_CREDENTIAL) {
      turnEntry.credential = import.meta.env.VITE_TURN_CREDENTIAL;
    }
    servers.push(turnEntry);
  }

  return servers;
}
