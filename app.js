// ===== Mood Mirror — deteksi ekspresi wajah real-time + game =====
// Pakai face-api.js (pretrained). Semua jalan di browser, tanpa server.

const MODEL_URL = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights";

const MOODS = {
  happy:     { label: "Senang", emoji: "😄", color: "var(--happy)" },
  sad:       { label: "Sedih",  emoji: "😢", color: "var(--sad)" },
  angry:     { label: "Marah",  emoji: "😡", color: "var(--angry)" },
  surprised: { label: "Kaget",  emoji: "😲", color: "var(--surprised)" },
  fearful:   { label: "Takut",  emoji: "😨", color: "var(--sad)" },
  disgusted: { label: "Jijik",  emoji: "🤢", color: "var(--surprised)" },
  neutral:   { label: "Netral", emoji: "😐", color: "var(--neutral)" },
};
const MOOD_ORDER = ["happy", "surprised", "neutral", "sad", "angry", "fearful", "disgusted"];
const STORAGE_KEY = "moodMirrorHistory";

// Ekspresi yang dipakai game.
// Mode Mudah = 4 ekspresi paling jelas & gampang ditiru.
// Mode Susah = semua 7 ekspresi (termasuk Sedih/Takut/Jijik yang lebih menantang).
const GAME_MOODS_EASY = ["happy", "surprised", "angry", "neutral"];
const GAME_MOODS_HARD = ["happy", "surprised", "angry", "neutral", "sad", "fearful", "disgusted"];
// Skor minimal supaya dianggap "berhasil menirukan".
// Ekspresi sulit (sedih/takut/jijik) dikasih ambang lebih rendah supaya adil.
const MATCH_THRESHOLD = 0.55;
const MATCH_THRESHOLD_HARD = 0.4;
const HARD_MOODS = ["sad", "fearful", "disgusted"];
function thresholdFor(mood) { return HARD_MOODS.includes(mood) ? MATCH_THRESHOLD_HARD : MATCH_THRESHOLD; }
const ROUND_DURATION = 6000;    // ms per ronde
const TOTAL_ROUNDS = 5;
const PLAYER_COLORS = ["#7c5cff", "#ff5c8a"]; // P1 ungu, P2 pink

// ---------- Elemen DOM ----------
const body = document.body;
const video = document.getElementById("video");
const overlay = document.getElementById("overlay");
const statusEl = document.getElementById("status");
const startBtn = document.getElementById("startBtn");
const checkinBtn = document.getElementById("checkinBtn");
const clearBtn = document.getElementById("clearBtn");
const bigEmoji = document.getElementById("bigEmoji");
const moodLabel = document.getElementById("moodLabel");
const barsEl = document.getElementById("bars");
const historyList = document.getElementById("historyList");
const summaryEl = document.getElementById("summary");
// game
const tabs = document.querySelectorAll(".tab");
const gameOverlay = document.getElementById("gameOverlay");
const gameBig = document.getElementById("gameBig");
const gameHint = document.getElementById("gameHint");
const timerFill = document.getElementById("timerFill");
const gameSetup = document.getElementById("gameSetup");
const scoreboard = document.getElementById("scoreboard");
const playBtn = document.getElementById("playBtn");
const restartBtn = document.getElementById("restartBtn");
const roundLabel = document.getElementById("roundLabel");
const gameResult = document.getElementById("gameResult");
const segBtns = document.querySelectorAll(".seg-btn");
const diffBtns = document.querySelectorAll(".diff-btn");

let modelsReady = false;
let cameraOn = false;
let mode = "mirror";
let lastEmoji = "🙂";
let currentMood = "neutral";
let detectTimer = null;

// State game
const game = {
  players: 1,
  difficulty: "easy", // easy | hard
  phase: "idle", // idle | countdown | playing | roundover | gameover
  round: 0,
  target: null,
  roundStart: 0,
  scores: [0, 0],
  done: [false, false], // apakah pemain sudah berhasil di ronde ini
};

// ---------- Setup awal ----------
setStatus("Memuat model AI…");
buildBars();
renderHistory();

loadModels()
  .then(() => {
    modelsReady = true;
    setStatus("Model siap! Klik “Nyalakan Kamera” lalu pilih mode. 📷");
    startBtn.disabled = false;
    updatePlayHint();
  })
  .catch((err) => {
    console.error(err);
    setStatus("Gagal memuat model. Cek koneksi internet lalu refresh.");
  });

async function loadModels() {
  await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
  await faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL);
}

// ---------- Tab mode ----------
tabs.forEach((t) => {
  t.addEventListener("click", () => {
    tabs.forEach((x) => x.classList.remove("active"));
    t.classList.add("active");
    mode = t.dataset.target;
    body.dataset.mode = mode;
    // reset tampilan game saat pindah tab
    if (mode === "mirror") resetGameUI();
    clearOverlay();
  });
});

