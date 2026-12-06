# Morse Code Scout Games

A simple, mobile-friendly web app for teachers to run Morse code games with Boy Scouts.

Designed for **10 students per group** and **5 game formats** (Formats 1-2 are ready; Formats 3-5 are planned).

## Live use (for teachers)

1. Open the app link (GitHub Pages).
2. Choose a game format from the home page.
3. For **Format 1 (Decoding Words)**:
   - Pick **2 signalers** and **8 decoders** in each group.
   - The page shows a word and its Morse code (randomized order).
   - The 2 signalers communicate the Morse code to their group from a distance.
   - The teacher clicks **Correct** when the group decodes the word correctly, or **Pass** to skip to the next word.
   - Correct words are recorded in the progress list below.

## Format 1 features (Decoding Words)

- 5 words per round (randomized each time)
- Word + Morse code shown together for the teacher/signalers
- **Correct** button to mark a decoded word
- **Pass** button to skip to the next undecoded word
- Progress list records decoded words (other words stay hidden)
- Restart & shuffle button

## Format 2 features (Encoding Challenge)

- 5 words per round (randomized each time) from `data/format2.md`
- Shows one word at a time for students to encode into Morse code
- Camera capture for handwritten Morse answers (mobile-friendly)
- Client-side OCR (Tesseract.js) to read dots/dashes from the photo
- OCR result is editable; "Check Answer" compares against the expected Morse
- Teacher can reveal expected Morse answer (hidden by default)
- Correct/Pass + hidden progress list + restart/shuffle

## Edit the word lists

- Format 1: `data/words.md`
- Format 2: `data/format2.md`

Edit these files to change the words. Use one word per line (a Markdown list like `- SCOUT` also works).

## Project structure

```text
.
├── index.html        # Home page (5 formats)
├── format1.html      # Format 1: Decoding Words
├── format2.html      # Format 2: Encoding Challenge (camera + OCR)
├── css/
│   └── style.css     # Shared styles
├── js/
│   ├── format1.js    # Format 1 game logic
│   └── format2.js    # Format 2 game logic (camera + OCR)
├── data/
│   ├── words.md      # Word list for Format 1
│   └── format2.md    # Word list for Format 2
├── tasks.md          # Requirements and progress tracking
└── README.md
```

## Run locally / notes

Because the app loads word lists with `fetch()`, it works best when served over HTTP/HTTPS (for example GitHub Pages).

- Format 1 can still work when opened directly (built-in fallback word list).
- Format 2 camera requires HTTPS (or localhost) and camera permission.
- Format 2 OCR uses Tesseract.js from a CDN and works best with clear, large handwritten dots/dashes. Manual correction is available.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository settings, enable **GitHub Pages**.
3. Set the source to the main branch (root folder).
4. Share the GitHub Pages link with fellow teachers.
