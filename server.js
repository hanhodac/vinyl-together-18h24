
import express from "express";
import http from "http";
import { WebSocketServer } from "ws";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(path.join(__dirname, "public")));

const rooms = new Map();

function roomFor(id) {
  if (!rooms.has(id)) {
    const room = new Map();
    room.playing = false;
    rooms.set(id, room);
  }
  return rooms.get(id);
}

function send(ws, data) {
  if (ws.readyState === 1) ws.send(JSON.stringify(data));
}

function broadcast(room, data) {
  for (const ws of room.values()) send(ws, data);
}

function state(room) {
  return [...room.values()].map(c => ({
    id: c.id,
    armDown: c.armDown,
    ready: c.ready
  }));
}

function makeRoomId() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

app.get("/api/room", (req, res) => {
  res.json({ room: makeRoomId() });
});

wss.on("connection", (ws) => {
  let roomId = null;
  let clientId = crypto.randomUUID();

  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }

    if (msg.type === "join") {
      roomId = String(msg.room || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
      if (!roomId) return send(ws, { type: "error", message: "Invalid room." });

      const room = roomFor(roomId);
      if (room.playing === undefined) room.playing = false;
      if (room.size >= 2) {
        return send(ws, { type: "full" });
      }

      const client = { id: clientId, ws, armDown: false, ready: true };
      room.set(clientId, client);

      send(ws, { type: "joined", clientId, count: room.size, room: roomId });
      broadcast(room, { type: "presence", count: room.size, state: state(room) });
      return;
    }

    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room || !room.has(clientId)) return;
    const client = room.get(clientId);

    if (msg.type === "arm") {
      client.armDown = msg.value === true;

      broadcast(room, {
        type: "presence",
        count: room.size,
        state: state(room)
      });

      const clients = [...room.values()];
      const bothArmed =
        clients.length === 2 &&
        clients.every(c => c.armDown === true);

      if (bothArmed && room.playing !== true) {
        room.playing = true;

        const startAt = Date.now() + 1200;

        broadcast(room, {
          type: "bothArmed",
          startAt
        });
      }
    }

    if (msg.type === "reset") {
      room.playing = false;
      room.countdownTimer && clearTimeout(room.countdownTimer);
      room.countdownTimer = null;
      for (const c of room.values()) c.armDown = false;
      broadcast(room, { type: "reset" });
      broadcast(room, { type: "presence", count: room.size, state: state(room) });
    }
  });

  ws.on("close", () => {
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;
    room.delete(clientId);
    if (room.countdownTimer) clearTimeout(room.countdownTimer);
    if (room.size === 0) rooms.delete(roomId);
    else broadcast(room, { type: "presence", count: room.size, state: state(room) });
  });
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Vinyl Together running on port ${port}`));
