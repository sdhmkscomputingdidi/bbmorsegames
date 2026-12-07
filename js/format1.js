/**
 * Format 1: Decoding Words
 * - Loads words from data/words.md (one word per line, supports "- WORD" list format)
 * - Shows words one by one in randomized order
 * - Teacher marks Correct or Pass
 * - Correct words are recorded in the progress list
 * - Correct/Pass only advance to words that are not yet decoded
 */

(function () {
  'use strict';

  // ---------------------------
  // Morse code map
  // ---------------------------
  const MORSE = {
    A: '.-',
    B: '-...',
    C: '-.-.',
    D: '-..',
    E: '.',
    F: '..-.',
    G: '--.',
    H: '....',
    I: '..',
    J: '.---',
    K: '-.-',
    L: '.-..',
    M: '--',
    N: '-.',
    O: '---',
    P: '.--.',
    Q: '--.-',
    R: '.-.',
    S: '...',
    T: '-',
    U: '..-',
    V: '...-',
    W: '.--',
    X: '-..-',
    Y: '-.--',
    Z: '--..',
    0: '-----',
    1: '.----',
    2: '..---',
    3: '...--',
    4: '....-',
    5: '.....',
    6: '-....',
    7: '--...',
    8: '---..',
    9: '----.'
  };

  // Fallback words (used if words.md cannot be fetched, e.g. file:// mode)
  const FALLBACK_WORDS = ['SCOUT', 'CAMPING', 'SIGNAL', 'ROPE', 'WHISTLE'];

  // ---------------------------
  // State
  // ---------------------------
  /** @type {{ word: string, status: 'pending'|'passed'|'correct' }[]} */
  let items = [];
  let currentIndex = -1; // index in items
  let allWords = [];
  let currentGroupName = '';

  const STORAGE_KEY = 'morse_format1_state_v1';

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        groupName: currentGroupName || '',
        items: items,
        currentIndex: currentIndex
      }));
    } catch (e) {}
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.items)) return null;
      return data;
    } catch (e) { return null; }
  }

  function clearState() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  // ---------------------------
  // DOM
  // ---------------------------
  const wordDisplay = document.getElementById('wordDisplay');
  const morseDisplay = document.getElementById('morseDisplay');
  const morseHint = document.getElementById('morseHint');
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
  const morseReference = document.getElementById('morseReference');
  const groupNameInput = document.getElementById('groupNameInput');
  const btnApplyGroup = document.getElementById('btnApplyGroup');
  const groupStatus = document.getElementById('groupStatus');

  // ---------------------------
  // Utilities
  // ---------------------------
  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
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
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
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

  function getSavedGroups() {
    try { return JSON.parse(localStorage.getItem('morse_groups') || '[]'); } catch (e) { return []; }
  }
  function getCurrentGroup() {
    return (localStorage.getItem('morse_current_group') || '').trim();
  }
  function setCurrentGroup(name) {
    localStorage.setItem('morse_current_group', name || '');
  }

  function getWordsForGroup(pool, groupName) {
    const words = pool.slice();
    if (words.length === 0) return [];
    const count = Math.min(5, words.length);
    const cleanName = (groupName || '').trim();
    if (!cleanName) {
      // no group: just random 5
      return shuffle(words).slice(0, count);
    }

    const groups = getSavedGroups();
    let idx = groups.indexOf(cleanName);
    if (idx === -1) {
      // not in saved list: derive from hash
      idx = hashString(cleanName) % Math.max(1, Math.ceil(words.length / count));
    }

    // Deterministic per group: offset by group index * count, then seeded shuffle for tie-breaking/variety
    const offset = (idx * count) % words.length;
    const rotated = words.slice(offset).concat(words.slice(0, offset));
    // take a unique window of 5; if pool is large enough this gives different sets per group
    const picked = [];
    for (let i = 0; i < rotated.length && picked.length < count; i++) {
      if (picked.indexOf(rotated[i]) === -1) picked.push(rotated[i]);
    }
    // small deterministic shuffle within picked so order differs but set is stable
    return seededShuffle(picked, hashString(cleanName + '|order'));
  }

  function normalizeWord(raw) {
    return raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9\s-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function parseWordsMarkdown(text) {
    const lines = text.split(/\r?\n/);
    const words = [];

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].trim();
      if (!line) continue;
      // Skip markdown headings and HTML comments
      if (line.indexOf('#') === 0) continue;
      if (line.indexOf('<!--') === 0) continue;

      // Support list formats: "- WORD", "* WORD", "1. WORD"
      line = line.replace(/^[-*]\s+/, '');
      line = line.replace(/^\d+\.\s+/, '');
      line = line.trim();
      if (!line) continue;
      // Skip comment-only lines
      if (line.indexOf('<!--') === 0) continue;

      const cleaned = normalizeWord(line);
      if (cleaned) {
        words.push(cleaned);
      }
    }

    return words;
  }

  function wordToMorse(word) {
    const letters = word.split('');
    const parts = [];

    for (let i = 0; i < letters.length; i++) {
      const ch = letters[i];
      if (ch === ' ') {
        parts.push({ type: 'gap' });
      } else if (MORSE[ch]) {
        parts.push({ type: 'letter', char: ch, code: MORSE[ch] });
      } else {
        // Unknown char: show as ?
        parts.push({ type: 'letter', char: ch, code: '?' });
      }
    }

    return parts;
  }

  function renderMorseHtml(word) {
    const parts = wordToMorse(word);
    let html = '';

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === 'gap') {
        html += '<span class="morse-sep" aria-hidden="true">&nbsp;/&nbsp;</span>';
      } else {
        if (html && parts[i - 1] && parts[i - 1].type !== 'gap') {
          html += '<span class="morse-sep" aria-hidden="true"> </span>';
        }
        html += '<span class="morse-letter" title="' + escapeHtml(p.char) + '">' + escapeHtml(p.code) + '</span>';
      }
    }

    return html;
  }

  function getCorrectCount() {
    let count = 0;
    for (let i = 0; i < items.length; i++) {
      if (items[i].status === 'correct') count++;
    }
    return count;
  }

  function getRemainingCount() {
    return items.length - getCorrectCount();
  }

  function findNextNotCorrect(fromIndex, direction) {
    // direction: 1 for forward, -1 for backward
    if (items.length === 0) return -1;
    const total = items.length;
    let idx = fromIndex;

    for (let step = 0; step < total; step++) {
      idx = (idx + direction + total) % total;
      if (items[idx].status !== 'correct') {
        return idx;
      }
    }
    return -1;
  }

  function getCurrentItem() {
    if (currentIndex < 0 || currentIndex >= items.length) return null;
    return items[currentIndex];
  }

  function setNote(message, type) {
    actionNote.textContent = message || '';
    actionNote.className = 'action-note' + (type ? ' ' + type : '');
  }

  // ---------------------------
  // Rendering
  // ---------------------------
  function renderReference() {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    let html = '';
    for (let i = 0; i < letters.length; i++) {
      const ch = letters[i];
      html += '<div class="ref-item">' +
        '<span class="ref-letter">' + ch + '</span>' +
        '<span class="ref-code">' + escapeHtml(MORSE[ch]) + '</span>' +
      '</div>';
    }
    morseReference.innerHTML = html;
  }

  function renderList() {
    let html = '';
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const isCurrent = (i === currentIndex && item.status !== 'correct');
      let statusText = 'Pending';
      let statusClass = '';
      let displayWord = 'Hidden word';

      if (item.status === 'correct') {
        statusText = 'Decoded';
        statusClass = 'is-correct';
        displayWord = item.word; // Only decoded words are revealed
      } else if (isCurrent) {
        statusText = 'Current';
        statusClass = 'is-current is-hidden-word';
        displayWord = 'Hidden (current)';
      } else if (item.status === 'passed') {
        statusText = 'Passed';
        statusClass = 'is-passed is-hidden-word';
        displayWord = 'Hidden (passed)';
      } else {
        statusClass = 'is-hidden-word';
        displayWord = 'Hidden word';
      }

      const icon = item.status === 'correct'
        ? '<span aria-hidden="true">&#10003;</span>'
        : (i + 1);

      html += '<li class="' + statusClass + '">' +
        '<span class="word-index">' + icon + '</span>' +
        '<span class="word-text">' + escapeHtml(displayWord) + '</span>' +
        '<span class="word-status">' + statusText + '</span>' +
      '</li>';
    }
    wordListEl.innerHTML = html;
  }

  function render() {
    const total = items.length;
    const correct = getCorrectCount();
    const remaining = getRemainingCount();
    const current = getCurrentItem();
    const done = remaining === 0 && total > 0;

    // Score
    scoreCountEl.textContent = String(correct);
    scoreTotalEl.textContent = String(total);

    // Progress pill
    if (total === 0) {
      progressPill.textContent = 'No words loaded';
    } else if (done) {
      progressPill.textContent = 'Completed: ' + correct + ' of ' + total;
    } else {
      // Show position among remaining by counting non-correct up to current
      let position = 0;
      let remainingTotal = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].status !== 'correct') {
          remainingTotal++;
          if (i === currentIndex) {
            position = remainingTotal;
          }
        }
      }
      progressPill.textContent = 'Word ' + position + ' of ' + remainingTotal + ' remaining';
    }

    // Main display
    if (total === 0) {
      wordDisplay.textContent = 'No words found';
      morseDisplay.innerHTML = '<span class="morse-letter">Add words to data/words.md</span>';
      morseHint.textContent = 'The word list is empty. Add one word per line in data/words.md.';
      btnCorrect.disabled = true;
      btnPass.disabled = true;
      completeBanner.classList.remove('show');
    } else if (done) {
      wordDisplay.textContent = 'DONE!';
      morseDisplay.innerHTML = '<span class="morse-letter">-.. --- -. .</span>';
      morseHint.textContent = 'All words have been decoded correctly.';
      btnCorrect.disabled = true;
      btnPass.disabled = true;
      completeBanner.classList.add('show');
      completeText.textContent = 'Great job, scouts! Your group decoded ' + correct + ' out of ' + total + ' words. Press "Restart & Shuffle" to play again.';
    } else if (current) {
      wordDisplay.textContent = current.word;
      morseDisplay.innerHTML = renderMorseHtml(current.word);
      morseHint.textContent = 'Signal this Morse code to your group. Each letter is separated by a space.';
      btnCorrect.disabled = false;
      btnPass.disabled = false;
      completeBanner.classList.remove('show');
    }

    renderList();
    saveState();
  }

  // ---------------------------
  // Actions
  // ---------------------------
  function markCorrect() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;

    current.status = 'correct';
    const decodedWord = current.word;
    const correctCount = getCorrectCount();
    const remaining = getRemainingCount();

    if (remaining === 0) {
      currentIndex = -1; // no more
      setNote('"' + decodedWord + '" marked as correct. All words are done!', 'success');
    } else {
      // Move to next not-correct word
      const next = findNextNotCorrect(currentIndex, 1);
      currentIndex = next;
      setNote('"' + decodedWord + '" marked as correct. ' + remaining + ' word' + (remaining === 1 ? '' : 's') + ' left.', 'success');
    }

    render();
  }

  function passWord() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;

    // Mark as passed (keeps it in the "not yet decoded" pool)
    if (current.status === 'pending') {
      current.status = 'passed';
    }

    const remaining = getRemainingCount();
    if (remaining <= 1) {
      // Only this word remains (not correct). Can't move to another.
      setNote('Only this word is left. Decode it, then mark it Correct.', 'warn');
      render();
      return;
    }

    const next = findNextNotCorrect(currentIndex, 1);
    if (next === -1 || next === currentIndex) {
      setNote('No other words to skip to.', 'warn');
      render();
      return;
    }

    currentIndex = next;
    setNote('Passed. Showing the next hidden word.', 'warn');
    render();
  }

  function restartGame(sourceWords) {
    allWords = sourceWords.slice();
    const selected = getWordsForGroup(allWords, currentGroupName);
    items = selected.map(function (w) {
      return { word: w, status: 'pending' };
    });
    currentIndex = items.length > 0 ? 0 : -1;
    const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
    groupStatus.textContent = label + '. ' + (currentGroupName ? 'This group gets its own word list.' : 'Select a group to assign a different word list.');
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Words are set for this group.', '');
    render();
  }

  // ---------------------------
  // Load words
  // ---------------------------
  async function loadWords() {
    // Try to fetch words.md from the data folder
    try {
      const response = await fetch('data/words.md', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('HTTP ' + response.status);
      }
      const text = await response.text();
      const parsed = parseWordsMarkdown(text);
      if (parsed.length > 0) {
        return parsed;
      }
      console.warn('words.md was loaded but no words were found. Using fallback list.');
      return FALLBACK_WORDS.slice();
    } catch (err) {
      console.warn('Could not load data/words.md, using fallback words.', err);
      return FALLBACK_WORDS.slice();
    }
  }

  // ---------------------------
  // Init
  // ---------------------------
  function applyGroupFromInput() {
    const name = (groupNameInput.value || '').trim();
    currentGroupName = name;
    setCurrentGroup(name);
    // also add to saved groups list if not present
    if (name) {
      try {
        const list = getSavedGroups();
        if (!list.includes(name)) { list.push(name); localStorage.setItem('morse_groups', JSON.stringify(list)); }
      } catch (e) {}
    }
    restartGame(allWords.length ? allWords : []);
  }

  async function init() {
    renderReference();

    // Wire up buttons
    btnCorrect.addEventListener('click', markCorrect);
    btnPass.addEventListener('click', passWord);

    currentGroupName = getCurrentGroup();
    groupNameInput.value = currentGroupName;

    let sourceWords = await loadWords();
    allWords = sourceWords.slice();

    btnApplyGroup.addEventListener('click', applyGroupFromInput);
    groupNameInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); applyGroupFromInput(); }
    });

    btnRestart.addEventListener('click', function () {
      restartGame(sourceWords);
      // Also try to reload words in case the teacher edited the file (works when served over http)
      reloadWordsFromFile().then(function (fresh) {
        if (fresh && fresh.length > 0) {
          sourceWords = fresh;
          allWords = fresh.slice();
          restartGame(sourceWords);
        }
      }).catch(function () {
        // ignore, we already restarted with existing words
      });
    });

    // Restore saved progress if it matches current group
    const saved = loadState();
    if (saved && (saved.groupName || '') === (currentGroupName || '') && Array.isArray(saved.items) && saved.items.length > 0) {
      items = saved.items;
      // ensure valid statuses
      items = items.map(function(it){ return { word: String(it.word||'').toUpperCase(), status: (it.status==='correct'||it.status==='passed') ? it.status : 'pending' }; }).filter(function(it){ return it.word; });
      currentIndex = typeof saved.currentIndex === 'number' ? saved.currentIndex : -1;
      if (currentIndex < 0 || currentIndex >= items.length || (items[currentIndex] && items[currentIndex].status === 'correct')) {
        currentIndex = findNextNotCorrect(0, 1);
        if (currentIndex === -1 && getRemainingCount() > 0) currentIndex = 0;
      }
      const label = currentGroupName ? ('Group: ' + currentGroupName) : 'No group selected';
      groupStatus.textContent = label + '. Progress restored (saved on this device).';
      setNote('Restored saved progress for this device.', 'success');
      render();
      return;
    }

    // Initial start
    restartGame(sourceWords);
    setNote((currentGroupName ? ('Ready for ' + currentGroupName + '. ') : 'Ready. ') + 'Show the Morse code to the 2 signalers and start the game.', '');
  }

  async function reloadWordsFromFile() {
    try {
      const response = await fetch('data/words.md', { cache: 'no-store' });
      if (!response.ok) return null;
      const text = await response.text();
      const parsed = parseWordsMarkdown(text);
      return parsed.length > 0 ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

  
