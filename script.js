'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const shell = document.querySelector('.game-shell');
const hudBar = document.getElementById('hud-bar');
const hudLevelEl = document.getElementById('hud-level');
const hudScoreEl = document.getElementById('hud-score');
const hudTimerEl = document.getElementById('hud-timer');
const hudRopeEl = document.getElementById('hud-rope');
const hudRopeStateEl = document.getElementById('hud-rope-state');
const hudStatusPillEl = document.getElementById('hud-status-pill');
const hudStatusEl = document.getElementById('hud-status');
const controlsBar = document.querySelector('.controls-bar');
const controlsLegend = document.getElementById('controls-legend');
const anchorButtonsContainer = document.getElementById('anchor-buttons');
const ropeLengthSlider = document.getElementById('rope-length-slider');
const ropeLengthValue = document.getElementById('rope-length-value');
const ropeShortenBtn = document.getElementById('rope-shorten-btn');
const ropeLengthenBtn = document.getElementById('rope-lengthen-btn');
const resetBtn = document.getElementById('reset-btn');
const levelOverlay = document.getElementById('level-overlay');
const overlayCard = document.getElementById('overlay-card');
const overlayEyebrow = document.getElementById('overlay-eyebrow');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const overlayStats = document.getElementById('overlay-stats');
const overlayPrimaryBtn = document.getElementById('overlay-primary-btn');
const overlaySecondaryBtn = document.getElementById('overlay-secondary-btn');
const statScoreEl = document.getElementById('stat-score');
const statTimeEl = document.getElementById('stat-time');
const statRingsEl = document.getElementById('stat-rings');
const statSwitchesEl = document.getElementById('stat-switches');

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

const PIXELS_PER_METER = 100; // 1 meter = 100 logical pixels
const GRAVITY_MS2 = 9.81; // Earth gravity (m / s^2)
const GRAVITY = GRAVITY_MS2 * PIXELS_PER_METER; // 981 logical pixels / s^2
const PLAYER_MASS = 1.5; // kg
const AIR_DRAG_LINEAR = 0.06; // linear viscous drag coefficient (1 / s)
const AIR_DRAG_QUAD = 0.00015; // quadratic aerodynamic drag coefficient (1 / px)
const FLOOR_BOUNCE_THRESHOLD = 32; // px / s below which vertical floor bounce settles to rest
const PHYSICS_SUBSTEPS = 12;
const ROPE_LENGTH_MIN = 60;
const ROPE_LENGTH_MAX = 460;
const ROPE_LENGTH_DEFAULT = 220;
const TARGET_HOLD_DURATION = 0.35; // seconds inside target ring to complete level
const ROPE_LENGTH_KEY_SPEED = 240; // logical pixels / s when holding keys or +/- buttons
const ROPE_REEL_SMOOTHNESS = 12; // exponential follow rate for smooth length transitions
const ROPE_MAX_REEL_SPEED = 360; // max logical pixels / s so the object stays smoothly connected
const ROPE_SEGMENTS = 18;
const ROPE_SOLVER_ITERATIONS = 10;
const MAX_RELEASE_SPEED = 1400;
const MAX_TENSION_VISUAL_G = 3.5; // tension color/bar reaches 100% around 3.5× object weight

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
  platformFillTop: '#24324d',
  platformFillBottom: '#1a253a',
  platformBorder: 'rgba(148, 163, 184, 0.45)',
  platformTopAccent: 'rgba(125, 211, 252, 0.45)',
  platformHitGlow: '#fbbf24',
  bumperFill: '#1e293b',
  bumperRing: '#38bdf8',
  bumperCore: '#0ea5e9',
  bumperHit: '#fbbf24',
  wallHit: 'rgba(251, 191, 36, 0.85)',
  targetPrimary: '#10b981',
  targetGlow: 'rgba(16, 185, 129, 0.38)',
  targetBright: '#6ee7b7',
  ringColor: '#38bdf8',
  ringGlow: 'rgba(56, 189, 248, 0.35)',
  hazardPrimary: '#f43f5e',
  hazardDark: '#881337',
  hazardStripe: 'rgba(253, 164, 175, 0.38)',
  hazardGlow: 'rgba(244, 63, 94, 0.4)',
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

// Level definitions
const LEVELS = [
  Object.freeze({
    number: 1,
    name: 'Training Room',
    timeLimit: 45,
    startAnchorIndex: 0,
    startRopeLength: ROPE_LENGTH_DEFAULT,
    startAngle: 0.32, // gentle initial swing above the start platform
    anchors: [
      { id: 1, x: 165, y: bounds.top + 56 },
      { id: 2, x: 330, y: bounds.top + 56 },
      { id: 3, x: 480, y: bounds.top + 56 },
      { id: 4, x: 630, y: bounds.top + 56 },
      { id: 5, x: 775, y: bounds.top + 56 },
    ],
    platforms: [
      {
        id: 'start-pad',
        label: 'START',
        x: 80,
        y: 400,
        width: 170,
        height: 22,
        restitution: 0.62,
        friction: 0.92,
      },
      {
        id: 'safety-pad',
        label: '',
        x: 385,
        y: 465,
        width: 190,
        height: 22,
        restitution: 0.62,
        friction: 0.91,
      },
      {
        id: 'target-pad',
        label: 'GOAL',
        x: 690,
        y: 335,
        width: 170,
        height: 22,
        restitution: 0.6,
        friction: 0.92,
      },
    ],
    bumpers: [
      {
        id: 'training-bumper',
        x: 480,
        y: 325,
        radius: 20,
        restitution: 0.82,
        bounceBoost: 65,
      },
    ],
    hazards: [
      {
        id: 'floor-hazard-left',
        x: 265,
        y: bounds.bottom - 14,
        width: 105,
        height: 14,
      },
      {
        id: 'floor-hazard-right',
        x: 585,
        y: bounds.bottom - 14,
        width: 95,
        height: 14,
      },
    ],
    rings: [
      { id: 1, x: 330, y: 265, radius: 22 },
      { id: 2, x: 565, y: 220, radius: 22 },
    ],
    target: { x: 775, y: 240, radius: 36 },
    hints: {
      anchor: { text: '1. Switch or drag anchors (1–5 / ← →)', x: 405, y: bounds.top + 106 },
      length: { text: '2. Adjust rope length (−/+ / ↑ ↓) to hit TARGET', x: 655, y: 165 },
    },
  }),
  Object.freeze({
    number: 2,
    name: 'Precision Gauntlet',
    timeLimit: 38,
    urgentThreshold: 12,
    criticalThreshold: 6,
    ringTimeBonus: 3.5, // seconds earned per bonus ring
    targetHoldDuration: 0.55, // steadier lock-in required on the smaller target
    showCanvasCountdown: true,
    startAnchorIndex: 0,
    startRopeLength: 230,
    startAngle: 0.22,
    anchors: [
      { id: 1, x: 140, y: bounds.top + 56 },
      { id: 2, x: 315, y: bounds.top + 66 },
      { id: 3, x: 485, y: bounds.top + 56 },
      { id: 4, x: 665, y: bounds.top + 72 },
      { id: 5, x: 820, y: bounds.top + 56 },
    ],
    platforms: [
      {
        id: 'start-pad',
        label: 'START',
        x: 55,
        y: 405,
        width: 155,
        height: 22,
        restitution: 0.62,
        friction: 0.92,
      },
      {
        id: 'west-upper-overhang',
        label: '',
        x: 245,
        y: 120,
        width: 24,
        height: 105,
        restitution: 0.7,
        friction: 0.9,
      },
      {
        id: 'west-lower-wall',
        label: '',
        x: 245,
        y: 315,
        width: 24,
        height: 265,
        restitution: 0.68,
        friction: 0.9,
      },
      {
        id: 'shifting-bridge',
        label: '',
        x: 315,
        y: 450,
        width: 92,
        height: 16,
        restitution: 0.64,
        friction: 0.9,
        motion: { axis: 'x', amp: 36, speed: 1.2, phase: 0 },
      },
      {
        id: 'shifting-gate',
        label: '',
        x: 366,
        y: 235,
        width: 20,
        height: 62,
        restitution: 0.68,
        friction: 0.9,
        motion: { axis: 'y', amp: 66, speed: 1.45, phase: 0.8 },
      },
      {
        id: 'center-drop-baffle',
        label: '',
        x: 472,
        y: 118,
        width: 26,
        height: 192,
        restitution: 0.7,
        friction: 0.9,
      },
      {
        id: 'center-floor-island',
        label: '',
        x: 455,
        y: 418,
        width: 60,
        height: 162,
        restitution: 0.65,
        friction: 0.91,
      },
      {
        id: 'east-divider',
        label: '',
        x: 615,
        y: 295,
        width: 24,
        height: 285,
        restitution: 0.68,
        friction: 0.9,
      },
      {
        id: 'target-pad',
        label: 'GOAL',
        x: 765,
        y: 325,
        width: 120,
        height: 20,
        restitution: 0.6,
        friction: 0.92,
      },
    ],
    bumpers: [
      {
        id: 'moving-bumper',
        x: 562,
        y: 365,
        radius: 16,
        restitution: 0.9,
        bounceBoost: 95,
        motion: { axis: 'x', amp: 28, speed: 1.35, phase: 2.0 },
      },
    ],
    movingHazards: [
      {
        id: 'vertical-sweeper',
        x: 706,
        y: 265,
        radius: 16,
        motion: { axis: 'y', amp: 88, speed: 1.65, phase: 0.4 },
      },
    ],
    spikeHazards: [
      {
        id: 'west-overhang-spikes',
        x: 245,
        y: 225,
        width: 24,
        height: 10,
        direction: 'down',
      },
      {
        id: 'center-baffle-spikes',
        x: 472,
        y: 310,
        width: 26,
        height: 10,
        direction: 'down',
      },
      {
        id: 'east-divider-spikes',
        x: 615,
        y: 285,
        width: 24,
        height: 10,
        direction: 'up',
      },
    ],
    hazardBeams: [
      {
        id: 'east-laser-gate',
        x1: 748,
        y1: 118,
        x2: 748,
        y2: 312,
        cycleDuration: 3.4, // total loop seconds
        activeDuration: 1.5, // beam active duration
        warningDuration: 0.5, // telegraph flicker before firing
        phaseOffset: 0.9,
      },
    ],
    hazards: [
      {
        id: 'gap-hazard-west',
        x: 269,
        y: bounds.bottom - 16,
        width: 186,
        height: 16,
      },
      {
        id: 'gap-hazard-center',
        x: 515,
        y: bounds.bottom - 16,
        width: 100,
        height: 16,
      },
      {
        id: 'gap-hazard-east',
        x: 639,
        y: bounds.bottom - 16,
        width: bounds.right - 639,
        height: 16,
      },
    ],
    rings: [
      { id: 1, x: 257, y: 270, radius: 19 },
      { id: 2, x: 485, y: 364, radius: 19 },
      { id: 3, x: 627, y: 200, radius: 19 },
    ],
    target: { x: 825, y: 222, radius: 26 },
    hints: {
      anchor: { text: 'Shorten ↑ for Gate 1 · Lengthen ↓ under baffle · Climb ↑ past sweeper', x: 480, y: bounds.top + 83 },
      length: null,
    },
  }),
];

