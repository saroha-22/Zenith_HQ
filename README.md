# Zenith HQ

A 2D virtual college campus where students walk around, see classmates in real time, and automatically join or leave study rooms.

## Features

- **Name Entry**: Simple welcome screen with name input and **Enter Campus** button.
- **25×18 Tile Campus Map (Phaser 3)**: `800×576` campus (`32px` tiles) featuring a **Library** and **Classroom** at the top, a central **Corridor**, and **Study Room A**, **Entrance**, and **Study Room B** at the bottom—with walls, doors, and room labels.
- **Movement & Collisions**: Smooth **Arrow keys** / **WASD** movement with Arcade Physics wall collisions.
- **Real-Time Multiplayer (Socket.IO)**: Live avatars with name labels that sync movement across connected clients and disappear on disconnect.
- **Automatic Study Rooms**: Walking into **Study Room A** or **Study Room B** joins that room; walking out leaves it. Live sidebar shows **Your Location**, **Online Users**, and **Study Rooms**.

## Next Milestones

- **Voice Chat**: WebRTC peer-to-peer audio inside study rooms.
- **Spatial Audio**: Proximity-based volume so you hear nearby students in corridors and common areas.

---

## Local Setup

### Prerequisites
- Node.js & npm
- Git

### 1. Install Dependencies
```bash
cd server && npm install
cd ../client && npm install
```

### 2. Run Locally
Open two terminals in the project root:

**Terminal 1 — Backend (`http://localhost:3001`):**
```bash
cd server
npm start
```
*(On Windows PowerShell, use `npm.cmd start` or `node index.js` if `npm` scripts are blocked.)*

**Terminal 2 — Frontend (`http://localhost:5173`):**
```bash
cd client
npm run dev
```
*(On Windows PowerShell, use `npm.cmd run dev`.)*

Open `http://localhost:5173` in your browser.

---

## Deployment Environment Variables

- **Backend (Render)** in `server/`:
  - `PORT` — Provided automatically by Render (defaults to `3001` locally)
  - `CLIENT_URL` — Your deployed Vercel URL, e.g. `https://zenith-hq.vercel.app` (defaults to `http://localhost:5173` locally)
- **Frontend (Vercel)** in `client/`:
  - `VITE_SERVER_URL` — Your deployed Render URL, e.g. `https://zenith-hq-server.onrender.com` (defaults to `http://localhost:3001` locally)

---

## 2-Minute Demo Script

1. **0:00–0:20 — Enter Campus**: Open Zenith HQ in Browser Tab 1. Type `"Alex"` and click **Enter Campus**. Point out the **Entrance** spawn point and the 25×18 campus layout (Library, Classroom, Corridor, Study Room A, Entrance, Study Room B).
2. **0:20–0:45 — Movement & Collisions**: Use **Arrow keys** or **WASD** to walk up through the Entrance doorway into the Corridor, and bump against a wall to show collision detection.
3. **0:45–1:15 — Live Multiplayer**: Open Browser Tab 2 side-by-side, enter `"Maya"`, and click **Enter Campus**. Show both avatars and name labels syncing in real time as Maya walks into the Corridor.
4. **1:15–1:45 — Study Room Auto-Join/Leave**: Walk Alex into **Study Room A**. Show the sidebar updating **Your Location** to `Joined: Study Room A`, **Online Users**, and **Study Rooms** (`Study Room A: 1`). Walk back out into the Corridor and show it automatically leaves.
5. **1:45–2:00 — Disconnect Cleanup & Wrap-Up**: Click **Leave Campus** (or close Tab 2) and show Maya's avatar disappearing immediately in Tab 1. Mention next milestones: **Voice Chat** and **Spatial Audio**.