// ---------- Pilih jumlah pemain ----------
segBtns.forEach((b) => {
  b.addEventListener("click", () => {
    segBtns.forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    game.players = parseInt(b.dataset.players, 10);
    body.classList.toggle("show-2p-note", game.players === 2);
  });
});

// ---------- Pilih tingkat kesulitan ----------
diffBtns.forEach((b) => {
  b.addEventListener("click", () => {
    diffBtns.forEach((x) => x.classList.remove("active"));
    b.classList.add("active");
    game.difficulty = b.dataset.diff;
  });
});

// ---------- Kontrol kamera ----------
startBtn.addEventListener("click", async () => {
  if (cameraOn) { stopCamera(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: {} });
    video.srcObject = stream;
    cameraOn = true;
    startBtn.textContent = "⏸️ Matikan Kamera";
    checkinBtn.disabled = false;
    statusEl.classList.add("hidden");
    updatePlayHint();
    video.addEventListener("play", onVideoPlay, { once: true });
  } catch (err) {
    console.error(err);
    setStatus("Tidak bisa akses kamera. Izinkan akses kamera di browser.");
  }
});

function stopCamera() {
  cameraOn = false;
  if (detectTimer) clearInterval(detectTimer);
  const stream = video.srcObject;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  startBtn.textContent = "▶️ Nyalakan Kamera";
  checkinBtn.disabled = true;
  clearOverlay();
  setStatus("Kamera dimatikan.");
  statusEl.classList.remove("hidden");
  updatePlayHint();
  if (game.phase !== "idle" && game.phase !== "gameover") endGameEarly();
}

function updatePlayHint() {
  playBtn.disabled = !(modelsReady && cameraOn);
  playBtn.textContent = cameraOn ? "🚀 Mulai Game" : "📷 Nyalakan kamera dulu";
}

// ---------- Loop deteksi (dipakai kedua mode) ----------
function onVideoPlay() {
  resizeOverlay();
  const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.35 });

  detectTimer = setInterval(async () => {
    if (!cameraOn) return;

    if (mode === "mirror") {
      const result = await faceapi.detectSingleFace(video, options).withFaceExpressions();
      if (result) { handleExpressions(result.expressions); drawBoxes([result.detection]); }
      else clearOverlay();
    } else {
      // Mode game: deteksi semua wajah supaya bisa 2 pemain sekaligus
      const results = await faceapi.detectAllFaces(video, options).withFaceExpressions();
      gameTick(results);
    }
  }, 250);
}

// ---------- MODE CERMIN ----------
function handleExpressions(expr) {
  let top = "neutral", topScore = -1;
  for (const k of Object.keys(expr)) if (expr[k] > topScore) { topScore = expr[k]; top = k; }

  updateBars(expr);
  const mood = MOODS[top] || MOODS.neutral;
  moodLabel.textContent = `${mood.emoji} ${mood.label}`;
  moodLabel.style.color = mood.color;

  if (mood.emoji !== lastEmoji) {
    bigEmoji.textContent = mood.emoji;
    bigEmoji.classList.remove("bump");
    void bigEmoji.offsetWidth;
    bigEmoji.classList.add("bump");
    lastEmoji = mood.emoji;
    if (top === "happy") launchConfetti();
  }
  currentMood = top;
}

// ---------- MODE GAME ----------
playBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", startGame);

function startGame() {
  game.phase = "countdown";
  game.round = 0;
  game.scores = [0, 0];
  game.target = null;
  gameSetup.hidden = true;
  scoreboard.hidden = false;
  restartBtn.hidden = true;
  gameResult.textContent = "";
  document.getElementById("card-1").hidden = game.players === 1;
  updateScoreUI();
  runCountdown(3);
}

function runCountdown(n) {
  if (!cameraOn) return;
  if (n === 0) {
    gameBig.classList.remove("count");
    gameHint.textContent = "";
    nextRound();
    return;
  }
  gameBig.classList.add("count");
  gameBig.textContent = n === 3 ? "3" : n === 2 ? "2" : "1";
  gameHint.textContent = "Bersiap…";
  timerFill.style.width = "100%";
  beep(440);
  setTimeout(() => runCountdown(n - 1), 700);
}

function nextRound() {
  game.round++;
  if (game.round > TOTAL_ROUNDS) { gameOver(); return; }
  // pilih target acak yang beda dari sebelumnya (dari pool sesuai kesulitan)
  const pool = game.difficulty === "hard" ? GAME_MOODS_HARD : GAME_MOODS_EASY;
  let t;
  do { t = pool[Math.floor(Math.random() * pool.length)]; } while (t === game.target && pool.length > 1);
  game.target = t;
  game.done = [false, false];
  game.roundStart = Date.now();
  game.phase = "playing";

  const m = MOODS[t];
  gameBig.classList.remove("count");
  gameBig.textContent = m.emoji;
  gameHint.textContent = `Tirukan: ${m.label}!`;
  roundLabel.textContent = `Ronde ${game.round}/${TOTAL_ROUNDS}`;
  setLive(0, ""); setLive(1, "");
  beep(660);
}

