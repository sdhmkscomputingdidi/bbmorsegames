(function () {
  'use strict';

  const MORSE = {
    A: '.-',    B: '-...',  C: '-.-.',  D: '-..',   E: '.',
    F: '..-.',  G: '--.',   H: '....',  I: '..',    J: '.---',
    K: '-.-',   L: '.-..',  M: '--',    N: '-.',    O: '---',
    P: '.--.',  Q: '--.-',  R: '.-.',   S: '...',   T: '-',
    U: '..-',   V: '...-',  W: '.--',   X: '-..-',  Y: '-.--',
    Z: '--..',
    '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
    '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.'
  };

  const FALLBACK_WORDS = ['SIGNAL', 'SCOUT', 'RADIO', 'FLASH', 'HELLO'];

  let items = [];
  let currentIndex = -1;
  let allWords = [];
  let currentGroupName = '';

  const STORAGE_KEY = 'morse_format2_state_v1';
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
  const groupNameInput = document.getElementById('groupNameInput');
  const btnApplyGroup = document.getElementById('btnApplyGroup');
  const groupStatus = document.getElementById('groupStatus');
  const btnFullscreen = document.getElementById('btnFullscreen');
  const gameStage = document.getElementById('gameStage');

  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
    return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function parseWordsFromMarkdown(text) {
    const words = [];
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line) continue;
      if (line.indexOf('#') === 0) continue;
      if (line.indexOf('<!--') === 0) continue;
      line = line.replace(/^[-*]\s+/, '');
      line = line.replace(/^\d+\.\s+/, '');
      line = line.trim();
      const word = normalizeWord(line);
      if (word) words.push(word);
    }
    return words;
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

  function getCurrentItem() {
    if (currentIndex < 0 || currentIndex >= items.length) return null;
    return items[currentIndex];
  }

  function getCorrectCount() { return items.filter(function(it){ return it.status === 'correct'; }).length; }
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

  function setNote(message, type) {
    actionNote.textContent = message || '';
    actionNote.className = 'action-note' + (type ? ' ' + type : '');
  }

  function hideAnswer() {
    answerWrap.classList.remove('show');
    btnToggleAnswer.textContent = 'Show/Hide Expected Morse Answer';
  }

  function toggleAnswer() {
    const isShown = answerWrap.classList.contains('show');
    if (isShown) hideAnswer();
    else { answerWrap.classList.add('show'); btnToggleAnswer.textContent = 'Hide Expected Morse Answer'; }
  }

  function getFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  async function toggleFullscreen() {
    try {
      const el = gameStage;
      if (!el) return;
      const current = getFullscreenElement();
      if (current) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        return;
      }
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { console.warn('Fullscreen failed:', e); }
  }
  function syncFullscreenButton() {
    if (!gameStage || !btnFullscreen) return;
    const active = getFullscreenElement() === gameStage;
    btnFullscreen.textContent = active ? 'Exit Fullscreen' : 'Fullscreen';
    btnFullscreen.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  function renderList() {
    let html = '';
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const isCurrent = (i === currentIndex && item.status !== 'correct');
      let statusText = 'Pending';
      let statusClass = '';
      let displayWord = 'Hidden word';
      if (item.status === 'correct') { statusText = 'Correct'; statusClass = 'is-correct'; displayWord = item.word; }
      else if (isCurrent) { statusText = 'Current'; statusClass = 'is-current is-hidden-word'; displayWord = 'Hidden (current word)'; }
      else if (item.status === 'passed') { statusText = 'Passed'; statusClass = 'is-passed is-hidden-word'; displayWord = 'Hidden (passed)'; }
      else { statusClass = 'is-hidden-word'; displayWord = 'Hidden word'; }

      const icon = item.status === 'correct' ? '<span aria-hidden="true">&#10003;</span>' : (i + 1);
      html += '<li class="' + statusClass + '">';
      html += '  <span class="word-index">' + icon + '</span>';
      html += '  <span class="word-text">' + escapeHtml(displayWord) + '</span>';
      html += '  <span class="word-status">' + statusText + '</span>';
      html += '</li>';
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
      let pos = 0;
      let remainingTotal = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].status !== 'correct') {
          remainingTotal++;
          if (i === currentIndex) pos = remainingTotal;
        }
      }
      progressPill.textContent = 'Word ' + pos + ' of ' + remainingTotal + ' remaining';
    }

    if (total === 0) {
      wordDisplay.textContent = 'No words found';
      morseDisplay.innerHTML = '<span class="morse-letter">Add words to data/format2.md</span>';
      btnCorrect.disabled = true; btnPass.disabled = true;
      completeBanner.classList.remove('show');
    } else if (done) {
      wordDisplay.textContent = 'DONE!';
      morseDisplay.innerHTML = '<span class="morse-letter">-.. --- -. .</span>';
      btnCorrect.disabled = true; btnPass.disabled = true;
      completeBanner.classList.add('show');
      completeText.textContent = 'Great job, scouts! Your group encoded ' + correct + ' out of ' + total + ' words correctly. Press "Restart & Shuffle" to play again.';
    } else if (current) {
      wordDisplay.textContent = current.word;
      morseDisplay.innerHTML = wordToMorseHtml(current.word);
      btnCorrect.disabled = false; btnPass.disabled = false;
      completeBanner.classList.remove('show');
    }

    renderList();
    saveState();
  }

  function markCorrect() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;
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
  }

  function passWord() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;
    if (current.status === 'pending') current.status = 'passed';
    const remaining = getRemainingCount();
    if (remaining <= 1) {
      setNote('Only this word is left. Check it, then mark it Correct.', 'warn');
      render();
      return;
    }
    const next = findNextNotCorrect(currentIndex, 1);
    if (next === -1 || next === currentIndex) { setNote('No other words to skip to.', 'warn'); render(); return; }
    currentIndex = next;
    setNote('Passed. Showing the next hidden word.', 'warn');
    hideAnswer();
    render();
  }

  function restartGame(sourceWords) {
    allWords = sourceWords.slice();
    const selected = getWordsForGroup(allWords, currentGroupName);
    items = selected.map(function (w) { return { word: w, status: 'pending' }; });
    currentIndex = items.length > 0 ? 0 : -1;
    const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
    if (groupStatus) groupStatus.textContent = label + '. ' + (currentGroupName ? 'This group gets its own word list.' : 'Select a group to assign a different word list.');
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Words are set for this group.', '');
    hideAnswer();
    render();
  }

  async function loadWords() {
    try {
      const res = await fetch('data/format2.md', { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      const parsed = parseWordsFromMarkdown(text);
      if (parsed.length > 0) return parsed;
      return FALLBACK_WORDS.slice();
    } catch (e) {
      console.warn('Could not load data/format2.md, using fallback words.', e);
      return FALLBACK_WORDS.slice();
    }
  }

  async function reloadWordsFromFile() {
    try {
      const res = await fetch('data/format2.md', { cache: 'no-store' });
      if (!res.ok) return null;
      const text = await res.text();
      const parsed = parseWordsFromMarkdown(text);
      return parsed.length > 0 ? parsed : null;
    } catch (e) { return null; }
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
    btnCorrect.addEventListener('click', markCorrect);
    btnPass.addEventListener('click', passWord);
    if (btnFullscreen) btnFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', syncFullscreenButton);
    document.addEventListener('webkitfullscreenchange', syncFullscreenButton);

    currentGroupName = getCurrentGroup();
    groupNameInput.value = currentGroupName;

    let sourceWords = await loadWords();
    allWords = sourceWords.slice();

    btnApplyGroup.addEventListener('click', applyGroupFromInput);
    groupNameInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); applyGroupFromInput(); } });

    btnRestart.addEventListener('click', function () {
      restartGame(sourceWords);
      reloadWordsFromFile().then(function (fresh) {
        if (fresh && fresh.length > 0) { sourceWords = fresh; allWords = fresh.slice(); restartGame(sourceWords); }
      }).catch(function(){});
    });

    const saved = loadState();
    if (saved && (saved.groupName || '') === (currentGroupName || '') && Array.isArray(saved.items) && saved.items.length > 0) {
      items = saved.items.map(function(it){ return { word: String(it.word||'').toUpperCase(), status: (it.status==='correct'||it.status==='passed') ? it.status : 'pending' }; }).filter(function(it){ return it.word; });
      currentIndex = typeof saved.currentIndex === 'number' ? saved.currentIndex : -1;
      if (currentIndex < 0 || currentIndex >= items.length || (items[currentIndex] && items[currentIndex].status === 'correct')) {
        currentIndex = findNextNotCorrect(0, 1);
        if (currentIndex === -1 && getRemainingCount() > 0) currentIndex = 0;
      }
      const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
      if (groupStatus) groupStatus.textContent = label + '. Progress restored (saved on this device).';
      setNote('Restored saved progress for this device.', 'success');
      render();
      return;
    }

    restartGame(sourceWords);
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Show the word to students and let them write the Morse code.', '');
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

  
