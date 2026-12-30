const $ = id => document.getElementById(id);
const socket = io();
let currentRoom = null, username = "", isHost = false, pendingRoom = null, currentBrowserUrl = null, hbClient = null;
const homeView = $("homeView"), roomView = $("roomView"), nameModal = $("nameModal");

function showNotice(message) {
  const el = $("notice"); el.textContent = message; el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 2600);
}
function showRoom() { homeView.classList.add("hidden"); document.querySelector(".topbar").classList.add("hidden"); document.querySelector("main").classList.add("hidden"); roomView.classList.remove("hidden"); }
function showHome() { roomView.classList.add("hidden"); document.querySelector(".topbar").classList.remove("hidden"); document.querySelector("main").classList.remove("hidden"); homeView.classList.remove("hidden"); }
async function renderBrowser(url) {
  const mount = $("browserMount");
  if (!url) {
    mount.innerHTML = `<div class="browser-placeholder"><div class="loader"></div><h3>Navigateur non configuré</h3><p>Ajoute ta clé API Hyperbeam dans les variables d'environnement du serveur, puis crée un nouveau salon.</p></div>`;
    $("browserStatus").textContent = "Configuration requise"; return;
  }
  currentBrowserUrl = url;
  mount.innerHTML = "";
  try {
    // Official Hyperbeam iframe client: each participant connects to the same remote session.
    const Hyperbeam = (await import("https://unpkg.com/@hyperbeam/iframe@latest/dist/index.js")).default;
    hbClient = await Hyperbeam(mount, url);
    $("browserStatus").textContent = "Session distante active";
  } catch (error) {
    console.error("Hyperbeam embed error:", error);
    mount.innerHTML = `<div class="browser-placeholder"><h3>Connexion au navigateur impossible</h3><p>Vérifie la connexion et la configuration Hyperbeam. Recharge ensuite le salon.</p></div>`;
    $("browserStatus").textContent = "Erreur de connexion";
  }
}
function renderParticipants(list) {
  $("participantCount").textContent = list.length;
  $("participants").innerHTML = "";
  list.forEach(p => {
    const el = document.createElement("div"); el.className = "participant";
    const avatar = document.createElement("i"); avatar.textContent = (p.name || "?")[0].toUpperCase();
    const label = document.createElement("span"); label.textContent = p.name;
    el.append(avatar, label);
    if (p.isHost) { const tag = document.createElement("small"); tag.className = "host-tag"; tag.textContent = "HÔTE"; el.append(tag); }
    $("participants").append(el);
  });
}
function addMessage(msg) {
  const list = $("chatMessages");
  const empty = list.querySelector(".chat-empty"); if (empty) empty.remove();
  const item = document.createElement("div"); item.className = "message";
  const head = document.createElement("div"); head.className = "message-head";
  const who = document.createElement("b"); who.textContent = msg.name;
  const time = document.createElement("time"); time.textContent = new Date(msg.at).toLocaleTimeString("fr-FR", {hour:"2-digit",minute:"2-digit"});
  const body = document.createElement("p"); body.textContent = msg.text;
  head.append(who,time); item.append(head,body); list.append(item); list.scrollTop = list.scrollHeight;
}
function joinRoom(roomId) {
  pendingRoom = roomId.toUpperCase().trim();
  if (!/^[A-Z0-9]{6}$/.test(pendingRoom)) return showNotice("Entre un code de salon valide de 6 caractères.");
  nameModal.classList.remove("hidden"); $("nameInput").focus();
}
$("nameContinue").addEventListener("click", () => {
  username = $("nameInput").value.trim() || "Invité";
  socket.emit("room:join", { roomId: pendingRoom, name: username }, result => {
    if (!result.ok) { nameModal.classList.add("hidden"); return showNotice(result.error); }
    currentRoom = pendingRoom; isHost = result.isHost;
    $("roomCodeLabel").textContent = currentRoom;
    $("chatMessages").innerHTML = "";
    (result.messages || []).forEach(addMessage);
    renderBrowser(result.browserUrl);
    nameModal.classList.add("hidden"); showRoom();
  });
});
$("nameInput").addEventListener("keydown", e => { if (e.key === "Enter") $("nameContinue").click(); });
$("createBtn").addEventListener("click", async () => {
  const button = $("createBtn"); button.disabled = true; button.textContent = "Création…";
  try {
    const response = await fetch("/api/rooms", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({startUrl:"https://www.youtube.com"})});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Création impossible.");
    $("roomCode").value = data.room.id; joinRoom(data.room.id);
  } catch (err) { showNotice(err.message); }
  finally { button.disabled = false; button.innerHTML = "<span>＋</span> Créer un salon"; }
});
$("joinToggle").addEventListener("click", () => $("joinPanel").classList.toggle("hidden"));
$("joinBtn").addEventListener("click", () => joinRoom($("roomCode").value));
$("roomCode").addEventListener("keydown", e => { if(e.key==="Enter") $("joinBtn").click(); });
$("chatForm").addEventListener("submit", e => { e.preventDefault(); const text = $("chatInput").value.trim(); if(!text) return; socket.emit("chat:send",{text}); $("chatInput").value=""; });
$("copyInvite").addEventListener("click", async () => {
  const url = `${location.origin}/?room=${currentRoom}`;
  try { await navigator.clipboard.writeText(url); toast("Lien d'invitation copié !"); }
  catch { showNotice(url); }
});
$("requestControl").addEventListener("click", () => { socket.emit("browser:request-control"); toast("Demande de contrôle envoyée à l'hôte."); });
$("leaveBtn").addEventListener("click", () => { socket.disconnect(); location.href = "/"; });
$("backBtn").addEventListener("click", () => { socket.disconnect(); location.href = "/"; });
socket.on("chat:message", addMessage);
socket.on("room:participants", renderParticipants);
socket.on("room:notice", showNotice);
socket.on("browser:control-request", request => {
  if (!isHost) return;
  if (confirm(`${request.name} demande le contrôle du navigateur. Autoriser ?`)) socket.emit("browser:grant-control",{socketId:request.socketId});
});
socket.on("browser:control-granted", ({socketId}) => { if(socketId === socket.id) toast("Contrôle accordé."); });
socket.on("connect_error", () => showNotice("Connexion au serveur interrompue."));
const initialRoom = new URLSearchParams(location.search).get("room");
if (initialRoom) joinRoom(initialRoom);