function gameTick(results) {
  // Gambar kotak berwarna untuk tiap wajah + assign ke pemain
  const assigned = assignPlayers(results);
  drawPlayerBoxes(assigned);

  if (game.phase !== "playing") return;

  // Update timer
  const elapsed = Date.now() - game.roundStart;
  const remain = Math.max(0, ROUND_DURATION - elapsed);
  timerFill.style.width = (remain / ROUND_DURATION) * 100 + "%";

  // Cek tiap pemain apakah menirukan target
  const need = game.players;
  for (let p = 0; p < need; p++) {
    if (game.done[p]) continue;
    const face = assigned[p];
    if (!face) { setLive(p, "❓ wajah tak terlihat"); continue; }
    const score = face.expressions[game.target] || 0;
    setLive(p, `${Math.round(score * 100)}%`);
    if (score >= thresholdFor(game.target)) {
      game.done[p] = true;
      game.scores[p]++;
      setLive(p, "✅ Kena!");
      updateScoreUI();
      beep(880);
      if (game.players === 1) { finishRound(); return; }
      // 2 pemain: pemain pertama yang berhasil menang ronde ini
      finishRound();
      return;
    }
  }

  // Waktu habis tanpa ada yang berhasil
  if (remain <= 0) finishRound();
}

function finishRound() {
  if (game.phase !== "playing") return;
  game.phase = "roundover";
  const anySuccess = game.done.slice(0, game.players).some(Boolean);
  gameHint.textContent = anySuccess ? "Mantap! 🎉" : "Waktu habis ⏱️";
  if (anySuccess && game.done[0]) launchConfetti();
  setTimeout(() => { if (cameraOn) nextRound(); }, 1100);
}

function gameOver() {
  game.phase = "gameover";
  gameBig.textContent = "🏁";
  gameHint.textContent = "Selesai!";
  timerFill.style.width = "0%";
  restartBtn.hidden = false;

  if (game.players === 1) {
    gameResult.innerHTML = `Skor kamu: <b>${game.scores[0]}/${TOTAL_ROUNDS}</b> ${game.scores[0] >= 4 ? "🌟 Jago!" : game.scores[0] >= 2 ? "👍 Lumayan!" : "💪 Coba lagi!"}`;
  } else {
    const [a, b] = game.scores;
    if (a === b) gameResult.innerHTML = `Seri! <b>${a} - ${b}</b> 🤝`;
    else {
      const win = a > b ? 1 : 2;
      gameResult.innerHTML = `🏆 <b>Pemain ${win} menang!</b> (${a} - ${b})`;
    }
    launchConfetti();
  }
}

function endGameEarly() {
  game.phase = "idle";
  resetGameUI();
}

function resetGameUI() {
  gameSetup.hidden = false;
  scoreboard.hidden = true;
  gameBig.textContent = "";
  gameHint.textContent = "";
  timerFill.style.width = "100%";
}

// Assign wajah -> pemain berdasarkan posisi X (stabil antar-frame).
// Video di-mirror (scaleX -1): posisi layar-kiri = rawX besar.
// Pemain 1 (kiri layar) = wajah dengan rawX terbesar.
function assignPlayers(results) {
  const sorted = [...results].sort((a, b) => b.detection.box.x - a.detection.box.x);
  return [sorted[0] || null, sorted[1] || null];
}

function setLive(p, text) {
  const el = document.getElementById(`live-${p}`);
  if (el) el.textContent = text;
}
function updateScoreUI() {
  document.getElementById("score-0").textContent = game.scores[0];
  document.getElementById("score-1").textContent = game.scores[1];
}

// ---------- Overlay ----------
function resizeOverlay() {
  overlay.width = video.videoWidth || overlay.clientWidth;
  overlay.height = video.videoHeight || overlay.clientHeight;
}
function clearOverlay() {
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, overlay.width, overlay.height);
}
function drawBoxes(detections) {
  resizeOverlay();
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.strokeStyle = "#7c5cff";
  ctx.lineWidth = 3;
  detections.forEach((d) => { const b = d.box; ctx.strokeRect(b.x, b.y, b.width, b.height); });
}
function drawPlayerBoxes(assigned) {
  resizeOverlay();
  const ctx = overlay.getContext("2d");
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  ctx.lineWidth = 4;
  ctx.font = "bold 22px Segoe UI, sans-serif";
  const need = game.players;
  for (let p = 0; p < need; p++) {
    const face = assigned[p];
    if (!face) continue;
    const b = face.detection.box;
    ctx.strokeStyle = PLAYER_COLORS[p];
    ctx.strokeRect(b.x, b.y, b.width, b.height);
    // label pemain (teks digambar di canvas yang ter-mirror, jadi flip balik biar terbaca)
    ctx.save();
    ctx.translate(b.x + b.width, b.y - 8);
    ctx.scale(-1, 1);
    ctx.fillStyle = PLAYER_COLORS[p];
    ctx.fillText(`P${p + 1}`, 0, 0);
    ctx.restore();
  }
}

