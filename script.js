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
  labelText: 'rgba(148, 163, 184, 0.55)',
};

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

function update(dt) {
  // Update simulation state here
}

function render() {
  drawBackground();
  drawBoundaries();

  ctx.fillStyle = COLORS.labelText;
  ctx.font = '500 15px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Game Area Ready', WORLD_WIDTH / 2, WORLD_HEIGHT / 2);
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
