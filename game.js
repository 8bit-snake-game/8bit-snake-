"use strict";

const SETTINGS = {
  canvasSize: 400,
  gridSize: 20,
  initialSpeed: 150,
  minSpeed: 50,
  speedStep: 10,
  levelEvery: 5,
  winScore: 100,
  slowDuration: 5,
  ghostDuration: 5,
  slowDelay: 70,
  maxPlacementAttempts: 500
};

const SKINS = {
  default: ["#00ffff", "#00ff66", "#ffff00", "#ff3040", "#9b42ff"],
  blue: ["#287cff"],
  yellow: ["#f8ff16"],
  purple: ["#9b42ff"],
  green: ["#26de14"],
  pink: ["#ff4de3"]
};

const POWERUP_META = {
  slow: { color: "#f8ff16", glyph: "S", label: "Slow-Down" },
  ghost: { color: "#ffffff", glyph: "G", label: "Ghost Mode" },
  shrink: { color: "#9b42ff", glyph: "-", label: "Shrink" }
};

const BACKGROUNDS = ["#151515", "#2c1e3e", "#143a28", "#3e1e1e", "#16393f", "#373714"];

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const tileCount = SETTINGS.canvasSize / SETTINGS.gridSize;

const elements = {
  mainMenu: document.getElementById("mainMenu"),
  skinSelector: document.getElementById("skinSelector"),
  skinPrompt: document.getElementById("skinPrompt"),
  startGameBtn: document.getElementById("startGameBtn"),
  gameOverScreen: document.getElementById("gameOverScreen"),
  gameOverMessage: document.getElementById("gameOverMessage"),
  retryGameBtn: document.getElementById("retryGameBtn"),
  mainMenuBtn: document.getElementById("mainMenuBtn"),
  pauseOverlay: document.getElementById("pauseOverlay"),
  resumeGameBtn: document.getElementById("resumeGameBtn"),
  mobileControls: document.getElementById("mobileControls"),
  toggleMusicBtn: document.getElementById("toggleMusicBtn"),
  toggleObstacles: document.getElementById("toggleObstacles"),
  togglePowerups: document.getElementById("togglePowerups"),
  powerupsSubmenu: document.getElementById("powerups-submenu"),
  powerupsArrow: document.getElementById("powerups-arrow"),
  checkboxObstacles: document.getElementById("checkbox-obstacles"),
  checkboxPowerups: document.getElementById("checkbox-powerups"),
  score: document.getElementById("score"),
  score2: document.getElementById("score2"),
  level: document.getElementById("level"),
  highScore: document.getElementById("highscore"),
  powerupTimer: document.getElementById("powerupTimerDisplay")
};

const sounds = {
  eat: new Audio("sounds/eat.mp3"),
  win: new Audio("sounds/win.mp3"),
  menu: new Audio("sounds/menu.mp3")
};

sounds.menu.loop = true;
sounds.menu.volume = 0.5;
sounds.win.volume = 1;

const state = {
  phase: "menu",
  mode: "single",
  options: {
    obstacles: false,
    powerups: false
  },
  enabledPowerups: {
    slow: true,
    ghost: true,
    shrink: true
  },
  skinStep: 1,
  selectedSkin: "default",
  players: [],
  food: null,
  obstacles: [],
  powerups: [],
  level: 1,
  speed: SETTINGS.initialSpeed,
  highScore: Number(localStorage.getItem("snakeHighScore")) || 0,
  started: false,
  paused: false,
  gameOver: false,
  winner: "",
  loopId: null,
  musicPlaying: false
};

function createPlayer(id, label, skin, start, controls) {
  return {
    id,
    label,
    skin,
    body: [{ ...start }],
    direction: { x: 0, y: 0 },
    nextDirection: { x: 0, y: 0 },
    score: 0,
    controls,
    effects: {
      slow: { active: false, remaining: 0, timerId: null },
      ghost: { active: false, remaining: 0, timerId: null }
    }
  };
}