// ---------- Check-in / Histori (mode cermin) ----------
checkinBtn.addEventListener("click", () => {
  const mood = MOODS[currentMood] || MOODS.neutral;
  const now = new Date();
  const entry = {
    mood: currentMood, label: mood.label, emoji: mood.emoji,
    time: now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
    date: now.toLocaleDateString("id-ID"), ts: now.getTime(),
  };
  const all = loadHistory();
  all.push(entry);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  renderHistory();
  checkinBtn.textContent = "✅ Tercatat!";
  setTimeout(() => (checkinBtn.textContent = "📝 Catat Mood Sekarang"), 1200);
});

clearBtn.addEventListener("click", () => {
  if (confirm("Hapus semua catatan mood hari ini?")) {
    const all = loadHistory().filter((e) => e.date !== new Date().toLocaleDateString("id-ID"));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    renderHistory();
  }
});

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
}
function renderHistory() {
  const today = new Date().toLocaleDateString("id-ID");
  const todays = loadHistory().filter((e) => e.date === today).sort((a, b) => b.ts - a.ts);
  historyList.innerHTML = "";
  if (todays.length === 0) { summaryEl.textContent = "Belum ada catatan mood hari ini."; return; }
  const counts = {};
  todays.forEach((e) => (counts[e.mood] = (counts[e.mood] || 0) + 1));
  let topMood = todays[0].mood, topCount = 0;
  for (const k in counts) if (counts[k] > topCount) { topCount = counts[k]; topMood = k; }
  const tm = MOODS[topMood];
  summaryEl.innerHTML = `Total <b>${todays.length}</b> check-in hari ini. Mood paling sering: <b>${tm.emoji} ${tm.label}</b>.`;
  todays.forEach((e) => {
    const li = document.createElement("li");
    li.innerHTML = `<span>${e.emoji} ${e.label}</span><span class="time">${e.time}</span>`;
    historyList.appendChild(li);
  });
}

// ---------- Util ----------
function setStatus(msg) {
  statusEl.textContent = msg;
  if (msg) statusEl.classList.remove("hidden");
}

// Bar probabilitas (mode cermin)
function buildBars() {
  barsEl.innerHTML = "";
  for (const key of MOOD_ORDER) {
    const m = MOODS[key];
    const row = document.createElement("div");
    row.className = "bar-row";
    row.innerHTML = `
      <span class="emoji">${m.emoji}</span>
      <span class="name">${m.label}</span>
      <span class="bar-track"><span class="bar-fill" id="fill-${key}" style="background:${m.color}"></span></span>
      <span class="pct" id="pct-${key}">0%</span>`;
    barsEl.appendChild(row);
  }
}
function updateBars(expr) {
  for (const key of MOOD_ORDER) {
    const val = Math.round((expr[key] || 0) * 100);
    const fill = document.getElementById(`fill-${key}`);
    const pct = document.getElementById(`pct-${key}`);
    if (fill) fill.style.width = val + "%";
    if (pct) pct.textContent = val + "%";
  }
}

// Beep kecil (WebAudio) untuk feedback game
let audioCtx = null;
function beep(freq) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = "sine";
    gain.gain.value = 0.06;
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.15);
    osc.stop(audioCtx.currentTime + 0.15);
  } catch (e) { /* abaikan */ }
}

// Confetti sederhana
function launchConfetti() {
  let canvas = document.getElementById("confetti");
  if (!canvas) { canvas = document.createElement("canvas"); canvas.id = "confetti"; document.body.appendChild(canvas); }
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth; canvas.height = window.innerHeight;
  const colors = ["#ffd93d", "#ff5c8a", "#7c5cff", "#4dd4ac", "#5c9dff"];
  const pieces = Array.from({ length: 80 }, () => ({
    x: Math.random() * canvas.width, y: -20, r: 4 + Math.random() * 6,
    c: colors[Math.floor(Math.random() * colors.length)],
    vy: 2 + Math.random() * 4, vx: -2 + Math.random() * 4, rot: Math.random() * Math.PI,
  }));
  let frame = 0;
  const anim = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.rot += 0.1;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r); ctx.restore();
    });
    frame++;
    if (frame < 90) requestAnimationFrame(anim); else ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  anim();
}
