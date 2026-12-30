require("dotenv").config();
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { randomBytes } = require("crypto");


const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods: ["GET", "POST"] } });
const PORT = Number(process.env.PORT || 3000);
const rooms = new Map();
const ROOM_TTL = Math.max(30, Number(process.env.ROOM_TTL_MINUTES || 240)) * 60 * 1000;
const HB_API = "https://engine.hyperbeam.com/v0";

app.use(express.json({ limit: "20kb" }));
const path = require("path");

app.use(express.static(__dirname));
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});


function newCode() { return randomBytes(4).toString("hex").slice(0, 6).toUpperCase(); }
function cleanName(value) {
  return String(value || "Invité").trim().replace(/[<>]/g, "").slice(0, 24) || "Invité";
}
function roomSummary(room) {
  return { id: room.id, createdAt: room.createdAt, participants: room.members.size, hasBrowser: !!room.embedUrl };
}
function getRoom(id) {
  const room = rooms.get(String(id || "").toUpperCase());
  if (!room) return null;
  if (Date.now() - room.lastActivity > ROOM_TTL) { rooms.delete(room.id); return null; }
  return room;
}
async function createRemoteBrowser(room, startUrl) {
  if (!process.env.HYPERBEAM_API_KEY) throw new Error("HYPERBEAM_API_KEY_MISSING");
  // Official Hyperbeam REST API: POST https://engine.hyperbeam.com/v0/vm
  const response = await fetch(`${HB_API}/vm`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.HYPERBEAM_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ start_url: startUrl || "https://www.youtube.com" })
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`HYPERBEAM_API_ERROR_${response.status}: ${detail.slice(0, 300)}`);
  }
  const session = await response.json();
  room.sessionId = session.session_id;
  room.embedUrl = session.embed_url;
  room.adminToken = session.admin_token; // server-side only; never send this to participants
}
async function destroyRemoteBrowser(room) {
  if (!room.sessionId || !process.env.HYPERBEAM_API_KEY) return;
  await fetch(`${HB_API}/vm/${encodeURIComponent(room.sessionId)}`, {
    method: "DELETE",
    headers: { "Authorization": `Bearer ${process.env.HYPERBEAM_API_KEY}` }
  }).catch(() => {});
}

app.get("/api/health", (_req, res) => res.json({ ok: true, rooms: rooms.size }));
app.post("/api/rooms", async (req, res) => {
  if (!process.env.HYPERBEAM_API_KEY) return res.status(503).json({ error: "Le serveur n'a pas encore sa clé Hyperbeam." });
  let id = newCode();
  while (rooms.has(id)) id = newCode();
  const room = {
    id, createdAt: Date.now(), lastActivity: Date.now(),
    members: new Map(), hostSocketId: null,
    sessionId: null, embedUrl: null, adminToken: null, messages: []
  };
  try {
    await createRemoteBrowser(room, req.body?.startUrl);
    rooms.set(id, room);
    res.status(201).json({
      room: roomSummary(room),
      joinUrl: `${(process.env.PUBLIC_URL || "").replace(/\/$/, "")}/?room=${id}`
    });
  } catch (err) {
    console.error("Hyperbeam session creation failed:", err.message);
    await destroyRemoteBrowser(room);
    res.status(502).json({ error: "Impossible de créer le navigateur distant. Vérifie la clé et ton compte Hyperbeam." });
  }
});
app.get("/api/rooms/:id", (req, res) => {
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: "Salon introuvable ou expiré." });
  room.lastActivity = Date.now();
  res.json({ room: roomSummary(room), browserUrl: room.embedUrl });
});

io.on("connection", socket => {
  socket.on("room:join", ({ roomId, name } = {}, ack = () => {}) => {
    const room = getRoom(roomId);
    if (!room) return ack({ ok: false, error: "Salon introuvable ou expiré." });
    const username = cleanName(name);
    const isHost = !room.hostSocketId;
    if (isHost) room.hostSocketId = socket.id;
    room.members.set(socket.id, { name: username, isHost });
    room.lastActivity = Date.now();
    socket.join(room.id);
    socket.data.roomId = room.id;
    socket.data.name = username;
    socket.data.isHost = isHost;
    ack({ ok: true, room: roomSummary(room), isHost, browserUrl: room.embedUrl, messages: room.messages.slice(-60) });
    io.to(room.id).emit("room:participants", [...room.members.values()].map(m => ({ name: m.name, isHost: m.isHost })));
    io.to(room.id).emit("room:notice", `${username} a rejoint le salon.`);
  });

  socket.on("chat:send", ({ text } = {}) => {
    const room = getRoom(socket.data.roomId);
    const message = String(text || "").trim().slice(0, 500);
    if (!room || !message) return;
    const item = { id: randomBytes(5).toString("hex"), name: socket.data.name, text: message, at: Date.now() };
    room.messages.push(item);
    room.messages = room.messages.slice(-100);
    room.lastActivity = Date.now();
    io.to(room.id).emit("chat:message", item);
  });

  socket.on("browser:request-control", () => {
    const room = getRoom(socket.data.roomId);
    if (room) io.to(room.id).emit("browser:control-request", { name: socket.data.name, socketId: socket.id });
  });

  socket.on("browser:grant-control", ({ socketId } = {}) => {
    const room = getRoom(socket.data.roomId);
    if (!room || !socket.data.isHost) return;
    if (room.members.has(socketId)) io.to(room.id).emit("browser:control-granted", { socketId });
  });

  socket.on("disconnect", () => {
    const room = getRoom(socket.data.roomId);
    if (!room) return;
    const member = room.members.get(socket.id);
    room.members.delete(socket.id);
    if (room.hostSocketId === socket.id) {
      room.hostSocketId = room.members.keys().next().value || null;
      if (room.hostSocketId) {
        room.members.get(room.hostSocketId).isHost = true;
        io.to(room.id).emit("room:notice", `${room.members.get(room.hostSocketId).name} est maintenant hôte.`);
      }
    }
    io.to(room.id).emit("room:participants", [...room.members.values()].map(m => ({ name: m.name, isHost: m.isHost })));
    if (member) io.to(room.id).emit("room:notice", `${member.name} a quitté le salon.`);
  });
});

const cleanup = setInterval(async () => {
  for (const [id, room] of rooms) {
    if (Date.now() - room.lastActivity > ROOM_TTL) {
      rooms.delete(id);
      await destroyRemoteBrowser(room);
    }
  }
}, 60_000);
cleanup.unref();

server.listen(PORT, () => console.log(`Ciné-Salon 2.0 lancé sur le port ${PORT}`));