let currentLevelIndex = 0;

function getCurrentLevel() {
  return LEVELS[currentLevelIndex];
}

// Mutable runtime stage arrays populated from the active level definition
const anchors = [];
const platforms = [];
const bumpers = [];
const hazards = [];
const spikeHazards = [];
const hazardBeams = [];
const movingHazards = [];
const trainingRings = [];

const targetZone = {
  x: 0,
  y: 0,
  radius: 36,
  inside: false,
  centered: false,
  reached: false,
  distanceToPlayer: Infinity,
  hitFlash: 0,
  holdTime: 0,
  progress: 0, // 0..1
};

const SCORE_RING_POINTS = 100;
const SCORE_LEVEL_CLEAR = 500;
const SCORE_TIME_MULTIPLIER = 10; // points per second remaining

const levelState = {
  status: 'start', // 'start' | 'playing' | 'level_complete' | 'game_over' | 'final_victory' | 'transitioning'
  failReason: '',
  totalScore: 0, // score carried across completed levels
  levelScore: 0, // score earned in the active level (reset on retry)
  scoreBumpTimer: 0,
  timerBonusTimer: 0,
  elapsedTime: 0,
  motionTime: 0,
  timeLimit: 45,
  anchorSwitches: 0,
  ringsCollected: 0,
  usedAnchorControl: false,
  usedLengthControl: false,
  pulsePhase: 0,
  screenShake: 0,
  particles: [],
  popups: [],
};

const transition = {
  active: false,
  phase: 'idle', // 'fade-out' | 'hold' | 'fade-in' | 'idle'
  timer: 0,
  alpha: 0,
  targetLevelIndex: 0,
};

function populateStageFromLevel(levelDef) {
  anchors.length = 0;
  levelDef.anchors.forEach((a, i) => {
    anchors.push({
      id: a.id,
      x: a.x,
      y: a.y,
      radius: ANCHOR_RADIUS,
      pulse: i === levelDef.startAnchorIndex ? 1 : 0,
    });
  });

  platforms.length = 0;
  levelDef.platforms.forEach((p) => {
    platforms.push({
      ...p,
      type: 'platform',
      baseX: p.x,
      baseY: p.y,
      vx: 0,
      vy: 0,
      hitFlash: 0,
    });
  });

  bumpers.length = 0;
  levelDef.bumpers.forEach((b) => {
    bumpers.push({
      ...b,
      type: 'bumper',
      baseX: b.x,
      baseY: b.y,
      vx: 0,
      vy: 0,
      hitFlash: 0,
    });
  });

  movingHazards.length = 0;
  (levelDef.movingHazards || []).forEach((mh) => {
    movingHazards.push({
      ...mh,
      baseX: mh.x,
      baseY: mh.y,
      vx: 0,
      vy: 0,
      hitFlash: 0,
    });
  });

  hazards.length = 0;
  levelDef.hazards.forEach((h) => {
    hazards.push({ ...h, hitFlash: 0 });
  });

  spikeHazards.length = 0;
  (levelDef.spikeHazards || []).forEach((s) => {
    spikeHazards.push({ ...s, hitFlash: 0 });
  });

  hazardBeams.length = 0;
  (levelDef.hazardBeams || []).forEach((b) => {
    hazardBeams.push({
      ...b,
      state: 'off', // 'off' | 'warning' | 'active'
      hitFlash: 0,
    });
  });

  trainingRings.length = 0;
  levelDef.rings.forEach((r) => {
    trainingRings.push({ ...r, collected: false, collectAnim: 0 });
  });

  targetZone.x = levelDef.target.x;
  targetZone.y = levelDef.target.y;
  targetZone.radius = levelDef.target.radius;
  targetZone.inside = false;
  targetZone.centered = false;
  targetZone.reached = false;
  targetZone.distanceToPlayer = Infinity;
  targetZone.hitFlash = 0;
  targetZone.holdTime = 0;
  targetZone.progress = 0;
}

populateStageFromLevel(getCurrentLevel());

const wallFlashes = {
  left: 0,
  right: 0,
  top: 0,
  bottom: 0,
};

const anchorButtons = [];
let activeAnchorIndex = getCurrentLevel().startAnchorIndex;
let hoveredAnchorIndex = -1;

function getActiveAnchor() {
  return anchors[activeAnchorIndex];
}

const initialAnchor = getActiveAnchor();
const initialLevel = getCurrentLevel();

// Main movable game object (position, size, velocity, and collision properties).
const player = {
  // Position (center in logical world coordinates)
  x: initialAnchor.x + Math.sin(initialLevel.startAngle) * initialLevel.startRopeLength,
  y: initialAnchor.y + Math.cos(initialLevel.startAngle) * initialLevel.startRopeLength,
  trail: [], // recent positions for subtle speed trail

  // Size
  radius: PLAYER_RADIUS,
  width: PLAYER_RADIUS * 2,
  height: PLAYER_RADIUS * 2,

  // Velocity (world pixels per second) & physical state
  vx: 0,
  vy: 0,
  ax: 0,
  ay: 0,
  speed: 0, // magnitude in m / s
  mass: PLAYER_MASS, // kg

  // Collision properties
  collision: {
    shape: 'circle',
    enabled: true,
    restitution: 0.72,
    friction: 0.98,
    layer: 'player',
    isColliding: false,
    contactType: null, // 'wall' | 'platform' | 'bumper' | null
    contactLabel: 'none',
    lastContactTimer: 0,
    walls: {
      left: false,
      right: false,
      top: false,
      bottom: false,
    },
    contacts: [],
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
  prevReelVelocity: 0,
  reelAccel: 0, // rate of change of reelVelocity (px / s^2)
  minLength: ROPE_LENGTH_MIN,
  maxLength: ROPE_LENGTH_MAX,
  isTaut: true,
  tensionForce: 0, // instantaneous tension force magnitude (Newtons)
  displayTension: 0, // smoothed tension readout (Newtons)
  tension: 0, // normalized 0..1 for visual feedback
  angle: 0, // radians from vertical down (positive = right)
  angularVelocity: 0, // radians / s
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
  keyPushLeft: false,
  keyPushRight: false,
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

  if (levelState.status === 'playing') {
    levelState.anchorSwitches += 1;
    levelState.usedAnchorControl = true;
  }

  const dist = Math.hypot(player.x - nextAnchor.x, player.y - nextAnchor.y);
  if (dist > rope.length) {
    rope.length = dist;
  }

  rope.isTaut = dist >= rope.length - 0.5;
  initRopeNodes();
  updateAnchorButtonsUI();
  updateRopeControlsUI();
}

function spawnBurst(x, y, color, count = 18, speed = 220) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
    const mag = speed * (0.45 + Math.random() * 0.75);
    levelState.particles.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      life: 0.65 + Math.random() * 0.35,
      maxLife: 1.0,
      radius: 2.5 + Math.random() * 3,
      color,
    });
  }
}

function clearHeldControls() {
  input.keyShorten = false;
  input.keyLengthen = false;
  input.keyLeft = false;
  input.keyRight = false;
  input.keyPushLeft = false;
  input.keyPushRight = false;
  input.btnShorten = false;
  input.btnLengthen = false;
  drag.mode = null;
  drag.pointerId = null;
  drag.anchorIndex = -1;
  drag.moved = false;
}

function spawnPopup(x, y, text, color = '#fde68a') {
  levelState.popups.push({
    x,
    y,
    text,
    color,
    life: 0.9,
    maxLife: 0.9,
  });
}

function addLevelPoints(points, popupX, popupY, color = '#fde68a') {
  if (points <= 0) return;
  levelState.levelScore += points;
  levelState.scoreBumpTimer = 0.22;
  if (popupX !== undefined && popupY !== undefined) {
    spawnPopup(popupX, popupY, `+${points}`, color);
  }
}

function getDisplayedScore() {
  return levelState.totalScore + levelState.levelScore;
}

function updateHUD() {
  const levelDef = getCurrentLevel();
  const timeLeft = Math.max(0, levelState.timeLimit - levelState.elapsedTime);

  hudLevelEl.textContent = `${levelDef.number} / ${LEVELS.length} · ${levelDef.name}`;

  hudScoreEl.textContent = getDisplayedScore().toLocaleString();
  hudScoreEl.classList.toggle('is-bumped', levelState.scoreBumpTimer > 0);

  const urgentAt = levelDef.urgentThreshold || 10;
  const criticalAt = levelDef.criticalThreshold || 5;

  hudTimerEl.textContent = `${timeLeft.toFixed(1)}s`;
  hudTimerEl.classList.toggle('is-bonus', levelState.timerBonusTimer > 0);
  hudTimerEl.classList.toggle(
    'is-danger',
    levelState.timerBonusTimer <= 0 &&
      (levelState.status === 'game_over' || (levelState.status === 'playing' && timeLeft <= criticalAt))
  );
  hudTimerEl.classList.toggle(
    'is-warn',
    levelState.timerBonusTimer <= 0 &&
      levelState.status === 'playing' &&
      timeLeft > criticalAt &&
      timeLeft <= urgentAt
  );

  // Update rope length readout while preserving the state badge span
  const lenText = `${Math.round(rope.length)} px `;
  if (hudRopeEl.firstChild && hudRopeEl.firstChild.nodeType === Node.TEXT_NODE) {
    hudRopeEl.firstChild.nodeValue = lenText;
  } else {
    hudRopeEl.prepend(document.createTextNode(lenText));
  }
  const highTension = rope.isTaut && rope.tension >= 0.72;
  hudRopeStateEl.textContent = !rope.isTaut ? 'SLACK' : highTension ? 'HIGH' : 'TAUT';
  hudRopeStateEl.classList.toggle('is-taut', rope.isTaut && !highTension);
  hudRopeStateEl.classList.toggle('is-high', highTension);

  // Gameplay status pill
  let statusClass = 'is-playing';
  let statusText = 'Playing';
  if (levelState.status === 'start') {
    statusClass = 'is-start';
    statusText = 'Ready';
  } else if (levelState.status === 'transitioning') {
    statusClass = 'is-transitioning';
    statusText = 'Loading…';
  } else if (levelState.status === 'level_complete') {
    statusClass = 'is-complete';
    statusText = 'Level Complete';
  } else if (levelState.status === 'final_victory') {
    statusClass = 'is-victory';
    statusText = 'Victory!';
  } else if (levelState.status === 'game_over') {
    statusClass = 'is-gameover';
    statusText = 'Game Over';
  } else if (targetZone.inside) {
    statusClass = 'is-hold';
    statusText = `On Target ${Math.round(targetZone.progress * 100)}%`;
  }

  hudStatusPillEl.className = `status-pill ${statusClass}`;
  hudStatusEl.textContent = statusText;
}