function bindEvents() {
  document.querySelectorAll("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => selectMode(button.dataset.mode));
  });

  elements.toggleObstacles.addEventListener("click", () => toggleOption("obstacles"));
  elements.togglePowerups.addEventListener("click", togglePowerupsMenu);
  elements.startGameBtn.addEventListener("click", nextSkinStep);
  elements.retryGameBtn.addEventListener("click", retryGame);
  elements.mainMenuBtn.addEventListener("click", returnToMenu);
  elements.resumeGameBtn.addEventListener("click", resumeGame);
  elements.toggleMusicBtn.addEventListener("click", toggleMenuMusic);

  document.querySelectorAll("[data-skin]").forEach((button) => {
    button.addEventListener("click", () => setSelectedSkin(button.dataset.skin));
  });

  document.querySelectorAll("[data-powerup]").forEach((checkbox) => {
    checkbox.addEventListener("change", () => {
      state.enabledPowerups[checkbox.dataset.powerup] = checkbox.checked;
    });
  });

  document.querySelectorAll("[data-mobile-direction]").forEach((button) => {
    button.addEventListener("click", () => {
      queueDirection(getPlayer(1), directionFromName(button.dataset.mobileDirection));
      beginIfReady();
    });
  });

  document.querySelector("[data-mobile-pause]").addEventListener("click", togglePause);

  document.addEventListener("keydown", handleKeyDown);
}

function selectMode(mode) {
  state.mode = mode;
  state.phase = "skin-select";
  state.skinStep = 1;
  state.selectedSkin = "default";
  resetSkinButtons();
  elements.skinPrompt.textContent = "Player 1: Select Snake Skin";
  showOnly(elements.skinSelector);
}

function setSelectedSkin(skin) {
  state.selectedSkin = skin;
  document.querySelectorAll("[data-skin]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.skin === skin);
  });
}

function nextSkinStep() {
  if (state.mode === "multi" && state.skinStep === 1) {
    state.player1Skin = state.selectedSkin;
    state.skinStep = 2;
    state.selectedSkin = firstAvailableSkin(state.player1Skin);
    elements.skinPrompt.textContent = "Player 2: Select Snake Skin";

    document.querySelectorAll("[data-skin]").forEach((button) => {
      button.disabled = button.dataset.skin === state.player1Skin;
      button.classList.toggle("selected", button.dataset.skin === state.selectedSkin);
    });
    return;
  }

  if (state.mode === "multi") {
    state.player2Skin = state.selectedSkin;
  } else {
    state.player1Skin = state.selectedSkin;
    state.player2Skin = "blue";
  }

  startGame();
}

function firstAvailableSkin(excludedSkin) {
  return Object.keys(SKINS).find((skin) => skin !== excludedSkin) || "default";
}

function resetSkinButtons() {
  document.querySelectorAll("[data-skin]").forEach((button) => {
    button.disabled = false;
    button.classList.toggle("selected", button.dataset.skin === "default");
  });
}

function startGame() {
  clearLoop();
  resetActiveEffects();

  state.phase = "playing";
  state.started = false;
  state.paused = false;
  state.gameOver = false;
  state.winner = "";
  state.level = 1;
  state.speed = SETTINGS.initialSpeed;
  state.obstacles = [];
  state.powerups = [];
  state.players = [
    createPlayer(1, "Player 1", state.player1Skin || "default", { x: 10, y: 10 }, "wasd")
  ];

  if (state.mode === "multi") {
    state.players.push(
      createPlayer(2, "Player 2", state.player2Skin || "blue", { x: 15, y: 15 }, "arrows")
    );
  }

  state.food = randomOpenTile();
  if (state.options.obstacles) addObstacle();

  stopMenuMusic();
  canvas.classList.remove("effect-slow", "effect-ghost");
  document.body.style.background = `linear-gradient(to bottom right, ${BACKGROUNDS[0]}, #020204)`;

  updateHud();
  showOnly(canvas);
  updateMobileControls();
  draw();
}

