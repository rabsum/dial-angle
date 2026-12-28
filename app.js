// Scoring formula adapted from Perceptle/perceptle-rules (MIT License)
(function () {
  "use strict";
  const STORE_KEY = "dial-angle-stats-v1";
  const SIGMA = { normal: 8, friday: 14 };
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
  const btnVariant = document.getElementById("btn-variant");
  const modePill = document.getElementById("mode-pill");

  let mode = "daily", variant = "normal", roundNum = 1;
  let targetAngle = 135, curAngle = 0, lastRaw = 0, dragging = false, revealed = false, lastResult = null;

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
    const rand = seededRand(mode === "daily" ? day * 5381 + (variant === "friday" ? 29 : 11) : (Date.now() ^ (roundNum * 3137)));
    targetAngle = variant === "friday" ? 400 + Math.floor(rand() * 640) : 15 + Math.floor(rand() * 330);
    curAngle = 0; lastRaw = 0; revealed = false;
    targetEl.innerHTML = `${targetAngle}&deg;`;
    hintEl.textContent = variant === "friday" ? "multi-turn CCW winding (full turns count!)" : "counterclockwise from 3 o'clock";
    resultBox.classList.add("hidden");
    btnLock.classList.remove("hidden");
    btnNext.classList.add("hidden");
    statusEl.textContent = variant === "friday" ? "Wind past 360° carefully to match the exact cumulative turn." : "Drag the brass arm around the dial, then press Lock Angle.";
    draw();
  }

  function draw() {
    const w = canvas.width, h = canvas.height, cx = w / 2, cy = h / 2, r = w * 0.41;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#fbf8f1"; ctx.fillRect(0, 0, w, h);

    // Outer compass ring (no degree ticks so it stays pure perception)
    ctx.strokeStyle = "#cfc4b0"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

    // Base 0-degree reference ray (3 o'clock)
    ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3; ctx.setLineDash([7, 6]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + r, cy); ctx.stroke(); ctx.setLineDash([]);

    // Spiral sweep trail for Friday multi-turn feedback
    if (curAngle > 0.5) {
      ctx.strokeStyle = "rgba(180,83,9,0.28)"; ctx.lineWidth = 3;
      ctx.beginPath();
      const steps = Math.min(240, Math.ceil(curAngle / 4));
      for (let i = 0; i <= steps; i++) {
        const a = (curAngle * i) / steps;
        const rad = (-a * Math.PI) / 180;
        const sr = variant === "friday" ? 42 + (a / 1100) * (r * 0.58) : 56;
        const px = cx + Math.cos(rad) * sr, py = cy + Math.sin(rad) * sr;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Target ray when revealed
    if (revealed) {
      const trad = (-targetAngle * Math.PI) / 180;
      ctx.strokeStyle = "#15803d"; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(trad) * r, cy + Math.sin(trad) * r); ctx.stroke();
    }

    // Player arm
    const rad = (-curAngle * Math.PI) / 180;
    const hx = cx + Math.cos(rad) * r, hy = cy + Math.sin(rad) * r;
    ctx.strokeStyle = "#be123c"; ctx.lineWidth = 5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = "#b45309";
    ctx.beginPath(); ctx.arc(hx, hy, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.beginPath(); ctx.arc(cx, cy, 8, 0, Math.PI * 2); ctx.fill();
  }

  function pointerToAngle(e) {
    const rect = canvas.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    return mod360((-Math.atan2(dy, dx) * 180) / Math.PI);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (revealed) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    const a = pointerToAngle(e);
    if (variant === "normal") curAngle = a;
    else lastRaw = a;
    draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging || revealed) return;
    const a = pointerToAngle(e);
    if (variant === "normal") {
      curAngle = a;
    } else {
      let delta = a - lastRaw;
      if (delta < -180) delta += 360;
      if (delta > 180) delta -= 360;
      curAngle = Math.max(0, Math.min(1440, curAngle + delta));
      lastRaw = a;
    }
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
    revealed = true;
    roundNum += 1;
    const err = variant === "friday" ? Math.abs(curAngle - targetAngle) : circularDiff(curAngle, targetAngle);
    const sigma = SIGMA[variant];
    const score = gaussianScore(err, sigma);
    const grade = gradeOf(score);
    lastResult = { score, grade, err: Math.round(err) };
    draw();
    btnLock.classList.add("hidden");
    btnNext.classList.remove("hidden");
    resultBox.innerHTML = `Score <strong>${score}/100 (${grade})</strong><br>Your angle: ${Math.round(curAngle)}&deg; &middot; Target: ${targetAngle}&deg; &middot; Error: ${err.toFixed(1)}&deg; (&sigma;=${sigma}&deg;)`;
    resultBox.classList.remove("hidden");
    statusEl.textContent = "Green ray shows the exact target angle.";
    const st = loadStats();
    st.played += 1; st.total += score; st.best = Math.max(st.best, score); st.streak = score >= 70 ? st.streak + 1 : 0;
    saveStats(st);
  });
  btnNext.addEventListener("click", newRound);
  btnMode.addEventListener("click", () => {
    mode = mode === "daily" ? "unlimited" : "daily";
    modePill.textContent = mode === "daily" ? "Daily" : "Unlimited";
    btnMode.textContent = mode === "daily" ? "Unlimited" : "Daily";
    newRound();
  });
  btnVariant.addEventListener("click", () => {
    variant = variant === "normal" ? "friday" : "normal";
    btnVariant.textContent = variant === "normal" ? "Normal" : "Friday Multi-Turn";
    btnVariant.setAttribute("aria-pressed", String(variant === "friday"));
    document.getElementById("st-sigma").innerHTML = `&sigma;=${SIGMA[variant]}&deg;`;
    newRound();
  });
  document.getElementById("btn-share").addEventListener("click", () => {
    const txt = lastResult
      ? `Dial Angle (${variant}) — ${lastResult.score}/100 (${lastResult.grade}) · Off by ${lastResult.err}°\nhttps://rabsum.github.io/dial-angle/`
      : `Dial Angle — Protractor angle perception game\nhttps://rabsum.github.io/dial-angle/`;
    navigator.clipboard?.writeText(txt).then(() => { statusEl.textContent = "Result copied to clipboard!"; }, () => {});
  });

  saveStats(loadStats());
  newRound();
})();
