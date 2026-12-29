'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const shell = canvas.parentElement;
const controlsBar = document.querySelector('.controls-bar');
const anchorButtonsContainer = document.getElementById('anchor-buttons');
const ropeLengthSlider = document.getElementById('rope-length-slider');
const ropeLengthValue = document.getElementById('rope-length-value');
const ropeShortenBtn = document.getElementById('rope-shorten-btn');
const ropeLengthenBtn = document.getElementById('rope-lengthen-btn');

// Fixed logical coordinate space so physics and boundaries stay consistent at any screen size.
const WORLD_WIDTH = 960;
const WORLD_HEIGHT = 600;
const WALL_PADDING = 20;
const GRID_STEP = 40;

const PLAYER_RADIUS = 24;
const ANCHOR_RADIUS = 9;
const ANCHOR_HIT_RADIUS = 24;
const ANCHOR_MARGIN = 26;
const ANCHOR_MOVE_SPEED = 320; // logical pixels / s when using A/D or ArrowLeft/ArrowRight
const ANCHOR_DRAG_THRESHOLD = 4; // px before a click becomes a drag move
const ANCHOR_MOUNT_SNAP_Y = 110; // draw a ceiling bracket stem when anchor is near the top wall

const GRAVITY = 980; // logical pixels / s^2
const AIR_DAMPING = 0.998; // per 60Hz tick
const PHYSICS_SUBSTEPS = 8;
const ROPE_LENGTH_MIN = 60;
const ROPE_LENGTH_MAX = 460;
const ROPE_LENGTH_DEFAULT = 230;
const ROPE_LENGTH_KEY_SPEED = 240; // logical pixels / s when holding keys or +/- buttons
const ROPE_REEL_SMOOTHNESS = 12; // exponential follow rate for smooth length transitions
const ROPE_MAX_REEL_SPEED = 360; // max logical pixels / s so the object stays smoothly connected
const ROPE_SEGMENTS = 18;
const ROPE_SOLVER_ITERATIONS = 10;
const MAX_RELEASE_SPEED = 1400;

const COLORS = {
  outerBg: '#0b1120',
  playfieldBg: '#131c31',
  gridLine: 'rgba(148, 163, 184, 0.06)',
  boundaryWall: 'rgba(148, 163, 184, 0.42)',
  floorAccent: '#38bdf8',
  cornerMark: 'rgba(56, 189, 248, 0.65)',
  radiusGuide: 'rgba(148, 163, 184, 0.12)',
  anchorPlate: '#334155',
  anchorPlateEdge: '#64748b',
  anchorInactiveRing: 'rgba(148, 163, 184, 0.5)',
  anchorInactiveHover: '#7dd3fc',
  anchorRing: '#e2e8f0',
  anchorPin: '#38bdf8',
  anchorGlow: 'rgba(56, 189, 248, 0.35)',
  ropeShadow: 'rgba(2, 6, 23, 0.55)',
  ropeSlack: '#94a3b8',
  ropeTaut: '#e2e8f0',
  ropeHighTension: '#38bdf8',
  playerFillLight: '#7dd3fc',
  playerFillDark: '#0284c7',
  playerStroke: '#e0f2fe',
  playerCollideStroke: '#fbbf24',
  playerGlow: 'rgba(56, 189, 248, 0.28)',
};

// Playable area inside the outer wall margin (used for collision/clamping).
const bounds = Object.freeze({
  left: WALL_PADDING,
  right: WORLD_WIDTH - WALL_PADDING,
  top: WALL_PADDING,
  bottom: WORLD_HEIGHT - WALL_PADDING,
  width: WORLD_WIDTH - WALL_PADDING * 2,
  height: WORLD_HEIGHT - WALL_PADDING * 2,
});

// Selectable and draggable anchor points across the game area.
const anchors = [
  { id: 1, x: 180, y: bounds.top + 88, radius: ANCHOR_RADIUS, pulse: 0 },
  { id: 2, x: 330, y: bounds.top + 60, radius: ANCHOR_RADIUS, pulse: 0 },
  { id: 3, x: WORLD_WIDTH / 2, y: bounds.top + 56, radius: ANCHOR_RADIUS, pulse: 0 },
  { id: 4, x: 630, y: bounds.top + 60, radius: ANCHOR_RADIUS, pulse: 0 },
  { id: 5, x: 780, y: bounds.top + 88, radius: ANCHOR_RADIUS, pulse: 0 },
];