function retryGame() {
  startGame();
}

function returnToMenu() {
  clearLoop();
  resetActiveEffects();
  state.phase = "menu";
  state.started = false;
  state.paused = false;
  state.gameOver = false;
  state.players = [];
  state.powerups = [];
  state.obstacles = [];
  canvas.classList.remove("effect-slow", "effect-ghost");
  elements.mobileControls.classList.add("is-hidden");
  elements.gameOverScreen.classList.add("is-hidden");
  elements.pauseOverlay.classList.add("is-hidden");
  document.body.style.background = `linear-gradient(to bottom right, ${BACKGROUNDS[0]}, #020204)`;
  updateHud();
  showOnly(elements.mainMenu);
  drawMenuPreview();
}

function toggleOption(option) {
  state.options[option] = !state.options[option];
  updateOptionUi();
}

function togglePowerupsMenu() {
  state.options.powerups = !state.options.powerups;
  elements.powerupsSubmenu.classList.toggle("is-hidden", !state.options.powerups);
  elements.powerupsArrow.textContent = state.options.powerups ? "v" : ">";
  updateOptionUi();
}

function updateOptionUi() {
  elements.toggleObstacles.setAttribute("aria-pressed", String(state.options.obstacles));
  elements.togglePowerups.setAttribute("aria-pressed", String(state.options.powerups));
  elements.togglePowerups.setAttribute("aria-expanded", String(state.options.powerups));
  elements.checkboxObstacles.classList.toggle("checked", state.options.obstacles);
  elements.checkboxPowerups.classList.toggle("checked", state.options.powerups);
}

function toggleMenuMusic() {
  if (state.musicPlaying) {
    stopMenuMusic();
    return;
  }

  sounds.menu.play()
    .then(() => {
      state.musicPlaying = true;
      elements.toggleMusicBtn.textContent = "Music On";
      elements.toggleMusicBtn.setAttribute("aria-pressed", "true");
    })
    .catch((error) => console.warn("Menu music could not start:", error));
}

function stopMenuMusic() {
  sounds.menu.pause();
  state.musicPlaying = false;
  elements.toggleMusicBtn.textContent = "Music Off";
  elements.toggleMusicBtn.setAttribute("aria-pressed", "false");
}

function handleKeyDown(event) {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Escape"].includes(event.key)) {
    event.preventDefault();
  }

  if (event.key === "Escape" && state.phase === "playing" && !state.gameOver) {
    togglePause();
    return;
  }

  if (state.phase !== "playing" || state.paused || state.gameOver) return;

  const playerOneDirection = directionForPlayerOne(event.key);
  const playerTwoDirection = directionForPlayerTwo(event.key);

  if (playerOneDirection) queueDirection(getPlayer(1), playerOneDirection);
  if (playerTwoDirection && state.mode === "multi") queueDirection(getPlayer(2), playerTwoDirection);

  if (playerOneDirection || playerTwoDirection) beginIfReady();
}

function directionForPlayerOne(key) {
  const normalized = key.toLowerCase();
  const map = {
    w: "up",
    a: "left",
    s: "down",
    d: "right",
    8: "up",
    4: "left",
    5: "down",
    6: "right"
  };
  return map[normalized] ? directionFromName(map[normalized]) : null;
}

function directionForPlayerTwo(key) {
  const map = {
    ArrowUp: "up",
    ArrowLeft: "left",
    ArrowDown: "down",
    ArrowRight: "right"
  };
  return map[key] ? directionFromName(map[key]) : null;
}

function directionFromName(name) {
  const directions = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  return directions[name];
}

function queueDirection(player, nextDirection) {
  if (!player || isReverse(player.direction, nextDirection) || isReverse(player.nextDirection, nextDirection)) {
    return;
  }
  player.nextDirection = { ...nextDirection };
}

function isReverse(current, next) {
  return current.x + next.x === 0 && current.y + next.y === 0 && (current.x !== 0 || current.y !== 0);
}

