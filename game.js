const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const startOverlay = document.getElementById("startOverlay");
const startButton = document.getElementById("startButton");
const fireButton = document.getElementById("fireButton");
const pauseButton = document.getElementById("pauseButton");
const resetButton = document.getElementById("resetButton");
const scoreValue = document.getElementById("scoreValue");
const loveValue = document.getElementById("loveValue");
const bestValue = document.getElementById("bestValue");
const timeValue = document.getElementById("timeValue");
const messageBox = document.getElementById("messageBox");

const WORLD = { width: 960, height: 640 };
const FIRE = { cooldown: 1.2, duration: 0.42, range: 190, halfWidth: 58 };
const keys = new Set();
const pointer = { active: false, x: WORLD.width / 2, y: WORLD.height / 2 };

let bestScore = Number(localStorage.getItem("nana-best-score") || 0);
let game;
let lastTime = 0;
let animationId = 0;

bestValue.textContent = bestScore;

const messages = {
  idle: "Ready for Nana.",
  start: "Nana is on the trail.",
  treat: "Treat found. Nana approves.",
  flower: "A little flower for Nana.",
  puddle: "Shake it off, sweet Nana.",
  fire: "Nana dried the trail.",
  dragon: "A little dragon startled Nana.",
  dragonFire: "Nana sent the dragon fluttering away.",
  win: "Nana's trail is full of treats and love.",
  over: "Nana can rest now. Another run is waiting."
};

function createGame() {
  return {
    running: false,
    paused: false,
    ended: false,
    score: 0,
    love: 3,
    time: 60,
    elapsed: 0,
    spawnTreat: 0,
    spawnPuddle: 0,
    spawnFlower: 0,
    spawnDragon: 3,
    dog: {
      x: WORLD.width * 0.5,
      y: WORLD.height * 0.56,
      vx: 0,
      vy: 0,
      radius: 26,
      speed: 280,
      stride: 0,
      invincible: 0,
      facing: 1
    },
    fireActive: 0,
    fireCooldown: 0,
    fireDirection: 1,
    treats: [],
    puddles: [],
    flowers: [],
    dragons: [],
    confetti: [],
    grasses: makeGrass()
  };
}

function makeGrass() {
  const blades = [];
  for (let i = 0; i < 160; i += 1) {
    blades.push({
      x: Math.random() * WORLD.width,
      y: 170 + Math.random() * (WORLD.height - 190),
      h: 8 + Math.random() * 22,
      tilt: -7 + Math.random() * 14,
      color: Math.random() > 0.56 ? "#5f994f" : "#79a95e"
    });
  }
  return blades;
}

function resetGame(startNow = false) {
  game = createGame();
  updateHud();
  setMessage(startNow ? messages.start : messages.idle);
  if (startNow) {
    startGame();
  } else {
    startOverlay.classList.remove("is-hidden");
  }
}

function startGame() {
  if (game.ended) resetGame(false);
  game.running = true;
  game.paused = false;
  startOverlay.classList.add("is-hidden");
  pauseButton.textContent = "||";
  setMessage(messages.start);
}

function togglePause() {
  if (!game.running || game.ended) return;
  game.paused = !game.paused;
  pauseButton.textContent = game.paused ? ">" : "||";
  setMessage(game.paused ? "Nana is catching her breath." : messages.start);
}

function setMessage(text) {
  messageBox.textContent = text;
}

function updateHud() {
  scoreValue.textContent = game.score;
  loveValue.textContent = game.love;
  bestValue.textContent = bestScore;
  timeValue.textContent = Math.max(0, Math.ceil(game.time));
  const cooling = game.fireCooldown > 0 && game.fireActive <= 0;
  fireButton.disabled = cooling;
  fireButton.style.setProperty("--cooldown", String(game.fireCooldown / FIRE.cooldown));
}

function spawnItem(list, kind) {
  const margin = 58;
  const item = {
    x: margin + Math.random() * (WORLD.width - margin * 2),
    y: 190 + Math.random() * (WORLD.height - 230),
    radius: kind === "puddle" ? 28 : 20,
    phase: Math.random() * Math.PI * 2,
    kind
  };
  list.push(item);
}