function showLevelOverlay(mode) {
  const levelDef = getCurrentLevel();
  const hasNextLevel = currentLevelIndex + 1 < LEVELS.length;

  overlayCard.classList.remove('is-start', 'is-complete', 'is-gameover', 'is-victory');

  if (mode === 'start') {
    overlayCard.classList.add('is-start');
    overlayEyebrow.textContent = '2D Rope Physics';
    overlayTitle.textContent = 'Rope Physics';
    overlaySubtitle.textContent = 'Swing, adjust rope length, and switch anchors to reach each target.';
    overlaySubtitle.hidden = false;
    overlayStats.hidden = true;
    overlayPrimaryBtn.textContent = 'Start Game';
    overlaySecondaryBtn.hidden = true;
  } else if (mode === 'game_over') {
    overlayCard.classList.add('is-gameover');
    overlayEyebrow.textContent = `Level ${levelDef.number} · ${levelDef.name}`;
    overlayTitle.textContent = 'Game Over';
    overlaySubtitle.textContent = levelState.failReason;
    overlaySubtitle.hidden = false;
    overlayStats.hidden = false;
    overlayPrimaryBtn.textContent = 'Retry Level';
    overlaySecondaryBtn.hidden = false;
    overlaySecondaryBtn.textContent = 'Main Menu';
  } else if (mode === 'final_victory') {
    overlayCard.classList.add('is-victory');
    overlayEyebrow.textContent = 'All Levels Complete';
    overlayTitle.textContent = 'Final Victory!';
    overlaySubtitle.textContent = 'You mastered every rope challenge and reached the final target.';
    overlaySubtitle.hidden = false;
    overlayStats.hidden = false;
    overlayPrimaryBtn.textContent = 'Play Again';
    overlaySecondaryBtn.hidden = false;
    overlaySecondaryBtn.textContent = 'Main Menu';
  } else {
    overlayCard.classList.add('is-complete');
    overlayEyebrow.textContent = `Level ${levelDef.number} · ${levelDef.name}`;
    overlayTitle.textContent = 'Level Complete!';
    overlaySubtitle.textContent = hasNextLevel
      ? `Up next: Level ${LEVELS[currentLevelIndex + 1].number} · ${LEVELS[currentLevelIndex + 1].name}`
      : '';
    overlaySubtitle.hidden = !hasNextLevel;
    overlayStats.hidden = false;
    overlayPrimaryBtn.textContent = `Next Level: Level ${LEVELS[currentLevelIndex + 1].number} →`;
    overlaySecondaryBtn.hidden = false;
    overlaySecondaryBtn.textContent = `Replay Level ${levelDef.number}`;
  }

  statScoreEl.textContent = getDisplayedScore().toLocaleString();
  statTimeEl.textContent = `${levelState.elapsedTime.toFixed(1)}s`;
  statRingsEl.textContent = `${levelState.ringsCollected} / ${trainingRings.length}`;
  statSwitchesEl.textContent = String(levelState.anchorSwitches);
  levelOverlay.hidden = false;
}

function completeLevel() {
  if (levelState.status !== 'playing') return;

  const isFinalLevel = currentLevelIndex + 1 >= LEVELS.length;
  levelState.status = isFinalLevel ? 'final_victory' : 'level_complete';
  targetZone.reached = true;
  targetZone.progress = 1;
  targetZone.hitFlash = 1;
  clearHeldControls();

  const timeLeft = Math.max(0, levelState.timeLimit - levelState.elapsedTime);
  const timeBonus = Math.round(timeLeft * SCORE_TIME_MULTIPLIER);
  const clearPoints = SCORE_LEVEL_CLEAR + timeBonus;
  addLevelPoints(clearPoints, targetZone.x, targetZone.y - 44, isFinalLevel ? '#fde68a' : '#6ee7b7');

  spawnBurst(targetZone.x, targetZone.y, COLORS.targetBright, 28, 280);
  spawnBurst(targetZone.x, targetZone.y, isFinalLevel ? '#fbbf24' : '#38bdf8', 20, 200);
  showLevelOverlay(levelState.status);
  updateHUD();
}

function failLevel(reason) {
  if (levelState.status !== 'playing') return;

  levelState.status = 'game_over';
  levelState.failReason = reason;
  levelState.screenShake = 0.32;
  clearHeldControls();
  spawnBurst(player.x, player.y, COLORS.hazardPrimary, 28, 260);
  showLevelOverlay('game_over');
  updateHUD();
}

function loadLevel(index, { commitScore = false, resetTotalScore = false, initialStatus = 'playing' } = {}) {
  if (resetTotalScore) {
    levelState.totalScore = 0;
  } else if (commitScore) {
    levelState.totalScore += levelState.levelScore;
  }
  levelState.levelScore = 0;
  levelState.scoreBumpTimer = 0;
  levelState.timerBonusTimer = 0;

  currentLevelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
  const levelDef = getCurrentLevel();

  populateStageFromLevel(levelDef);
  wallFlashes.left = 0;
  wallFlashes.right = 0;
  wallFlashes.top = 0;
  wallFlashes.bottom = 0;

  // Reset level progress state
  levelState.status = initialStatus;
  levelState.failReason = '';
  levelState.elapsedTime = 0;
  levelState.motionTime = 0;
  levelState.timeLimit = levelDef.timeLimit;
  levelState.anchorSwitches = 0;
  levelState.ringsCollected = 0;
  levelState.usedAnchorControl = false;
  levelState.usedLengthControl = false;
  levelState.particles.length = 0;
  levelState.popups.length = 0;
  levelState.screenShake = 0;
  if (initialStatus === 'start') {
    showLevelOverlay('start');
  } else {
    levelOverlay.hidden = true;
  }

  // Reset anchor, rope, and orb
  activeAnchorIndex = levelDef.startAnchorIndex;
  rope.anchor = anchors[activeAnchorIndex];
  setRopeLength(levelDef.startRopeLength, true);

  player.x = rope.anchor.x + Math.sin(levelDef.startAngle) * levelDef.startRopeLength;
  player.y = rope.anchor.y + Math.cos(levelDef.startAngle) * levelDef.startRopeLength;
  player.trail.length = 0;
  player.vx = 0;
  player.vy = 0;
  player.ax = 0;
  player.ay = 0;
  player.speed = 0;
  resetCollisionFrame(player);
  player.collision.contactType = null;
  player.collision.contactLabel = 'none';
  player.collision.lastContactTimer = 0;

  clearHeldControls();
  hoveredAnchorIndex = -1;

  rope.tensionForce = 0;
  rope.displayTension = 0;
  rope.tension = 0;
  rope.isTaut = true;

  document.title = `Rope Physics — Level ${levelDef.number}: ${levelDef.name}`;
  initAnchorButtons();
  initRopeNodes();
  updateRopeControlsUI();
  updateHUD();
}

function resetLevel() {
  transition.active = false;
  transition.phase = 'idle';
  transition.alpha = 0;
  loadLevel(currentLevelIndex);
}

function startLevelTransition(nextIndex, options = {}) {
  if (transition.active) return;
  levelOverlay.hidden = true;
  clearHeldControls();
  levelState.status = 'transitioning';
  transition.active = true;
  transition.phase = 'fade-out';
  transition.timer = 0;
  transition.alpha = 0;
  transition.targetLevelIndex = nextIndex;
  transition.loadOptions = options;
  updateHUD();
}

function updateTransition(dt) {
  if (!transition.active) return;

  transition.timer += dt;
  const fadeOutDur = 0.28;
  const holdDur = 0.65;
  const fadeInDur = 0.35;

  if (transition.phase === 'fade-out') {
    transition.alpha = Math.min(1, transition.timer / fadeOutDur);
    if (transition.timer >= fadeOutDur) {
      loadLevel(transition.targetLevelIndex, transition.loadOptions);
      levelState.status = 'transitioning';
      transition.phase = 'hold';
      transition.timer = 0;
      transition.alpha = 1;
    }
  } else if (transition.phase === 'hold') {
    transition.alpha = 1;
    if (transition.timer >= holdDur) {
      transition.phase = 'fade-in';
      transition.timer = 0;
    }
  } else if (transition.phase === 'fade-in') {
    transition.alpha = Math.max(0, 1 - transition.timer / fadeInDur);
    if (transition.timer >= fadeInDur) {
      transition.active = false;
      transition.phase = 'idle';
      transition.alpha = 0;
      levelState.status = 'playing';
      updateHUD();
    }
  }
}

function updateMovingBody(obj, dt) {
  if (!obj.motion) return;
  const prevX = obj.x;
  const prevY = obj.y;
  const phase = levelState.motionTime * obj.motion.speed + obj.motion.phase;
  const offset = Math.sin(phase) * obj.motion.amp;

  obj.x = obj.baseX + (obj.motion.axis === 'x' ? offset : 0);
  obj.y = obj.baseY + (obj.motion.axis === 'y' ? offset : 0);
  obj.vx = dt > 0 ? (obj.x - prevX) / dt : 0;
  obj.vy = dt > 0 ? (obj.y - prevY) / dt : 0;
}

function updateMovingStageElements(dt) {
  levelState.motionTime += dt;
  for (let i = 0; i < platforms.length; i++) {
    updateMovingBody(platforms[i], dt);
  }
  for (let i = 0; i < bumpers.length; i++) {
    updateMovingBody(bumpers[i], dt);
  }
  for (let i = 0; i < movingHazards.length; i++) {
    updateMovingBody(movingHazards[i], dt);
  }
  for (let i = 0; i < hazardBeams.length; i++) {
    const b = hazardBeams[i];
    const t = (levelState.motionTime + (b.phaseOffset || 0)) % b.cycleDuration;
    if (t < b.activeDuration) {
      b.state = 'active';
    } else if (t >= b.cycleDuration - b.warningDuration) {
      b.state = 'warning';
    } else {
      b.state = 'off';
    }
  }
}

function pointToSegmentDistanceSq(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  const cx = x1 + t * vx;
  const cy = y1 + t * vy;
  return (px - cx) * (px - cx) + (py - cy) * (py - cy);
}

/**
 * Checks whether the movable entity touches any static, spike, moving, or beam hazard.
 */
function checkHazardCollision(entity) {
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    const closestX = Math.max(h.x, Math.min(entity.x, h.x + h.width));
    const closestY = Math.max(h.y, Math.min(entity.y, h.y + h.height));
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    if (dx * dx + dy * dy <= entity.radius * entity.radius) {
      h.hitFlash = 1;
      return { hazard: h, reason: 'The object hit a floor hazard.' };
    }
  }

  for (let i = 0; i < spikeHazards.length; i++) {
    const s = spikeHazards[i];
    // Slight forgiving inset (2px) so near-misses feel fair
    const pad = 2;
    const closestX = Math.max(s.x + pad, Math.min(entity.x, s.x + s.width - pad));
    const closestY = Math.max(s.y + pad, Math.min(entity.y, s.y + s.height - pad));
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    if (dx * dx + dy * dy <= entity.radius * entity.radius) {
      s.hitFlash = 1;
      return { hazard: s, reason: 'The object hit wall spikes.' };
    }
  }

  for (let i = 0; i < movingHazards.length; i++) {
    const mh = movingHazards[i];
    const dx = entity.x - mh.x;
    const dy = entity.y - mh.y;
    const minDist = entity.radius + mh.radius;
    if (dx * dx + dy * dy <= minDist * minDist) {
      mh.hitFlash = 1;
      return { hazard: mh, reason: 'The object hit a moving hazard.' };
    }
  }

  for (let i = 0; i < hazardBeams.length; i++) {
    const b = hazardBeams[i];
    if (b.state !== 'active') continue;
    const hitRadius = entity.radius + 3;
    if (pointToSegmentDistanceSq(entity.x, entity.y, b.x1, b.y1, b.x2, b.y2) <= hitRadius * hitRadius) {
      b.hitFlash = 1;
      return { hazard: b, reason: 'The object struck an active laser beam.' };
    }
  }

  return null;
}

