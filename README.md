# Zenith HQ

A 2D virtual college campus built with React (Vite) + Phaser 3 on the frontend and Node + Express + Socket.IO on the backend.

## Project Structure

- `client/` — React (Vite) + Phaser 3 + Socket.IO client (`http://localhost:5173`)
- `server/` — Node + Express + Socket.IO server (`http://localhost:3001`)

## How to Run

Open two terminals in the project root:

**1. Start the backend server:**
```bash
cd server
npm start
```
> On Windows PowerShell, if `npm` is blocked by execution policy, use `npm.cmd start` or `node index.js`.

**2. Start the frontend app:**
```bash
cd client
npm run dev
```
> On Windows PowerShell, use `npm.cmd run dev` if `npm` is blocked.

Then open `http://localhost:5173` in your browser. The backend health check is at `http://localhost:3001/`.