function update(dt) {
  if (!game.running || game.paused || game.ended) return;

  game.elapsed += dt;
  game.time -= dt;
  game.spawnTreat -= dt;
  game.spawnPuddle -= dt;
  game.spawnFlower -= dt;
  game.spawnDragon -= dt;
  game.dog.invincible = Math.max(0, game.dog.invincible - dt);
  game.fireActive = Math.max(0, game.fireActive - dt);
  game.fireCooldown = Math.max(0, game.fireCooldown - dt);

  if (game.spawnTreat <= 0) {
    spawnItem(game.treats, "treat");
    game.spawnTreat = 0.74 + Math.random() * 0.62;
  }

  if (game.spawnPuddle <= 0) {
    spawnItem(game.puddles, "puddle");
    game.spawnPuddle = Math.max(0.86, 1.9 - game.elapsed * 0.012) + Math.random() * 0.7;
  }

  if (game.spawnFlower <= 0) {
    spawnItem(game.flowers, "flower");
    game.spawnFlower = 6 + Math.random() * 5;
  }

  if (game.spawnDragon <= 0) {
    spawnDragon();
    game.spawnDragon = Math.max(3.2, 7 - game.elapsed * 0.018) + Math.random() * 2.8;
  }

  updateDog(dt);
  updateDragons(dt);
  if (game.fireActive > 0) dryPuddlesWithFire();
  checkCollisions();
  updateConfetti(dt);
  trimWorld();

  if (game.time <= 0) finishGame(true);
  if (game.love <= 0) finishGame(false);

  updateHud();
}

function updateDog(dt) {
  const dog = game.dog;
  let dx = 0;
  let dy = 0;

  if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
  if (keys.has("arrowright") || keys.has("d")) dx += 1;
  if (keys.has("arrowup") || keys.has("w")) dy -= 1;
  if (keys.has("arrowdown") || keys.has("s")) dy += 1;

  if (pointer.active) {
    const px = pointer.x - dog.x;
    const py = pointer.y - dog.y;
    const distance = Math.hypot(px, py);
    if (distance > 10) {
      dx += px / distance;
      dy += py / distance;
    }
  }

  const length = Math.hypot(dx, dy) || 1;
  const targetVx = (dx / length) * dog.speed;
  const targetVy = (dy / length) * dog.speed;

  dog.vx += (targetVx - dog.vx) * Math.min(1, dt * 9);
  dog.vy += (targetVy - dog.vy) * Math.min(1, dt * 9);
  dog.x += dog.vx * dt;
  dog.y += dog.vy * dt;
  dog.x = clamp(dog.x, dog.radius + 10, WORLD.width - dog.radius - 10);
  dog.y = clamp(dog.y, 162 + dog.radius, WORLD.height - dog.radius - 12);

  if (Math.abs(dog.vx) > 30) {
    dog.facing = dog.vx < 0 ? -1 : 1;
  }

  if (Math.hypot(dog.vx, dog.vy) > 8) {
    dog.stride += dt * 10;
  }
}

function spawnDragon() {
  const direction = Math.random() > 0.5 ? 1 : -1;
  const y = 205 + Math.random() * (WORLD.height - 280);
  game.dragons.push({
    x: direction > 0 ? -60 : WORLD.width + 60,
    y,
    baseY: y,
    vx: direction * (72 + Math.random() * 54),
    radius: 24,
    phase: Math.random() * Math.PI * 2,
    direction
  });
}

function updateDragons(dt) {
  game.dragons.forEach((dragon) => {
    dragon.x += dragon.vx * dt;
    dragon.y = dragon.baseY + Math.sin(game.elapsed * 4 + dragon.phase) * 16;
  });
}

function triggerFire() {
  if (!game.running || game.ended) startGame();
  if (game.paused || game.fireCooldown > 0) return;

  game.fireActive = FIRE.duration;
  game.fireCooldown = FIRE.cooldown;
  game.fireDirection = game.dog.facing;
  setMessage(messages.fire);
  dryPuddlesWithFire();
  burst(game.dog.x + game.fireDirection * 42, game.dog.y - 10, "#e76f51", 14);
}