function beginIfReady() {
  if (!state.started && state.phase === "playing") {
    state.started = true;
    scheduleLoop();
  }
}

function scheduleLoop() {
  if (state.loopId || state.paused || state.gameOver || state.phase !== "playing") return;
  state.loopId = window.setTimeout(() => {
    state.loopId = null;
    tick();
    scheduleLoop();
  }, state.speed);
}

function clearLoop() {
  if (state.loopId) {
    window.clearTimeout(state.loopId);
    state.loopId = null;
  }
}

function tick() {
  if (state.paused || state.gameOver || state.phase !== "playing") return;

  state.players.forEach((player) => {
    player.direction = { ...player.nextDirection };
  });

  const previousHeads = state.players.map((player) => ({ id: player.id, head: { ...player.body[0] } }));
  state.players.forEach(movePlayer);
  evaluateCollisions(previousHeads);

  if (!state.gameOver) {
    updateHud();
    draw();
  }
}

function movePlayer(player) {
  if (player.direction.x === 0 && player.direction.y === 0) return;

  const head = {
    x: player.body[0].x + player.direction.x,
    y: player.body[0].y + player.direction.y
  };

  if (player.effects.ghost.active) {
    head.x = wrapTile(head.x);
    head.y = wrapTile(head.y);
  }

  player.body.unshift(head);

  const collectedPowerup = state.powerups.find((powerup) => sameTile(powerup, head));
  if (collectedPowerup) {
    activatePowerup(player, collectedPowerup.type);
    state.powerups = state.powerups.filter((powerup) => powerup !== collectedPowerup);
  }

  if (sameTile(head, state.food)) {
    player.score += 1;
    playSound(sounds.eat);
    afterFoodEaten(player);
    return;
  }

  player.body.pop();
}

function afterFoodEaten(player) {
  state.food = randomOpenTile();
  const topScore = Math.max(...state.players.map((currentPlayer) => currentPlayer.score));

  if (topScore >= SETTINGS.winScore) {
    state.winner = state.mode === "multi" ? `${player.label} Wins!` : "You Win!";
    playSound(sounds.win);
    endGame();
    return;
  }

  if (topScore > 0 && topScore % SETTINGS.levelEvery === 0) {
    const nextLevel = Math.floor(topScore / SETTINGS.levelEvery) + 1;
    if (nextLevel > state.level) {
      state.level = nextLevel;
      state.speed = Math.max(SETTINGS.minSpeed, state.speed - SETTINGS.speedStep);
      changeBackground();
      if (state.options.obstacles) addObstacle();
      if (state.options.powerups) spawnRandomPowerup();
    }
  }
}

function evaluateCollisions(previousHeads) {
  const deadPlayers = new Set();

  state.players.forEach((player) => {
    if (isPlayerDead(player)) deadPlayers.add(player.id);
  });

  if (state.mode === "multi" && state.players.length === 2) {
    const [player1, player2] = state.players;
    const previous1 = previousHeads.find((item) => item.id === player1.id).head;
    const previous2 = previousHeads.find((item) => item.id === player2.id).head;
    const headSwap = sameTile(player1.body[0], previous2) && sameTile(player2.body[0], previous1);
    const headOn = sameTile(player1.body[0], player2.body[0]);

    if (headOn || headSwap) {
      if (!player1.effects.ghost.active) deadPlayers.add(player1.id);
      if (!player2.effects.ghost.active) deadPlayers.add(player2.id);
    }
  }

  if (deadPlayers.size === 0) return;

  if (state.mode === "multi") {
    const player1Dead = deadPlayers.has(1);
    const player2Dead = deadPlayers.has(2);
    if (player1Dead && player2Dead) state.winner = "Draw";
    else if (player1Dead) state.winner = "Player 2 Wins!";
    else state.winner = "Player 1 Wins!";
  }

  endGame();
}

