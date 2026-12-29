'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let width = 0;
let height = 0;
let lastTime = 0;

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  width = window.innerWidth;
  height = window.innerHeight;

  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function update(dt) {
  // Update simulation state here
}

function render() {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '16px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('2D Canvas Ready', width / 2, height / 2);
}

function loop(timestamp) {
  const dt = lastTime ? Math.min((timestamp - lastTime) / 1000, 0.05) : 0;
  lastTime = timestamp;

  update(dt);
  render();

  requestAnimationFrame(loop);
}

window.addEventListener('resize', resizeCanvas);

resizeCanvas();
requestAnimationFrame(loop);