function dryPuddlesWithFire() {
  const dog = game.dog;
  let dried = 0;
  let dragonsChased = 0;

  for (let i = game.puddles.length - 1; i >= 0; i -= 1) {
    const puddle = game.puddles[i];
    const ahead = (puddle.x - dog.x) * game.fireDirection;
    const vertical = Math.abs(puddle.y - (dog.y - 4));
    const coneWidth = FIRE.halfWidth + ahead * 0.24;

    if (ahead > 22 && ahead < FIRE.range && vertical < coneWidth) {
      game.puddles.splice(i, 1);
      game.score += 5;
      dried += 1;
      burst(puddle.x, puddle.y, "#f2c14e", 9);
    }
  }

  for (let i = game.dragons.length - 1; i >= 0; i -= 1) {
    const dragon = game.dragons[i];
    const ahead = (dragon.x - dog.x) * game.fireDirection;
    const vertical = Math.abs(dragon.y - (dog.y - 8));
    const coneWidth = FIRE.halfWidth + ahead * 0.28;

    if (ahead > 18 && ahead < FIRE.range + 36 && vertical < coneWidth) {
      game.dragons.splice(i, 1);
      game.score += 15;
      dragonsChased += 1;
      burst(dragon.x, dragon.y, "#6ec96f", 12);
      burst(dragon.x, dragon.y - 8, "#f2c14e", 8);
    }
  }

  if (dragonsChased > 0) {
    setMessage(messages.dragonFire);
  } else if (dried > 0) {
    setMessage(messages.fire);
  }
}

function checkCollisions() {
  const dog = game.dog;
  collectFrom(game.treats, (item) => {
    game.score += 10;
    setMessage(messages.treat);
    burst(item.x, item.y, "#f2c14e", 8);
  });

  collectFrom(game.flowers, (item) => {
    game.score += 25;
    game.love = Math.min(5, game.love + 1);
    setMessage(messages.flower);
    burst(item.x, item.y, "#8f4a70", 12);
  });

  if (dog.invincible <= 0) {
    for (let i = game.puddles.length - 1; i >= 0; i -= 1) {
      const item = game.puddles[i];
      if (distance(dog, item) < dog.radius + item.radius * 0.64) {
        game.puddles.splice(i, 1);
        game.love -= 1;
        dog.invincible = 1.1;
        setMessage(messages.puddle);
        burst(item.x, item.y, "#4e8fa8", 10);
      }
    }

    for (let i = game.dragons.length - 1; i >= 0; i -= 1) {
      const item = game.dragons[i];
      if (distance(dog, item) < dog.radius + item.radius * 0.72) {
        game.dragons.splice(i, 1);
        game.love -= 1;
        dog.invincible = 1.1;
        setMessage(messages.dragon);
        burst(item.x, item.y, "#6ec96f", 10);
      }
    }
  }
}

function collectFrom(list, onCollect) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i];
    if (distance(game.dog, item) < game.dog.radius + item.radius) {
      list.splice(i, 1);
      onCollect(item);
    }
  }
}

function updateConfetti(dt) {
  for (let i = game.confetti.length - 1; i >= 0; i -= 1) {
    const bit = game.confetti[i];
    bit.life -= dt;
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
    bit.vy += 180 * dt;
    if (bit.life <= 0) game.confetti.splice(i, 1);
  }
}

function trimWorld() {
  const ageOut = (item) => item.y < WORLD.height + 80;
  game.treats = game.treats.filter(ageOut).slice(-20);
  game.puddles = game.puddles.filter(ageOut).slice(-14);
  game.flowers = game.flowers.filter(ageOut).slice(-5);
  game.dragons = game.dragons
    .filter((dragon) => dragon.x > -100 && dragon.x < WORLD.width + 100)
    .slice(-4);
}

function finishGame(won) {
  game.ended = true;
  game.running = false;
  bestScore = Math.max(bestScore, game.score);
  localStorage.setItem("nana-best-score", String(bestScore));
  setMessage(won ? messages.win : messages.over);
  startButton.textContent = "Again";
  startOverlay.classList.remove("is-hidden");
  updateHud();
  burst(game.dog.x, game.dog.y - 18, won ? "#e76f51" : "#f2c14e", 30);
}

function burst(x, y, color, count) {
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 80 + Math.random() * 160;
    game.confetti.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      color,
      life: 0.45 + Math.random() * 0.55,
      size: 3 + Math.random() * 5
    });
  }
}

