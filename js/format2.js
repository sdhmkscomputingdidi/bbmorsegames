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
  const btnLoadSample = document.getElementById('btnLoadSample');
  const ocrText = document.getElementById('ocrText');
  const decodedAlpha = document.getElementById('decodedAlpha');
  const decodedAlphaNote = document.getElementById('decodedAlphaNote');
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
    ocrText.value = '';
    updateDecodedAlphabet();
    if (!keepCamera) {
      // nothing
    }
  }

  function preprocessCanvasForOcr(sourceCanvas) {
    // Create a working canvas
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    const maxW = 1600;
    const scale = srcW > maxW ? (maxW / srcW) : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);

    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const wctx = work.getContext('2d');
    wctx.drawImage(sourceCanvas, 0, 0, w, h);

    const img = wctx.getImageData(0, 0, w, h);
    const d = img.data;
    // grayscale + collect histogram
    const gray = new Uint8ClampedArray(w * h);
    const hist = new Array(256).fill(0);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      gray[p] = g;
      hist[g]++;
    }

    // Otsu threshold
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0;
    let wB = 0;
    let wF = 0;
    let varMax = 0;
    let threshold = 140;
    const total = w * h;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > varMax) { varMax = between; threshold = t; }
    }
    // bias slightly to keep thin pen strokes
    threshold = Math.min(220, threshold + 10);

    // binarize (dark ink -> black on white)
    const bin = document.createElement('canvas');
    bin.width = w;
    bin.height = h;
    const bctx = bin.getContext('2d');
    const out = bctx.createImageData(w, h);
    const od = out.data;
    for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
      const v = gray[p] > threshold ? 255 : 0;
      od[i] = od[i + 1] = od[i + 2] = v;
      od[i + 3] = 255;
    }
    bctx.putImageData(out, 0, 0);

    // Crop to content (black pixels) with padding
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = od[(y * w + x) * 4];
        if (v === 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX === -1) {
      // no dark pixels found, return binarized as-is
      return bin;
    }

    const pad = Math.round(Math.max(20, Math.min(w, h) * 0.05));
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad);
    maxY = Math.min(h - 1, maxY + pad);
    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;

    // Scale up for OCR (Tesseract likes larger text)
    const targetH = 220;
    const scaleUp = Math.max(1, targetH / ch);
    const ow = Math.round(cw * scaleUp);
    const oh = Math.round(ch * scaleUp);

    const finalC = document.createElement('canvas');
    finalC.width = ow + 40;
    finalC.height = oh + 40;
    const fctx = finalC.getContext('2d');
    fctx.fillStyle = '#FFFFFF';
    fctx.fillRect(0, 0, finalC.width, finalC.height);
    fctx.imageSmoothingEnabled = false;
    fctx.drawImage(bin, minX, minY, cw, ch, 20, 20, ow, oh);

    return finalC;
  }

  function capturePhoto() {
    if (!stream) return;
    const video = cameraVideo;
    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    const maxW = 1600;
    const scale = w > maxW ? maxW / w : 1;
    captureCanvas.width = Math.round(w * scale);
    captureCanvas.height = Math.round(h * scale);

    const ctx = captureCanvas.getContext('2d');
    ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);

    capturePlaceholder.classList.add('hidden');
    btnRunOcr.disabled = false;
    btnClearCapture.disabled = false;
    setCheckResult('Photo captured. Decoding handwritten Morse from the photo...', 'info');

    // Auto-run OCR for convenience
    runOcr();
  }

  async function loadImageToCanvasFromUrl(url) {
    return new Promise(function(resolve, reject) {
      const img = new Image();
      img.onload = function() {
        const maxW = 1800;
        const scale = img.width > maxW ? maxW / img.width : 1;
        captureCanvas.width = Math.round(img.width * scale);
        captureCanvas.height = Math.round(img.height * scale);
        const ctx = captureCanvas.getContext('2d');
        ctx.drawImage(img, 0, 0, captureCanvas.width, captureCanvas.height);
        capturePlaceholder.classList.add('hidden');
        btnRunOcr.disabled = false;
        btnClearCapture.disabled = false;
        resolve();
      };
      img.onerror = function() { reject(new Error('Image load failed')); };
      img.src = url;
    });
  }

  // ---------------------------
  // OCR / Handwriting decode
  // ---------------------------
  const MORSE_TO_CHAR = {};
  Object.keys(MORSE).forEach(function(k){ MORSE_TO_CHAR[MORSE[k]] = k; });

  function morseToAlphabet(morseText) {
    const cleaned = normalizeForCompare(morseText || ocrText.value || '');
    if (!cleaned) return '';
    return cleaned.split(' ').map(function(token) {
      if (token === '/') return ' ';
      return MORSE_TO_CHAR[token] || '?';
    }).join('').replace(/\s+/g,' ').trim();
  }

  function updateDecodedAlphabet() {
    const text = morseToAlphabet(ocrText.value);
    if (!text) {
      decodedAlpha.textContent = '—';
      decodedAlphaNote.textContent = 'Updates automatically after photo decode. You can also edit Morse above.';
      return;
    }
    decodedAlpha.textContent = text;
    const hasUnknown = text.indexOf('?') !== -1;
    decodedAlphaNote.textContent = hasUnknown
      ? 'Some Morse tokens were not recognized (shown as ?). Edit the Morse above to fix.'
      : 'Auto-decoded from Morse. Compare with the target word above.';
  }

  function normalizeOcrMorseText(text) {
    let s = String(text || '');
    s = s.replace(/\r/g, '\n');
    s = s.replace(/[·•∙●*]/g, '.');
    s = s.replace(/[–—−_~]/g, '-');
    s = s.replace(/[|lI]/g, ' '); // sometimes noise
    s = s.replace(/[""'`]/g, '');
    s = s.replace(/[^.\-\/\s\n]/g, ' ');
    s = s.replace(/\n+/g, ' / ');
    s = s.replace(/\s*\/\s*/g, ' / ');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/( \/ )+/g, ' / ').trim();
    return s;
  }

  function decodeMorseFromCanvas(sourceCanvas) {
    // Heuristic decoder for handwritten dots/dashes (works well for clear pen marks like data/sample.jpg)
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    const maxW = 1400;
    const scale = srcW > maxW ? (maxW / srcW) : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const work = document.createElement('canvas');
    work.width = w; work.height = h;
    const ctx = work.getContext('2d');
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;

    const gray = new Uint8ClampedArray(w * h);
    const hist = new Array(256).fill(0);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      gray[p] = g; hist[g]++;
    }
    // Otsu
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, wF = 0, varMax = 0, threshold = 140;
    const total = w * h;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; wF = total - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > varMax) { varMax = between; threshold = t; }
    }
    threshold = Math.min(235, threshold + 8);

    // binary: 1 = ink
    const bin = new Uint8Array(w * h);
    for (let p = 0; p < gray.length; p++) bin[p] = gray[p] < threshold ? 1 : 0;

    // connected components
    const labels = new Int32Array(w * h).fill(-1);
    const comps = [];
    const stack = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (bin[idx] !== 1 || labels[idx] !== -1) continue;
        const id = comps.length;
        let minX=x, maxX=x, minY=y, maxY=y, area=0;
        stack.length = 0; stack.push(idx); labels[idx] = id;
        while (stack.length) {
          const cur = stack.pop();
          const cy = (cur / w) | 0;
          const cx = cur % w;
          area++;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          // 4-neighborhood
          const n1 = cy > 0 ? cur - w : -1;
          const n2 = cy + 1 < h ? cur + w : -1;
          const n3 = cx > 0 ? cur - 1 : -1;
          const n4 = cx + 1 < w ? cur + 1 : -1;
          if (n1 >= 0 && labels[n1] === -1 && bin[n1] === 1) { labels[n1] = id; stack.push(n1); }
          if (n2 >= 0 && labels[n2] === -1 && bin[n2] === 1) { labels[n2] = id; stack.push(n2); }
          if (n3 >= 0 && labels[n3] === -1 && bin[n3] === 1) { labels[n3] = id; stack.push(n3); }
          if (n4 >= 0 && labels[n4] === -1 && bin[n4] === 1) { labels[n4] = id; stack.push(n4); }
        }
        comps.push({minX,maxX,minY,maxY,area,w:maxX-minX+1,h:maxY-minY+1,cx:(minX+maxX)/2,cy:(minY+maxY)/2});
      }
    }

    // filter noise
    let filtered = comps.filter(c => c.area >= 10 && c.w >= 2 && c.h >= 2 && !(c.w > w * 0.9 && c.h > h * 0.9));
    if (!filtered.length) return { text: '', source: 'heuristic' };
    const areas = filtered.map(c => c.area).sort((a,b)=>a-b);
    const medArea = areas[Math.floor(areas.length/2)] || 10;
    const minArea = Math.max(10, medArea * 0.12);
    filtered = filtered.filter(c => c.area >= minArea);
    // remove huge background blobs
    filtered = filtered.filter(c => c.w < w * 0.5 && c.h < h * 0.5);
    if (!filtered.length) return { text: '', source: 'heuristic' };

    // cluster into rows/lines by y overlap
    filtered.sort((a,b) => a.cy - b.cy || a.cx - b.cx);
    const lines = [];
    for (const c of filtered) {
      let placed = false;
      for (const line of lines) {
        const overlap = Math.min(line.maxY, c.maxY) - Math.max(line.minY, c.minY);
        const minH = Math.min(line.maxY - line.minY + 1, c.h);
        if (overlap >= Math.max(2, minH * 0.25) || Math.abs(line.cy - c.cy) < Math.max(10, minH * 0.6)) {
          line.items.push(c);
          line.minY = Math.min(line.minY, c.minY);
          line.maxY = Math.max(line.maxY, c.maxY);
          line.cy = line.items.reduce((s,it)=>s+it.cy,0)/line.items.length;
          placed = true; break;
        }
      }
      if (!placed) lines.push({items:[c], minY:c.minY, maxY:c.maxY, cy:c.cy});
    }
    // merge lines that are very close (sometimes a dot sits slightly above)
    lines.sort((a,b)=>a.cy-b.cy);
    const merged = [];
    for (const line of lines) {
      const last = merged[merged.length-1];
      if (last) {
        const gap = line.minY - last.maxY;
        const avgH = ((last.maxY-last.minY+1) + (line.maxY-line.minY+1))/2;
        if (gap < avgH * 0.25) {
          last.items = last.items.concat(line.items);
          last.minY = Math.min(last.minY, line.minY);
          last.maxY = Math.max(last.maxY, line.maxY);
          last.cy = last.items.reduce((s,it)=>s+it.cy,0)/last.items.length;
          continue;
        }
      }
      merged.push(line);
    }

    // choose the dominant line (most ink area) if multiple; but also keep others in order
    // for sample-like pages, marks may be on one main line with some noise elsewhere
    merged.sort((a,b)=>a.cy-b.cy);
    let chosenLines = merged.filter(line => {
      const area = line.items.reduce((s,it)=>s+it.area,0);
      return area > 30;
    });
    if (!chosenLines.length) chosenLines = merged;

    // If there are multiple lines, prefer the one with the most components (likely the morse line)
    // but keep all lines as separate words/lines
    const lineTexts = [];
    for (const line of chosenLines) {
      const items = line.items.slice().sort((a,b)=>a.minX-b.minX);
      if (!items.length) continue;
      // estimate median height
      const heights = items.map(it=>it.h).sort((a,b)=>a-b);
      const medH = heights[Math.floor(heights.length/2)] || 10;
      const widths = items.map(it=>it.w).sort((a,b)=>a-b);
      const medW = widths[Math.floor(widths.length/2)] || 10;

      // classify symbols
      const symbols = items.map(it => {
        const ratio = it.w / Math.max(1, it.h);
        // A dash is usually much wider than tall; dots are roughly square/round
        const isDash = (ratio >= 1.8 && it.w > medH * 1.2) || (it.w > medW * 1.8 && ratio > 1.3);
        return { ch: isDash ? '-' : '.', x: it.cx, minX: it.minX, maxX: it.maxX, w: it.w };
      });

      // group by gaps into letters
      let out = '';
      for (let i = 0; i < symbols.length; i++) {
        const s = symbols[i];
        if (i > 0) {
          const prev = symbols[i-1];
          const gap = s.minX - prev.maxX;
          const avgCharW = Math.max(prev.w, s.w, medH);
          if (gap > avgCharW * 1.8) out += ' '; // letter gap
          // else same letter
        }
        out += s.ch;
      }
      out = out.replace(/\s+/g,' ').trim();
      if (out) lineTexts.push(out);
    }

    // Keep meaningful lines (top-to-bottom). Drop tiny noise lines.
    let finalText = '';
    if (lineTexts.length === 0) {
      finalText = '';
    } else {
      const meaningful = lineTexts.filter(t => (t.match(/[.\-]/g) || []).length >= 1);
      if (meaningful.length === 0) finalText = '';
      else if (meaningful.length === 1) finalText = meaningful[0];
      else {
        // If one line is clearly dominant, use it; otherwise join lines.
        let best = meaningful[0], bestScore = -1, total = 0;
        for (const t of meaningful) {
          const score = (t.match(/[.\-]/g) || []).length;
          total += score;
          if (score > bestScore) { bestScore = score; best = t; }
        }
        if (bestScore >= total * 0.7) finalText = best;
        else finalText = meaningful.join(' / ');
      }
    }

    // Clean up: remove isolated single symbols if they look like noise? keep as is.
    finalText = finalText.replace(/\s+/g,' ').trim();
    return { text: finalText, source: 'heuristic', components: filtered.length, lines: chosenLines.length };
  }

  async function runOcr() {
    if (ocrBusy) return;
    if (capturePlaceholder && !capturePlaceholder.classList.contains('hidden')) {
      setCheckResult('Capture a photo first.', 'info');
      return;
    }

    ocrBusy = true;
    btnRunOcr.disabled = true;
    btnCapture.disabled = !stream;
    ocrStatus.textContent = 'Analyzing handwriting...';
    ocrConfidence.textContent = '';
    setCameraStatus(stream ? 'Camera on (Decoding...)' : 'Decoding...', 'is-busy');
    setCheckResult('Reading Morse handwriting from the image...', 'info');

    try {
      // 1) Fast local heuristic (best for dot/dash handwriting like sample.jpg)
      const heuristic = decodeMorseFromCanvas(captureCanvas);
      let finalText = heuristic.text || '';
      let note = 'Detected by shape analysis' + (heuristic.components ? (' (' + heuristic.components + ' marks)') : '') + '.';

      // 2) If heuristic is weak and Tesseract is available, try Tesseract as fallback/assist
      if ((!finalText || finalText.replace(/[^.\-]/g,'').length < 2) && typeof Tesseract !== 'undefined') {
        ocrStatus.textContent = 'Shape scan unclear, trying OCR...';
        const pre = preprocessCanvasForOcr(captureCanvas);
        const result = await Tesseract.recognize(pre, 'eng', {
          tessedit_char_whitelist: '.- /',
          tessedit_pageseg_mode: '7',
          preserve_interword_spaces: '1',
          logger: function (m) {
            if (m && m.status) {
              const pct = typeof m.progress === 'number' ? ' (' + Math.round(m.progress * 100) + '%)' : '';
              ocrStatus.textContent = 'OCR: ' + m.status + pct;
            }
          }
        });
        const text = (result && result.data && result.data.text) ? result.data.text : '';
        const normalized = normalizeOcrMorseText(text);
        if (normalized && normalized.replace(/[^.\-]/g,'').length >= 2) {
          finalText = normalized;
          const confidence = (result && result.data && typeof result.data.confidence === 'number') ? result.data.confidence : null;
          note = 'Detected by OCR' + (confidence !== null ? (' (' + Math.round(confidence) + '% confidence)') : '') + '.';
        }
      }

      ocrText.value = finalText;
      updateDecodedAlphabet();
      ocrStatus.textContent = finalText ? 'Decode finished.' : 'Could not detect clear Morse marks.';
      ocrConfidence.textContent = note;

      if (!ocrText.value.trim()) {
        setCheckResult('Could not detect dots/dashes clearly. Try a clearer photo (dark pen, white paper, good light) or type manually.', 'info');
      } else {
        setCheckResult('Decoded Morse is ready. Review/edit if needed, then click "Check Answer".', 'info');
      }
    } catch (err) {
      console.error('OCR/decode error:', err);
      ocrStatus.textContent = 'Decode failed.';
      setCheckResult('Decode failed. You can type the Morse code manually in the box and click "Check Answer".', 'bad');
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
    ocrText.addEventListener('input', updateDecodedAlphabet);
    btnLoadSample.addEventListener('click', async function() {
      try {
        setCheckResult('Loading sample image...', 'info');
        await loadImageToCanvasFromUrl('data/sample.jpg');
        setCheckResult('Sample image loaded. Running OCR...', 'info');
        runOcr();
      } catch (e) {
        console.error(e);
        setCheckResult('Could not load sample image (data/sample.jpg).', 'bad');
      }
    });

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

  