const anchorButtons = [];
let activeAnchorIndex = 2;
let hoveredAnchorIndex = -1;

function getActiveAnchor() {
  return anchors[activeAnchorIndex];
}

const initialAnchor = getActiveAnchor();

// Main movable game object (position, size, velocity, and collision properties).
const player = {
  // Position (center in logical world coordinates)
  x: initialAnchor.x + Math.sin(0.62) * ROPE_LENGTH_DEFAULT,
  y: initialAnchor.y + Math.cos(0.62) * ROPE_LENGTH_DEFAULT,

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

// Core rope physics state connecting the active anchor to the movable object.
const rope = {
  anchor: initialAnchor,
  target: player,
  length: ROPE_LENGTH_DEFAULT,
  targetLength: ROPE_LENGTH_DEFAULT,
  reelVelocity: 0, // current rate of length change (px / s)
  minLength: ROPE_LENGTH_MIN,
  maxLength: ROPE_LENGTH_MAX,
  isTaut: true,
  tension: 0, // normalized 0..1 for subtle visual feedback
  nodes: [], // Verlet visual chain so the rope drapes naturally when slack
};

const drag = {
  mode: null, // 'player' | 'anchor' | null
  pointerId: null,
  anchorIndex: -1,
  targetX: 0,
  targetY: 0,
  startX: 0,
  startY: 0,
  offsetX: 0,
  offsetY: 0,
  moved: false,
  vx: 0,
  vy: 0,
};

const input = {
  keyShorten: false,
  keyLengthen: false,
  keyLeft: false,
  keyRight: false,
  btnShorten: false,
  btnLengthen: false,
};

const view = {
  displayWidth: WORLD_WIDTH,
  displayHeight: WORLD_HEIGHT,
  scale: 1,
  dpr: 1,
};

let lastTime = 0;

function initAnchorButtons() {
  anchorButtonsContainer.innerHTML = '';
  anchorButtons.length = 0;

  anchors.forEach((anchor, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'anchor-btn';
    btn.textContent = String(anchor.id);
    btn.setAttribute('aria-label', `Select anchor ${anchor.id}`);
    btn.title = `Select anchor ${anchor.id} (Key ${anchor.id})`;
    btn.addEventListener('click', () => selectAnchor(index));
    anchorButtonsContainer.appendChild(btn);
    anchorButtons.push(btn);
  });

  updateAnchorButtonsUI();
}

function updateAnchorButtonsUI() {
  anchorButtons.forEach((btn, index) => {
    const active = index === activeAnchorIndex;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function clampAnchorPosition(anchor, x, y) {
  anchor.x = Math.max(bounds.left + ANCHOR_MARGIN, Math.min(bounds.right - ANCHOR_MARGIN, x));
  anchor.y = Math.max(bounds.top + ANCHOR_MARGIN, Math.min(bounds.bottom - ANCHOR_MARGIN, y));
}

function initRopeNodes() {
  rope.nodes.length = 0;
  for (let i = 0; i <= ROPE_SEGMENTS; i++) {
    const t = i / ROPE_SEGMENTS;
    const x = rope.anchor.x + (player.x - rope.anchor.x) * t;
    const y = rope.anchor.y + (player.y - rope.anchor.y) * t;
    rope.nodes.push({ x, y, prevX: x, prevY: y });
  }
}

/**
 * Switches the rope to another anchor without teleporting the movable object.
 * If the new anchor is farther than current rope length, the rope latches at that
 * distance and smoothly reels back toward rope.targetLength.
 */
function selectAnchor(index) {
  if (index < 0 || index >= anchors.length) return;
  if (index === activeAnchorIndex) {
    anchors[index].pulse = 1;
    return;
  }

  activeAnchorIndex = index;
  const nextAnchor = anchors[index];
  rope.anchor = nextAnchor;
  nextAnchor.pulse = 1;

  const dist = Math.hypot(player.x - nextAnchor.x, player.y - nextAnchor.y);
  if (dist > rope.length) {
    rope.length = dist;
  }

  rope.isTaut = dist >= rope.length - 0.5;
  initRopeNodes();
  updateAnchorButtonsUI();
  updateRopeControlsUI();
}

function clampRopeLength(value) {
  return Math.max(rope.minLength, Math.min(rope.maxLength, value));
}

function updateRopeControlsUI() {
  const rounded = Math.round(rope.length);
  ropeLengthValue.textContent = `${rounded} px`;

  if (document.activeElement !== ropeLengthSlider) {
    ropeLengthSlider.value = String(Math.round(rope.targetLength));
  }

  const atMin = rope.targetLength <= rope.minLength + 0.5 && rope.length <= rope.minLength + 0.5;
  const atMax = rope.targetLength >= rope.maxLength - 0.5 && rope.length >= rope.maxLength - 0.5;

  if (atMin) input.btnShorten = false;
  if (atMax) input.btnLengthen = false;

  const shortening = input.keyShorten || input.btnShorten;
  const lengthening = input.keyLengthen || input.btnLengthen;
  ropeShortenBtn.classList.toggle('is-active', shortening && !lengthening);
  ropeLengthenBtn.classList.toggle('is-active', lengthening && !shortening);

  ropeShortenBtn.disabled = atMin;
  ropeLengthenBtn.disabled = atMax;
}

function setTargetRopeLength(newLength) {
  rope.targetLength = clampRopeLength(newLength);
  updateRopeControlsUI();
}

function setRopeLength(newLength, immediate = false) {
  const clamped = clampRopeLength(newLength);
  rope.targetLength = clamped;
  if (immediate) {
    rope.length = clamped;
    rope.reelVelocity = 0;
  }
  updateRopeControlsUI();
}

/**
 * Smoothly moves rope.length toward rope.targetLength with rate limiting
 * so sudden slider/wheel jumps or far anchor switches never teleport the object.
 */
function advanceRopeLength(dt) {
  if (dt <= 0) {
    rope.reelVelocity = 0;
    return;
  }

  const diff = rope.targetLength - rope.length;
  if (Math.abs(diff) < 0.05) {
    rope.reelVelocity = diff / dt;
    rope.length = rope.targetLength;
    return;
  }

  const maxSpeed = rope.length > rope.maxLength ? ROPE_MAX_REEL_SPEED * 1.35 : ROPE_MAX_REEL_SPEED;
  const easedStep = diff * (1 - Math.exp(-ROPE_REEL_SMOOTHNESS * dt));
  const maxStep = maxSpeed * dt;
  const step = Math.max(-maxStep, Math.min(maxStep, easedStep));

  const nextLength = rope.length + step;
  // Allow smoothly reeling down from a temporarily over-extended anchor switch
  if (nextLength > rope.maxLength && step < 0) {
    rope.length = Math.max(rope.minLength, nextLength);
  } else {
    rope.length = clampRopeLength(nextLength);
  }
  rope.reelVelocity = step / dt;
}

function resizeCanvas() {
  const shellStyles = getComputedStyle(shell);
  const padX = parseFloat(shellStyles.paddingLeft) + parseFloat(shellStyles.paddingRight);
  const padY = parseFloat(shellStyles.paddingTop) + parseFloat(shellStyles.paddingBottom);
  const gapY = parseFloat(shellStyles.rowGap || shellStyles.gap) || 0;
  const hudHeight = controlsBar ? controlsBar.offsetHeight : 0;

  const availWidth = Math.max(1, shell.clientWidth - padX);
  const availHeight = Math.max(1, shell.clientHeight - padY - hudHeight - gapY);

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

  if (controlsBar) {
    controlsBar.style.maxWidth = `${displayWidth}px`;
  }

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

function findAnchorAtPoint(x, y) {
  let closestIndex = -1;
  let closestDist = ANCHOR_HIT_RADIUS;

  for (let i = 0; i < anchors.length; i++) {
    const dist = Math.hypot(x - anchors[i].x, y - anchors[i].y);
    if (dist <= closestDist) {
      closestDist = dist;
      closestIndex = i;
    }
  }

  return closestIndex;
}

function clampPlayerToBounds(entity) {
  const { radius } = entity;
  entity.x = Math.max(bounds.left + radius, Math.min(bounds.right - radius, entity.x));
  entity.y = Math.max(bounds.top + radius, Math.min(bounds.bottom - radius, entity.y));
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

/**
 * Enforces an inextensible rope distance constraint: pulls freely when slack,
 * clamps distance and removes outward radial velocity relative to reel rate when taut.
 */
function resolveRopeConstraint(ropeState) {
  const entity = ropeState.target;
  const dx = entity.x - ropeState.anchor.x;
  const dy = entity.y - ropeState.anchor.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= ropeState.length || dist === 0) {
    ropeState.isTaut = false;
    ropeState.tension = 0;
    return;
  }

  ropeState.isTaut = true;

  const nx = dx / dist;
  const ny = dy / dist;

  // Project entity back onto the rope circle
  entity.x = ropeState.anchor.x + nx * ropeState.length;
  entity.y = ropeState.anchor.y + ny * ropeState.length;

  // Remove outward radial velocity relative to current reel rate so the entity stays smoothly connected
  const radialSpeed = entity.vx * nx + entity.vy * ny;
  const allowedRadialSpeed = ropeState.reelVelocity;
  if (radialSpeed > allowedRadialSpeed) {
    const excess = radialSpeed - allowedRadialSpeed;
    entity.vx -= excess * nx;
    entity.vy -= excess * ny;
  }

  // Approximate radial tension (gravity component + centripetal load) for visual feedback
  const gravityRadial = Math.max(0, GRAVITY * ny);
  const tangentialSpeedSq = entity.vx * entity.vx + entity.vy * entity.vy;
  const centripetal = tangentialSpeedSq / Math.max(1, ropeState.length);
  ropeState.tension = Math.min(1, (gravityRadial + centripetal) / (GRAVITY * 2.2));
}

function updateRopeVisualNodes(dt) {
  const nodes = rope.nodes;
  const count = nodes.length;
  const segmentLength = rope.length / (count - 1);
  const anchorPos = rope.anchor;

  if (rope.isTaut) {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const x = anchorPos.x + (player.x - anchorPos.x) * t;
      const y = anchorPos.y + (player.y - anchorPos.y) * t;
      nodes[i].x = x;
      nodes[i].y = y;
      nodes[i].prevX = x;
      nodes[i].prevY = y;
    }
    return;
  }

  // Verlet integration for slack rope drape
  const damping = Math.pow(0.985, dt * 60);
  const gravityStep = GRAVITY * dt * dt;

  for (let i = 1; i < count - 1; i++) {
    const n = nodes[i];
    const vx = (n.x - n.prevX) * damping;
    const vy = (n.y - n.prevY) * damping;
    n.prevX = n.x;
    n.prevY = n.y;
    n.x += vx;
    n.y += vy + gravityStep;
  }

  // Pin endpoints and solve segment length constraints
  for (let iter = 0; iter < ROPE_SOLVER_ITERATIONS; iter++) {
    nodes[0].x = anchorPos.x;
    nodes[0].y = anchorPos.y;
    nodes[count - 1].x = player.x;
    nodes[count - 1].y = player.y;

    for (let i = 0; i < count - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - segmentLength) / dist;

      const aPinned = i === 0;
      const bPinned = i + 1 === count - 1;

      if (!aPinned && !bPinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      } else if (aPinned && !bPinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!aPinned && bPinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      }
    }

    // Keep slack rope inside playable boundaries
    for (let i = 1; i < count - 1; i++) {
      const n = nodes[i];
      n.x = Math.max(bounds.left + 3, Math.min(bounds.right - 3, n.x));
      n.y = Math.max(bounds.top + 3, Math.min(bounds.bottom - 3, n.y));
    }
  }
}

function update(dt) {
  // Decay selection pulse animations on anchors
  for (let i = 0; i < anchors.length; i++) {
    if (anchors[i].pulse > 0) {
      anchors[i].pulse = Math.max(0, anchors[i].pulse - dt * 2.8);
    }
  }

  // Smooth continuous target adjustment when holding keys or +/- buttons
  const shortening = input.keyShorten || input.btnShorten;
  const lengthening = input.keyLengthen || input.btnLengthen;

  if (shortening !== lengthening) {
    const dir = lengthening ? 1 : -1;
    const baseLength =
      Math.sign(rope.targetLength - rope.length) === dir
        ? rope.targetLength
        : rope.length;
    rope.targetLength = clampRopeLength(baseLength + dir * ROPE_LENGTH_KEY_SPEED * dt);
  }

  if (drag.mode === 'player') {
    advanceRopeLength(dt);

    const prevX = player.x;
    const prevY = player.y;

    player.x = drag.targetX;
    player.y = drag.targetY;
    player.vx = 0;
    player.vy = 0;

    resolveRopeConstraint(rope);
    clampPlayerToBounds(player);
    resolveBoundaryCollisions(player);

    if (dt > 0) {
      const instVx = (player.x - prevX) / dt;
      const instVy = (player.y - prevY) / dt;
      drag.vx = drag.vx * 0.5 + instVx * 0.5;
      drag.vy = drag.vy * 0.5 + instVy * 0.5;
    }

    updateRopeControlsUI();
    updateRopeVisualNodes(dt);
    return;
  }

  const subDt = dt / PHYSICS_SUBSTEPS;
  const dampingFactor = Math.pow(AIR_DAMPING, subDt * 60);
  const activeAnchor = rope.anchor;

  const dragStartAnchorX = activeAnchor.x;
  const dragStartAnchorY = activeAnchor.y;
  const draggingActiveAnchor =
    drag.mode === 'anchor' && drag.moved && drag.anchorIndex === activeAnchorIndex;

  const moveAnchorDir = (input.keyRight ? 1 : 0) - (input.keyLeft ? 1 : 0);

  for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
    // Smoothly interpolate anchor motion across substeps so moving the anchor swings the object cleanly
    if (draggingActiveAnchor) {
      const t = (i + 1) / PHYSICS_SUBSTEPS;
      clampAnchorPosition(
        activeAnchor,
        dragStartAnchorX + (drag.targetX - dragStartAnchorX) * t,
        dragStartAnchorY + (drag.targetY - dragStartAnchorY) * t
      );
    } else if (moveAnchorDir !== 0) {
      clampAnchorPosition(
        activeAnchor,
        activeAnchor.x + moveAnchorDir * ANCHOR_MOVE_SPEED * subDt,
        activeAnchor.y
      );
    }

    advanceRopeLength(subDt);

    player.vy += GRAVITY * subDt;
    player.vx *= dampingFactor;
    player.vy *= dampingFactor;

    player.x += player.vx * subDt;
    player.y += player.vy * subDt;

    resolveRopeConstraint(rope);
    resolveBoundaryCollisions(player);
  }

  updateRopeControlsUI();
  updateRopeVisualNodes(dt);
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

  // Subtle background grid and active rope-length guide inside playable bounds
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

  // Faint dashed circle showing current active rope reach
  ctx.strokeStyle = COLORS.radiusGuide;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.arc(rope.anchor.x, rope.anchor.y, rope.length, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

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
  ctx.moveTo(bounds.left, bounds.top + tick);
  ctx.lineTo(bounds.left, bounds.top);
  ctx.lineTo(bounds.left + tick, bounds.top);

  ctx.moveTo(bounds.right - tick, bounds.top);
  ctx.lineTo(bounds.right, bounds.top);
  ctx.lineTo(bounds.right, bounds.top + tick);

  ctx.moveTo(bounds.left, bounds.bottom - tick);
  ctx.lineTo(bounds.left, bounds.bottom);
  ctx.lineTo(bounds.left + tick, bounds.bottom);

  ctx.moveTo(bounds.right - tick, bounds.bottom);
  ctx.lineTo(bounds.right, bounds.bottom);
  ctx.lineTo(bounds.right, bounds.bottom - tick);
  ctx.stroke();
}

function drawRope() {
  const nodes = rope.nodes;
  if (nodes.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length - 1; i++) {
      const midX = (nodes[i].x + nodes[i + 1].x) * 0.5;
      const midY = (nodes[i].y + nodes[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, midX, midY);
    }
    const last = nodes[nodes.length - 1];
    ctx.lineTo(last.x, last.y);
  };

  // Subtle drop shadow beneath rope
  ctx.save();
  ctx.translate(0, 2);
  ctx.strokeStyle = COLORS.ropeShadow;
  ctx.lineWidth = 5;
  tracePath();
  ctx.stroke();
  ctx.restore();

  // Main rope body (brightens subtly with tension)
  ctx.strokeStyle = !rope.isTaut
    ? COLORS.ropeSlack
    : rope.tension > 0.65
      ? COLORS.ropeHighTension
      : COLORS.ropeTaut;
  ctx.lineWidth = 3.5;
  tracePath();
  ctx.stroke();

  // Subtle dashed braid highlight along the rope
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 6]);
  tracePath();
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.restore();
}

function drawAnchorMount(anchor, active) {
  if (anchor.y > bounds.top + ANCHOR_MOUNT_SNAP_Y) return;

  // Ceiling mount stem
  ctx.strokeStyle = active ? COLORS.anchorPlateEdge : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = active ? 3.5 : 2;
  ctx.beginPath();
  ctx.moveTo(anchor.x, bounds.top);
  ctx.lineTo(anchor.x, anchor.y - anchor.radius);
  ctx.stroke();

  // Ceiling mount plate
  const plateW = active ? 44 : 28;
  const plateH = active ? 8 : 6;
  ctx.fillStyle = active ? COLORS.anchorPlate : 'rgba(51, 65, 85, 0.6)';
  ctx.strokeStyle = active ? COLORS.anchorPlateEdge : 'rgba(100, 116, 139, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.rect(anchor.x - plateW / 2, bounds.top, plateW, plateH);
  ctx.fill();
  ctx.stroke();
}

function drawAnchors() {
  for (let i = 0; i < anchors.length; i++) {
    const anchor = anchors[i];
    const active = i === activeAnchorIndex;
    const hovered = i === hoveredAnchorIndex;

    drawAnchorMount(anchor, active);

    // Expanding latch ripple when switching anchors
    if (anchor.pulse > 0) {
      const progress = 1 - anchor.pulse;
      ctx.strokeStyle = `rgba(56, 189, 248, ${anchor.pulse * 0.7})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, anchor.radius + 6 + progress * 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hover ring feedback
    if (hovered && !active) {
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, anchor.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    if (active) {
      ctx.shadowColor = COLORS.anchorGlow;
      ctx.shadowBlur = 16;
    }

    // Outer pivot ring
    ctx.fillStyle = active ? '#0f172a' : 'rgba(15, 23, 42, 0.7)';
    ctx.strokeStyle = active
      ? COLORS.anchorRing
      : hovered
        ? COLORS.anchorInactiveHover
        : COLORS.anchorInactiveRing;
    ctx.lineWidth = active ? 3 : 2;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, active ? anchor.radius + 1 : anchor.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Center pin for active anchor; subtle numeric label for inactive anchors
    if (active) {
      ctx.fillStyle = COLORS.anchorPin;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = hovered ? '#e0f2fe' : 'rgba(148, 163, 184, 0.75)';
      ctx.font = '600 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(anchor.id), anchor.x, anchor.y + 0.5);
    }
  }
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
  ctx.lineWidth = drag.mode === 'player' ? 3.2 : 2.5;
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

  // Center attachment pin where the rope meets the object
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = COLORS.anchorRing;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function render() {
  drawBackground();
  drawBoundaries();
  drawRope();
  drawAnchors();
  drawPlayer(player);
}

function loop(timestamp) {
  const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0;
  lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

// --- Input handlers ---

ropeLengthSlider.addEventListener('input', (event) => {
  setTargetRopeLength(Number(event.target.value));
});

function bindHoldButton(button, inputFlag, stepDelta) {
  const release = () => {
    input[inputFlag] = false;
    updateRopeControlsUI();
  };

  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    input[inputFlag] = true;
    button.setPointerCapture(event.pointerId);
    updateRopeControlsUI();
  });

  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);

  // Support keyboard activation (Enter / Space) on focused button
  button.addEventListener('click', (event) => {
    if (event.detail === 0) {
      setTargetRopeLength(rope.targetLength + stepDelta);
    }
  });
}

bindHoldButton(ropeShortenBtn, 'btnShorten', -20);
bindHoldButton(ropeLengthenBtn, 'btnLengthen', 20);

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const delta = Math.sign(event.deltaY) * 18;
  setTargetRopeLength(rope.targetLength + delta);
}, { passive: false });

canvas.addEventListener('pointerdown', (event) => {
  const pt = screenToWorld(event.clientX, event.clientY);

  // 1. Prioritize grabbing the movable player orb
  if (Math.hypot(pt.x - player.x, pt.y - player.y) <= player.radius + 14) {
    drag.mode = 'player';
    drag.pointerId = event.pointerId;
    drag.offsetX = player.x - pt.x;
    drag.offsetY = player.y - pt.y;
    drag.targetX = player.x;
    drag.targetY = player.y;
    drag.vx = 0;
    drag.vy = 0;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
    return;
  }

  // 2. Select and optionally drag any anchor point
  const anchorIdx = findAnchorAtPoint(pt.x, pt.y);
  if (anchorIdx !== -1) {
    selectAnchor(anchorIdx);
    const anchor = anchors[anchorIdx];
    drag.mode = 'anchor';
    drag.anchorIndex = anchorIdx;
    drag.pointerId = event.pointerId;
    drag.startX = pt.x;
    drag.startY = pt.y;
    drag.offsetX = anchor.x - pt.x;
    drag.offsetY = anchor.y - pt.y;
    drag.targetX = anchor.x;
    drag.targetY = anchor.y;
    drag.moved = false;
    canvas.setPointerCapture(event.pointerId);
    canvas.style.cursor = 'grabbing';
  }
});

canvas.addEventListener('pointermove', (event) => {
  const pt = screenToWorld(event.clientX, event.clientY);

  if (drag.mode === 'player' && event.pointerId === drag.pointerId) {
    drag.targetX = pt.x + drag.offsetX;
    drag.targetY = pt.y + drag.offsetY;
    return;
  }

  if (drag.mode === 'anchor' && event.pointerId === drag.pointerId) {
    if (!drag.moved && Math.hypot(pt.x - drag.startX, pt.y - drag.startY) >= ANCHOR_DRAG_THRESHOLD) {
      drag.moved = true;
    }
    if (drag.moved) {
      drag.targetX = pt.x + drag.offsetX;
      drag.targetY = pt.y + drag.offsetY;
    }
    return;
  }

  const hoveringPlayer = Math.hypot(pt.x - player.x, pt.y - player.y) <= player.radius + 14;
  hoveredAnchorIndex = hoveringPlayer ? -1 : findAnchorAtPoint(pt.x, pt.y);
  canvas.style.cursor = hoveringPlayer || hoveredAnchorIndex !== -1 ? 'grab' : 'default';
});

function endDrag(event) {
  if (!drag.mode || event.pointerId !== drag.pointerId) return;

  if (drag.mode === 'player') {
    const speed = Math.hypot(drag.vx, drag.vy);
    const scale = speed > MAX_RELEASE_SPEED ? MAX_RELEASE_SPEED / speed : 1;
    player.vx = drag.vx * scale;
    player.vy = drag.vy * scale;
  }

  drag.mode = null;
  drag.pointerId = null;
  drag.anchorIndex = -1;
  drag.moved = false;

  const pt = screenToWorld(event.clientX, event.clientY);
  const hoveringPlayer = Math.hypot(pt.x - player.x, pt.y - player.y) <= player.radius + 14;
  hoveredAnchorIndex = hoveringPlayer ? -1 : findAnchorAtPoint(pt.x, pt.y);
  canvas.style.cursor = hoveringPlayer || hoveredAnchorIndex !== -1 ? 'grab' : 'default';
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => {
  if (!drag.mode) {
    hoveredAnchorIndex = -1;
  }
});

window.addEventListener('keydown', (event) => {
  if (event.target === ropeLengthSlider) return;

  // Number keys 1-5 select anchors directly
  if (event.key >= '1' && event.key <= String(anchors.length)) {
    selectAnchor(Number(event.key) - 1);
    return;
  }

  if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
    event.preventDefault();
    input.keyShorten = true;
    updateRopeControlsUI();
  } else if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
    event.preventDefault();
    input.keyLengthen = true;
    updateRopeControlsUI();
  } else if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
    event.preventDefault();
    input.keyLeft = true;
  } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
    event.preventDefault();
    input.keyRight = true;
  }
});

window.addEventListener('keyup', (event) => {
  if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
    input.keyShorten = false;
    updateRopeControlsUI();
  } else if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
    input.keyLengthen = false;
    updateRopeControlsUI();
  } else if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
    input.keyLeft = false;
  } else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
    input.keyRight = false;
  }
});

window.addEventListener('blur', () => {
  input.keyShorten = false;
  input.keyLengthen = false;
  input.keyLeft = false;
  input.keyRight = false;
  input.btnShorten = false;
  input.btnLengthen = false;
  updateRopeControlsUI();
});

const resizeObserver = new ResizeObserver(resizeCanvas);
resizeObserver.observe(shell);
window.addEventListener('resize', resizeCanvas);

// Initialize
initAnchorButtons();
setRopeLength(ROPE_LENGTH_DEFAULT, true);
initRopeNodes();
resizeCanvas();
requestAnimationFrame(loop);
