'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const shell = canvas.parentElement;

// Fixed logical coordinate space so physics and boundaries stay consistent at any screen size.
const WORLD_WIDTH = 960;
const WORLD_HEIGHT = 600;
const WALL_PADDING = 20;
const GRID_STEP = 40;

const COLORS = {
  outerBg: '#0b1120',
  playfieldBg: '#131c31',
  gridLine: 'rgba(148, 163, 184, 0.06)',
  boundaryWall: 'rgba(148, 163, 184, 0.42)',
  floorAccent: '#38bdf8',
  cornerMark: 'rgba(56, 189, 248, 0.65)',
  playerFillLight: '#7dd3fc',
  playerFillDark: '#0284c7',
  playerStroke: '#e0f2fe',
  playerCollideStroke: '#fbbf24',
  playerGlow: 'rgba(56, 189, 248, 0.28)',
};

const PLAYER_RADIUS = 24;

// Playable area inside the outer wall margin (used for future collision/clamping).
const bounds = Object.freeze({
  left: WALL_PADDING,
  right: WORLD_WIDTH - WALL_PADDING,
  top: WALL_PADDING,
  bottom: WORLD_HEIGHT - WALL_PADDING,
  width: WORLD_WIDTH - WALL_PADDING * 2,
  height: WORLD_HEIGHT - WALL_PADDING * 2,
});

const view = {
  displayWidth: WORLD_WIDTH,
  displayHeight: WORLD_HEIGHT,
  scale: 1,
  dpr: 1,
};

// Main movable game object (position, size, velocity, and collision properties).
const player = {
  // Position (center in logical world coordinates)
  x: WORLD_WIDTH / 2,
  y: WORLD_HEIGHT / 2,

  // Size
  radius: PLAYER_RADIUS,
  width: PLAYER_RADIUS * 2,
  height: PLAYER_RADIUS * 2,

  // Velocity (world pixels per second)
  vx: 0,
  vy: 0,

  // Collision properties
  collision: {
    shape: 'circle',
    enabled: true,
    restitution: 0.72,
    friction: 0.98,
    layer: 'player',
    isColliding: false,
    walls: {
      left: false,
      right: false,
      top: false,
      bottom: false,
    },
    getBounds() {
      return {
        left: player.x - player.radius,
        right: player.x + player.radius,
        top: player.y - player.radius,
        bottom: player.y + player.radius,
      };
    },
  },
};

let lastTime = 0;

function resizeCanvas() {
  const styles = getComputedStyle(shell);
  const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
  const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);

  const availWidth = Math.max(1, shell.clientWidth - padX);
  const availHeight = Math.max(1, shell.clientHeight - padY);

  const scale = Math.min(availWidth / WORLD_WIDTH, availHeight / WORLD_HEIGHT);
  const displayWidth = Math.max(1, Math.floor(WORLD_WIDTH * scale));
  const displayHeight = Math.max(1, Math.floor(WORLD_HEIGHT * scale));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  view.scale = scale;
  view.displayWidth = displayWidth;
  view.displayHeight = displayHeight;
  view.dpr = dpr;

  canvas.style.width = `${displayWidth}px`;
  canvas.style.height = `${displayHeight}px`;

  canvas.width = Math.max(1, Math.floor(displayWidth * dpr));
  canvas.height = Math.max(1, Math.floor(displayHeight * dpr));

  const totalScaleX = canvas.width / WORLD_WIDTH;
  const totalScaleY = canvas.height / WORLD_HEIGHT;
  ctx.setTransform(totalScaleX, 0, 0, totalScaleY, 0, 0);
}

/**
 * Convert viewport pointer coordinates (clientX, clientY) into logical world coordinates.
 */
function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * WORLD_WIDTH,
    y: ((clientY - rect.top) / rect.height) * WORLD_HEIGHT,
  };
}

function drawBackground() {
  // Frame margin around the playable region
  ctx.fillStyle = COLORS.outerBg;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Clean playable area fill
  const bgGradient = ctx.createLinearGradient(0, bounds.top, 0, bounds.bottom);
  bgGradient.addColorStop(0, '#16213a');
  bgGradient.addColorStop(1, COLORS.playfieldBg);
  ctx.fillStyle = bgGradient;
  ctx.fillRect(bounds.left, bounds.top, bounds.width, bounds.height);

  // Subtle background grid inside playable bounds
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.left, bounds.top, bounds.width, bounds.height);
  ctx.clip();

  ctx.strokeStyle = COLORS.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();

  for (let x = bounds.left + GRID_STEP; x < bounds.right; x += GRID_STEP) {
    ctx.moveTo(x + 0.5, bounds.top);
    ctx.lineTo(x + 0.5, bounds.bottom);
  }
  for (let y = bounds.top + GRID_STEP; y < bounds.bottom; y += GRID_STEP) {
    ctx.moveTo(bounds.left, y + 0.5);
    ctx.lineTo(bounds.right, y + 0.5);
  }

  ctx.stroke();
  ctx.restore();
}