function isPlayerDead(player) {
  const head = player.body[0];
  if (player.effects.ghost.active) {
    weakenObstacleAt(head);
    return false;
  }

  if (head.x < 0 || head.y < 0 || head.x >= tileCount || head.y >= tileCount) return true;
  if (player.body.slice(1).some((segment) => sameTile(segment, head))) return true;
  if (state.options.obstacles && state.obstacles.some((obstacle) => sameTile(obstacle, head))) return true;

  return state.players.some((otherPlayer) => {
    if (otherPlayer.id === player.id || otherPlayer.effects.ghost.active) return false;
    return otherPlayer.body.some((segment) => sameTile(segment, head));
  });
}

function weakenObstacleAt(tile) {
  const obstacle = state.obstacles.find((item) => sameTile(item, tile));
  if (!obstacle) return;
  obstacle.hits += 1;
  if (obstacle.hits >= 2) {
    state.obstacles = state.obstacles.filter((item) => item !== obstacle);
  }
}

function addObstacle() {
  const tile = randomOpenTile();
  if (tile) state.obstacles.push({ ...tile, hits: 0 });
}

function spawnRandomPowerup() {
  const enabledTypes = Object.entries(state.enabledPowerups)
    .filter(([, enabled]) => enabled)
    .map(([type]) => type);

  if (enabledTypes.length === 0) return;

  const type = enabledTypes[Math.floor(Math.random() * enabledTypes.length)];
  const tile = randomOpenTile();
  if (tile) state.powerups = [{ ...tile, type }];
}

function activatePowerup(player, type) {
  if (type === "shrink") {
    if (player.body.length > 1) player.body.pop();
    return;
  }

  if (type === "slow") activateTimedEffect(player, "slow", SETTINGS.slowDuration);
  if (type === "ghost") activateTimedEffect(player, "ghost", SETTINGS.ghostDuration);
}

function activateTimedEffect(player, effectName, duration) {
  const effect = player.effects[effectName];
  if (effect.timerId) window.clearInterval(effect.timerId);

  effect.active = true;
  effect.remaining = duration;
  applyVisualEffects();
  updatePowerupTimer(player, effectName);

  if (effectName === "slow") {
    state.speed += SETTINGS.slowDelay;
    clearLoop();
    scheduleLoop();
  }

  effect.timerId = window.setInterval(() => {
    effect.remaining -= 1;
    updatePowerupTimer(player, effectName);

    if (effect.remaining <= 0) {
      clearTimedEffect(player, effectName);
    }
  }, 1000);
}

function clearTimedEffect(player, effectName) {
  const effect = player.effects[effectName];
  if (effect.timerId) window.clearInterval(effect.timerId);
  effect.timerId = null;
  effect.active = false;
  effect.remaining = 0;

  if (effectName === "slow") {
    state.speed = Math.max(SETTINGS.minSpeed, state.speed - SETTINGS.slowDelay);
    clearLoop();
    scheduleLoop();
  }

  updatePowerupTimer();
  applyVisualEffects();
}

function resetActiveEffects() {
  state.players.forEach((player) => {
    Object.keys(player.effects).forEach((effectName) => clearTimedEffect(player, effectName));
  });
  elements.powerupTimer.classList.add("is-hidden");
}

function updatePowerupTimer(player, effectName) {
  const activeEffects = state.players.flatMap((currentPlayer) => {
    return Object.entries(currentPlayer.effects)
      .filter(([, effect]) => effect.active)
      .map(([name, effect]) => `${currentPlayer.label} ${POWERUP_META[name].label}: ${effect.remaining}`);
  });

  if (activeEffects.length === 0) {
    elements.powerupTimer.classList.add("is-hidden");
    return;
  }

  elements.powerupTimer.textContent = activeEffects[activeEffects.length - 1];
  elements.powerupTimer.classList.remove("is-hidden");

  if (player && effectName) {
    elements.powerupTimer.textContent = `${player.label} ${POWERUP_META[effectName].label}: ${player.effects[effectName].remaining}`;
  }
}

