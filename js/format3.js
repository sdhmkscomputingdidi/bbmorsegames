(function () {
  'use strict';

  const MORSE = {
    A: '.-',    B: '-...',  C: '-.-.',  D: '-..',   E: '.',
    F: '..-.',  G: '--.',   H: '....',  I: '..',    J: '.---',
    K: '-.-',   L: '.-..',  M: '--',    N: '-.',    O: '---',
    P: '.--.',  Q: '--.-',  R: '.-.',   S: '...',   T: '-',
    U: '..-',   V: '...-',  W: '.--',   X: '-..-',  Y: '-.--',
    Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
    5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.'
  };
  const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  const TARGET = 10;

  let pool = ALL.slice();
  let currentChar = null;
  let points = 0;
  let turn = 1;
  let solved = []; // {char, code}
  let locked = false; // lock during transition
  let wrongPicks = []; // wrong letters picked for current unsolved char

  const STORAGE_KEY = 'morse_format3_state_v1';
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        pool: pool, currentChar: currentChar, points: points, turn: turn, solved: solved, wrongPicks: wrongPicks
      }));
    } catch(e) {}
  }
  function loadState() {
    try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch(e) { return null; }
  }
  function clearState() { try { localStorage.removeItem(STORAGE_KEY); } catch(e) {} }

  const morseDisplay = document.getElementById('morseDisplay');
  const optionsGrid = document.getElementById('optionsGrid');
  const actionNote = document.getElementById('actionNote');
  const scoreCount = document.getElementById('scoreCount');
  const scoreTotal = document.getElementById('scoreTotal');
  const pointsCount = document.getElementById('pointsCount');
  const turnCount = document.getElementById('turnCount');
  const solvedCount = document.getElementById('solvedCount');
  const solvedTarget = document.getElementById('solvedTarget');
  const progressPill = document.getElementById('progressPill');
  const historyList = document.getElementById('historyList');
  const completeBanner = document.getElementById('completeBanner');
  const completeText = document.getElementById('completeText');
  const btnRestart = document.getElementById('btnRestart');
  const morseHint = document.getElementById('morseHint');
  const answerIndicator = document.getElementById('answerIndicator');

  function escapeHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function setNote(msg, type) {
    actionNote.textContent = msg || '';
    actionNote.className = 'action-note' + (type ? ' ' + type : '');
  }
  function showIndicator(kind, text) {
    answerIndicator.textContent = text;
    answerIndicator.className = 'answer-indicator show ' + kind;
  }
  function clearIndicator() {
    answerIndicator.textContent = '';
    answerIndicator.className = 'answer-indicator';
  }
  function pickNextChar() {
    if (pool.length === 0) return null;
    if (pool.length === 1) return pool[0];
    let next = currentChar;
    let guard = 0;
    while (next === currentChar && guard < 50) {
      next = pool[Math.floor(Math.random() * pool.length)];
      guard++;
    }
    return next;
  }

  function renderMorse(char) {
    const code = MORSE[char] || '?';
    morseDisplay.innerHTML = '<span class="morse-letter" title="' + escapeHtml(char) + '">' + escapeHtml(code) + '</span>';
  }

  function renderOptions() {
    let html = '';
    for (let i = 0; i < pool.length; i++) {
      const ch = pool[i];
      html += '<button type="button" class="option-btn" data-char="' + escapeHtml(ch) + '">' + escapeHtml(ch) + '</button>';
    }
    optionsGrid.innerHTML = html;
    const btns = optionsGrid.querySelectorAll('.option-btn');
    btns.forEach(function(btn){
      btn.addEventListener('click', function(){ handlePick(btn.getAttribute('data-char'), btn); });
    });
  }

  function renderHistory() {
    if (solved.length === 0) {
      historyList.innerHTML = '<li class="is-hidden-word"><span class="word-index">-</span><span class="word-text">No solved puzzles yet</span><span class="word-status">Waiting</span></li>';
      return;
    }
    let html = '';
    for (let i = 0; i < solved.length; i++) {
      const item = solved[i];
      html += '<li class="is-correct">' +
        '<span class="word-index"><span aria-hidden="true">&#10003;</span></span>' +
        '<span class="word-text">' + escapeHtml(item.char) + ' <span style="color:#6a7a70;font-weight:600;">(' + escapeHtml(item.code) + ')</span></span>' +
        '<span class="word-status">#' + (i + 1) + '</span>' +
      '</li>';
    }
    historyList.innerHTML = html;
  }

  function renderStatus() {
    scoreCount.textContent = String(points);
    scoreTotal.textContent = String(TARGET);
    pointsCount.textContent = String(points);
    turnCount.textContent = String(turn);
    if (solvedCount) solvedCount.textContent = String(points);
    if (solvedTarget) solvedTarget.textContent = String(TARGET);
    progressPill.textContent = points + ' / ' + TARGET + ' solved';
    saveState();
  }

  function setOptionsEnabled(enabled) {
    const btns = optionsGrid.querySelectorAll('.option-btn');
    btns.forEach(function(btn){ btn.disabled = !enabled; });
  }

  function clearOptionMarks() {
    const btns = optionsGrid.querySelectorAll('.option-btn');
    btns.forEach(function(btn){ btn.classList.remove('is-correct','is-wrong'); });
  }

  function finishGame() {
    locked = true;
    setOptionsEnabled(false);
    completeBanner.classList.add('show');
    completeText.textContent = 'Your team solved ' + TARGET + ' Morse puzzles! Relay winner — great job, scouts!';
    morseHint.textContent = 'Relay complete. Press Restart Relay to play again.';
    showIndicator('correct', 'WINNER! 10/10');
    setNote('Relay complete! 10 solved puzzles reached.', 'success');
    progressPill.textContent = TARGET + ' / ' + TARGET + ' solved';
  }

  function nextPuzzle() {
    clearOptionMarks();
    clearIndicator();
    wrongPicks = [];
    currentChar = pickNextChar();
    if (!currentChar) {
      setNote('No characters available.', 'warn');
      return;
    }
    renderMorse(currentChar);
    renderStatus();
    morseHint.textContent = 'One chance only. Pick an answer. If wrong, next person tries the same character.';
    setOptionsEnabled(true);
    locked = false;
    saveState();
  }

  function handlePick(char, btn) {
    if (locked || !currentChar) return;
    if (points >= TARGET) return;

    if (char === currentChar) {
      locked = true;
      btn.classList.add('is-correct');
      points += 1;
      solved.push({ char: currentChar, code: MORSE[currentChar] || '?' });
      showIndicator('correct', 'CORRECT! Next person');
      setNote('Correct! "' + currentChar + '" (' + (MORSE[currentChar] || '?') + ') = +1 point. Move to the back of the line. Next person!', 'success');
      renderStatus();
      renderHistory();
      setOptionsEnabled(false);
      btn.disabled = false;

      if (points >= TARGET) {
        finishGame();
        return;
      }

      turn += 1;
      setTimeout(function(){
        nextPuzzle();
      }, 1400);
    } else {
      locked = true;
      btn.classList.add('is-wrong');
      btn.disabled = true;
      if (wrongPicks.indexOf(char) === -1) wrongPicks.push(char);
      showIndicator('wrong', 'WRONG! Next person');
      setNote('Wrong ("' + char + '"). Move to the back of the line. Next person tries the SAME Morse character.', 'warn');
      turn += 1;
      renderStatus();
      saveState();
      // Keep same character and keep wrong selections visible; next person tries.
      setTimeout(function(){
        clearIndicator();
        // Re-enable only buttons not already marked wrong
        const buttons = optionsGrid.querySelectorAll('.option-btn');
        Array.prototype.forEach.call(buttons, function(b) {
          const wasWrong = b.classList.contains('is-wrong');
          b.disabled = wasWrong;
        });
        locked = false;
        morseHint.textContent = 'Same character — next person gets 1 chance. Red choices are already wrong.';
      }, 1400);
    }
  }

  function parseCharsMarkdown(text) {
    const chars = [];
    const seen = {};
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line || line.indexOf('#') === 0 || line.indexOf('<!--') === 0) continue;
      line = line.replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, '');
      const matches = line.toUpperCase().match(/[A-Z0-9]/g) || [];
      for (let j = 0; j < matches.length; j++) {
        const c = matches[j];
        if (MORSE[c] && !seen[c]) { seen[c] = true; chars.push(c); }
      }
    }
    return chars;
  }

  async function loadChars() {
    try {
      const res = await fetch('data/format3.md', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      const parsed = parseCharsMarkdown(text);
      if (parsed.length > 0) return parsed;
      return ALL.slice();
    } catch (e) {
      console.warn('Could not load data/format3.md, using default A-Z 0-9.', e);
      return ALL.slice();
    }
  }

  function restart() {
    points = 0;
    turn = 1;
    solved = [];
    locked = false;
    wrongPicks = [];
    clearState();
    completeBanner.classList.remove('show');
    setNote('Relay restarted. New random Morse puzzle ready.', '');
    renderHistory();
    nextPuzzle();
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  async function toggleFullscreen() {
    try {
      const stage = document.getElementById('puzzleStage');
      const current = getFullscreenElement();
      if (current) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        return;
      }
      if (stage.requestFullscreen) await stage.requestFullscreen();
      else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
    } catch (e) { console.warn('Fullscreen failed:', e); }
  }
  function syncFullscreenButton() {
    const stage = document.getElementById('puzzleStage');
    const btn = document.getElementById('btnFullscreen');
    if (!btn || !stage) return;
    const active = getFullscreenElement() === stage;
    btn.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  async function init() {
    scoreTotal.textContent = String(TARGET);
    pool = await loadChars();
    // keep a stable option order (A-Z 0-9) but only ones in pool
    const order = {};
    ALL.forEach(function(c, i){ order[c] = i; });
    pool.sort(function(a,b){ return (order[a]||0) - (order[b]||0); });

    renderOptions();
    btnRestart.addEventListener('click', function(){ restart(); });
    const btnFullscreen = document.getElementById('btnFullscreen');
    if (btnFullscreen) btnFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreenButton);
    document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

    const saved = loadState();
    if (saved && Array.isArray(saved.solved) && typeof saved.points === 'number') {
      points = Math.max(0, Math.min(TARGET, saved.points));
      turn = typeof saved.turn === 'number' ? saved.turn : (points + 1);
      solved = saved.solved.filter(function(x){ return x && x.char; });
      wrongPicks = Array.isArray(saved.wrongPicks) ? saved.wrongPicks.filter(function(c){ return pool.indexOf(c) !== -1; }) : [];
      currentChar = (typeof saved.currentChar === 'string' && pool.indexOf(saved.currentChar) !== -1) ? saved.currentChar : null;

      if (points >= TARGET) {
        renderStatus();
        renderHistory();
        renderMorse(solved[solved.length-1] ? solved[solved.length-1].char : 'A');
        finishGame();
        setNote('Restored saved progress (relay complete).', 'success');
        return;
      }

      if (!currentChar) currentChar = pickNextChar();
      clearOptionMarks();
      clearIndicator();
      renderMorse(currentChar);
      renderStatus();
      renderHistory();
      // restore wrong marks
      if (wrongPicks.length > 0) {
        const buttons = optionsGrid.querySelectorAll('.option-btn');
        Array.prototype.forEach.call(buttons, function(b) {
          if (wrongPicks.indexOf(b.textContent) !== -1) { b.classList.add('is-wrong'); b.disabled = true; }
          else { b.disabled = false; }
        });
        morseHint.textContent = 'Restored progress. Same character — red choices are already wrong.';
      } else {
        setOptionsEnabled(true);
        morseHint.textContent = 'Restored saved progress. One chance only. Pick an answer.';
      }
      locked = false;
      setNote('Restored saved progress on this device.', 'success');
      saveState();
      return;
    }

    restart();
  }

  function setupHowToPlayToggle() {
    const btn = document.getElementById('howToPlayToggle');
    const box = document.getElementById('howToPlayBox');
    if (!btn || !box) return;
    btn.addEventListener('click', function() {
      const collapsed = box.classList.toggle('is-collapsed');
      btn.textContent = collapsed ? 'Show How to Play' : 'Hide How to Play';
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function(){ setupHowToPlayToggle(); init(); });
  else { setupHowToPlayToggle(); init(); }
})();

  
