(() => {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  Setup                                                              */
  /* ------------------------------------------------------------------ */

  const COLS = 20;
  const ROWS = 15;
  const CELL = 16;
  const W = COLS * CELL;
  const H = ROWS * CELL;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });

  canvas.width = W;
  canvas.height = H;
  ctx.imageSmoothingEnabled = false;

  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = W;
  boardCanvas.height = H;
  const boardCtx = boardCanvas.getContext('2d');

  const els = {
    score: document.getElementById('score'),
    hudBest: document.getElementById('hudBest'),
    level: document.getElementById('level'),
    infoBest: document.getElementById('infoBest'),
    infoLast: document.getElementById('infoLast'),
    live: document.getElementById('liveStatus'),
    newBtn: document.getElementById('newBtn'),
    soundBtn: document.getElementById('soundBtn'),
    infoSound: document.getElementById('infoSound'),
  };

  const COLORS = {
    lcd: '#b6ca8f',
    ink: '#23301a',
    grid: 'rgba(35, 48, 26, 0.115)',
    gridStrong: 'rgba(35, 48, 26, 0.26)',
    dim: 'rgba(182, 202, 143, 0.87)',
  };

  const DIRS = {
    up: { x: 0, y: -1, name: 'up' },
    down: { x: 0, y: 1, name: 'down' },
    left: { x: -1, y: 0, name: 'left' },
    right: { x: 1, y: 0, name: 'right' },
  };

  const DIR_BY_NAME = DIRS;
  const DIR_KEYS = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    KeyW: 'up',
    KeyS: 'down',
    KeyA: 'left',
    KeyD: 'right',
    Digit2: 'up',
    Digit4: 'left',
    Digit6: 'right',
    Digit8: 'down',
  };

  const DIR_KEYS_BY_KEY = {
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'left',
    ArrowRight: 'right',
    w: 'up',
    W: 'up',
    s: 'down',
    S: 'down',
    a: 'left',
    A: 'left',
    d: 'right',
    D: 'right',
    2: 'up',
    4: 'left',
    6: 'right',
    8: 'down',
  };

  const NUM_DIRS = {
    2: 'up',
    4: 'left',
    6: 'right',
    8: 'down',
  };

  const DTMF = {
    1: [697, 1209],
    2: [697, 1336],
    3: [697, 1477],
    4: [770, 1209],
    5: [770, 1336],
    6: [770, 1477],
    7: [852, 1209],
    8: [852, 1336],
    9: [852, 1477],
    0: [941, 1336],
    star: [941, 1209],
    hash: [941, 1477],
  };

  const pad = (value) => String(value).padStart(3, '0');

  const store = {
    get(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        /* storage can be unavailable on file:// */
      }
    },
  };

  function readBest() {
    const raw = Number.parseInt(store.get('nokia-snake-best') ?? '', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  let best = readBest();
  let muted = store.get('nokia-snake-muted') === '1';

  const game = {
    phase: 'menu', // menu | playing | paused | over
    snake: [],
    dir: DIRS.right,
    nextDirs: [],
    apple: { x: 13, y: 7 },
    score: 0,
    level: 1,
    stepMs: 158,
    acc: 0,
    lastFrame: 0,
    lastScore: null,
    eatenAt: -10000,
    deathAt: -10000,
    newBest: false,
    won: false,
    particles: [],
    floaters: [],
    banner: null,
  };

  const buttons = {
    dpad: {
      up: document.querySelector('[data-action="up"]'),
      down: document.querySelector('[data-action="down"]'),
      left: document.querySelector('[data-action="left"]'),
      right: document.querySelector('[data-action="right"]'),
    },
    ok: document.querySelector('[data-action="ok"]'),
    keys: {},
  };

  document.querySelectorAll('.key').forEach((key) => {
    buttons.keys[key.dataset.num] = key;
  });

  const pressTimers = new WeakMap();

  /* ------------------------------------------------------------------ */
  /*  Sound                                                              */
  /* ------------------------------------------------------------------ */

  let audio = null;

  function getAudio() {
    if (muted) return null;

    if (!audio) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        audio = new AudioCtx();
      } catch {
        return null;
      }
    }

    if (audio.state === 'suspended') {
      audio.resume().catch(() => {});
    }

    return audio;
  }

  function tone(freq, duration = 0.06, options = {}) {
    const ac = getAudio();
    if (!ac) return;

    const { type = 'square', volume = 0.025, delay = 0 } = options;
    const start = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  function clickSound() {
    tone(760, 0.026, { volume: 0.014 });
  }

  function dtmfSound(key) {
    const pair = DTMF[key];
    if (!pair) {
      clickSound();
      return;
    }
    tone(pair[0], 0.055, { volume: 0.009 });
    tone(pair[1], 0.055, { volume: 0.009 });
  }

  function startSound() {
    tone(523, 0.085, { volume: 0.024 });
    tone(659, 0.085, { volume: 0.024, delay: 0.085 });
    tone(784, 0.14, { volume: 0.024, delay: 0.17 });
  }

  function eatSound() {
    tone(880, 0.055, { volume: 0.026 });
    tone(1175, 0.075, { volume: 0.023, delay: 0.055 });
  }

  function levelSound() {
    tone(784, 0.06, { volume: 0.022 });
    tone(988, 0.06, { volume: 0.022, delay: 0.06 });
    tone(1319, 0.1, { volume: 0.02, delay: 0.12 });
  }

  function pauseSound() {
    tone(440, 0.07, { volume: 0.02 });
  }

  function resumeSound() {
    tone(660, 0.06, { volume: 0.02 });
  }

  function overSound() {
    [392, 330, 262, 196].forEach((freq, index) => {
      tone(freq, 0.14, { volume: 0.024, delay: index * 0.13 });
    });
  }

  function newBestSound() {
    [523, 659, 784, 1047].forEach((freq, index) => {
      tone(freq, 0.1, { volume: 0.02, delay: 0.62 + index * 0.1 });
    });
  }

  function winSound() {
    [523, 659, 784, 1047, 1319].forEach((freq, index) => {
      tone(freq, 0.12, { volume: 0.023, delay: index * 0.11 });
    });
  }

  function buzz(pattern) {
    if (muted) return;
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  HUD / UI                                                           */
  /* ------------------------------------------------------------------ */

  function syncSoundUI() {
    const on = !muted;

    els.soundBtn.classList.toggle('is-on', on);
    els.soundBtn.setAttribute('aria-pressed', String(on));
    els.soundBtn.setAttribute('aria-label', on ? 'Sound on, toggle sound' : 'Sound off, toggle sound');

    els.infoSound.classList.toggle('is-on', on);
    els.infoSound.setAttribute('aria-pressed', String(on));
    const label = els.infoSound.querySelector('.sound-toggle__text');
    if (label) label.textContent = on ? 'Sound on' : 'Sound off';
  }

  function updateUI() {
    const liveBest = Math.max(best, game.score);

    els.score.textContent = pad(game.score);
    els.hudBest.textContent = pad(liveBest);
    els.level.textContent = String(game.level);
    els.infoBest.textContent = pad(liveBest);
    els.infoLast.textContent = game.lastScore === null ? '\u2014' : pad(game.lastScore);

    const labels = {
      menu: 'Snake game menu. Press OK or a direction to start.',
      playing: `Snake game in progress. Score ${game.score}, level ${game.level}.`,
      paused: `Snake game paused. Score ${game.score}. Press OK to resume.`,
      over: game.won
        ? `You win! Final score ${game.score}. High score ${best}. Press OK to play again.`
        : `Game over. Score ${game.score}. High score ${best}. Press OK to play again.`,
    };
    canvas.setAttribute('aria-label', labels[game.phase]);
    canvas.style.cursor = game.phase === 'playing' ? 'default' : 'pointer';
  }

  function announce(message) {
    els.live.textContent = message;
  }

  function pressFeedback(element) {
    if (!element) return;
    element.classList.add('is-pressed');
    const existing = pressTimers.get(element);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      element.classList.remove('is-pressed');
    }, 115);
    pressTimers.set(element, timer);
  }

  function toggleSound() {
    muted = !muted;
    store.set('nokia-snake-muted', muted ? '1' : '0');
    syncSoundUI();

    if (!muted) {
      clickSound();
      announce('Sound on.');
    } else {
      announce('Sound off.');
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Game flow                                                          */
  /* ------------------------------------------------------------------ */

  function speedForLevel(level) {
    return Math.max(72, 158 - (level - 1) * 10);
  }

  function spawnApple() {
    const occupied = new Set(game.snake.map((segment) => `${segment.x},${segment.y}`));
    const free = [];

    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }

    if (free.length === 0) return false;

    game.apple = free[Math.floor(Math.random() * free.length)];
    return true;
  }

  function resetGame() {
    const midY = Math.floor(ROWS / 2);
    game.snake = [
      { x: 7, y: midY },
      { x: 6, y: midY },
      { x: 5, y: midY },
      { x: 4, y: midY },
    ];
    game.dir = DIRS.right;
    game.nextDirs = [];
    game.score = 0;
    game.level = 1;
    game.stepMs = speedForLevel(1);
    game.acc = 0;
    game.eatenAt = -10000;
    game.deathAt = -10000;
    game.newBest = false;
    game.won = false;
    game.particles = [];
    game.floaters = [];
    game.banner = null;
    spawnApple();
    updateUI();
  }

  function startGame(firstDir = null) {
    resetGame();

    if (firstDir && !(firstDir.x === -1 && firstDir.y === 0)) {
      game.dir = firstDir;
    }

    game.phase = 'playing';
    game.lastFrame = performance.now();
    updateUI();
    startSound();
    announce('Game started. Steer with the arrow keys or the phone buttons.');
  }

  function pauseGame() {
    if (game.phase !== 'playing') return;
    game.phase = 'paused';
    game.acc = 0;
    pauseSound();
    updateUI();
    announce(`Paused. Score ${game.score}. Press OK to resume.`);
  }

  function resumeGame() {
    if (game.phase !== 'paused') return;
    game.phase = 'playing';
    game.acc = 0;
    game.lastFrame = performance.now();
    resumeSound();
    updateUI();
    announce('Resumed.');
  }

  function endGame(won = false) {
    if (game.phase === 'over') return;

    game.phase = 'over';
    game.won = won;
    game.deathAt = performance.now();
    game.lastScore = game.score;
    game.acc = 0;

    const isNewBest = game.newBest;

    updateUI();

    if (won) {
      winSound();
    } else {
      overSound();
      if (isNewBest) newBestSound();
    }

    buzz(won ? [40, 60, 40] : [35, 35, 80]);

    if (won) {
      announce(`You win! Final score ${game.score}. Press OK to play again.`);
    } else if (isNewBest) {
      announce(`Game over. New high score: ${best}. Press OK to play again.`);
    } else {
      announce(`Game over. Score ${game.score}. High score ${best}. Press OK to play again.`);
    }
  }

  function pressOk() {
    if (game.phase === 'menu' || game.phase === 'over') {
      startGame();
    } else if (game.phase === 'playing') {
      pauseGame();
    } else if (game.phase === 'paused') {
      resumeGame();
    }
  }

  function queueDirection(dir) {
    const last = game.nextDirs.length ? game.nextDirs[game.nextDirs.length - 1] : game.dir;

    if (dir.x === last.x && dir.y === last.y) return;
    if (dir.x === -last.x && dir.y === -last.y) return;

    if (game.nextDirs.length < 2) game.nextDirs.push(dir);
  }

  function steer(directionName) {
    const dir = DIR_BY_NAME[directionName];
    if (!dir) return;

    if (game.phase === 'menu' || game.phase === 'over') {
      startGame(dir);
      return;
    }

    if (game.phase !== 'playing') return;

    queueDirection(dir);
  }

  function newGame() {
    startGame();
  }

  /* ------------------------------------------------------------------ */
  /*  Step                                                               */
  /* ------------------------------------------------------------------ */

  function spawnParticles(cx, cy) {
    const centerX = cx * CELL + CELL / 2;
    const centerY = cy * CELL + CELL / 2;

    for (let i = 0; i < 9; i += 1) {
      const angle = (Math.PI * 2 * i) / 9 + Math.random() * 0.5;
      const speed = 24 + Math.random() * 52;
      game.particles.push({
        x: centerX,
        y: centerY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 24,
        size: Math.random() < 0.55 ? 2 : 3,
        life: 300 + Math.random() * 220,
        maxLife: 520,
      });
    }
  }

  function step(now) {
    if (game.nextDirs.length > 0) {
      const next = game.nextDirs.shift();
      const isReverse = next.x === -game.dir.x && next.y === -game.dir.y;
      if (!isReverse) game.dir = next;
    }

    const head = game.snake[0];

    // Leaving one edge brings the snake back in on the opposite side.
    const nextX = (head.x + game.dir.x + COLS) % COLS;
    const nextY = (head.y + game.dir.y + ROWS) % ROWS;

    const eating = nextX === game.apple.x && nextY === game.apple.y;
    const bodyLimit = eating ? game.snake.length : game.snake.length - 1;

    for (let i = 0; i < bodyLimit; i += 1) {
      if (game.snake[i].x === nextX && game.snake[i].y === nextY) {
        endGame(false);
        return;
      }
    }

    game.snake.unshift({ x: nextX, y: nextY });

    if (!eating) {
      game.snake.pop();
      return;
    }

    game.score += 1;

    if (game.score > best) {
      best = game.score;
      game.newBest = true;
      store.set('nokia-snake-best', String(best));
    }

    game.eatenAt = now;
    spawnParticles(nextX, nextY);
    game.floaters.push({
      x: nextX * CELL + CELL / 2,
      y: nextY * CELL + CELL / 2,
      life: 720,
      maxLife: 720,
      text: '+1',
    });

    const nextLevel = 1 + Math.floor(game.score / 4);
    if (nextLevel !== game.level) {
      game.level = nextLevel;
      game.stepMs = speedForLevel(game.level);
      game.banner = { text: `LEVEL ${game.level}`, life: 1100, maxLife: 1100 };
      levelSound();
      buzz(20);
    }

    eatSound();
    buzz(12);

    const hasApple = spawnApple();
    updateUI();

    if (!hasApple) {
      endGame(true);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Rendering                                                          */
  /* ------------------------------------------------------------------ */

  function drawText(text, x, y, options = {}) {
    const {
      size = 8,
      weight = 700,
      color = COLORS.ink,
      align = 'center',
      alpha = 1,
    } = options;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size}px Silkscreen, "Courier New", monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, Math.round(x), Math.round(y));
    ctx.restore();
  }

  function pixelFrame(x, y, width, height) {
    ctx.fillRect(x + 2, y, width - 4, 1);
    ctx.fillRect(x + 2, y + height - 1, width - 4, 1);
    ctx.fillRect(x, y + 2, 1, height - 4);
    ctx.fillRect(x + width - 1, y + 2, 1, height - 4);
  }

  function blinkOn(now, on = 700, period = 1000) {
    return now % period < on;
  }

  function paintBoard() {
    boardCtx.fillStyle = COLORS.lcd;
    boardCtx.fillRect(0, 0, W, H);

    // A whisper of checkerboard gives the LCD a fine graph-paper feel.
    boardCtx.fillStyle = 'rgba(35, 48, 26, 0.022)';
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        if ((x + y) % 2 === 0) {
          boardCtx.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }
    }

    boardCtx.strokeStyle = COLORS.grid;
    boardCtx.lineWidth = 1;
    boardCtx.beginPath();
    for (let x = 1; x < COLS; x += 1) {
      const px = x * CELL + 0.5;
      boardCtx.moveTo(px, 0);
      boardCtx.lineTo(px, H);
    }
    for (let y = 1; y < ROWS; y += 1) {
      const py = y * CELL + 0.5;
      boardCtx.moveTo(0, py);
      boardCtx.lineTo(W, py);
    }
    boardCtx.stroke();

    boardCtx.strokeStyle = COLORS.gridStrong;
    boardCtx.lineWidth = 2;
    boardCtx.strokeRect(1, 1, W - 2, H - 2);
  }

  function drawBoard() {
    ctx.drawImage(boardCanvas, 0, 0);
  }

  function drawPixelBlock(cellX, cellY, inset, size) {
    const x = cellX * CELL + inset;
    const y = cellY * CELL + inset;

    ctx.fillRect(x, y, size, size);

    if (size >= 8) {
      const previous = ctx.fillStyle;
      ctx.fillStyle = COLORS.lcd;
      ctx.fillRect(x, y, 1, 1);
      ctx.fillRect(x + size - 1, y, 1, 1);
      ctx.fillRect(x, y + size - 1, 1, 1);
      ctx.fillRect(x + size - 1, y + size - 1, 1, 1);
      ctx.fillStyle = previous;
    }
  }

  function drawEyes(head, dir, dead) {
    const baseX = head.x * CELL;
    const baseY = head.y * CELL;
    let spots;

    if (dir.x === 1) {
      spots = [
        [9, 3],
        [9, 9],
      ];
    } else if (dir.x === -1) {
      spots = [
        [3, 3],
        [3, 9],
      ];
    } else if (dir.y === -1) {
      spots = [
        [3, 3],
        [9, 3],
      ];
    } else {
      spots = [
        [3, 9],
        [9, 9],
      ];
    }

    ctx.fillStyle = COLORS.lcd;
    for (const [ox, oy] of spots) {
      ctx.fillRect(baseX + ox, baseY + oy, 4, 4);
    }

    ctx.fillStyle = COLORS.ink;

    if (!dead) {
      for (const [ox, oy] of spots) {
        const pupilX = dir.x === 1 ? ox + 2 : dir.x === -1 ? ox : ox + 1;
        const pupilY = dir.y === 1 ? oy + 2 : dir.y === -1 ? oy : oy + 1;
        ctx.fillRect(baseX + pupilX, baseY + pupilY, 2, 2);
      }
      return;
    }

    // Little pixel X eyes for the game-over frame.
    for (const [ox, oy] of spots) {
      for (let i = 0; i < 4; i += 1) {
        ctx.fillRect(baseX + ox + i, baseY + oy + i, 1, 1);
        ctx.fillRect(baseX + ox + 3 - i, baseY + oy + i, 1, 1);
      }
    }
  }

  function drawSnake(snake, dir, dead = false) {
    if (!snake.length) return;

    ctx.fillStyle = COLORS.ink;

    for (let i = snake.length - 1; i >= 1; i -= 1) {
      const segment = snake[i];
      const isTail = i === snake.length - 1;

      if (isTail && snake.length > 3) {
        drawPixelBlock(segment.x, segment.y, 3, 10);
      } else {
        drawPixelBlock(segment.x, segment.y, 1, 14);
      }
    }

    const head = snake[0];
    drawPixelBlock(head.x, head.y, 1, 14);
    drawEyes(head, dir, dead);
  }

  function drawApple(cellX, cellY, now) {
    const bob = Math.sin(now / 260) > 0.72 ? -1 : 0;
    const baseX = cellX * CELL;
    const baseY = cellY * CELL;

    ctx.save();
    ctx.translate(0, bob);

    ctx.fillStyle = COLORS.ink;
    // stem
    ctx.fillRect(baseX + 7, baseY + 1, 2, 3);
    // leaf
    ctx.fillRect(baseX + 9, baseY + 1, 2, 2);
    ctx.fillRect(baseX + 11, baseY + 2, 2, 2);

    const rows = ['.1111.', '111111', '111111', '111111', '111111', '.1111.'];
    for (let row = 0; row < rows.length; row += 1) {
      for (let col = 0; col < rows[row].length; col += 1) {
        if (rows[row][col] === '1') {
          ctx.fillRect(baseX + 2 + col * 2, baseY + 3 + row * 2, 2, 2);
        }
      }
    }

    // highlight and sparkle
    ctx.fillStyle = COLORS.lcd;
    ctx.fillRect(baseX + 4, baseY + 5, 2, 2);
    ctx.fillRect(baseX + 6, baseY + 5, 2, 2);

    if (Math.floor(now / 320) % 2 === 0) {
      ctx.fillStyle = COLORS.ink;
      ctx.fillRect(baseX + 13, baseY, 1, 1);
      ctx.fillRect(baseX + 14, baseY + 1, 1, 1);
      ctx.fillRect(baseX + 13, baseY + 2, 1, 1);
      ctx.fillRect(baseX + 12, baseY + 1, 1, 1);
    }

    ctx.restore();
  }

  function drawMenu(now) {
    drawText('NOKIA 3310', W / 2, 22, { size: 8, alpha: 0.72 });
    drawText('SNAKE', W / 2, 57, { size: 34 });

    ctx.fillStyle = COLORS.ink;
    for (let x = 122; x < 200; x += 8) {
      ctx.fillRect(x, 82, 4, 1);
    }

    const demoSnake = [
      { x: 9, y: 6 },
      { x: 8, y: 6 },
      { x: 7, y: 6 },
      { x: 6, y: 6 },
      { x: 5, y: 6 },
      { x: 4, y: 6 },
    ];
    drawSnake(demoSnake, DIRS.right);
    drawApple(13, 6, now);

    const blink = blinkOn(now);
    ctx.save();
    ctx.globalAlpha = blink ? 1 : 0.55;
    ctx.fillStyle = COLORS.ink;
    pixelFrame(86, 130, 148, 32);
    ctx.restore();
    drawText('PRESS OK', W / 2, 146, { size: 11 });

    drawText('ARROWS / WASD TO STEER', W / 2, 186, { size: 9, alpha: 0.9 });
    drawText('2 4 6 8 ALSO WORK', W / 2, 205, { size: 8, alpha: 0.7 });
    drawText('OK OR 5 TO PAUSE', W / 2, 222, { size: 8, alpha: 0.68 });
  }

  function drawPaused(now) {
    ctx.fillStyle = 'rgba(182, 202, 143, 0.9)';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(72, 68, 176, 38);
    drawText('PAUSED', W / 2, 88, { size: 18, color: COLORS.lcd });

    drawText(`SCORE ${pad(game.score)}`, W / 2, 130, { size: 10 });

    drawText('PRESS OK TO RESUME', W / 2, 164, { size: 9, alpha: 0.95 });
    drawText('N  NEW GAME', W / 2, 190, { size: 8, alpha: 0.62 });
    drawText('M  SOUND', W / 2, 206, { size: 8, alpha: 0.5 });
  }

  function drawOver(now) {
    ctx.fillStyle = 'rgba(182, 202, 143, 0.92)';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(44, 46, 232, 42);
    drawText(game.won ? 'YOU WIN' : 'GAME OVER', W / 2, 68, {
      size: 19,
      color: COLORS.lcd,
    });

    drawText('SCORE', W / 2, 108, { size: 8, alpha: 0.66 });
    drawText(pad(game.score), W / 2, 134, { size: 32 });
    drawText(`HIGH ${pad(best)}`, W / 2, 164, { size: 9, alpha: 0.76 });

    const blink = blinkOn(now);

    if (game.newBest) {
      drawText('NEW HIGH SCORE!', W / 2, 185, {
        size: 9,
        alpha: blink ? 1 : 0.4,
      });
    }

    drawText('PRESS OK TO RETRY', W / 2, 211, { size: 9, alpha: 0.95 });
  }

  function drawEffects(now) {
    if (now - game.eatenAt < 260) {
      const progress = (now - game.eatenAt) / 260;
      const head = game.snake[0];
      if (head) {
        const size = 14 + progress * 26;
        ctx.save();
        ctx.strokeStyle = `rgba(35, 48, 26, ${(1 - progress) * 0.45})`;
        ctx.lineWidth = 1;
        ctx.strokeRect(
          head.x * CELL + CELL / 2 - size / 2,
          head.y * CELL + CELL / 2 - size / 2,
          size,
          size
        );
        ctx.restore();
      }
    }

    for (const particle of game.particles) {
      const alpha = Math.max(0, particle.life / particle.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS.ink;
      ctx.fillRect(
        Math.round(particle.x),
        Math.round(particle.y),
        particle.size,
        particle.size
      );
    }
    ctx.globalAlpha = 1;

    for (const floater of game.floaters) {
      const alpha = Math.max(0, floater.life / floater.maxLife);
      drawText(floater.text, floater.x, floater.y, { size: 8, alpha });
    }

    if (game.banner && game.banner.life > 0) {
      const alpha = Math.min(1, game.banner.life / 300);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = COLORS.ink;
      ctx.fillRect(W / 2 - 52, 5, 104, 17);
      drawText(game.banner.text, W / 2, 14, { size: 8, color: COLORS.lcd });
      ctx.restore();
    }
  }

  function draw(now) {
    drawBoard();

    if (game.phase === 'menu') {
      drawMenu(now);
      return;
    }

    drawApple(game.apple.x, game.apple.y, now);
    drawSnake(game.snake, game.dir, game.phase === 'over');
    drawEffects(now);

    if (game.phase === 'paused') {
      drawPaused(now);
    } else if (game.phase === 'over') {
      drawOver(now);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Effects update                                                     */
  /* ------------------------------------------------------------------ */

  function updateEffects(dt) {
    for (const particle of game.particles) {
      particle.x += (particle.vx * dt) / 1000;
      particle.y += (particle.vy * dt) / 1000;
      particle.vy += (140 * dt) / 1000;
      particle.life -= dt;
    }
    game.particles = game.particles.filter((particle) => particle.life > 0);

    for (const floater of game.floaters) {
      floater.y -= (16 * dt) / 1000;
      floater.life -= dt;
    }
    game.floaters = game.floaters.filter((floater) => floater.life > 0);

    if (game.banner) {
      game.banner.life -= dt;
      if (game.banner.life <= 0) game.banner = null;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Main loop                                                          */
  /* ------------------------------------------------------------------ */

  function frame(now) {
    if (!game.lastFrame) game.lastFrame = now;

    const dt = Math.max(0, Math.min(80, now - game.lastFrame));
    game.lastFrame = now;

    if (game.phase === 'playing') {
      game.acc += dt;
      let guard = 0;

      while (game.acc >= game.stepMs && game.phase === 'playing' && guard < 5) {
        game.acc -= game.stepMs;
        step(now);
        guard += 1;
      }
    }

    updateEffects(dt);
    draw(now);
    window.requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------ */
  /*  Input                                                              */
  /* ------------------------------------------------------------------ */

  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.action;

      if (action === 'ok') {
        pressOk();
        pressFeedback(buttons.ok);
      } else if (DIRS[action]) {
        clickSound();
        steer(action);
        pressFeedback(buttons.dpad[action]);
      }
    });
  });

  Object.entries(buttons.keys).forEach(([value, button]) => {
    button.addEventListener('click', () => {
      pressFeedback(button);

      if (value === '1') {
        toggleSound();
        return;
      }

      dtmfSound(value);

      if (NUM_DIRS[value]) {
        steer(NUM_DIRS[value]);
        pressFeedback(buttons.dpad[NUM_DIRS[value]]);
      } else if (value === '5') {
        pressOk();
        pressFeedback(buttons.ok);
      }
    });
  });

  els.newBtn.addEventListener('click', () => {
    pressFeedback(els.newBtn);
    newGame();
  });

  els.soundBtn.addEventListener('click', () => {
    pressFeedback(els.soundBtn);
    toggleSound();
  });

  els.infoSound.addEventListener('click', toggleSound);

  canvas.addEventListener('click', () => {
    if (game.phase !== 'playing') pressOk();
  });

  const nativeControls = new Set([els.newBtn, els.soundBtn, els.infoSound]);

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    const code = event.code || '';
    const key = event.key || '';
    const dirName = DIR_KEYS[code] || DIR_KEYS_BY_KEY[key];

    if (dirName) {
      event.preventDefault();
      if (event.repeat) return;

      const numericKey = /^\d$/.test(key) ? key : code.startsWith('Digit') ? code.slice(-1) : null;

      pressFeedback(buttons.dpad[dirName]);
      if (numericKey) {
        pressFeedback(buttons.keys[numericKey]);
        dtmfSound(numericKey);
      } else {
        clickSound();
      }

      steer(dirName);
      return;
    }

    const isOk =
      code === 'Space' ||
      code === 'Enter' ||
      code === 'NumpadEnter' ||
      code === 'KeyP' ||
      key === ' ' ||
      key === 'Enter' ||
      key === 'p' ||
      key === 'P';

    if (isOk) {
      if (target instanceof HTMLElement && nativeControls.has(target)) return;
      event.preventDefault();
      if (event.repeat) return;
      pressFeedback(buttons.ok);
      pressOk();
      return;
    }

    if (code === 'KeyN' || key === 'n' || key === 'N') {
      event.preventDefault();
      if (event.repeat) return;
      pressFeedback(els.newBtn);
      newGame();
      return;
    }

    if (code === 'KeyM' || key === 'm' || key === 'M') {
      event.preventDefault();
      if (event.repeat) return;
      toggleSound();
      pressFeedback(els.soundBtn);
      return;
    }

    if (code === 'Digit5' || key === '5') {
      event.preventDefault();
      if (event.repeat) return;
      pressFeedback(buttons.keys['5']);
      pressFeedback(buttons.ok);
      dtmfSound('5');
      pressOk();
      return;
    }

    if (code === 'Digit1' || key === '1') {
      event.preventDefault();
      if (event.repeat) return;
      pressFeedback(buttons.keys['1']);
      dtmfSound('1');
      toggleSound();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.phase === 'playing') {
      pauseGame();
    }
  });

  window.addEventListener('blur', () => {
    if (game.phase === 'playing') {
      pauseGame();
    }
  });

  document.querySelectorAll('.phone button').forEach((button) => {
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  });

  /* ------------------------------------------------------------------ */
  /*  Boot                                                               */
  /* ------------------------------------------------------------------ */

  paintBoard();
  syncSoundUI();
  updateUI();

  if (document.fonts && document.fonts.load) {
    document.fonts.load('700 16px Silkscreen').catch(() => {});
  }

  window.requestAnimationFrame(frame);
})();