/**
 * Checks whether the movable entity is overlapping or centered inside a circular target zone.
 */
function checkTargetZone(entity, zone) {
  const distance = Math.hypot(entity.x - zone.x, entity.y - zone.y);
  const inside = distance <= zone.radius + entity.radius * 0.35;
  const centered = distance <= Math.max(8, zone.radius - entity.radius * 0.25);
  return { distance, inside, centered };
}

function updateObjectives(dt, substepHit = null) {
  levelState.pulsePhase += dt * 3.0;
  if (levelState.scoreBumpTimer > 0) {
    levelState.scoreBumpTimer = Math.max(0, levelState.scoreBumpTimer - dt);
  }
  if (levelState.timerBonusTimer > 0) {
    levelState.timerBonusTimer = Math.max(0, levelState.timerBonusTimer - dt);
  }
  if (levelState.screenShake > 0) {
    levelState.screenShake = Math.max(0, levelState.screenShake - dt);
  }
  if (targetZone.hitFlash > 0) {
    targetZone.hitFlash = Math.max(0, targetZone.hitFlash - dt * 2.2);
  }
  for (let i = 0; i < hazards.length; i++) {
    if (hazards[i].hitFlash > 0) {
      hazards[i].hitFlash = Math.max(0, hazards[i].hitFlash - dt * 3);
    }
  }
  for (let i = 0; i < spikeHazards.length; i++) {
    if (spikeHazards[i].hitFlash > 0) {
      spikeHazards[i].hitFlash = Math.max(0, spikeHazards[i].hitFlash - dt * 3);
    }
  }
  for (let i = 0; i < hazardBeams.length; i++) {
    if (hazardBeams[i].hitFlash > 0) {
      hazardBeams[i].hitFlash = Math.max(0, hazardBeams[i].hitFlash - dt * 3);
    }
  }
  for (let i = 0; i < movingHazards.length; i++) {
    if (movingHazards[i].hitFlash > 0) {
      movingHazards[i].hitFlash = Math.max(0, movingHazards[i].hitFlash - dt * 3);
    }
  }

  // Update floating score popups
  for (let i = levelState.popups.length - 1; i >= 0; i--) {
    const pop = levelState.popups[i];
    pop.life -= dt;
    if (pop.life <= 0) {
      levelState.popups.splice(i, 1);
      continue;
    }
    pop.y -= 42 * dt;
  }

  // Update celebration / pickup / fail particles
  for (let i = levelState.particles.length - 1; i >= 0; i--) {
    const pt = levelState.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      levelState.particles.splice(i, 1);
      continue;
    }
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 180 * dt;
    pt.vx *= Math.pow(0.95, dt * 60);
  }

  for (let i = 0; i < trainingRings.length; i++) {
    const ring = trainingRings[i];
    if (ring.collectAnim > 0) {
      ring.collectAnim = Math.max(0, ring.collectAnim - dt * 2.5);
    }
    if (!ring.collected && levelState.status === 'playing') {
      const dist = Math.hypot(player.x - ring.x, player.y - ring.y);
      if (dist <= ring.radius + player.radius * 0.7) {
        ring.collected = true;
        ring.collectAnim = 1;
        levelState.ringsCollected += 1;
        addLevelPoints(SCORE_RING_POINTS, ring.x, ring.y - 10, '#7dd3fc');
        const levelDef = getCurrentLevel();
        if (levelDef.ringTimeBonus) {
          levelState.elapsedTime = Math.max(0, levelState.elapsedTime - levelDef.ringTimeBonus);
          levelState.timerBonusTimer = 0.55;
          spawnPopup(ring.x, ring.y - 28, `+${levelDef.ringTimeBonus.toFixed(1)}s`, '#6ee7b7');
        }
        spawnBurst(ring.x, ring.y, COLORS.ringColor, 12, 160);
      }
    }
  }

  if (levelState.status !== 'playing') return;

  levelState.elapsedTime += dt;

  // Failure condition 1: Time limit expired
  if (levelState.elapsedTime >= levelState.timeLimit) {
    levelState.elapsedTime = levelState.timeLimit;
    failLevel('Time ran out before reaching the target.');
    return;
  }

  // Failure condition 2: Contact with floor, spike, moving, or laser beam hazard
  const hitHazard = (substepHit && substepHit.hazard) || checkHazardCollision(player);
  if (hitHazard) {
    failLevel(hitHazard.reason);
    return;
  }

  const check = checkTargetZone(player, targetZone);
  targetZone.distanceToPlayer = check.distance;
  targetZone.inside = check.inside || Boolean(substepHit && substepHit.inside);
  targetZone.centered = check.centered || Boolean(substepHit && substepHit.centered);

  const holdRequired = getCurrentLevel().targetHoldDuration || TARGET_HOLD_DURATION;
  if (targetZone.inside) {
    const fillRate = targetZone.centered ? 1.75 : 1.0;
    targetZone.holdTime = Math.min(holdRequired, targetZone.holdTime + dt * fillRate);
  } else {
    targetZone.holdTime = Math.max(0, targetZone.holdTime - dt * 1.4);
  }
  targetZone.progress = targetZone.holdTime / holdRequired;

  if (targetZone.holdTime >= holdRequired) {
    completeLevel();
  }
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
  const clamped = clampRopeLength(newLength);
  if (Math.abs(clamped - rope.targetLength) > 0.5 && levelState.status === 'playing') {
    levelState.usedLengthControl = true;
  }
  rope.targetLength = clamped;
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
    rope.reelAccel = 0;
    return;
  }

  const prevVel = rope.reelVelocity;
  const diff = rope.targetLength - rope.length;

  if (Math.abs(diff) < 0.05) {
    rope.reelVelocity = diff / dt;
    rope.length = rope.targetLength;
  } else {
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

  rope.reelAccel = Math.max(-4000, Math.min(4000, (rope.reelVelocity - prevVel) / dt));
  rope.prevReelVelocity = prevVel;
}

function resizeCanvas() {
  const shellStyles = getComputedStyle(shell);
  const padX = parseFloat(shellStyles.paddingLeft) + parseFloat(shellStyles.paddingRight);
  const padY = parseFloat(shellStyles.paddingTop) + parseFloat(shellStyles.paddingBottom);
  const gapY = parseFloat(shellStyles.rowGap || shellStyles.gap) || 0;
  const hudHeight = hudBar ? hudBar.offsetHeight : 0;
  const controlsHeight = controlsBar ? controlsBar.offsetHeight : 0;
  const legendHeight = controlsLegend ? controlsLegend.offsetHeight : 0;
  const gapCount =
    (hudBar ? 1 : 0) +
    (controlsBar ? 1 : 0) +
    (controlsLegend && legendHeight > 0 ? 1 : 0);

  const availWidth = Math.max(1, shell.clientWidth - padX);
  const availHeight = Math.max(
    1,
    shell.clientHeight - padY - hudHeight - controlsHeight - legendHeight - gapY * gapCount
  );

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

  if (hudBar) {
    hudBar.style.maxWidth = `${displayWidth}px`;
  }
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

function recordContact(entity, type, label) {
  entity.collision.isColliding = true;
  entity.collision.contacts.push({ type, label });
  entity.collision.contactType = type;
  entity.collision.contactLabel = label;
  entity.collision.lastContactTimer = 0.35;
}

function resetCollisionFrame(entity) {
  const { collision } = entity;
  collision.walls.left = false;
  collision.walls.right = false;
  collision.walls.top = false;
  collision.walls.bottom = false;
  collision.isColliding = false;
  collision.contacts.length = 0;
}

function resolveBoundaryCollisions(entity, dt = 1 / 60) {
  const { collision, radius } = entity;
  if (!collision.enabled) return;

  if (entity.x - radius < bounds.left) {
    entity.x = bounds.left + radius;
    const hitHard = entity.vx < -45;
    entity.vx = Math.abs(entity.vx) * collision.restitution;
    collision.walls.left = true;
    if (hitHard) wallFlashes.left = 1;
    recordContact(entity, 'wall', 'left wall');
  } else if (entity.x + radius > bounds.right) {
    entity.x = bounds.right - radius;
    const hitHard = entity.vx > 45;
    entity.vx = -Math.abs(entity.vx) * collision.restitution;
    collision.walls.right = true;
    if (hitHard) wallFlashes.right = 1;
    recordContact(entity, 'wall', 'right wall');
  }

  if (entity.y - radius < bounds.top) {
    entity.y = bounds.top + radius;
    const hitHard = entity.vy < -45;
    entity.vy = Math.abs(entity.vy) * collision.restitution;
    collision.walls.top = true;
    if (hitHard) wallFlashes.top = 1;
    recordContact(entity, 'wall', 'ceiling');
  } else if (entity.y + radius > bounds.bottom) {
    entity.y = bounds.bottom - radius;
    const hitHard = entity.vy > 80;
    const bounceVy = Math.abs(entity.vy) * collision.restitution;
    entity.vy = bounceVy < FLOOR_BOUNCE_THRESHOLD ? 0 : -bounceVy;
    entity.vx *= Math.pow(collision.friction, dt * 60);
    collision.walls.bottom = true;
    if (hitHard) wallFlashes.bottom = 1;
    recordContact(entity, 'wall', 'floor');
  }
}

/**
 * Resolves circle-vs-AABB collision between a movable entity and a solid platform.
 */
function resolveCircleRectCollision(entity, rect, dt = 1 / 60) {
  if (!entity.collision.enabled) return false;

  const closestX = Math.max(rect.x, Math.min(entity.x, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(entity.y, rect.y + rect.height));

  let dx = entity.x - closestX;
  let dy = entity.y - closestY;
  let distSq = dx * dx + dy * dy;
  const r = entity.radius;

  if (distSq >= r * r) return false;

  let nx = 0;
  let ny = 0;
  let overlap = 0;

  if (distSq === 0) {
    // Center is inside the rectangle: push out along the shallowest edge axis
    const penLeft = entity.x - rect.x;
    const penRight = rect.x + rect.width - entity.x;
    const penTop = entity.y - rect.y;
    const penBottom = rect.y + rect.height - entity.y;
    const minPen = Math.min(penLeft, penRight, penTop, penBottom);

    if (minPen === penTop) {
      ny = -1;
      overlap = penTop + r;
    } else if (minPen === penBottom) {
      ny = 1;
      overlap = penBottom + r;
    } else if (minPen === penLeft) {
      nx = -1;
      overlap = penLeft + r;
    } else {
      nx = 1;
      overlap = penRight + r;
    }
  } else {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    overlap = r - dist;
  }

  entity.x += nx * overlap;
  entity.y += ny * overlap;

  const bodyVx = rect.vx || 0;
  const bodyVy = rect.vy || 0;
  const rvx = entity.vx - bodyVx;
  const rvy = entity.vy - bodyVy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    const restitution = Math.min(entity.collision.restitution, rect.restitution);
    const bounceSpeed = Math.abs(vn) * restitution;

    if (ny < -0.7 && bounceSpeed < FLOOR_BOUNCE_THRESHOLD) {
      // Settle smoothly on top of static or shifting platforms instead of micro-bouncing
      entity.vx -= vn * nx;
      entity.vy -= vn * ny;
    } else {
      entity.vx -= (1 + restitution) * vn * nx;
      entity.vy -= (1 + restitution) * vn * ny;
    }

    // Apply tangential friction relative to the platform's own motion
    const tx = -ny;
    const ty = nx;
    const vtRel = (entity.vx - bodyVx) * tx + (entity.vy - bodyVy) * ty;
    const dampedVtRel = vtRel * Math.pow(rect.friction, dt * 60);
    const deltaVt = dampedVtRel - vtRel;
    entity.vx += deltaVt * tx;
    entity.vy += deltaVt * ty;

    if (Math.abs(vn) > 65) {
      rect.hitFlash = 1;
    }
    if (Math.abs(vn) > 220) {
      spawnBurst(entity.x - nx * entity.radius, entity.y - ny * entity.radius, '#fde68a', 5, 110);
    }
  }

  recordContact(entity, 'platform', rect.id);
  return true;
}

/**
 * Resolves circle-vs-circle collision between a movable entity and a circular bumper.
 */
function resolveCircleBumperCollision(entity, bumper) {
  if (!entity.collision.enabled) return false;

  const dx = entity.x - bumper.x;
  const dy = entity.y - bumper.y;
  const dist = Math.hypot(dx, dy);
  const minDist = entity.radius + bumper.radius;

  if (dist >= minDist) return false;

  const nx = dist > 0.0001 ? dx / dist : 0;
  const ny = dist > 0.0001 ? dy / dist : -1;
  const overlap = minDist - dist;

  entity.x += nx * overlap;
  entity.y += ny * overlap;

  const bodyVx = bumper.vx || 0;
  const bodyVy = bumper.vy || 0;
  const vn = (entity.vx - bodyVx) * nx + (entity.vy - bodyVy) * ny;
  if (vn < 0) {
    const restitution = bumper.restitution;
    const bounceBoost = Math.abs(vn) > 45 ? bumper.bounceBoost : 0;
    entity.vx -= (1 + restitution) * vn * nx;
    entity.vy -= (1 + restitution) * vn * ny;
    entity.vx += nx * bounceBoost;
    entity.vy += ny * bounceBoost;

    // Keep bumper launches within safe speed limit
    const speed = Math.hypot(entity.vx, entity.vy);
    if (speed > MAX_RELEASE_SPEED) {
      const scale = MAX_RELEASE_SPEED / speed;
      entity.vx *= scale;
      entity.vy *= scale;
    }

    if (Math.abs(vn) > 35) {
      bumper.hitFlash = 1;
    }
  }

  recordContact(entity, 'bumper', bumper.id);
  return true;
}

/**
 * Resolves all collisions between the movable entity and walls, platforms, and bumpers.
 */
function resolveStageCollisions(entity, dt = 1 / 60) {
  resetCollisionFrame(entity);

  // Two passes prevent corner/pinch overlap between moving gates and walls
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < platforms.length; i++) {
      resolveCircleRectCollision(entity, platforms[i], dt);
    }
    for (let i = 0; i < bumpers.length; i++) {
      resolveCircleBumperCollision(entity, bumpers[i]);
    }
    resolveBoundaryCollisions(entity, dt);
  }
}

