# SNAKE — Nokia 3310 Edition

A self-contained pixel Snake game wrapped in a Nokia 3310-style handset. No build step, no dependencies, no signal required.

## Play

From the repository root:

```bash
npm run game
```

Then open <http://localhost:5174>.

Or simply open `nokia-snake/index.html` in a browser. The only local assets are the two Silkscreen font files.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD / `2 4 6 8` | Steer |
| D-pad on the phone | Steer |
| `OK` / `Space` / `P` / `5` | Start, pause, resume |
| `N` / `NEW` soft key | New game |
| `M` / `SOUND` soft key / `1` | Toggle sound |

Clicking the LCD starts, resumes, or restarts the game. The game auto-pauses when the tab is hidden.

## Details

- 20 × 15 pixel grid with a Nokia-green LCD, scanlines, and glass glare.
- Apples spawn in free cells; the snake grows and speeds up every four apples.
- The board has no walls: sliding off one edge brings the snake back in on the opposite side. Biting your own body still ends the game.
- High score and sound preference persist in `localStorage` when available.
- Authentic DTMF tones on the numeric keypad, plus eat, level-up, pause, and game-over jingles built with the Web Audio API.
- Responsive phone shell that stays readable on laptops and phones.
- Keyboard, touch, and screen-reader friendly.

## Files

- `index.html` — phone shell and game screen
- `style.css` — handset, LCD, keypad, and responsive styling
- `game.js` — game loop, pixel renderer, input, audio, and persistence
- `assets/` — local Silkscreen woff2 files