function applyVisualEffects() {
  const hasSlow = state.players.some((player) => player.effects.slow.active);
  const hasGhost = state.players.some((player) => player.effects.ghost.active);
  canvas.classList.toggle("effect-slow", hasSlow);
  canvas.classList.toggle("effect-ghost", hasGhost && !hasSlow);
}

function randomOpenTile() {
  for (let attempt = 0; attempt < SETTINGS.maxPlacementAttempts; attempt += 1) {
    const tile = {
      x: Math.floor(Math.random() * tileCount),
      y: Math.floor(Math.random() * tileCount)
    };

    if (isTileOpen(tile)) return tile;
  }

  return null;
}

function isTileOpen(tile) {
  if (!tile) return false;
  if (state.food && sameTile(state.food, tile)) return false;
  if (state.players.some((player) => player.body.some((segment) => sameTile(segment, tile)))) return false;
  if (state.obstacles.some((obstacle) => sameTile(obstacle, tile))) return false;
  if (state.powerups.some((powerup) => sameTile(powerup, tile))) return false;
  return true;
}

function sameTile(a, b) {
  return a && b && a.x === b.x && a.y === b.y;
}

function wrapTile(value) {
  return (value + tileCount) % tileCount;
}

function getPlayer(id) {
  return state.players.find((player) => player.id === id);
}

function endGame() {
  if (state.gameOver) return;
  clearLoop();
  state.gameOver = true;
  state.phase = "game-over";
  updateHighScore();
  resetActiveEffects();
  updateHud();

  elements.gameOverMessage.textContent = state.winner || "Game Over";
  elements.gameOverScreen.classList.remove("is-hidden");
  elements.pauseOverlay.classList.add("is-hidden");
  elements.mobileControls.classList.add("is-hidden");
}

function updateHighScore() {
  const topScore = state.players.length ? Math.max(...state.players.map((player) => player.score)) : 0;
  if (topScore > state.highScore) {
    state.highScore = topScore;
    localStorage.setItem("snakeHighScore", String(state.highScore));
  }
}

function togglePause() {
  if (state.phase !== "playing" || state.gameOver || !state.started) return;
  state.paused = !state.paused;
  elements.pauseOverlay.classList.toggle("is-hidden", !state.paused);

  if (state.paused) {
    clearLoop();
  } else {
    scheduleLoop();
  }
}

function resumeGame() {
  if (!state.paused) return;
  state.paused = false;
  elements.pauseOverlay.classList.add("is-hidden");
  scheduleLoop();
}

function updateHud() {
  const player1 = getPlayer(1);
  const player2 = getPlayer(2);
  elements.score.textContent = `Score: ${player1 ? player1.score : 0}`;
  elements.score2.textContent = `Player 2 Score: ${player2 ? player2.score : 0}`;
  elements.score2.classList.toggle("is-hidden", state.mode !== "multi" || state.phase === "menu");
  elements.level.textContent = `Level: ${state.level}`;
  elements.highScore.textContent = `High Score: ${state.highScore}`;
}

function updateMobileControls() {
  const showControls = window.matchMedia("(pointer: coarse), (max-width: 700px)").matches;
  const isPlaying = state.phase === "playing" && !state.gameOver;
  elements.mobileControls.classList.toggle("is-hidden", !(showControls && isPlaying));
}

function showOnly(activeElement) {
  [elements.mainMenu, elements.skinSelector, canvas].forEach((element) => {
    element.classList.toggle("is-hidden", element !== activeElement);
  });
  elements.gameOverScreen.classList.add("is-hidden");
  elements.pauseOverlay.classList.add("is-hidden");
}

function changeBackground() {
  const color = BACKGROUNDS[state.level % BACKGROUNDS.length];
  document.body.style.background = `linear-gradient(to bottom right, ${color}, #020204)`;
}

function playSound(sound) {
  sound.currentTime = 0;
  sound.play().catch(() => {
    /* Browsers may block audio until the first user gesture. */
  });
}