/**
 * Pushes a point (such as a slack rope node) outside walls, platforms, and bumpers.
 */
function pushPointOutsideStage(point, margin = 3) {
  point.x = Math.max(bounds.left + margin, Math.min(bounds.right - margin, point.x));
  point.y = Math.max(bounds.top + margin, Math.min(bounds.bottom - margin, point.y));

  for (let i = 0; i < platforms.length; i++) {
    const rect = platforms[i];
    const left = rect.x - margin;
    const right = rect.x + rect.width + margin;
    const top = rect.y - margin;
    const bottom = rect.y + rect.height + margin;

    if (point.x > left && point.x < right && point.y > top && point.y < bottom) {
      const dTop = point.y - top;
      const dBottom = bottom - point.y;
      const dLeft = point.x - left;
      const dRight = right - point.x;
      const minD = Math.min(dTop, dBottom, dLeft, dRight);

      if (minD === dTop) point.y = top;
      else if (minD === dBottom) point.y = bottom;
      else if (minD === dLeft) point.x = left;
      else point.x = right;
    }
  }

  for (let i = 0; i < bumpers.length; i++) {
    const bumper = bumpers[i];
    const dx = point.x - bumper.x;
    const dy = point.y - bumper.y;
    const dist = Math.hypot(dx, dy);
    const minDist = bumper.radius + margin;

    if (dist < minDist) {
      const nx = dist > 0.0001 ? dx / dist : 0;
      const ny = dist > 0.0001 ? dy / dist : -1;
      point.x = bumper.x + nx * minDist;
      point.y = bumper.y + ny * minDist;
    }
  }
}

/**
 * Computes external forces (gravity + air resistance) acting on the movable object.
 */
function computeExternalForces(entity) {
  const speedPx = Math.hypot(entity.vx, entity.vy);
  const dragFactor = AIR_DRAG_LINEAR + AIR_DRAG_QUAD * speedPx;

  const pushDir = (input.keyPushRight ? 1 : 0) - (input.keyPushLeft ? 1 : 0);
  const pushForceX = pushDir * entity.mass * 360;

  return {
    fx: -entity.mass * dragFactor * entity.vx + pushForceX,
    fy: entity.mass * GRAVITY - entity.mass * dragFactor * entity.vy,
  };
}

/**
 * Calculates analytical rope tension force (in kg·px/s² and Newtons) when taut.
 * T = m * (a_ext · n + v_t^2 / L - a_reel), clamped to >= 0 because a rope can only pull.
 */
function computeRopeTension(ropeState, extFx, extFy) {
  const entity = ropeState.target;
  const dx = entity.x - ropeState.anchor.x;
  const dy = entity.y - ropeState.anchor.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.0001) {
    ropeState.angle = Math.atan2(dx, dy);
    ropeState.angularVelocity = (dx * entity.vy - dy * entity.vx) / (dist * dist);
  } else {
    ropeState.angle = 0;
    ropeState.angularVelocity = 0;
  }

  const tautEpsilon = 1.5;
  if (dist < ropeState.length - tautEpsilon || dist === 0) {
    return { active: false, tensionPx: 0, nx: 0, ny: 0 };
  }

  const nx = dx / dist;
  const ny = dy / dist;

  // Radial velocity and tangential speed
  const vRadial = entity.vx * nx + entity.vy * ny;
  const vtx = entity.vx - vRadial * nx;
  const vty = entity.vy - vRadial * ny;
  const vtSq = vtx * vtx + vty * vty;

  // If moving inward faster than the reel pays in, the rope goes slack
  if (vRadial < ropeState.reelVelocity - 2 && dist < ropeState.length - 0.1) {
    return { active: false, tensionPx: 0, nx, ny };
  }

  const aExtDotN = (extFx * nx + extFy * ny) / entity.mass;
  const centripetal = vtSq / Math.max(1, ropeState.length);
  const tensionAccel = aExtDotN + centripetal - ropeState.reelAccel;

  if (tensionAccel <= 0 && dist <= ropeState.length + 0.01) {
    return { active: false, tensionPx: 0, nx, ny };
  }

  const tensionPx = Math.max(0, entity.mass * tensionAccel);
  return { active: true, tensionPx, nx, ny };
}

/**
 * Enforces an inextensible rope distance constraint: pulls freely when slack,
 * clamps distance and removes outward radial velocity relative to reel rate when taut.
 * Returns any extra snap/impulse tension force (in kg·px/s²) needed to stop outward motion.
 */
function resolveRopeConstraint(ropeState, dt) {
  const entity = ropeState.target;
  const dx = entity.x - ropeState.anchor.x;
  const dy = entity.y - ropeState.anchor.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= ropeState.length || dist === 0) {
    return { snapped: false, impulseTensionPx: 0 };
  }

  const nx = dx / dist;
  const ny = dy / dist;

  // Project entity back onto the rope circle
  entity.x = ropeState.anchor.x + nx * ropeState.length;
  entity.y = ropeState.anchor.y + ny * ropeState.length;

  // Remove outward radial velocity relative to current reel rate so the entity stays smoothly connected
  let impulseTensionPx = 0;
  const radialSpeed = entity.vx * nx + entity.vy * ny;
  const allowedRadialSpeed = ropeState.reelVelocity;
  if (radialSpeed > allowedRadialSpeed) {
    const excess = radialSpeed - allowedRadialSpeed;
    entity.vx -= excess * nx;
    entity.vy -= excess * ny;
    if (dt > 0) {
      // Clamp visual impulse spikes so readouts stay informative
      impulseTensionPx = Math.min(
        entity.mass * GRAVITY * 5,
        (entity.mass * excess) / dt
      );
    }
  }

  return { snapped: true, impulseTensionPx };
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

    // Keep slack rope outside walls, platforms, and bumpers
    for (let i = 1; i < count - 1; i++) {
      pushPointOutsideStage(nodes[i], 3);
    }
  }
}

