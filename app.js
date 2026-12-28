// Scoring formula adapted from Perceptle/perceptle-rules (MIT License)
(function () {
  "use strict";
  const STORE_KEY = "dial-angle-stats-v1";
  const DIFFS = { normal: { label: "Normal", sigma: 8 }, hard: { label: "Hard", sigma: 5.5 }, extreme: { label: "Extreme", sigma: 4 } };
  const GRADES = [["S", 95], ["A", 85], ["B", 70], ["C", 55], ["D", 40], ["F", 0]];
  const mod360 = (a) => ((a % 360) + 360) % 360;
  const circularDiff = (a, b) => { const d = mod360(a - b); return Math.min(d, 360 - d); };
  const gaussianScore = (err, sigma) => Math.round(100 * Math.exp(-0.5 * (err / sigma) ** 2));
  const gradeOf = (s) => (GRADES.find((g) => s >= g[1]) || ["F"])[0];

  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const statusEl = document.getElementById("status");
  const resultBox = document.getElementById("result-box");
  const targetEl = document.getElementById("target-deg");
  const hintEl = document.getElementById("variant-hint");
  const btnLock = document.getElementById("btn-lock");
  const btnNext = document.getElementById("btn-next");
  const btnMode = document.getElementById("btn-mode");
  const modePill = document.getElementById("mode-pill");

  let mode = "daily", kindMode = "classic", difficulty = "normal";
  let roundNum = 1, baseAngle = 0, targetAngle = 135, curAngle = 0, lastRaw = 0, dragging = false, revealed = false, lastResult = null;

  function seededRand(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || { played: 0, total: 0, best: 0, streak: 0 }; }
    catch (_) { return { played: 0, total: 0, best: 0, streak: 0 }; }
  }
  function saveStats(st) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (_) {}
    document.getElementById("st-played").textContent = String(st.played);
    document.getElementById("st-best").textContent = st.played ? String(st.best) : "-";
    document.getElementById("st-avg").textContent = st.played ? String(Math.round(st.total / st.played)) : "-";
    document.getElementById("st-streak").textContent = String(st.streak);
  }

  function newRound() {
    const day = Math.floor(Date.now() / 86400000);
    const salt = kindMode.length * 17 + (difficulty === "hard" ? 41 : difficulty === "extreme" ? 97 : 0);
    const rand = seededRand(mode === "daily" ? day * 5381 + 11 + salt : (Date.now() ^ (roundNum * 3137 + salt)));
    baseAngle = (kindMode === "rotated" || difficulty === "extreme") ? Math.floor(rand() * 360) : 0;
    if (kindMode === "acute") targetAngle = 12 + Math.floor(rand() * 76);
    else if (kindMode === "reflex") targetAngle = 185 + Math.floor(rand() * 165);
    else if (kindMode === "multiturn") targetAngle = 400 + Math.floor(rand() * 640);
    else targetAngle = 15 + Math.floor(rand() * 330);

    curAngle = 0; lastRaw = baseAngle; revealed = false;
    targetEl.innerHTML = `${targetAngle}&deg;`;
    hintEl.textContent = kindMode === "multiturn" ? "multi-turn CCW winding" : (baseAngle ? "CCW from rotated dashed base" : "CCW from 3 o'clock");
    resultBox.classList.add("hidden"); btnLock.classList.remove("hidden"); btnNext.classList.add("hidden");
    statusEl.textContent = `${DIFFS[difficulty].label} · Drag the brass arm counterclockwise from the dashed base.`;
    draw();
  }

  function draw() {
    const w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, r = w * 0.41;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = "#fbf8f1"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#cfc4b0"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

    const brad = (-baseAngle * Math.PI) / 180;
    ctx.strokeStyle = "#64748b"; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(brad) * r, cy + Math.sin(brad) * r); ctx.stroke(); ctx.setLineDash([]);

    if (curAngle > 0.5) {
      ctx.strokeStyle = "rgba(180,83,9,0.28)"; ctx.lineWidth = 3; ctx.beginPath();
      const steps = Math.min(260, Math.ceil(curAngle / 4));
      for (let i = 0; i <= steps; i++) {
        const a = (curAngle * i) / steps;
        const rad = (-(baseAngle + a) * Math.PI) / 180;
        const sr = kindMode === "multiturn" ? 42 + (a / 1100) * (r * 0.58) : 56;
        const px = cx + Math.cos(rad) * sr, py = cy + Math.sin(rad) * sr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    if (revealed) {
      const trad = (-(baseAngle + targetAngle) * Math.PI) / 180;
      ctx.strokeStyle = "#15803d"; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(trad) * r, cy + Math.sin(trad) * r); ctx.stroke();
    }
    const rad = (-(baseAngle + curAngle) * Math.PI) / 180;
    const hx = cx + Math.cos(rad) * r, hy = cy + Math.sin(rad) * r;
    ctx.strokeStyle = "#be123c"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = "#b45309"; ctx.beginPath(); ctx.arc(hx, hy, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1e293b"; ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
  }

  function pointerToAngle(e) {
    const rect = canvas.getBoundingClientRect();
    return mod360((-Math.atan2(e.clientY - (rect.top + rect.height / 2), e.clientX - (rect.left + rect.width / 2)) * 180) / Math.PI);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (revealed) return;
    dragging = true; canvas.setPointerCapture(e.pointerId);
    const a = pointerToAngle(e);
    if (kindMode === "multiturn") lastRaw = a; else curAngle = mod360(a - baseAngle);
    draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || revealed) return;
    const a = pointerToAngle(e);
    if (kindMode === "multiturn") {
      let delta = a - lastRaw; if (delta < -180) delta += 360; if (delta > 180) delta -= 360;
      curAngle = Math.max(0, Math.min(1440, curAngle + delta)); lastRaw = a;
    } else curAngle = mod360(a - baseAngle);
    draw();
  });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("keydown", (e) => {
    if (revealed) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { curAngle += e.shiftKey ? 10 : 2; e.preventDefault(); draw(); }
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { curAngle = Math.max(0, curAngle - (e.shiftKey ? 10 : 2)); e.preventDefault(); draw(); }
  });

  btnLock.addEventListener("click", () => {
    if (revealed) return;
    revealed = true; roundNum += 1;
    const err = kindMode === "multiturn" ? Math.abs(curAngle - targetAngle) : circularDiff(curAngle, targetAngle);
    const sigma = kindMode === "multiturn" ? DIFFS[difficulty].sigma * 1.75 : DIFFS[difficulty].sigma;
    const score = gaussianScore(err, sigma);
    const grade = gradeOf(score);
    lastResult = { score, grade, err: Math.round(err), mode: `${kindMode} · ${DIFFS[difficulty].label}` };
    draw(); btnLock.classList.add("hidden"); btnNext.classList.remove("hidden");
    resultBox.innerHTML = `Score <strong>${score}/100 (${grade})</strong><br>Yours: ${Math.round(curAngle)}&deg; &middot; Target: ${targetAngle}&deg; &middot; Error: ${err.toFixed(1)}&deg; (&sigma;=${sigma.toFixed(1)}&deg;)`;
    resultBox.classList.remove("hidden");
    statusEl.textContent = "Green ray shows the exact target angle.";
    const st = loadStats(); st.played += 1; st.total += score; st.best = Math.max(st.best, score); st.streak = score >= 70 ? st.streak + 1 : 0; saveStats(st);
  });
  document.querySelectorAll(".diff-btn").forEach((btn) => btn.addEventListener("click", () => {
    difficulty = btn.dataset.diff;
    document.querySelectorAll(".diff-btn").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed", String(b === btn)); });
    document.getElementById("st-sigma").innerHTML = `&sigma;=${DIFFS[difficulty].sigma}&deg;`;
    newRound();
  }));
  document.querySelectorAll(".ratio-btn").forEach((btn) => btn.addEventListener("click", () => {
    kindMode = btn.dataset.kind;
    document.querySelectorAll(".ratio-btn").forEach((b) => { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed", String(b === btn)); });
    newRound();
  }));
  btnNext.addEventListener("click", newRound);
  btnMode.addEventListener("click", () => {
    mode = mode === "daily" ? "unlimited" : "daily";
    modePill.textContent = mode === "daily" ? "Daily" : "Unlimited";
    btnMode.textContent = mode === "daily" ? "Unlimited" : "Daily";
    newRound();
  });
  document.getElementById("btn-share").addEventListener("click", () => {
    const txt = lastResult
      ? `Dial Angle (${lastResult.mode}) — ${lastResult.score}/100 (${lastResult.grade}) · Off by ${lastResult.err}°\nhttps://rabsum.github.io/dial-angle/`
      : `Dial Angle — Protractor angle perception game\nhttps://rabsum.github.io/dial-angle/`;
    navigator.clipboard?.writeText(txt).then(() => { statusEl.textContent = "Result copied to clipboard!"; }, () => {});
  });

  saveStats(loadStats());
  newRound();
})();
