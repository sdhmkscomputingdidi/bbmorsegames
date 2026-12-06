/**
 * Format 2: Encoding Challenge
 * - Loads words from data/format2.md
 * - Shows one word at a time (randomized)
 * - Camera capture + OCR (Tesseract.js) for handwritten Morse code
 * - Teacher checks answer / marks correct / passes
 * - Only decoded/correct words are revealed in the progress list
 */

(function () {
  'use strict';

  // ---------------------------
  // Morse code map
  // ---------------------------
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

  const FALLBACK_WORDS = ['SIGNAL', 'COMPASS', 'UNIFORM', 'RESCUE', 'PATROL'];

  // ---------------------------
  // State
  // ---------------------------
  /** @type {{ word: string, status: 'pending'|'passed'|'correct' }[]} */
  let items = [];
  let currentIndex = -1;
  let stream = null;
  let ocrBusy = false;

  // ---------------------------
  // DOM
  // ---------------------------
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

  // Camera / OCR
  const cameraStatus = document.getElementById('cameraStatus');
  const cameraVideo = document.getElementById('cameraVideo');
  const videoPlaceholder = document.getElementById('videoPlaceholder');
  const captureCanvas = document.getElementById('captureCanvas');
  const capturePlaceholder = document.getElementById('capturePlaceholder');
  const btnStartCamera = document.getElementById('btnStartCamera');
  const btnCapture = document.getElementById('btnCapture');
  const btnStopCamera = document.getElementById('btnStopCamera');
  const btnRunOcr = document.getElementById('btnRunOcr');
  const btnClearCapture = document.getElementById('btnClearCapture');
  const ocrText = document.getElementById('ocrText');
  const ocrStatus = document.getElementById('ocrStatus');
  const ocrConfidence = document.getElementById('ocrConfidence');
  const btnCheckAnswer = document.getElementById('btnCheckAnswer');
  const checkResult = document.getElementById('checkResult');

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
      if (line.indexOf('#') === 0) continue;
      if (line.indexOf('<!--') === 0) continue;
      line = line.replace(/^[-*]\s+/, '');
      line = line.replace(/^\d+\.\s+/, '');
      line = line.trim();
      if (!line) continue;
      if (line.indexOf('<!--') === 0) continue;
      const cleaned = normalizeWord(line);
      if (cleaned) words.push(cleaned);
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

  function expectedMorsePlain(word) {
    // Letters separated by space, words separated by /
    return word.split('').map(function (ch) {
      if (ch === ' ') return '/';
      return MORSE[ch] || '?';
    }).join(' ').replace(/\s*\/\s*/g, ' / ');
  }

  function normalizeMorseInput(text) {
    // Normalize common OCR outputs and handwriting lookalikes to dots/dashes/spaces
    let s = String(text || '')
      .replace(/\r/g, '\n')
      .replace(/[•·∙●*]/g, '.')
      .replace(/[–—−_~]/g, '-')
      .replace(/[|lI]/g, function (m, offset, str) {
        // keep as-is? better not force; but 'l' could be dash in some OCR. skip risky mapping
        return m;
      })
      .replace(/[\u2018\u2019\u201C\u201D]/g, '')
      .replace(/[^\.\-\s\/\n]/g, ' ') // drop unknown chars
      .replace(/\n+/g, ' / ')
      .replace(/\s*\/\s*/g, ' / ')
      .replace(/\s+/g, ' ')
      .trim();
    return s;
  }

  function normalizeForCompare(text) {
    // Convert to a canonical token string: ".-" tokens separated by single space, word gap as /
    const cleaned = normalizeMorseInput(text);
    if (!cleaned) return '';

    // Split by / for word gaps, then by whitespace for letters
    const words = cleaned.split('/').map(function (part) {
      return part.trim();
    }).filter(function (part) { return part.length > 0; });

    const normalizedWords = [];
    for (let i = 0; i < words.length; i++) {
      const tokens = words[i].split(/\s+/).filter(function (t) { return /[\.\-]/.test(t); });
      if (tokens.length > 0) {
        normalizedWords.push(tokens.join(' '));
      }
    }
    return normalizedWords.join(' / ');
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
    if (items.length === 0) return -1;
    const total = items.length;
    let idx = fromIndex;
    for (let step = 0; step < total; step++) {
      idx = (idx + direction + total) % total;
      if (items[idx].status !== 'correct') return idx;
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

  function setCheckResult(message, type) {
    checkResult.textContent = message || '';
    checkResult.className = 'ocr-note check-result' + (type ? ' ' + type : '');
  }

  function setCameraStatus(message, mode) {
    cameraStatus.textContent = message;
    cameraStatus.className = 'camera-status' + (mode ? ' ' + mode : '');
  }

  // ---------------------------
  // Rendering
  // ---------------------------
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
        displayWord = item.word;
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

    scoreCountEl.textContent = String(correct);
    scoreTotalEl.textContent = String(total);

    if (total === 0) {
      progressPill.textContent = 'No words loaded';
    } else if (done) {
      progressPill.textContent = 'Completed: ' + correct + ' of ' + total;
    } else {
      let position = 0;
      let remainingTotal = 0;
      for (let i = 0; i < items.length; i++) {
        if (items[i].status !== 'correct') {
          remainingTotal++;
          if (i === currentIndex) position = remainingTotal;
        }
      }
      progressPill.textContent = 'Word ' + position + ' of ' + remainingTotal + ' remaining';
    }

    if (total === 0) {
      wordDisplay.textContent = 'No words found';
      morseDisplay.innerHTML = '<span class="morse-letter">Add words to data/format2.md</span>';
      btnCorrect.disabled = true;
      btnPass.disabled = true;
      completeBanner.classList.remove('show');
    } else if (done) {
      wordDisplay.textContent = 'DONE!';
      morseDisplay.innerHTML = '<span class="morse-letter">-.. --- -. .</span>';
      btnCorrect.disabled = true;
      btnPass.disabled = true;
      completeBanner.classList.add('show');
      completeText.textContent = 'Great job, scouts! Your group encoded ' + correct + ' out of ' + total + ' words correctly. Press "Restart & Shuffle" to play again.';
    } else if (current) {
      wordDisplay.textContent = current.word;
      morseDisplay.innerHTML = renderMorseHtml(current.word);
      btnCorrect.disabled = false;
      btnPass.disabled = false;
      completeBanner.classList.remove('show');
    }

    renderList();
  }

  // ---------------------------
  // Game actions
  // ---------------------------
  function markCorrect() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;

    current.status = 'correct';
    const decodedWord = current.word;
    const remaining = getRemainingCount();

    if (remaining === 0) {
      currentIndex = -1;
      setNote('"' + decodedWord + '" marked as correct. All words are done!', 'success');
    } else {
      currentIndex = findNextNotCorrect(currentIndex, 1);
      setNote('"' + decodedWord + '" marked as correct. ' + remaining + ' word' + (remaining === 1 ? '' : 's') + ' left.', 'success');
    }
    clearCapture(true);
    ocrText.value = '';
    setCheckResult('', '');
    hideAnswer();
    render();
  }

  function passWord() {
    const current = getCurrentItem();
    if (!current || current.status === 'correct') return;

    if (current.status === 'pending') current.status = 'passed';

    const remaining = getRemainingCount();
    if (remaining <= 1) {
      setNote('Only this word is left. Encode it, then mark it Correct.', 'warn');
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
    clearCapture(true);
    ocrText.value = '';
    setCheckResult('', '');
    hideAnswer();
    render();
  }

  function restartGame(sourceWords) {
    const shuffled = shuffle(sourceWords);
    items = shuffled.map(function (w) { return { word: w, status: 'pending' }; });
    currentIndex = items.length > 0 ? 0 : -1;
    setNote('Game restarted. Words are shuffled.', '');
    clearCapture(true);
    ocrText.value = '';
    setCheckResult('', '');
    hideAnswer();
    render();
  }

  // ---------------------------
  // Answer toggle
  // ---------------------------
  function hideAnswer() {
    answerWrap.style.display = 'none';
    btnToggleAnswer.textContent = 'Show Teacher Answer';
  }

  function toggleAnswer() {
    const isHidden = answerWrap.style.display === 'none';
    answerWrap.style.display = isHidden ? 'block' : 'none';
    btnToggleAnswer.textContent = isHidden ? 'Hide Teacher Answer' : 'Show Teacher Answer';
  }

  // ---------------------------
  // Camera
  // ---------------------------
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('Camera not supported', '');
      setCheckResult('Camera is not supported in this browser. You can still type the Morse code manually.', 'info');
      return;
    }

    try {
      setCameraStatus('Starting camera...', 'is-busy');
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      cameraVideo.srcObject = stream;
      videoPlaceholder.classList.add('hidden');
      btnCapture.disabled = false;
      btnStopCamera.disabled = false;
      btnStartCamera.disabled = true;
      setCameraStatus('Camera on', 'is-on');
    } catch (err) {
      console.warn('Camera error:', err);
      setCameraStatus('Camera unavailable', '');
      setCheckResult('Could not access camera. Please allow camera permission or type the Morse code manually.', 'info');
      btnStartCamera.disabled = false;
    }
  }

  function stopCamera() {
    if (stream) {
      const tracks = stream.getTracks();
      for (let i = 0; i < tracks.length; i++) tracks[i].stop();
      stream = null;
    }
    cameraVideo.srcObject = null;
    videoPlaceholder.classList.remove('hidden');
    btnCapture.disabled = true;
    btnStopCamera.disabled = true;
    btnStartCamera.disabled = false;
    setCameraStatus('Camera off', '');
  }

  function clearCapture(keepCamera) {
    const ctx = captureCanvas.getContext('2d');
    ctx.clearRect(0, 0, captureCanvas.width, captureCanvas.height);
    capturePlaceholder.classList.remove('hidden');
    btnRunOcr.disabled = true;
    btnClearCapture.disabled = true;
    ocrConfidence.textContent = '';
    if (!keepCamera) {
      // nothing
    }
  }

  function capturePhoto() {
    if (!stream) return;
    const video = cameraVideo;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const maxW = 1280;
    const scale = w > maxW ? maxW / w : 1;
    captureCanvas.width = Math.round(w * scale);
    captureCanvas.height = Math.round(h * scale);

    const ctx = captureCanvas.getContext('2d');
    ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);

    // Simple preprocessing for better OCR contrast
    try {
      const img = ctx.getImageData(0, 0, captureCanvas.width, captureCanvas.height);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        // grayscale + contrast boost
        let v = 0.299 * r + 0.587 * g + 0.114 * b;
        v = (v - 128) * 1.35 + 128; // contrast
        v = v < 0 ? 0 : (v > 255 ? 255 : v);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {
      // ignore preprocessing errors
    }

    capturePlaceholder.classList.add('hidden');
    btnRunOcr.disabled = false;
    btnClearCapture.disabled = false;
    setCheckResult('Photo captured. Click "Run OCR" to read the handwriting, or type the Morse manually.', 'info');

    // Auto-run OCR for convenience
    runOcr();
  }

  // ---------------------------
  // OCR
  // ---------------------------
  async function runOcr() {
    if (ocrBusy) return;
    if (capturePlaceholder && !capturePlaceholder.classList.contains('hidden')) {
      setCheckResult('Capture a photo first.', 'info');
      return;
    }
    if (typeof Tesseract === 'undefined') {
      setCheckResult('OCR library (Tesseract.js) is not available. Check your internet connection or type the Morse code manually.', 'bad');
      ocrStatus.textContent = 'OCR unavailable.';
      return;
    }

    ocrBusy = true;
    btnRunOcr.disabled = true;
    btnCapture.disabled = !stream;
    ocrStatus.textContent = 'Running OCR...';
    ocrConfidence.textContent = '';
    setCameraStatus(stream ? 'Camera on (OCR running...)' : 'OCR running...', 'is-busy');
    setCheckResult('Reading handwriting... this may take a few seconds on mobile.', 'info');

    try {
      const result = await Tesseract.recognize(captureCanvas, 'eng', {
        logger: function (m) {
          if (m && m.status) {
            const pct = typeof m.progress === 'number' ? ' (' + Math.round(m.progress * 100) + '%)' : '';
            ocrStatus.textContent = 'OCR: ' + m.status + pct;
          }
        }
      });

      const text = (result && result.data && result.data.text) ? result.data.text : '';
      const confidence = (result && result.data && typeof result.data.confidence === 'number')
        ? result.data.confidence : null;

      const normalized = normalizeMorseInput(text);
      ocrText.value = normalized || text.trim();
      ocrStatus.textContent = 'OCR finished.';
      ocrConfidence.textContent = confidence !== null ? ('Confidence: ' + Math.round(confidence) + '%') : '';

      if (!ocrText.value.trim()) {
        setCheckResult('OCR did not detect clear text. Try a clearer photo (big dots/dashes) or type the Morse manually.', 'info');
      } else {
        setCheckResult('OCR result ready. Review/edit it if needed, then click "Check Answer".', 'info');
      }
    } catch (err) {
      console.error('OCR error:', err);
      ocrStatus.textContent = 'OCR failed.';
      setCheckResult('OCR failed. You can type the Morse code manually in the box and click "Check Answer".', 'bad');
    } finally {
      ocrBusy = false;
      btnRunOcr.disabled = false;
      btnCapture.disabled = !stream;
      setCameraStatus(stream ? 'Camera on' : 'Camera off', stream ? 'is-on' : '');
    }
  }

  // ---------------------------
  // Check answer
  // ---------------------------
  function checkAnswer() {
    const current = getCurrentItem();
    if (!current) {
      setCheckResult('No active word to check.', 'info');
      return;
    }

    const userRaw = ocrText.value;
    const userNorm = normalizeForCompare(userRaw);
    const expectedNorm = normalizeForCompare(expectedMorsePlain(current.word));

    if (!userNorm) {
      setCheckResult('No Morse code to check. Capture a photo, run OCR, or type dots/dashes manually.', 'info');
      return;
    }

    if (userNorm === expectedNorm) {
      setCheckResult('Match! The encoded Morse is correct for "' + current.word + '". You can click "Correct" to record it.', 'ok');
      setNote('Answer matches for "' + current.word + '". Teacher can mark Correct.', 'success');
    } else {
      setCheckResult('Not an exact match yet. Expected: ' + expectedMorsePlain(current.word) + ' | Got: ' + userNorm, 'bad');
      setNote('Answer does not match yet. Check the Morse code and try again.', 'warn');
    }
  }

  // ---------------------------
  // Load words
  // ---------------------------
  async function loadWords() {
    try {
      const response = await fetch('data/format2.md', { cache: 'no-store' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const text = await response.text();
      const parsed = parseWordsMarkdown(text);
      if (parsed.length > 0) return parsed;
      return FALLBACK_WORDS.slice();
    } catch (err) {
      console.warn('Could not load data/format2.md, using fallback words.', err);
      return FALLBACK_WORDS.slice();
    }
  }

  async function reloadWordsFromFile() {
    try {
      const response = await fetch('data/format2.md', { cache: 'no-store' });
      if (!response.ok) return null;
      const text = await response.text();
      const parsed = parseWordsMarkdown(text);
      return parsed.length > 0 ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  // ---------------------------
  // Init
  // ---------------------------
  async function init() {
    btnCorrect.addEventListener('click', markCorrect);
    btnPass.addEventListener('click', passWord);
    btnToggleAnswer.addEventListener('click', toggleAnswer);
    btnStartCamera.addEventListener('click', startCamera);
    btnStopCamera.addEventListener('click', stopCamera);
    btnCapture.addEventListener('click', capturePhoto);
    btnRunOcr.addEventListener('click', runOcr);
    btnClearCapture.addEventListener('click', function () {
      clearCapture(true);
      ocrText.value = '';
      setCheckResult('Cleared.', 'info');
      ocrStatus.textContent = 'OCR idle.';
    });
    btnCheckAnswer.addEventListener('click', checkAnswer);

    let sourceWords = await loadWords();

    btnRestart.addEventListener('click', function () {
      restartGame(sourceWords);
      reloadWordsFromFile().then(function (fresh) {
        if (fresh && fresh.length > 0) {
          sourceWords = fresh;
          restartGame(sourceWords);
        }
      }).catch(function () {});
    });

    // Cleanup camera on page hide
    window.addEventListener('beforeunload', stopCamera);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        // don't force stop; just keep state
      }
    });

    restartGame(sourceWords);
    setNote('Ready. Show the word to students and let them write the Morse code.', '');
    setCheckResult('Capture a handwritten Morse answer, then run OCR or type it manually.', 'info');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