function update(dt) {
  if (transition.active) {
    updateTransition(dt);
    updateObjectives(dt);
    updateHUD();
    return;
  }

  // Freeze physics while completion/failure modal is displayed
  if (levelState.status !== 'playing') {
    updateObjectives(dt);
    updateHUD();
    return;
  }

  // Decay selection pulse animations on anchors and hit flashes on stage elements
  for (let i = 0; i < anchors.length; i++) {
    if (anchors[i].pulse > 0) {
      anchors[i].pulse = Math.max(0, anchors[i].pulse - dt * 2.8);
    }
  }
  for (let i = 0; i < platforms.length; i++) {
    if (platforms[i].hitFlash > 0) {
      platforms[i].hitFlash = Math.max(0, platforms[i].hitFlash - dt * 4);
    }
  }
  for (let i = 0; i < bumpers.length; i++) {
    if (bumpers[i].hitFlash > 0) {
      bumpers[i].hitFlash = Math.max(0, bumpers[i].hitFlash - dt * 3.5);
    }
  }
  wallFlashes.left = Math.max(0, wallFlashes.left - dt * 4);
  wallFlashes.right = Math.max(0, wallFlashes.right - dt * 4);
  wallFlashes.top = Math.max(0, wallFlashes.top - dt * 4);
  wallFlashes.bottom = Math.max(0, wallFlashes.bottom - dt * 4);
  if (player.collision.lastContactTimer > 0) {
    player.collision.lastContactTimer = Math.max(0, player.collision.lastContactTimer - dt);
    if (player.collision.lastContactTimer === 0 && !player.collision.isColliding) {
      player.collision.contactType = null;
      player.collision.contactLabel = 'none';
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
    if (levelState.status === 'playing') {
      levelState.usedLengthControl = true;
    }
  }

  if (drag.mode === 'player') {
    updateMovingStageElements(dt);
    advanceRopeLength(dt);

    const prevX = player.x;
    const prevY = player.y;

    player.x = drag.targetX;
    player.y = drag.targetY;
    player.vx = 0;
    player.vy = 0;
    player.ax = 0;
    player.ay = 0;

    const constraint = resolveRopeConstraint(rope, dt);
    clampPlayerToBounds(player);
    resolveStageCollisions(player, dt);

    if (dt > 0) {
      const instVx = (player.x - prevX) / dt;
      const instVy = (player.y - prevY) / dt;
      drag.vx = drag.vx * 0.5 + instVx * 0.5;
      drag.vy = drag.vy * 0.5 + instVy * 0.5;
    }

    const dx = player.x - rope.anchor.x;
    const dy = player.y - rope.anchor.y;
    const dist = Math.hypot(dx, dy);
    rope.angle = dist > 0.0001 ? Math.atan2(dx, dy) : 0;
    rope.angularVelocity = 0;
    rope.isTaut = constraint.snapped || dist >= rope.length - 1.5;

    const staticTensionN = rope.isTaut && dist > 0.0001
      ? Math.max(0, player.mass * GRAVITY_MS2 * (dy / dist))
      : 0;
    rope.tensionForce = staticTensionN;
    rope.displayTension += (rope.tensionForce - rope.displayTension) * Math.min(1, dt * 12);
    rope.tension = Math.min(1, rope.displayTension / (player.mass * GRAVITY_MS2 * MAX_TENSION_VISUAL_G));
    player.speed = Math.hypot(drag.vx, drag.vy) / PIXELS_PER_METER;

    // Update subtle speed trail
  if (player.speed > 2.2) {
    player.trail.push({ x: player.x, y: player.y });
    if (player.trail.length > 6) player.trail.shift();
  } else if (player.trail.length > 0) {
    player.trail.shift();
  }

  updateObjectives(dt, substepTargetHit);
    updateRopeControlsUI();
    updateHUD();
    updateRopeVisualNodes(dt);
    return;
  }

  const subDt = dt / PHYSICS_SUBSTEPS;
  const activeAnchor = rope.anchor;

  const dragStartAnchorX = activeAnchor.x;
  const dragStartAnchorY = activeAnchor.y;
  const draggingActiveAnchor =
    drag.mode === 'anchor' && drag.moved && drag.anchorIndex === activeAnchorIndex;

  const moveAnchorDir = (input.keyRight ? 1 : 0) - (input.keyLeft ? 1 : 0);
  if ((draggingActiveAnchor || moveAnchorDir !== 0) && levelState.status === 'playing') {
    levelState.usedAnchorControl = true;
  }
  let maxSubstepTensionN = 0;
  let anySubstepTaut = false;
  const substepTargetHit = { inside: false, centered: false, hazard: null };

  for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
    updateMovingStageElements(subDt);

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

    // 1. Sum external forces (gravity + air resistance)
    const ext = computeExternalForces(player);

    // 2. Compute analytical rope tension force when taut
    const tensionInfo = computeRopeTension(rope, ext.fx, ext.fy);
    let totalFx = ext.fx;
    let totalFy = ext.fy;
    let substepTensionPx = 0;

    if (tensionInfo.active && tensionInfo.tensionPx > 0) {
      // Rope pulls strictly inward toward the anchor
      totalFx -= tensionInfo.tensionPx * tensionInfo.nx;
      totalFy -= tensionInfo.tensionPx * tensionInfo.ny;
      substepTensionPx = tensionInfo.tensionPx;
    }

    // 3. Apply Newton's second law (a = F / m) and semi-implicit Euler integration
    player.ax = totalFx / player.mass;
    player.ay = totalFy / player.mass;

    player.vx += player.ax * subDt;
    player.vy += player.ay * subDt;

    player.x += player.vx * subDt;
    player.y += player.vy * subDt;

    // 4. Exact positional/velocity constraint projection and stage collision resolution
    const constraint = resolveRopeConstraint(rope, subDt);
    resolveStageCollisions(player, subDt);

    // Track target zone & hazard contact across substeps so fast swings never tunnel past hazards
    if (levelState.status === 'playing') {
      const zc = checkTargetZone(player, targetZone);
      if (zc.inside) substepTargetHit.inside = true;
      if (zc.centered) substepTargetHit.centered = true;

      if (!substepTargetHit.hazard) {
        const hz = checkHazardCollision(player);
        if (hz) substepTargetHit.hazard = hz;
      }
    }

    if (tensionInfo.active || constraint.snapped) {
      anySubstepTaut = true;
      const totalTensionPx = Math.max(substepTensionPx, constraint.impulseTensionPx);
      const tensionN = totalTensionPx / PIXELS_PER_METER;
      if (tensionN > maxSubstepTensionN) maxSubstepTensionN = tensionN;
    }
  }

  // Update final frame physics telemetry
  player.speed = Math.hypot(player.vx, player.vy) / PIXELS_PER_METER;
  rope.isTaut = anySubstepTaut;
  rope.tensionForce = anySubstepTaut ? maxSubstepTensionN : 0;

  // Smooth displayed tension slightly so snap spikes remain readable
  const smoothRate = Math.min(1, dt * 14);
  rope.displayTension += (rope.tensionForce - rope.displayTension) * smoothRate;
  rope.tension = Math.min(1, rope.displayTension / (player.mass * GRAVITY_MS2 * MAX_TENSION_VISUAL_G));

  // Refresh exact final angle & angular velocity for telemetry
  const fdx = player.x - rope.anchor.x;
  const fdy = player.y - rope.anchor.y;
  const fdist = Math.hypot(fdx, fdy);
  if (fdist > 0.0001) {
    rope.angle = Math.atan2(fdx, fdy);
    rope.angularVelocity = (fdx * player.vy - fdy * player.vx) / (fdist * fdist);
  }

  // Update subtle speed trail
  if (player.speed > 2.2) {
    player.trail.push({ x: player.x, y: player.y });
    if (player.trail.length > 6) player.trail.shift();
  } else if (player.trail.length > 0) {
    player.trail.shift();
  }

  updateObjectives(dt, substepTargetHit);
  updateRopeControlsUI();
  updateHUD();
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

  // Highlight wall edges briefly on hard impact
  const drawWallFlash = (alpha, x1, y1, x2, y2) => {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.strokeStyle = COLORS.wallHit;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  };

  drawWallFlash(wallFlashes.left, bounds.left, bounds.top, bounds.left, bounds.bottom);
  drawWallFlash(wallFlashes.right, bounds.right, bounds.top, bounds.right, bounds.bottom);
  drawWallFlash(wallFlashes.top, bounds.left, bounds.top, bounds.right, bounds.top);
  drawWallFlash(wallFlashes.bottom, bounds.left, bounds.bottom, bounds.right, bounds.bottom);
}

function drawMotionRails() {
  ctx.save();
  ctx.lineCap = 'round';

  const drawRail = (x1, y1, x2, y2, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small endpoint caps
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x1, y1, 3, 0, Math.PI * 2);
    ctx.arc(x2, y2, 3, 0, Math.PI * 2);
    ctx.fill();
  };

  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (!p.motion) continue;
    const cx = p.baseX + p.width / 2;
    const cy = p.baseY + p.height / 2;
    if (p.motion.axis === 'x') {
      drawRail(cx - p.motion.amp, cy, cx + p.motion.amp, cy, 'rgba(125, 211, 252, 0.25)');
    } else {
      drawRail(cx, cy - p.motion.amp, cx, cy + p.motion.amp, 'rgba(125, 211, 252, 0.25)');
    }
  }

  for (let i = 0; i < bumpers.length; i++) {
    const b = bumpers[i];
    if (!b.motion) continue;
    if (b.motion.axis === 'x') {
      drawRail(b.baseX - b.motion.amp, b.baseY, b.baseX + b.motion.amp, b.baseY, 'rgba(56, 189, 248, 0.25)');
    } else {
      drawRail(b.baseX, b.baseY - b.motion.amp, b.baseX, b.baseY + b.motion.amp, 'rgba(56, 189, 248, 0.25)');
    }
  }

  for (let i = 0; i < movingHazards.length; i++) {
    const mh = movingHazards[i];
    if (!mh.motion) continue;
    if (mh.motion.axis === 'x') {
      drawRail(mh.baseX - mh.motion.amp, mh.baseY, mh.baseX + mh.motion.amp, mh.baseY, 'rgba(244, 63, 94, 0.3)');
    } else {
      drawRail(mh.baseX, mh.baseY - mh.motion.amp, mh.baseX, mh.baseY + mh.motion.amp, 'rgba(244, 63, 94, 0.3)');
    }
  }

  ctx.restore();
}

