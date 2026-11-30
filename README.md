# Hit Machar (rebuild)

An endless stick shooter. A sleepy man, one laser, and a mosquito that won't leave him alone.

This rebuilds the single-file game page. The gameplay, the copy and the saved progress are the same. The code is split into modules, and the page is tidier and more accessible.

## Run it

Browsers only load ES modules over HTTP, so serve the folder rather than double-clicking the HTML file:

```
npm start      # http://localhost:8080/hit-macchar-viral-game.html
npm test       # game logic tests (Node 18+)
```

Without npm, `python3 -m http.server 8080` does the same job.

## Files

```
hit-macchar-viral-game.html   markup, canonical redirect, analytics tag
css/styles.css                all styling; palette and type tokens at the top
js/config.js                  tuning values, asset paths, dialogue lines
js/game.js                    state, aiming, hit detection, kills, apology flow
js/render.js                  canvas drawing (reads game state, never changes it)
js/audio.js                   sound effects, with synthesized fallbacks
js/assets.js                  loads images, fonts and sounds, with retries
js/ui.js                      overlays, HUD, menu speech bubble, loader
js/main.js                    input, fullscreen, resizing, game loop
assets/                       sprites (WebP). Optional mp3 cues go here too
fonts/                        Bangers and Caveat, self-hosted
tests/game.test.mjs           game logic tests
```

## Audio

The original cues `sounds_main.mp3` and `sounds_machar.mp3` were not in the upload. If you put them in `assets/`, the game uses them automatically. Without them, the game synthesizes its hit, miss and buzz sounds, so it is never silent.

## Controls

| Action     | Mouse or touch             | Keyboard                  |
| ---------- | -------------------------- | ------------------------- |
| Aim        | Hold and drag              | Arrow keys                |
| Fire       | Release                    | Space or Enter            |
| Pause      | Pause button               | P or Esc                  |
| Resume     | Resume button              | Space (while paused)      |
| Main menu  | Button on the pause screen | M (while paused)          |
| Fullscreen | Button, top left           | F                         |

## What changed from the original page

- **The loader can't hang.** The original retried the missing mp3 requests forever, so the loader stopped at 67%. Audio and fonts are now best-effort, with timeouts. Images retry three times, then show an error with a Try again button.
- **Pinch-zoom works again.** The original viewport tag disabled it.
- **Fonts are self-hosted.** The page makes no requests to Google Fonts.
- **HUD and hints are HTML**, not canvas text. They stay crisp and readable by screen readers. Canvas labels use Bangers instead of Comic Sans.
- **Keyboard aiming.** Arrow keys aim. Holding Space no longer fires repeatedly.
- **Sideways phones** get a "rotate your phone" prompt instead of a cropped game.
- **Reduced motion.** Screen shake and the speech bubble animation respect `prefers-reduced-motion`.
- **Progress carries over.** Kill totals use the same localStorage keys, so existing totals still count.
- **Cleanup.** Dead CSS and unused code are removed.

## Tuning

Change the numbers in `js/config.js`: mosquito size and flight legs, the apology interval (15 kills), the hint length, the sound cue timings, and the dialogue lines.

## Deploying

It's a static site with no build step. Deploy the folder to Vercel or any static host. Keep the file name `hit-macchar-viral-game.html` so the existing URL keeps working. The Vercel Web Analytics tag is still in the page; Vercel serves its script when analytics is enabled.