function drawBoundaries() {
  // Outer wall border around playable area
  ctx.strokeStyle = COLORS.boundaryWall;
  ctx.lineWidth = 2;
  ctx.strokeRect(bounds.left, bounds.top, bounds.width, bounds.height);

  // Slightly accented floor line so the bottom boundary is immediately clear
  ctx.strokeStyle = COLORS.floorAccent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bounds.left, bounds.bottom);
  ctx.lineTo(bounds.right, bounds.bottom);
  ctx.stroke();

  // Minimal corner ticks for crisp framing
  const tick = 14;
  ctx.strokeStyle = COLORS.cornerMark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(bounds.left, bounds.top + tick);
  ctx.lineTo(bounds.left, bounds.top);
  ctx.lineTo(bounds.left + tick, bounds.top);
  // Top-right
  ctx.moveTo(bounds.right - tick, bounds.top);
  ctx.lineTo(bounds.right, bounds.top);
  ctx.lineTo(bounds.right, bounds.top + tick);
  // Bottom-left
  ctx.moveTo(bounds.left, bounds.bottom - tick);
  ctx.lineTo(bounds.left, bounds.bottom);
  ctx.lineTo(bounds.left + tick, bounds.bottom);
  // Bottom-right
  ctx.moveTo(bounds.right - tick, bounds.bottom);
  ctx.lineTo(bounds.right, bounds.bottom);
  ctx.lineTo(bounds.right, bounds.bottom - tick);
  ctx.stroke();
}

function resolveBoundaryCollisions(entity) {
  const { collision, radius } = entity;
  collision.walls.left = false;
  collision.walls.right = false;
  collision.walls.top = false;
  collision.walls.bottom = false;
  collision.isColliding = false;

  if (!collision.enabled) return;

  if (entity.x - radius < bounds.left) {
    entity.x = bounds.left + radius;
    entity.vx = Math.abs(entity.vx) * collision.restitution;
    collision.walls.left = true;
  } else if (entity.x + radius > bounds.right) {
    entity.x = bounds.right - radius;
    entity.vx = -Math.abs(entity.vx) * collision.restitution;
    collision.walls.right = true;
  }

  if (entity.y - radius < bounds.top) {
    entity.y = bounds.top + radius;
    entity.vy = Math.abs(entity.vy) * collision.restitution;
    collision.walls.top = true;
  } else if (entity.y + radius > bounds.bottom) {
    entity.y = bounds.bottom - radius;
    entity.vy = -Math.abs(entity.vy) * collision.restitution;
    entity.vx *= collision.friction;
    collision.walls.bottom = true;
  }

  collision.isColliding =
    collision.walls.left ||
    collision.walls.right ||
    collision.walls.top ||
    collision.walls.bottom;
}

function drawPlayer(entity) {
  const { x, y, radius, collision } = entity;

  ctx.save();

  // Soft glow / shadow around sprite
  ctx.shadowColor = COLORS.playerGlow;
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;

  // Radial-shaded circular 2D sprite
  const bodyGradient = ctx.createRadialGradient(
    x - radius * 0.3,
    y - radius * 0.35,
    radius * 0.15,
    x,
    y,
    radius
  );
  bodyGradient.addColorStop(0, COLORS.playerFillLight);
  bodyGradient.addColorStop(1, COLORS.playerFillDark);

  ctx.fillStyle = bodyGradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Crisp outer rim (highlights on boundary collision)
  ctx.strokeStyle = collision.isColliding
    ? COLORS.playerCollideStroke
    : COLORS.playerStroke;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle specular highlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.ellipse(
    x - radius * 0.3,
    y - radius * 0.35,
    radius * 0.24,
    radius * 0.13,
    -Math.PI / 5,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Center dot indicating exact position / anchor point
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.beginPath();
  ctx.arc(x, y, 3, 0, Math.PI * 2);
  ctx.fill();
}

function update(dt) {
  // Move entity using current velocity
  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Keep entity inside game area boundaries
  resolveBoundaryCollisions(player);
}

function render() {
  drawBackground();
  drawBoundaries();
  drawPlayer(player);
}

function loop(timestamp) {
  const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0;
  lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

const resizeObserver = new ResizeObserver(resizeCanvas);
resizeObserver.observe(shell);
window.addEventListener('resize', resizeCanvas);

resizeCanvas();
requestAnimationFrame(loop);
