# Zenith HQ

A 2D virtual college campus where students walk around, see classmates in real time, join study rooms automatically, and talk with proximity-based voice and study room video.

## Features

- **Guest Profile & Saved Avatar (Supabase)**: Pick a name, color, and emoji face on the Entry screen. Saved automatically to `localStorage` and Supabase anonymous auth (`profiles` table).
- **Student Dashboard**: Displays your profile, live server status (**Server Online / Checking / Offline**), campus rooms directory, quick guide, **Edit Profile**, and **Enter Campus**.
- **25×18 Tile Campus Map & Camera Follow (Phaser 3)**: `800×576` campus (`32px` tiles) featuring **Library**, **Classroom**, **Corridor**, **Study Room A**, **Entrance**, and **Study Room B**, with smooth bounded camera follow (`setZoom(1.45)`), **Arrow keys / WASD** movement, and Arcade Physics wall collisions.
- **Socket.IO Study Rooms**: Walking into **Study Room A** or **Study Room B** calls `socket.join(...)`; walking out calls `socket.leave(...)`. The server emits `studyRoomJoined`, `studyRoomLeft`, and `studyRoomUpdated`.
- **WebRTC Voice Chat**: Peer-to-peer voice chat using Socket.IO signalling (`webrtc-offer`, `webrtc-answer`, `webrtc-ice-candidate`) with an **Enable Mic** permission prompt and **Mute / Unmute** button.
- **Spatial Audio & Room Isolation**: Uses Web Audio API `GainNode` so nearby voices are louder and distant voices fade smoothly (`48px` full volume, `260px` max range). Voices inside a study room stay strictly inside that room.
- **Study Room Video**: Optional **Camera On / Off** button available only inside **Study Room A** and **Study Room B**. The server blocks video signalling between different rooms, and leaving the room stops the camera automatically.
- **Update Scaling**: Interest-based `playerMoved` filtering (`420px` radius outside study rooms), `35ms` server move throttling, and `50ms` coalesced `stateUpdate` broadcasts. Tested locally with **40 simulated bots** (~49% fewer move broadcasts compared to naive full broadcasts).

---

## Local Setup (Windows PowerShell)

Use `npm.cmd` in Windows PowerShell.

### 1. Install Dependencies
```powershell
cd server
npm.cmd install
cd ..\client
npm.cmd install
```

### 2. Run Locally (Two Terminals)

**Terminal 1 — Backend (`http://localhost:3001`):**
```powershell
cd server
npm.cmd start
```

**Terminal 2 — Frontend (`http://localhost:5173`):**
```powershell
cd client
npm.cmd run dev
```

Open `http://localhost:5173` in your browser.

---

## Environment Variables

### Backend (Render) — in `server/`
- `PORT` — Provided automatically by Render (defaults to `3001` locally)
- `CLIENT_URL` — Exact deployed frontend origin, e.g. `https://zenith-hq-rust.vercel.app` (no trailing slash)

### Frontend (Vercel) — in `client/`
- `VITE_SERVER_URL` — Your deployed Render backend URL, e.g. `https://zenith-hq-server.onrender.com` (defaults to `http://localhost:3001` locally)
- `VITE_SUPABASE_URL` — Your Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Your Supabase publishable/anon key (never put a `service_role` secret in frontend code)
- **Optional TURN server (for users on strict/different networks):**
  - `VITE_TURN_URL`
  - `VITE_TURN_USERNAME`
  - `VITE_TURN_CREDENTIAL`

*(Free STUN servers are enabled by default and work on most home networks and same Wi-Fi. A TURN server is only needed if direct peer-to-peer WebRTC is blocked by firewalls or mobile networks.)*

---

## How to Test Voice & Video with Two Devices

1. Open `https://zenith-hq-rust.vercel.app` on **Device A** (e.g., laptop) and **Device B** (e.g., phone or second laptop).
2. On both devices, enter different names (e.g., `Alex` and `Maya`), click **Continue to Dashboard**, wait for the green **Server Online** pill, then click **Enter Campus**.
3. On both devices, click **Enable Mic** and allow microphone permission in the browser.
4. **Spatial audio check (Corridor):** Walk both avatars close together in the Corridor and talk—voice should be loud and clear. Walk far apart (opposite ends of campus) and confirm the voice fades out.
5. **Study room isolation check:** Walk **Alex** into **Study Room A** while **Maya** stands right outside in the Corridor. Confirm they can **no longer hear** each other.
6. **Study room voice & video check:** Walk **Maya** into **Study Room A** too. Confirm you hear each other clearly again, then click **Camera On** on both devices to verify the video tiles appear.
7. **Leave room cleanup:** Walk **Maya** back out into the Corridor and confirm her camera turns off and the video tile disappears automatically.
8. Test **Mute Mic / Unmute Mic** and **Camera Off** buttons on both devices.