function draw() {
  drawBackground();
  drawItems();
  drawDog(game.dog);
  drawFire();
  drawConfetti();

  if (game.paused) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    drawCenterText("Paused");
  }
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  gradient.addColorStop(0, "#bfe8f5");
  gradient.addColorStop(0.27, "#d7edcf");
  gradient.addColorStop(0.28, "#86b96f");
  gradient.addColorStop(1, "#628f52");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
  drawCloud(150, 74, 1);
  drawCloud(700, 92, 0.78);
  drawCloud(450, 44, 0.58);

  ctx.fillStyle = "#436a45";
  ctx.beginPath();
  ctx.moveTo(0, 170);
  ctx.bezierCurveTo(160, 124, 288, 172, 430, 142);
  ctx.bezierCurveTo(588, 106, 740, 152, 960, 126);
  ctx.lineTo(960, 190);
  ctx.lineTo(0, 190);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 247, 210, 0.34)";
  ctx.beginPath();
  ctx.ellipse(WORLD.width / 2, WORLD.height + 40, 260, 420, 0, 0, Math.PI * 2);
  ctx.fill();

  game.grasses.forEach((blade) => {
    ctx.strokeStyle = blade.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(blade.x, blade.y);
    ctx.quadraticCurveTo(blade.x + blade.tilt, blade.y - blade.h * 0.6, blade.x + blade.tilt * 0.4, blade.y - blade.h);
    ctx.stroke();
  });

  drawBlanket();
}

