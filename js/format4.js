(function () {
  'use strict';

  const MORSE = {
    A: '.-',    B: '-...',  C: '-.-.',  D: '-..',   E: '.',
    F: '..-.',  G: '--.',   H: '....',  I: '..',    J: '.---',
    K: '-.-',   L: '.-..',  M: '--',    N: '-.',    O: '---',
    P: '.--.',  Q: '--.-',  R: '.-.',   S: '...',   T: '-',
    U: '..-',   V: '...-',  W: '.--',   X: '-..-',  Y: '-.--',
    Z: '--..'
  };
  const FALLBACK = ['CAMP','FIRE','ROPE','TENT','FLAG'];

  let items = [];
  let currentIndex = -1;
  let signalRunId = 0;
  let isPlaying = false;
  let allWords = [];
  let currentGroupName = '';

  const STORAGE_KEY = 'morse_format4_state_v1';
  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ groupName: currentGroupName || '', items: items, currentIndex: currentIndex })); } catch(e) {}
  }
  function loadState() {
    try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; const d = JSON.parse(raw); return (d && Array.isArray(d.items)) ? d : null; } catch(e) { return null; }
  }
  function clearState() { try { localStorage.removeItem(STORAGE_KEY); } catch(e) {} }

  const wordDisplay = document.getElementById('wordDisplay');
  const morseDisplay = document.getElementById('morseDisplay');
  const progressPill = document.getElementById('progressPill');
  const wordListEl = document.getElementById('wordList');
  const scoreCountEl = document.getElementById('scoreCount');
  const scoreTotalEl = document.getElementById('scoreTotal');
  const actionNote = document.getElementById('actionNote');
  const completeBanner = document.getElementById('completeBanner');
  const completeText = document.getElementById('completeText');
  const btnCorrect = document.getElementById('btnCorrect');
  const btnPass = document.getElementById('btnPass');
  const btnRestart = document.getElementById('btnRestart');
  const btnToggleAnswer = document.getElementById('btnToggleAnswer');
  const answerWrap = document.getElementById('answerWrap');

  const signalShape = document.getElementById('signalShape');
  const signalPos = document.getElementById('signalPos');
  const signalStatus = document.getElementById('signalStatus');
  const signalSubstatus = document.getElementById('signalSubstatus');
  const btnPlay = document.getElementById('btnPlay');
  const signalStage = document.getElementById('signalStage');
  const btnFullscreen = document.getElementById('btnFullscreen');
  const groupNameInput = document.getElementById('groupNameInput');
  const btnApplyGroup = document.getElementById('btnApplyGroup');
  const groupStatus = document.getElementById('groupStatus');
  const btnStageToggleAnswer = document.getElementById('btnStageToggleAnswer');
  const stageAnswerWrap = document.getElementById('stageAnswerWrap');
  const stageAnswerWord = document.getElementById('stageAnswerWord');
  const stageAnswerMorse = document.getElementById('stageAnswerMorse');
  const btnStageCorrect = document.getElementById('btnStageCorrect');
  const btnStagePass = document.getElementById('btnStagePass');

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function escapeHtml(str) {
    return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(seed) {
    return function() {
      let t = seed += 0x6D2B79F5;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seededShuffle(array, seed) {
    const arr = array.slice();
    const rand = mulberry32(seed);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }
  function getSavedGroups() { try { return JSON.parse(localStorage.getItem('morse_groups') || '[]'); } catch (e) { return []; } }
  function getCurrentGroup() { return (localStorage.getItem('morse_current_group') || '').trim(); }
  function setCurrentGroup(name) { localStorage.setItem('morse_current_group', name || ''); }
  function getWordsForGroup(pool, groupName) {
    const words = pool.slice();
    if (words.length === 0) return [];
    const count = Math.min(5, words.length);
    const cleanName = (groupName || '').trim();
    if (!cleanName) return shuffle(words).slice(0, count);
    const groups = getSavedGroups();
    let idx = groups.indexOf(cleanName);
    if (idx === -1) idx = hashString(cleanName) % Math.max(1, Math.ceil(words.length / count));
    const offset = (idx * count) % words.length;
    const rotated = words.slice(offset).concat(words.slice(0, offset));
    const picked = [];
    for (let i = 0; i < rotated.length && picked.length < count; i++) {
      if (picked.indexOf(rotated[i]) === -1) picked.push(rotated[i]);
    }
    return seededShuffle(picked, hashString(cleanName + '|order'));
  }

  function normalizeWord(raw) {
    return raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
  }
  function parseWords(text) {
    const out = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line || line.indexOf('#') === 0 || line.indexOf('<!--') === 0) continue;
      line = line.replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, '').trim();
      const w = normalizeWord(line);
      if (w.length === 4) out.push(w);
    }
    return out;
  }
  function getCurrentItem() {
    if (currentIndex < 0 || currentIndex >= items.length) return null;
    return items[currentIndex];
  }
  function getCorrectCount() { return items.filter(x => x.status === 'correct').length; }
  function getRemainingCount() { return items.length - getCorrectCount(); }
  function findNextNotCorrect(fromIndex, direction) {
    if (items.length === 0) return -1;
    const total = items.length;
    let idx = fromIndex;
    for (let step = 0; step < total; step++) {
      idx = (idx + direction + total) % total;
      if (items[idx].status !== 'correct') return idx;
    }
    return -1;
  }
  function setNote(msg, type) {
    actionNote.textContent = msg || '';
    actionNote.className = 'action-note' + (type ? ' ' + type : '');
  }

  function wordToMorseHtml(word) {
    let html = '';
    for (let i = 0; i < word.length; i++) {
      const ch = word[i];
      const code = MORSE[ch] || '?';
      if (i > 0) html += '<span class="morse-sep" aria-hidden="true"> </span>';
      html += '<span class="morse-letter" title="' + escapeHtml(ch) + '">' + escapeHtml(code) + '</span>';
    }
    return html;
  }

  function speeds() {
    // Hardcoded to slow/easy
    return { dot: 700, dash: 1600, symbolGap: 450, letterGap: 1200 };
  }

  function sleep(ms, runId) {
    return new Promise(resolve => {
      setTimeout(function(){ resolve(runId === signalRunId); }, ms);
    });
  }

  function setSignalVisual(state) {
    signalShape.classList.remove('is-dot','is-dash','is-off');
    if (state === 'dot') signalShape.classList.add('is-dot');
    else if (state === 'dash') signalShape.classList.add('is-dash');
    else signalShape.classList.add('is-off');
  }

  function stopSignal(message) {
    signalRunId++;
    isPlaying = false;
    setSignalVisual('off');
    signalPos.textContent = '';
    btnPlay.disabled = false;
    btnPlay.textContent = 'Play Signal';
    if (message) {
      signalStatus.textContent = message;
      signalSubstatus.textContent = 'Press Play Signal to show the word again.';
    } else {
      signalStatus.textContent = 'Signal stopped';
      signalSubstatus.textContent = 'Press Play Signal to show the word again.';
    }
  }

  async function playSignal() {
    const current = getCurrentItem();
    if (!current) return;
    if (isPlaying) { stopSignal('Signal stopped'); return; }
    const runId = ++signalRunId;
    isPlaying = true;
    btnPlay.disabled = false;
    btnPlay.textContent = 'Stop';
    setNote('', '');

    const word = current.word;
    const sp = speeds();
    const isForever = true;
    const loops = Infinity;

    signalStatus.textContent = 'Signaling...';
    signalSubstatus.textContent = 'Watch the color flashes (Yellow = dot, Blue = dash).';

    for (let loop = 1; isForever ? true : (loop <= loops); loop++) {
      if (runId !== signalRunId) return;
      if (isForever) {
        signalSubstatus.textContent = 'Loop ' + loop + ' (forever until Stop) — Watch the color flashes (Yellow = dot, Blue = dash).';
      } else if (loops > 1) {
        signalSubstatus.textContent = 'Loop ' + loop + ' of ' + loops + ' — Watch the color flashes (Yellow = dot, Blue = dash).';
      }

      // small lead-in
      setSignalVisual('off');
      signalPos.textContent = '';
      let ok = await sleep(600, runId);
      if (!ok) return;

      for (let i = 0; i < word.length; i++) {
        const ch = word[i];
        const code = MORSE[ch] || '';
        signalPos.textContent = String(i + 1);
        signalSubstatus.textContent = (isForever ? ('Loop ' + loop + ' (∞) • ') : (loops > 1 ? ('Loop ' + loop + '/' + loops + ' • ') : '')) + 'Letter ' + (i + 1) + ' of ' + word.length;
        for (let j = 0; j < code.length; j++) {
          if (runId !== signalRunId) return;
          const sym = code[j];
          if (sym === '.') {
            setSignalVisual('dot');
            signalStatus.textContent = 'DOT (Yellow)';
            ok = await sleep(sp.dot, runId);
          } else {
            setSignalVisual('dash');
            signalStatus.textContent = 'DASH (Blue)';
            ok = await sleep(sp.dash, runId);
          }
          if (!ok) return;
          setSignalVisual('off');
          if (j < code.length - 1) {
            ok = await sleep(sp.symbolGap, runId);
            if (!ok) return;
          }
        }
        if (i < word.length - 1) {
          signalStatus.textContent = 'Next letter...';
          ok = await sleep(sp.letterGap, runId);
          if (!ok) return;
        }
      }

      const hasNext = isForever ? true : (loop < loops);
      if (hasNext) {
        signalStatus.textContent = 'Loop complete';
        if (isForever) {
          signalSubstatus.textContent = 'Preparing next loop (' + (loop + 1) + ', forever until Stop)...';
        } else {
          signalSubstatus.textContent = 'Preparing next loop (' + (loop + 1) + ' of ' + loops + ')...';
        }
        signalPos.textContent = '';
        setSignalVisual('off');
        const ok2 = await sleep(1200, runId);
        if (!ok2) return;
      }
    }

    if (runId !== signalRunId) return;
    setSignalVisual('off');
    signalPos.textContent = '';
    isPlaying = false;
    btnPlay.disabled = false;
    btnPlay.textContent = 'Play Signal';
    signalStatus.textContent = (isForever ? 'Signal stopped' : (loops > 1 ? ('Signal complete (' + loops + ' loops)') : 'Signal complete'));
    signalSubstatus.textContent = 'Press Play Signal again if needed, then mark Correct or Pass.';
  }

  function hideAnswer() {
    answerWrap.style.display = 'none';
    btnToggleAnswer.textContent = 'Show Word & Morse Hint';
    if (stageAnswerWrap) stageAnswerWrap.classList.remove('show');
    if (btnStageToggleAnswer) btnStageToggleAnswer.textContent = 'Show Word & Morse Code';
  }
  function toggleAnswer() {
    const hidden = answerWrap.style.display === 'none';
    answerWrap.style.display = hidden ? 'block' : 'none';
    btnToggleAnswer.textContent = hidden ? 'Hide Word & Morse Hint' : 'Show Word & Morse Hint';
  }
  function toggleStageAnswer() {
    const show = !stageAnswerWrap.classList.contains('show');
    stageAnswerWrap.classList.toggle('show', show);
    btnStageToggleAnswer.textContent = show ? 'Hide Word & Morse Code' : 'Show Word & Morse Code';
  }

  function syncStageButtons() {
    if (btnStageCorrect) btnStageCorrect.disabled = btnCorrect.disabled;
    if (btnStagePass) btnStagePass.disabled = btnPass.disabled;
  }

  function renderList() {
    let html = '';
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const isCurrent = (i === currentIndex && item.status !== 'correct');
      let statusText = 'Pending';
      let statusClass = '';
      let displayWord = 'Hidden word';
      if (item.status === 'correct') { statusText = 'Decoded'; statusClass = 'is-correct'; displayWord = item.word; }
      else if (isCurrent) { statusText = 'Current'; statusClass = 'is-current is-hidden-word'; displayWord = 'Hidden (current)'; }
      else if (item.status === 'passed') { statusText = 'Passed'; statusClass = 'is-passed is-hidden-word'; displayWord = 'Hidden (passed)'; }
      else { statusClass = 'is-hidden-word'; displayWord = 'Hidden word'; }
      const icon = item.status === 'correct' ? '<span aria-hidden="true">&#10003;</span>' : (i + 1);
      html += '<li class="' + statusClass + '"><span class="word-index">' + icon + '</span><span class="word-text">' + escapeHtml(displayWord) + '</span><span class="word-status">' + statusText + '</span></li>';
    }
    wordListEl.innerHTML = html;
  }

  function render() {
    const total = items.length;
    const correct = getCorrectCount();
    const remaining = getRemainingCount();
    const current = getCurrentItem();
    const done = remaining === 0 && total > 0;

    scoreCountEl.textContent = String(correct);
    scoreTotalEl.textContent = String(total);

    if (total === 0) progressPill.textContent = 'No words loaded';
    else if (done) progressPill.textContent = 'Completed: ' + correct + ' of ' + total;
    else {
      let pos = 0, remTotal = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].status !== 'correct') { remTotal++; if (i === currentIndex) pos = remTotal; }
      }
      progressPill.textContent = 'Word ' + pos + ' of ' + remTotal + ' remaining';
    }

    if (total === 0) {
      wordDisplay.textContent = 'No words found';
      morseDisplay.innerHTML = '<span class="morse-letter">Add 4-letter words to data/format4.md</span>';
      if (stageAnswerWord) stageAnswerWord.textContent = '----';
      if (stageAnswerMorse) stageAnswerMorse.innerHTML = '';
      btnCorrect.disabled = true; btnPass.disabled = true;
      completeBanner.classList.remove('show');
    } else if (done) {
      wordDisplay.textContent = 'DONE!';
      morseDisplay.innerHTML = '<span class="morse-letter">-.. --- -. .</span>';
      if (stageAnswerWord) stageAnswerWord.textContent = 'DONE';
      if (stageAnswerMorse) stageAnswerMorse.innerHTML = wordToMorseHtml('DONE');
      btnCorrect.disabled = true; btnPass.disabled = true;
      btnPlay.disabled = true;
      completeBanner.classList.add('show');
      completeText.textContent = 'Great job, scouts! Your group decoded ' + correct + ' out of ' + total + ' words. Press "Restart & Shuffle" to play again.';
      stopSignal('All words completed');
    } else if (current) {
      wordDisplay.textContent = current.word;
      morseDisplay.innerHTML = wordToMorseHtml(current.word);
      if (stageAnswerWord) stageAnswerWord.textContent = current.word;
      if (stageAnswerMorse) stageAnswerMorse.innerHTML = wordToMorseHtml(current.word);
      btnCorrect.disabled = false; btnPass.disabled = false;
      btnPlay.disabled = false;
      completeBanner.classList.remove('show');
    }
    renderList();
    syncStageButtons();
    saveState();
  }

  function markCorrect() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;
    stopSignal('Stopped for next word');
    current.status = 'correct';
    const word = current.word;
    const remaining = getRemainingCount();
    if (remaining === 0) {
      currentIndex = -1;
      setNote('"' + word + '" marked as correct. All words are done!', 'success');
    } else {
      currentIndex = findNextNotCorrect(currentIndex, 1);
      setNote('"' + word + '" marked as correct. ' + remaining + ' word' + (remaining === 1 ? '' : 's') + ' left.', 'success');
    }
    hideAnswer();
    render();
    // update status text after render reset
    if (getRemainingCount() > 0) { signalStatus.textContent = 'Ready for next word'; signalSubstatus.textContent = 'Press Play Signal to start.'; }
  }

  function passWord() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;
    stopSignal('Passed');
    if (current.status === 'pending') current.status = 'passed';
    const remaining = getRemainingCount();
    if (remaining <= 1) {
      setNote('Only this word is left. Decode it, then mark it Correct.', 'warn');
      render();
      signalStatus.textContent = 'Ready to signal'; signalSubstatus.textContent = 'Press Play Signal to start.';
      return;
    }
    const next = findNextNotCorrect(currentIndex, 1);
    if (next === -1 || next === currentIndex) { setNote('No other words to skip to.', 'warn'); render(); return; }
    currentIndex = next;
    setNote('Passed. Showing the next hidden word.', 'warn');
    hideAnswer();
    render();
    signalStatus.textContent = 'Ready for next word';
    signalSubstatus.textContent = 'Press Play Signal to start.';
  }

  function restartGame(sourceWords) {
    stopSignal('Restarted');
    allWords = sourceWords.slice();
    const selected = getWordsForGroup(allWords, currentGroupName);
    items = selected.map(w => ({ word: w, status: 'pending' }));
    currentIndex = items.length > 0 ? 0 : -1;
    const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
    if (groupStatus) groupStatus.textContent = label + '. ' + (currentGroupName ? 'This group gets its own word list.' : 'Select a group to assign a different word list.');
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Words are set for this group.', '');
    hideAnswer();
    render();
    signalStatus.textContent = 'Ready to signal';
    signalSubstatus.textContent = 'Press Play Signal to start.';
  }

  async function loadWords() {
    try {
      const res = await fetch('data/format4.md', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      const parsed = parseWords(text);
      if (parsed.length > 0) return parsed;
      return FALLBACK.slice();
    } catch (e) {
      console.warn('Could not load data/format4.md, using fallback.', e);
      return FALLBACK.slice();
    }
  }
  async function reloadWordsFromFile() {
    try {
      const res = await fetch('data/format4.md', { cache: 'no-store' });
      if (!res.ok) return null;
      const text = await res.text();
      const parsed = parseWords(text);
      return parsed.length > 0 ? parsed : null;
    } catch (e) { return null; }
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  async function toggleFullscreen() {
    try {
      const current = getFullscreenElement();
      if (current) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        return;
      }
      const el = signalStage;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else if (el.webkitEnterFullscreen) el.webkitEnterFullscreen(); // iOS fallback (rare on div)
    } catch (e) {
      console.warn('Fullscreen failed:', e);
    }
  }

  function syncFullscreenButton() {
    const active = getFullscreenElement() === signalStage;
    btnFullscreen.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
    btnFullscreen.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  function applyGroupFromInput() {
    const name = (groupNameInput.value || '').trim();
    currentGroupName = name;
    setCurrentGroup(name);
    if (name) {
      try { const list = getSavedGroups(); if (!list.includes(name)) { list.push(name); localStorage.setItem('morse_groups', JSON.stringify(list)); } } catch(e) {}
    }
    restartGame(allWords.length ? allWords : []);
  }

  async function init() {
    btnToggleAnswer.addEventListener('click', toggleAnswer);
    btnPlay.addEventListener('click', playSignal);
    btnCorrect.addEventListener('click', markCorrect);
    btnPass.addEventListener('click', passWord);
    if (btnStageToggleAnswer) btnStageToggleAnswer.addEventListener('click', toggleStageAnswer);
    if (btnStageCorrect) btnStageCorrect.addEventListener('click', markCorrect);
    if (btnStagePass) btnStagePass.addEventListener('click', passWord);
    // Fixed shape: square (rectangle)
    signalShape.classList.remove('circle');
    signalShape.classList.add('rectangle');
    signalShape.style.borderRadius = '28px';
    btnFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreenButton);
    document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

    currentGroupName = getCurrentGroup();
    groupNameInput.value = currentGroupName;

    let sourceWords = await loadWords();
    allWords = sourceWords.slice();

    btnApplyGroup.addEventListener('click', applyGroupFromInput);
    groupNameInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); applyGroupFromInput(); } });

    btnRestart.addEventListener('click', function(){
      restartGame(sourceWords);
      reloadWordsFromFile().then(function(fresh){ if (fresh && fresh.length) { sourceWords = fresh; allWords = fresh.slice(); restartGame(sourceWords); } }).catch(function(){});
    });

    const saved = loadState();
    if (saved && (saved.groupName || '') === (currentGroupName || '') && Array.isArray(saved.items) && saved.items.length > 0) {
      items = saved.items.map(function(it){ return { word: String(it.word||'').toUpperCase(), status: (it.status==='correct'||it.status==='passed') ? it.status : 'pending' }; }).filter(function(it){ return it.word; });
      currentIndex = typeof saved.currentIndex === 'number' ? saved.currentIndex : -1;
      if (currentIndex < 0 || currentIndex >= items.length || (items[currentIndex] && items[currentIndex].status === 'correct')) {
        currentIndex = findNextNotCorrect(0, 1);
        if (currentIndex === -1 && getRemainingCount() > 0) currentIndex = 0;
      }
      hideAnswer();
      render();
      signalStatus.textContent = 'Ready to signal';
      signalSubstatus.textContent = 'Press Play Signal to start.';
      const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
      if (groupStatus) groupStatus.textContent = label + '. Progress restored (saved on this device).';
      setNote('Restored saved progress for this device.', 'success');
      return;
    }

    restartGame(sourceWords);
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Press Play Signal to flash the 2-color Morse code for the group.', '');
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

  