function draw() {
  ctx.clearRect(0, 0, SETTINGS.canvasSize, SETTINGS.canvasSize);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, SETTINGS.canvasSize, SETTINGS.canvasSize);

  drawObstacles();
  drawFood();
  drawPowerups();
  state.players.forEach(drawSnake);
}

function drawMenuPreview() {
  ctx.clearRect(0, 0, SETTINGS.canvasSize, SETTINGS.canvasSize);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, SETTINGS.canvasSize, SETTINGS.canvasSize);
}

function drawFood() {
  if (!state.food) return;
  ctx.fillStyle = "#ff3040";
  ctx.fillRect(
    state.food.x * SETTINGS.gridSize,
    state.food.y * SETTINGS.gridSize,
    SETTINGS.gridSize,
    SETTINGS.gridSize
  );
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(
    state.food.x * SETTINGS.gridSize + 6,
    state.food.y * SETTINGS.gridSize + 6,
    8,
    8
  );
}

function drawObstacles() {
  if (!state.options.obstacles) return;

  ctx.save();
  ctx.font = "bold 12px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  state.obstacles.forEach((obstacle) => {
    ctx.fillStyle = obstacle.hits > 0 ? "#5d1010" : "#d71920";
    ctx.fillRect(
      obstacle.x * SETTINGS.gridSize,
      obstacle.y * SETTINGS.gridSize,
      SETTINGS.gridSize,
      SETTINGS.gridSize
    );
    ctx.fillStyle = "#ffffff";
    ctx.fillText(
      "X",
      obstacle.x * SETTINGS.gridSize + SETTINGS.gridSize / 2,
      obstacle.y * SETTINGS.gridSize + SETTINGS.gridSize / 2
    );
  });

  ctx.restore();
}

function drawPowerups() {
  ctx.save();
  ctx.font = "bold 12px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  state.powerups.forEach((powerup) => {
    const meta = POWERUP_META[powerup.type];
    ctx.fillStyle = meta.color;
    ctx.fillRect(
      powerup.x * SETTINGS.gridSize,
      powerup.y * SETTINGS.gridSize,
      SETTINGS.gridSize,
      SETTINGS.gridSize
    );
    ctx.fillStyle = "#000000";
    ctx.fillText(
      meta.glyph,
      powerup.x * SETTINGS.gridSize + SETTINGS.gridSize / 2,
      powerup.y * SETTINGS.gridSize + SETTINGS.gridSize / 2
    );
  });

  ctx.restore();
}

function drawSnake(player) {
  player.body.forEach((segment, index) => {
    ctx.fillStyle = colorForSegment(player, index);
    ctx.fillRect(
      segment.x * SETTINGS.gridSize,
      segment.y * SETTINGS.gridSize,
      SETTINGS.gridSize,
      SETTINGS.gridSize
    );

    if (index === 0) drawSnakeFace(segment, player.direction);
  });
}

function colorForSegment(player, index) {
  if (player.effects.ghost.active && index % 2 === 0) return "#ffffff";

  const palette = SKINS[player.skin] || SKINS.default;
  if (palette.length === 1) return palette[0];
  return palette[index % palette.length];
}

function drawSnakeFace(segment, direction) {
  ctx.save();
  ctx.translate(
    segment.x * SETTINGS.gridSize + SETTINGS.gridSize / 2,
    segment.y * SETTINGS.gridSize + SETTINGS.gridSize / 2
  );

  let angle = 0;
  if (direction.x === -1) angle = Math.PI;
  if (direction.y === -1) angle = -Math.PI / 2;
  if (direction.y === 1) angle = Math.PI / 2;
  ctx.rotate(angle);

  ctx.fillStyle = "#000000";
  ctx.font = "12px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(":3", 0, 1);
  ctx.restore();
}

function boot() {
  bindEvents();
  updateOptionUi();
  updateHud();
  updateMobileControls();
  drawMenuPreview();
  window.addEventListener("resize", updateMobileControls);
}

boot();