function drawCloud(x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.ellipse(-38, 10, 38, 20, 0, 0, Math.PI * 2);
  ctx.ellipse(0, 0, 46, 27, 0, 0, Math.PI * 2);
  ctx.ellipse(43, 12, 34, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBlanket() {
  ctx.save();
  ctx.translate(84, 532);
  ctx.rotate(-0.07);
  ctx.fillStyle = "#e76f51";
  roundRect(-54, -30, 108, 60, 8);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
  ctx.lineWidth = 5;
  for (let x = -34; x <= 34; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, -30);
    ctx.lineTo(x, 30);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-54, 0);
  ctx.lineTo(54, 0);
  ctx.stroke();
  ctx.restore();
}

function drawItems() {
  game.puddles.forEach(drawPuddle);
  game.dragons.forEach(drawDragon);
  game.treats.forEach(drawTreat);
  game.flowers.forEach(drawFlower);
}

function drawTreat(item) {
  const bob = Math.sin(game.elapsed * 4 + item.phase) * 4;
  ctx.save();
  ctx.translate(item.x, item.y + bob);
  ctx.rotate(Math.sin(game.elapsed * 2 + item.phase) * 0.08);
  ctx.fillStyle = "#b36b33";
  roundRect(-18, -11, 36, 22, 10);
  ctx.fill();
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath();
  ctx.arc(-7, -1, 3, 0, Math.PI * 2);
  ctx.arc(7, 2, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPuddle(item) {
  const wobble = Math.sin(game.elapsed * 3 + item.phase) * 3;
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.fillStyle = "rgba(42, 116, 148, 0.86)";
  ctx.beginPath();
  ctx.ellipse(0, 0, item.radius + wobble, item.radius * 0.55, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(199, 236, 243, 0.68)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, item.radius * 0.74, item.radius * 0.34, 0.08, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(212, 239, 244, 0.48)";
  ctx.beginPath();
  ctx.ellipse(-8, -4, 12, 4, -0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDragon(dragon) {
  const flap = Math.sin(game.elapsed * 12 + dragon.phase);

  ctx.save();
  ctx.translate(dragon.x, dragon.y);
  ctx.scale(dragon.direction, 1);

  ctx.fillStyle = "rgba(40, 55, 45, 0.16)";
  ctx.beginPath();
  ctx.ellipse(0, 24, 25, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#5ca65c";
  ctx.beginPath();
  ctx.ellipse(0, 2, 25, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#77c46f";
  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.quadraticCurveTo(-28, -34 - flap * 7, -38, -4);
  ctx.quadraticCurveTo(-24, -2, -8, 9);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -4);
  ctx.quadraticCurveTo(28, -34 + flap * 7, 38, -4);
  ctx.quadraticCurveTo(24, -2, 8, 9);
  ctx.fill();

  ctx.fillStyle = "#4d8f50";
  ctx.beginPath();
  ctx.moveTo(-23, 0);
  ctx.quadraticCurveTo(-47, -12, -54, 10);
  ctx.quadraticCurveTo(-38, 5, -24, 9);
  ctx.fill();

  ctx.fillStyle = "#7bd174";
  ctx.beginPath();
  ctx.arc(23, -5, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f2c14e";
  ctx.beginPath();
  ctx.moveTo(18, -17);
  ctx.lineTo(22, -29);
  ctx.lineTo(26, -17);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(27, -14);
  ctx.lineTo(36, -22);
  ctx.lineTo(33, -10);
  ctx.fill();

  ctx.fillStyle = "#241c18";
  ctx.beginPath();
  ctx.arc(27, -7, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#356f40";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(33, 0);
  ctx.quadraticCurveTo(43, 3, 47, 11);
  ctx.stroke();

  ctx.restore();
}

function drawFlower(item) {
  const pulse = 1 + Math.sin(game.elapsed * 5 + item.phase) * 0.08;
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.scale(pulse, pulse);
  ctx.strokeStyle = "#3f7a45";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 18);
  ctx.lineTo(0, 3);
  ctx.stroke();
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI * 2 * i) / 6;
    ctx.fillStyle = i % 2 ? "#8f4a70" : "#e76f51";
    ctx.beginPath();
    ctx.ellipse(Math.cos(angle) * 9, Math.sin(angle) * 9 - 8, 7, 11, angle, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath();
  ctx.arc(0, -8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDog(dog) {
  const stride = Math.sin(dog.stride);
  const blink = dog.invincible > 0 && Math.floor(game.elapsed * 16) % 2 === 0;
  if (blink) return;

  ctx.save();
  ctx.translate(dog.x, dog.y);
  const direction = dog.facing;
  ctx.scale(direction, 1);

  ctx.fillStyle = "rgba(40, 55, 45, 0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 30, 44, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#c8aa8d";
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-35, 8);
  ctx.quadraticCurveTo(-59, -8, -48, -30 - stride * 3);
  ctx.stroke();

  ctx.strokeStyle = "#ead8c4";
  ctx.lineWidth = 11;
  [-22, 22].forEach((x, index) => {
    ctx.beginPath();
    ctx.moveTo(x, 17);
    ctx.lineTo(x + (index ? stride : -stride) * 4, 39);
    ctx.stroke();
  });

  ctx.fillStyle = "#cfad8a";
  ctx.beginPath();
  ctx.ellipse(0, 5, 42, 28, 0, 0, Math.PI * 2);
  ctx.fill();

  drawFurPuffs([
    [-32, -2, 12],
    [-22, -16, 11],
    [-6, -22, 10],
    [10, -22, 11],
    [26, -14, 12],
    [34, 2, 11],
    [-25, 18, 10],
    [-7, 25, 9],
    [12, 24, 10],
    [29, 16, 9]
  ], "#dfc4a8");

  ctx.fillStyle = "#c4a07e";
  ctx.beginPath();
  ctx.ellipse(27, -8, 12, 30, -0.08, 0, Math.PI * 2);
  ctx.ellipse(-27, -8, 12, 30, 0.08, 0, Math.PI * 2);
  ctx.fill();

  drawFurPuffs([
    [-28, -27, 9],
    [-12, -38, 10],
    [4, -41, 11],
    [20, -35, 10],
    [31, -22, 9],
    [-33, -11, 9],
    [34, -9, 9]
  ], "#f2e4d2");

  ctx.fillStyle = "#eee0ce";
  ctx.beginPath();
  ctx.ellipse(0, -15, 29, 27, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#d7b799";
  ctx.beginPath();
  ctx.ellipse(0, -4, 19, 15, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#2a211d";
  ctx.beginPath();
  ctx.arc(-9, -19, 3.2, 0, Math.PI * 2);
  ctx.arc(9, -19, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#fff7df";
  ctx.beginPath();
  ctx.arc(-10, -20, 1, 0, Math.PI * 2);
  ctx.arc(8, -20, 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#2d211d";
  ctx.beginPath();
  ctx.ellipse(0, -8, 8, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#2d211d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.quadraticCurveTo(0, 1, -6, 3);
  ctx.moveTo(0, -5);
  ctx.quadraticCurveTo(0, 1, 6, 3);
  ctx.stroke();

  ctx.fillStyle = "#d98592";
  ctx.beginPath();
  ctx.ellipse(0, 9, 8, 13, 0, 0, Math.PI);
  ctx.fill();

  ctx.fillStyle = "#e58a62";
  ctx.beginPath();
  ctx.moveTo(-15, 11);
  ctx.lineTo(15, 11);
  ctx.lineTo(0, 25);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawFurPuffs(puffs, color) {
  ctx.fillStyle = color;
  puffs.forEach(([x, y, radius]) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawFire() {
  if (game.fireActive <= 0) return;

  const dog = game.dog;
  const direction = game.fireDirection;
  const progress = game.fireActive / FIRE.duration;
  const length = FIRE.range * (0.82 + Math.sin(game.elapsed * 32) * 0.08);
  const mouthX = dog.x + direction * 25;
  const mouthY = dog.y - 8;

  ctx.save();
  ctx.translate(mouthX, mouthY);
  ctx.scale(direction, 1);
  ctx.globalAlpha = 0.82 + progress * 0.18;

  const flame = ctx.createLinearGradient(0, 0, length, 0);
  flame.addColorStop(0, "rgba(255, 247, 214, 0.98)");
  flame.addColorStop(0.28, "rgba(242, 193, 78, 0.92)");
  flame.addColorStop(0.68, "rgba(231, 111, 81, 0.72)");
  flame.addColorStop(1, "rgba(156, 61, 37, 0)");

  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.moveTo(0, -12);
  ctx.bezierCurveTo(length * 0.28, -58, length * 0.78, -28, length, 0);
  ctx.bezierCurveTo(length * 0.74, 34, length * 0.28, 50, 0, 12);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 247, 214, 0.82)";
  ctx.beginPath();
  ctx.moveTo(3, -5);
  ctx.bezierCurveTo(length * 0.26, -24, length * 0.5, -8, length * 0.68, 3);
  ctx.bezierCurveTo(length * 0.44, 14, length * 0.2, 18, 3, 5);
  ctx.closePath();
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawConfetti() {
  game.confetti.forEach((bit) => {
    ctx.globalAlpha = Math.max(0, bit.life);
    ctx.fillStyle = bit.color;
    ctx.fillRect(bit.x, bit.y, bit.size, bit.size);
    ctx.globalAlpha = 1;
  });
}

function drawCenterText(text) {
  ctx.save();
  ctx.fillStyle = "#1d2630";
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, WORLD.width / 2, WORLD.height / 2);
  ctx.restore();
}

function roundRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function screenToWorld(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * WORLD.width,
    y: ((event.clientY - rect.top) / rect.height) * WORLD.height
  };
}

function loop(timestamp) {
  const dt = Math.min(0.033, (timestamp - lastTime) / 1000 || 0);
  lastTime = timestamp;
  update(dt);
  draw();
  animationId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", "a", "d", "w", "s"].includes(key)) {
    keys.add(key);
    event.preventDefault();
  }
  if (key === "f" || key === "shift") {
    triggerFire();
    event.preventDefault();
  }
  if (key === " " || key === "enter") {
    if (!game.running || game.ended) startGame();
    else togglePause();
    event.preventDefault();
  }
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});

canvas.addEventListener("pointerdown", (event) => {
  pointer.active = true;
  Object.assign(pointer, screenToWorld(event));
  canvas.setPointerCapture(event.pointerId);
  if (!game.running || game.ended) startGame();
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointer.active) return;
  Object.assign(pointer, screenToWorld(event));
});

canvas.addEventListener("pointerup", (event) => {
  pointer.active = false;
  canvas.releasePointerCapture(event.pointerId);
});

canvas.addEventListener("pointercancel", () => {
  pointer.active = false;
});

startButton.addEventListener("click", () => {
  resetGame(true);
});

fireButton.addEventListener("click", triggerFire);
pauseButton.addEventListener("click", togglePause);
resetButton.addEventListener("click", () => resetGame(false));

resetGame(false);
cancelAnimationFrame(animationId);
animationId = requestAnimationFrame(loop);