function drawSpikeHazards() {
  for (let i = 0; i < spikeHazards.length; i++) {
    const s = spikeHazards[i];
    const toothCount = Math.max(3, Math.round(s.width / 8));
    const toothW = s.width / toothCount;

    ctx.save();
    if (s.hitFlash > 0) {
      ctx.shadowColor = COLORS.hazardGlow;
      ctx.shadowBlur = 16 * s.hitFlash;
    }

    ctx.fillStyle = s.hitFlash > 0.1 ? '#ffe4e6' : COLORS.hazardPrimary;
    ctx.strokeStyle = COLORS.hazardDark;
    ctx.lineWidth = 1;
    ctx.beginPath();

    for (let t = 0; t < toothCount; t++) {
      const x0 = s.x + t * toothW;
      const xMid = x0 + toothW / 2;
      const x1 = x0 + toothW;

      if (s.direction === 'down') {
        ctx.moveTo(x0, s.y);
        ctx.lineTo(xMid, s.y + s.height);
        ctx.lineTo(x1, s.y);
      } else {
        ctx.moveTo(x0, s.y + s.height);
        ctx.lineTo(xMid, s.y);
        ctx.lineTo(x1, s.y + s.height);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawHazardBeams() {
  for (let i = 0; i < hazardBeams.length; i++) {
    const b = hazardBeams[i];
    ctx.save();

    if (b.state === 'off') {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 8]);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (b.state === 'warning') {
      const flicker = 0.35 + 0.45 * Math.abs(Math.sin(levelState.pulsePhase * 12));
      ctx.strokeStyle = `rgba(251, 191, 36, ${flicker})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      // Active crimson laser beam
      ctx.shadowColor = COLORS.hazardGlow;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = b.hitFlash > 0.1 ? '#ffffff' : '#ffe4e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    }

    // Emitter cap nodes
    const capColor = b.state === 'active'
      ? COLORS.hazardPrimary
      : b.state === 'warning'
        ? '#fbbf24'
        : '#64748b';
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = capColor;
    ctx.lineWidth = 2;
    [
      [b.x1, b.y1],
      [b.x2, b.y2],
    ].forEach(([ex, ey]) => {
      ctx.beginPath();
      ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    ctx.restore();
  }
}

function drawMovingHazards() {
  for (let i = 0; i < movingHazards.length; i++) {
    const mh = movingHazards[i];
    const r = mh.radius;

    ctx.save();
    ctx.translate(mh.x, mh.y);

    // Subtle pulsing warning aura
    ctx.strokeStyle = `rgba(244, 63, 94, ${0.3 + 0.18 * Math.sin(levelState.pulsePhase * 2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating spiky/notched outer ring
    ctx.save();
    ctx.rotate(levelState.motionTime * 2.6);
    ctx.fillStyle = COLORS.hazardDark;
    ctx.strokeStyle = COLORS.hazardPrimary;
    ctx.lineWidth = 2;
    const spikes = 8;
    ctx.beginPath();
    for (let s = 0; s < spikes * 2; s++) {
      const a = (Math.PI * s) / spikes;
      const rad = s % 2 === 0 ? r + 3 : r - 3;
      if (s === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Glowing inner danger core
    ctx.shadowColor = COLORS.hazardGlow;
    ctx.shadowBlur = 14;
    ctx.fillStyle = mh.hitFlash > 0.1 ? '#ffe4e6' : COLORS.hazardPrimary;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function drawPlatforms() {
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    const r = 6;

    ctx.save();
    // Subtle drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y + 4, p.width, p.height, r);
    ctx.fill();

    // Platform body gradient
    const grad = ctx.createLinearGradient(0, p.y, 0, p.y + p.height);
    grad.addColorStop(0, COLORS.platformFillTop);
    grad.addColorStop(1, COLORS.platformFillBottom);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.width, p.height, r);
    ctx.fill();

    // Hit flash glow
    if (p.hitFlash > 0) {
      ctx.shadowColor = COLORS.platformHitGlow;
      ctx.shadowBlur = 14 * p.hitFlash;
    }

    ctx.strokeStyle = p.hitFlash > 0.1 ? COLORS.platformHitGlow : COLORS.platformBorder;
    ctx.lineWidth = p.hitFlash > 0.1 ? 2.2 : 1.5;
    ctx.stroke();

    // Crisp top contact edge highlight (distinct amber-cyan tint for shifting platforms)
    ctx.shadowBlur = 0;
    ctx.strokeStyle = p.hitFlash > 0.1
      ? '#fde68a'
      : p.id === 'target-pad'
        ? 'rgba(52, 211, 153, 0.7)'
        : p.motion
          ? '#38bdf8'
          : COLORS.platformTopAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + r, p.y + 1.5);
    ctx.lineTo(p.x + p.width - r, p.y + 1.5);
    ctx.stroke();

    // Subtle motion arrow glyph centered on shifting platforms
    if (p.motion && !p.label) {
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(186, 230, 253, 0.65)';
      ctx.fillText(p.motion.axis === 'x' ? '↔' : '↕', p.x + p.width / 2, p.y + p.height / 2 + 0.5);
    }

    // Optional subtle platform label (START / GOAL)
    if (p.label) {
      ctx.font = '700 10px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p.id === 'target-pad'
        ? 'rgba(110, 231, 183, 0.75)'
        : 'rgba(148, 163, 184, 0.7)';
      ctx.fillText(p.label, p.x + p.width / 2, p.y + p.height / 2 + 0.5);
    }

    ctx.restore();
  }
}

function drawTrainingGuidePath() {
  const levelDef = getCurrentLevel();
  // Subtle dashed route connecting start -> rings -> target
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 10]);
  ctx.beginPath();
  ctx.moveTo(
    levelDef.anchors[levelDef.startAnchorIndex].x,
    levelDef.anchors[levelDef.startAnchorIndex].y + levelDef.startRopeLength
  );
  for (let i = 0; i < trainingRings.length; i++) {
    ctx.lineTo(trainingRings[i].x, trainingRings[i].y);
  }
  ctx.lineTo(targetZone.x, targetZone.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawHazards() {
  for (let i = 0; i < hazards.length; i++) {
    const h = hazards[i];
    ctx.save();

    if (h.hitFlash > 0) {
      ctx.shadowColor = COLORS.hazardGlow;
      ctx.shadowBlur = 18 * h.hitFlash;
    }

    // Hazard base fill
    ctx.fillStyle = h.hitFlash > 0.1 ? COLORS.hazardPrimary : COLORS.hazardDark;
    ctx.beginPath();
    ctx.rect(h.x, h.y, h.width, h.height);
    ctx.fill();

    // Diagonal warning stripes clipped inside hazard strip
    ctx.save();
    ctx.beginPath();
    ctx.rect(h.x, h.y, h.width, h.height);
    ctx.clip();
    ctx.strokeStyle = COLORS.hazardStripe;
    ctx.lineWidth = 6;
    for (let sx = h.x - h.height; sx < h.x + h.width + h.height; sx += 16) {
      ctx.beginPath();
      ctx.moveTo(sx, h.y + h.height + 2);
      ctx.lineTo(sx + h.height + 4, h.y - 2);
      ctx.stroke();
    }
    ctx.restore();

    // Glowing top warning edge
    ctx.strokeStyle = COLORS.hazardPrimary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(h.x, h.y + 1);
    ctx.lineTo(h.x + h.width, h.y + 1);
    ctx.stroke();

    ctx.restore();
  }
}

function drawTransitionOverlay() {
  if (!transition.active && transition.alpha <= 0.005) return;

  const levelDef = getCurrentLevel();
  ctx.save();
  ctx.globalAlpha = transition.alpha;
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`LEVEL ${levelDef.number}`, WORLD_WIDTH / 2, WORLD_HEIGHT / 2 - 20);

  ctx.font = '700 32px system-ui, -apple-system, sans-serif';
  ctx.fillStyle = '#f1f5f9';
  ctx.fillText(levelDef.name, WORLD_WIDTH / 2, WORLD_HEIGHT / 2 + 12);
  ctx.restore();
}

function drawTrainingRings() {
  for (let i = 0; i < trainingRings.length; i++) {
    const ring = trainingRings[i];
    if (ring.collected && ring.collectAnim <= 0) continue;

    ctx.save();
    const pulse = Math.sin(levelState.pulsePhase + i * 1.4) * 2.5;

    if (ring.collected) {
      const expand = (1 - ring.collectAnim) * 22;
      ctx.strokeStyle = `rgba(125, 211, 252, ${ring.collectAnim * 0.8})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius + expand, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.shadowColor = COLORS.ringGlow;
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.radius + pulse * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawTargetZone() {
  const { x, y, radius, inside, centered, reached, hitFlash, progress } = targetZone;
  const pulse = Math.sin(levelState.pulsePhase) * 3;
  const goalPad = platforms.find((p) => p.id === 'target-pad');

  ctx.save();

  // Soft vertical beacon beam anchored to the GOAL platform so the zone stands out clearly
  if (goalPad) {
    const beamTop = y - radius - 26;
    const beamBottom = goalPad.y;
    const beamWidth = radius * 1.9;
    const beamGrad = ctx.createLinearGradient(0, beamTop, 0, beamBottom);
    beamGrad.addColorStop(0, 'rgba(16, 185, 129, 0)');
    beamGrad.addColorStop(0.55, inside || reached ? 'rgba(52, 211, 153, 0.14)' : 'rgba(16, 185, 129, 0.08)');
    beamGrad.addColorStop(1, inside || reached ? 'rgba(52, 211, 153, 0.24)' : 'rgba(16, 185, 129, 0.16)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(x - beamWidth / 2, beamTop, beamWidth, beamBottom - beamTop);
  }

  // Expanding completion burst ring when reached
  if (hitFlash > 0) {
    const expand = (1 - hitFlash) * 44;
    ctx.strokeStyle = `rgba(110, 231, 183, ${hitFlash * 0.85})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius + 6 + expand, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Outer breathing halo
  ctx.strokeStyle = reached
    ? 'rgba(110, 231, 183, 0.8)'
    : inside
      ? 'rgba(110, 231, 183, 0.58)'
      : 'rgba(16, 185, 129, 0.28)';
  ctx.lineWidth = inside || reached ? 2.5 : 2;
  ctx.beginPath();
  ctx.arc(x, y, radius + 9 + pulse, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating dashed outer reticle ring
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(levelState.pulsePhase * 0.3);
  ctx.strokeStyle = inside || reached ? 'rgba(110, 231, 183, 0.7)' : 'rgba(52, 211, 153, 0.45)';
  ctx.lineWidth = 1.75;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.arc(0, 0, radius + 16, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Cardinal reticle ticks (N / E / S / W)
  const tickInner = radius + 4;
  const tickOuter = radius + 13;
  ctx.strokeStyle = inside || reached ? COLORS.targetBright : COLORS.targetPrimary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - tickOuter); ctx.lineTo(x, y - tickInner);
  ctx.moveTo(x, y + tickInner); ctx.lineTo(x, y + tickOuter);
  ctx.moveTo(x - tickOuter, y); ctx.lineTo(x - tickInner, y);
  ctx.moveTo(x + tickInner, y); ctx.lineTo(x + tickOuter, y);
  ctx.stroke();

  // Main target zone body
  ctx.shadowColor = COLORS.targetGlow;
  ctx.shadowBlur = reached ? 30 : inside ? 24 : 14;
  ctx.fillStyle = reached
    ? 'rgba(16, 185, 129, 0.32)'
    : inside
      ? 'rgba(16, 185, 129, 0.24)'
      : 'rgba(16, 185, 129, 0.12)';
  ctx.strokeStyle = inside || reached ? COLORS.targetBright : COLORS.targetPrimary;
  ctx.lineWidth = inside || reached ? 3 : 2.5;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;

  // Inner concentric bullseye ring
  ctx.strokeStyle = centered || reached ? 'rgba(167, 243, 208, 0.85)' : 'rgba(110, 231, 183, 0.45)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.arc(x, y, radius * 0.58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center label / progress readout / checkmark
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (reached) {
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText('✓', x, y + 1);
  } else if (progress > 0.02) {
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#d1fae5';
    ctx.fillText(`${Math.round(progress * 100)}%`, x, y + 0.5);
  } else {
    ctx.font = '700 10px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText('TARGET', x, y);
  }

  // Dwell progress arc when orb is inside target
  if (progress > 0.01) {
    ctx.strokeStyle = '#6ee7b7';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, radius + 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
    ctx.stroke();
  }

  // Floating status pill right above the target zone
  const labelY = y - radius - 26;
  ctx.font = '700 10px system-ui, -apple-system, sans-serif';
  if (reached) {
    ctx.fillStyle = '#6ee7b7';
    ctx.fillText('TARGET REACHED!', x, labelY);
  } else if (inside) {
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText(centered ? 'BULLSEYE!' : 'HOLD INSIDE…', x, labelY);
  }

  ctx.restore();
}

function drawParticles() {
  for (let i = 0; i < levelState.particles.length; i++) {
    const pt = levelState.particles[i];
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.radius * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Floating score popups (+100, +750, etc.)
  for (let i = 0; i < levelState.popups.length; i++) {
    const pop = levelState.popups[i];
    const alpha = Math.max(0, pop.life / pop.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '700 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, pop.x, pop.y);
    ctx.restore();
  }
}

function drawCountdownChallengeBar() {
  const levelDef = getCurrentLevel();
  const timeLeft = Math.max(0, levelState.timeLimit - levelState.elapsedTime);
  const ratio = Math.max(0, Math.min(1, timeLeft / levelState.timeLimit));
  const urgentAt = levelDef.urgentThreshold || 10;
  const criticalAt = levelDef.criticalThreshold || 5;

  const isCritical = levelState.status === 'playing' && timeLeft <= criticalAt;
  const isUrgent = levelState.status === 'playing' && timeLeft > criticalAt && timeLeft <= urgentAt;

  const barColor = levelState.timerBonusTimer > 0
    ? '#6ee7b7'
    : isCritical
      ? '#f43f5e'
      : isUrgent
        ? '#fbbf24'
        : '#38bdf8';

  ctx.save();

  // Subtle crimson urgency edge glow when time is nearly up
  if (isCritical) {
    const pulse = 0.25 + 0.25 * Math.sin(levelState.pulsePhase * 4.5);
    ctx.strokeStyle = `rgba(244, 63, 94, ${pulse})`;
    ctx.lineWidth = 6;
    ctx.strokeRect(bounds.left + 3, bounds.top + 3, bounds.width - 6, bounds.height - 6);
  }

  // Only show the prominent top countdown bar on timed challenge levels (e.g., Level 2)
  if (!levelDef.showCanvasCountdown) {
    ctx.restore();
    return;
  }

  // Depleting countdown bar along the top boundary wall
  const barX = bounds.left + 2;
  const barY = bounds.top + 2;
  const barW = bounds.width - 4;
  const barH = 5;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(barX, barY, barW, barH);

  ctx.fillStyle = barColor;
  if (isCritical || levelState.timerBonusTimer > 0) {
    ctx.shadowColor = barColor;
    ctx.shadowBlur = 10;
  }
  ctx.fillRect(barX, barY, barW * ratio, barH);
  ctx.shadowBlur = 0;

  // Compact centered numeric countdown pill just below the bar
  const pillW = 94;
  const pillH = 26;
  const px = WORLD_WIDTH / 2 - pillW / 2;
  const py = bounds.top + 12;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.strokeStyle = isCritical
    ? 'rgba(244, 63, 94, 0.75)'
    : isUrgent
      ? 'rgba(251, 191, 36, 0.55)'
      : 'rgba(56, 189, 248, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, 999);
  ctx.fill();
  ctx.stroke();

  ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = barColor;
  ctx.fillText(`⏱ ${timeLeft.toFixed(1)}s`, WORLD_WIDTH / 2, py + pillH / 2 + 0.5);

  ctx.restore();
}

function drawLevelBadgeAndHints() {
  const levelDef = getCurrentLevel();

  // Gentle diegetic prompts that fade away once the player tries each control
  if (levelState.status !== 'playing' || !levelDef.hints) return;

  ctx.save();
  ctx.font = '500 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (levelDef.hints.anchor && !levelState.usedAnchorControl) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.fillText(levelDef.hints.anchor.text, levelDef.hints.anchor.x, levelDef.hints.anchor.y);
  }
  if (levelDef.hints.length && !levelState.usedLengthControl) {
    ctx.fillStyle = 'rgba(167, 243, 208, 0.8)';
    ctx.fillText(levelDef.hints.length.text, levelDef.hints.length.x, levelDef.hints.length.y);
  }
  ctx.restore();
}

function drawBumpers() {
  for (let i = 0; i < bumpers.length; i++) {
    const b = bumpers[i];
    const flash = b.hitFlash;

    ctx.save();

    // Expanding bounce ripple ring on hit
    if (flash > 0) {
      const expand = (1 - flash) * 18;
      ctx.strokeStyle = `rgba(251, 191, 36, ${flash * 0.7})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 3 + expand, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.beginPath();
    ctx.arc(b.x, b.y + 3, b.radius, 0, Math.PI * 2);
    ctx.fill();

    // Outer bumper body
    if (flash > 0) {
      ctx.shadowColor = COLORS.bumperHit;
      ctx.shadowBlur = 18 * flash;
    }
    ctx.fillStyle = COLORS.bumperFill;
    ctx.strokeStyle = flash > 0.1 ? COLORS.bumperHit : COLORS.bumperRing;
    ctx.lineWidth = flash > 0.1 ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner glowing ring & core
    ctx.shadowBlur = 0;
    ctx.strokeStyle = flash > 0.1 ? 'rgba(253, 230, 138, 0.7)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = flash > 0.1 ? COLORS.bumperHit : COLORS.bumperCore;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

function getRopeColor(isTaut, tension) {
  if (!isTaut) return COLORS.ropeSlack;
  if (tension < 0.35) return COLORS.ropeTaut;
  if (tension < 0.72) return COLORS.ropeHighTension;
  return '#fbbf24'; // amber highlight under high tension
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

  // Main rope body (color, glow & slight thickness reflect calculated tension)
  const ropeColor = getRopeColor(rope.isTaut, rope.tension);
  if (rope.isTaut && rope.tension > 0.65) {
    ctx.shadowColor = ropeColor;
    ctx.shadowBlur = 10 * rope.tension;
  }
  ctx.strokeStyle = ropeColor;
  ctx.lineWidth = rope.isTaut ? 3.4 + rope.tension * 1.5 : 3.2;
  tracePath();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Braided inner highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 7]);
  tracePath();
  ctx.stroke();

  // Subtle dark weave shadow
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.lineDashOffset = 6;
  tracePath();
  ctx.stroke();
  ctx.lineDashOffset = 0;
  ctx.setLineDash([]);

  ctx.restore();
}

function drawVelocityVector(entity) {
  if (drag.mode === 'player') return;

  const speedPx = Math.hypot(entity.vx, entity.vy);
  if (speedPx < 25) return;

  const scale = 0.085;
  const maxLen = 78;
  const len = Math.min(maxLen, speedPx * scale);
  const ux = entity.vx / speedPx;
  const uy = entity.vy / speedPx;

  const startX = entity.x + ux * (entity.radius + 5);
  const startY = entity.y + uy * (entity.radius + 5);
  const endX = startX + ux * len;
  const endY = startY + uy * len;

  ctx.save();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.fillStyle = 'rgba(125, 211, 252, 0.65)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();

  const headLen = 7;
  const angle = Math.atan2(uy, ux);
  ctx.beginPath();
  ctx.moveTo(endX, endY);
  ctx.lineTo(endX - headLen * Math.cos(angle - 0.5), endY - headLen * Math.sin(angle - 0.5));
  ctx.lineTo(endX - headLen * Math.cos(angle + 0.5), endY - headLen * Math.sin(angle + 0.5));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPhysicsTelemetry() {
  const x = bounds.left + 14;
  const y = bounds.top + 14;
  const w = 186;
  const h = 109;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  const angleDeg = (rope.angle * 180) / Math.PI;
  const tensionColor = getRopeColor(rope.isTaut, rope.tension);

  ctx.font = '600 10px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('PHYSICS', x + 10, y + 8);

  // Taut / Slack badge
  ctx.textAlign = 'right';
  ctx.fillStyle = rope.isTaut ? tensionColor : '#64748b';
  ctx.fillText(rope.isTaut ? 'TAUT' : 'SLACK', x + w - 10, y + 8);

  ctx.font = '500 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  const contactColor = player.collision.contactType ? '#fbbf24' : '#64748b';
  const rows = [
    ['Speed', `${player.speed.toFixed(2)} m/s`, '#e2e8f0'],
    ['Tension', `${rope.displayTension.toFixed(1)} N`, tensionColor],
    ['Angle', `${angleDeg.toFixed(1)}°`, '#cbd5e1'],
    ['Contact', player.collision.contactType || 'none', contactColor],
  ];

  rows.forEach(([label, value, color], idx) => {
    const ry = y + 27 + idx * 17;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(label, x + 10, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.fillText(value, x + w - 10, ry);
  });

  // Compact tension bar
  const barX = x + 10;
  const barY = y + h - 10;
  const barW = w - 20;
  const barH = 4;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.fillRect(barX, barY, barW, barH);
  if (rope.tension > 0.005) {
    ctx.fillStyle = tensionColor;
    ctx.fillRect(barX, barY, barW * rope.tension, barH);
  }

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
  const { x, y, radius, collision, trail } = entity;

  // Subtle speed trail when swinging fast
  for (let i = 0; i < trail.length; i++) {
    const t = (i + 1) / (trail.length + 1);
    ctx.fillStyle = `rgba(56, 189, 248, ${t * 0.14})`;
    ctx.beginPath();
    ctx.arc(trail[i].x, trail[i].y, radius * (0.5 + 0.4 * t), 0, Math.PI * 2);
    ctx.fill();
  }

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
  ctx.save();
  if (levelState.screenShake > 0) {
    const mag = levelState.screenShake * 18;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }

  drawBackground();
  drawTrainingGuidePath();
  drawMotionRails();
  drawBoundaries();
  drawHazards();
  drawSpikeHazards();
  drawHazardBeams();
  drawPlatforms();
  drawBumpers();
  drawMovingHazards();
  drawTrainingRings();
  drawTargetZone();
  drawRope();
  drawAnchors();
  drawVelocityVector(player);
  drawPlayer(player);
  drawParticles();
  drawPhysicsTelemetry();
  drawCountdownChallengeBar();
  drawLevelBadgeAndHints();
  drawTransitionOverlay();

  ctx.restore();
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
resetBtn.addEventListener('click', resetLevel);

function handleOverlayPrimaryAction() {
  if (levelState.status === 'start') {
    levelState.status = 'playing';
    levelOverlay.hidden = true;
    updateHUD();
  } else if (levelState.status === 'game_over') {
    resetLevel();
  } else if (levelState.status === 'level_complete') {
    startLevelTransition(currentLevelIndex + 1, { commitScore: true });
  } else if (levelState.status === 'final_victory') {
    startLevelTransition(0, { resetTotalScore: true });
  }
}

function handleOverlaySecondaryAction() {
  if (levelState.status === 'game_over' || levelState.status === 'final_victory') {
    loadLevel(0, { resetTotalScore: true, initialStatus: 'start' });
  } else {
    resetLevel();
  }
}

overlayPrimaryBtn.addEventListener('click', handleOverlayPrimaryAction);
overlaySecondaryBtn.addEventListener('click', handleOverlaySecondaryAction);

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const delta = Math.sign(event.deltaY) * 18;
  setTargetRopeLength(rope.targetLength + delta);
}, { passive: false });

canvas.addEventListener('pointerdown', (event) => {
  if (levelState.status !== 'playing') return;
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

  if (event.key === 'r' || event.key === 'R') {
    resetLevel();
    return;
  }

  if ((event.key === 'Enter' || event.key === ' ') && levelState.status !== 'playing' && levelState.status !== 'transitioning') {
    event.preventDefault();
    handleOverlayPrimaryAction();
    return;
  }

  if (levelState.status !== 'playing') return;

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
  } else if (event.key === 'q' || event.key === 'Q') {
    input.keyPushLeft = true;
  } else if (event.key === 'e' || event.key === 'E') {
    input.keyPushRight = true;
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
  } else if (event.key === 'q' || event.key === 'Q') {
    input.keyPushLeft = false;
  } else if (event.key === 'e' || event.key === 'E') {
    input.keyPushRight = false;
  }
});

window.addEventListener('blur', () => {
  input.keyShorten = false;
  input.keyLengthen = false;
  input.keyLeft = false;
  input.keyRight = false;
  input.keyPushLeft = false;
  input.keyPushRight = false;
  input.btnShorten = false;
  input.btnLengthen = false;
  updateRopeControlsUI();
});

const resizeObserver = new ResizeObserver(resizeCanvas);
resizeObserver.observe(shell);
window.addEventListener('resize', resizeCanvas);

// Initialize in 'start' state
loadLevel(0, { resetTotalScore: true, initialStatus: 'start' });
resizeCanvas();
requestAnimationFrame(loop);
