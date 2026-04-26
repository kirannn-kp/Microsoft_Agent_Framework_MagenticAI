/**
 * PixelOffice.jsx
 *
 * HTML5 Canvas pixel-art virtual office for the Contoso Agent demo.
 * Tiny pixel characters sit at desks, show thought/emote bubbles,
 * and animate in real time driven by WebSocket events.
 */

import React, { useEffect, useRef, useMemo, useCallback } from 'react';
import { Box } from '@mui/material';

/* ═══════════════════════════════════════════════════════════════
   CONSTANTS
   ═══════════════════════════════════════════════════════════════ */
const TILE = 16;
const SCALE = 4;
const T = TILE * SCALE;
const COLS = 12;
const ROWS = 12;
const W = COLS * T;
const H = ROWS * T;

// Colors — warm & colorful
const WALL_COLOR = '#e8d5b7';
const WALL_TOP = '#d4b896';
const WALL_TRIM = '#c9a87a';
const FLOOR_A = '#f0e6d3';
const FLOOR_B = '#e6d9c3';
const CARPET_A = '#8b5e3c';
const CARPET_B = '#7a5232';
const CARPET_BORDER = '#a0714d';

// Cabin (boss room) bounds in tile coords
const CABIN = { col: 3.5, row: 0, w: 5, h: 3.5 };
const CABIN_DOOR = { col: 5.5, row: 3.5 }; // entrance point
const CABIN_MEETING = { col: 5.5, row: 2.5 }; // where agents stand when visiting boss

// Agent positions (col, row in tile grid)  —  gender: 'm' or 'f'
const AGENT_DEFS = {
  crm_billing:             { label: 'Billing',   gender: 'f', skinColor: '#f4a261', shirtColor: '#3b82f6', hairColor: '#5b3a1a', skirtColor: '#2563eb', desk: { col: 1.5, row: 6 }, spawn: { col: 0, row: 6 } },
  product_promotions:      { label: 'Products',  gender: 'm', skinColor: '#e9c46a', shirtColor: '#f97316', hairColor: '#2a1a0e', desk: { col: 9.5, row: 6 }, spawn: { col: 11, row: 6 } },
  security_authentication: { label: 'Security',  gender: 'f', skinColor: '#d4a373', shirtColor: '#22c55e', hairColor: '#1a1a1a', skirtColor: '#16a34a', desk: { col: 1.5, row: 9 }, spawn: { col: 0, row: 9 } },
  single_agent:            { label: 'Assistant',  gender: 'm', skinColor: '#a0aec0', shirtColor: '#8b5cf6', hairColor: '#4a5568', desk: { col: 9.5, row: 9 }, spawn: { col: 11, row: 9 } },
};
const FALLBACK_DEF = { label: 'Agent', gender: 'm', skinColor: '#ccc', shirtColor: '#888', hairColor: '#555', desk: { col: 9.5, row: 9 }, spawn: { col: 11, row: 9 } };
const ORCHESTRATOR_DESK = { col: 5.5, row: 1.5 };

function resolveDef(agentId) {
  if (!agentId) return FALLBACK_DEF;
  const id = agentId.toLowerCase();
  if (id.includes('crm') || id.includes('billing')) return AGENT_DEFS.crm_billing;
  if (id.includes('product') || id.includes('promo')) return AGENT_DEFS.product_promotions;
  if (id.includes('security') || id.includes('auth')) return AGENT_DEFS.security_authentication;
  if (id.includes('single')) return AGENT_DEFS.single_agent;
  return AGENT_DEFS[agentId] || FALLBACK_DEF;
}

/* ═══════════════════════════════════════════════════════════════
   DRAWING HELPERS (pure canvas — no images / no external assets)
   ═══════════════════════════════════════════════════════════════ */

/** Draw a pixel rect (tile-aligned) */
function pxRect(ctx, col, row, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(col * T), Math.round(row * T), Math.round(w * T), Math.round(h * T));
}

/** Draw the tiled floor + walls + decorations */
function drawRoom(ctx, time) {
  // Wall background (warm beige)
  pxRect(ctx, 0, 0, COLS, 1.8, WALL_COLOR);
  // Wall top crown molding
  pxRect(ctx, 0, 0, COLS, 0.2, WALL_TOP);
  ctx.fillStyle = '#b89a6a';
  ctx.fillRect(0, 0, W, 3);

  // Wallpaper subtle stripe pattern
  ctx.fillStyle = 'rgba(0,0,0,0.03)';
  for (let c = 0; c < COLS * 2; c++) {
    if (c % 2 === 0) ctx.fillRect(c * T / 2, 0, T / 2, 1.8 * T);
  }

  // Floor tiles (warm checkerboard)
  for (let r = 2; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const isA = (r + c) % 2 === 0;
      pxRect(ctx, c, r, 1, 1, isA ? FLOOR_A : FLOOR_B);
    }
  }

  // Carpet runner (center aisle) with border
  for (let r = 4; r < ROWS; r++) {
    // Border
    pxRect(ctx, 4.85, r, 0.15, 1, CARPET_BORDER);
    pxRect(ctx, 7, r, 0.15, 1, CARPET_BORDER);
    // Carpet body
    pxRect(ctx, 5, r, 2, 1, r % 2 === 0 ? CARPET_A : CARPET_B);
    // Carpet pattern (diamond)
    if (r % 2 === 0) {
      ctx.fillStyle = '#9a6b45';
      const cx = 6 * T, cy = r * T + T / 2;
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
    }
  }

  // Wall skirting / baseboard
  pxRect(ctx, 0, 1.8, COLS, 0.2, WALL_TRIM);
  ctx.fillStyle = '#a08050';
  ctx.fillRect(0, 2 * T - 2, W, 2);

  // ── BOSS CABIN ──
  drawCabin(ctx, time);

  // Windows (on wall, outside cabin area)
  drawWindow(ctx, 0.3, 0.3, 1.5, 1.2, time);
  drawWindow(ctx, 9.5, 0.3, 1.5, 1.2, time);

  // Wall clock
  drawClock(ctx, 1.8 * T, 0.8 * T, time);

  // Bookshelves (against wall, outside cabin)
  drawBookshelf(ctx, 0.2, 2);
  drawBookshelf(ctx, 11, 2);

  // Potted plants
  drawPlant(ctx, 0.3, 7.5, time, 'large');
  drawPlant(ctx, 11.2, 5, time, 'small');
  drawPlant(ctx, 7.5, 10.5, time, 'large');
  drawPlant(ctx, 4, 10.5, time, 'small');
  drawPlant(ctx, 0.3, 10.5, time, 'small');
  drawPlant(ctx, 11.2, 10, time, 'large');
  drawPlant(ctx, 8.5, 2.2, time, 'small');

  // Water cooler
  drawWaterCooler(ctx, 11.2, 7.5);

  // Whiteboard on wall (outside cabin)
  drawWhiteboard(ctx, 9, 0.3, 0.8, 1.2);

  // Coffee machine on wall
  drawCoffeeMachine(ctx, 0.3, 5);

  // Notice board / pin board on left wall
  drawNoticeBoard(ctx, 0.2, 2.2, 1, 1.2);

  // Coat rack near entrance
  drawCoatRack(ctx, 11.4, 2.3);

  // Pendant / ceiling lights
  drawCeilingLight(ctx, 3, 4.2, time);
  drawCeilingLight(ctx, 9, 4.2, time);
  drawCeilingLight(ctx, 3, 8, time);
  drawCeilingLight(ctx, 9, 8, time);

  // Floor mat at cabin entrance
  drawFloorMat(ctx, 5.2, 3.7, 1.6, 0.5);
}

/** Draw the boss cabin (enclosed room at top-center with glass walls and door) */
function drawCabin(ctx, time) {
  const cx = CABIN.col * T;
  const cy = CABIN.row * T;
  const cw = CABIN.w * T;
  const ch = CABIN.h * T;

  // Cabin floor (nicer carpet)
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(cx, cy, cw, ch);
  // Inner carpet
  ctx.fillStyle = '#8b5a3c';
  ctx.fillRect(cx + 4, cy + 4, cw - 8, ch - 8);
  // Carpet pattern
  ctx.fillStyle = '#7a4e30';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(cx + cw * 0.2, cy + ch * 0.25 + i * 12, cw * 0.6, 1);
  }

  // Back wall of cabin (solid, slightly darker)
  ctx.fillStyle = '#d4c4a8';
  ctx.fillRect(cx, cy, cw, 1.5 * T);
  // Wall decorations inside cabin
  ctx.fillStyle = '#c0a882';
  ctx.fillRect(cx + 6, cy + 4, cw - 12, 2);

  // Side walls (glass panels with frame)
  // Left wall
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(cx - 2, cy, 4, ch + 2);
  // Glass
  ctx.fillStyle = 'rgba(135, 206, 235, 0.2)';
  ctx.fillRect(cx - 1, cy + 1.5 * T, 3, ch - 1.5 * T);
  // Right wall
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(cx + cw - 2, cy, 4, ch + 2);
  ctx.fillStyle = 'rgba(135, 206, 235, 0.2)';
  ctx.fillRect(cx + cw - 1, cy + 1.5 * T, 3, ch - 1.5 * T);

  // Front wall (with door gap in center)
  const doorW = 1.2 * T;
  const doorX = cx + cw / 2 - doorW / 2;
  // Left part of front wall
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(cx, cy + ch - 2, doorX - cx, 4);
  // Glass left
  ctx.fillStyle = 'rgba(135, 206, 235, 0.15)';
  ctx.fillRect(cx + 2, cy + 1.5 * T, doorX - cx - 4, ch - 1.5 * T - 4);
  // Right part of front wall
  ctx.fillRect(doorX + doorW + 2, cy + 1.5 * T, cx + cw - doorX - doorW - 4, ch - 1.5 * T - 4);
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(doorX + doorW, cy + ch - 2, cx + cw - doorX - doorW, 4);

  // Door frame
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(doorX - 2, cy + ch - 2, 3, 4);
  ctx.fillRect(doorX + doorW, cy + ch - 2, 3, 4);

  // "BOSS" nameplate on front wall
  ctx.fillStyle = '#d69e2e';
  const plateX = cx + cw / 2;
  const plateY = cy + ch - 10;
  ctx.fillRect(plateX - 18, plateY - 4, 36, 10);
  ctx.fillStyle = '#5c3d2e';
  ctx.fillRect(plateX - 17, plateY - 3, 34, 8);
  ctx.font = 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#d69e2e';
  ctx.fillText('BOSS', plateX, plateY);

  // Cabin window (on back wall, inside)
  const winX = cx + cw * 0.3, winY = cy + 6;
  const winW = cw * 0.4, winH = T * 1.1;
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(winX - 2, winY - 2, winW + 4, winH + 4);
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(winX - 1, winY - 1, winW + 2, winH + 2);
  const grad = ctx.createLinearGradient(winX, winY, winX, winY + winH);
  grad.addColorStop(0, '#87ceeb');
  grad.addColorStop(1, '#70b8db');
  ctx.fillStyle = grad;
  ctx.fillRect(winX, winY, winW, winH);
  // Clouds in cabin window
  const cldX = winX + ((time / 50) % (winW + 10)) - 5;
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.arc(cldX, winY + winH * 0.35, 4, 0, Math.PI * 2);
  ctx.arc(cldX + 5, winY + winH * 0.3, 5, 0, Math.PI * 2);
  ctx.fill();
  // Cross bar
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(winX + winW / 2 - 1, winY, 2, winH);

  // Award/certificate on cabin wall
  ctx.fillStyle = '#d69e2e';
  ctx.fillRect(cx + 8, cy + T + 4, 14, 12);
  ctx.fillStyle = '#fff8e7';
  ctx.fillRect(cx + 9, cy + T + 5, 12, 10);
  ctx.fillStyle = '#d69e2e';
  ctx.fillRect(cx + 11, cy + T + 8, 8, 1);
  ctx.fillRect(cx + 12, cy + T + 11, 6, 1);

  // ── CABIN FURNITURE ──
  const f = SCALE / 3; // furniture scale factor
  // Executive chair (behind orchestrator desk)
  const chairX = cx + cw / 2;
  const chairY = cy + ch * 0.3;
  // Chair base/wheels
  ctx.fillStyle = '#333';
  ctx.fillRect(chairX - 12 * f, chairY + 20 * f, 24 * f, 3 * f);
  ctx.fillRect(chairX - 15 * f, chairY + 22 * f, 5 * f, 3 * f);
  ctx.fillRect(chairX + 10 * f, chairY + 22 * f, 5 * f, 3 * f);
  // Chair pole
  ctx.fillRect(chairX - 1.5 * f, chairY + 12 * f, 3 * f, 8 * f);
  // Chair seat
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(chairX - 13 * f, chairY + 6 * f, 26 * f, 7 * f);
  // Chair back
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(chairX - 10 * f, chairY - 12 * f, 20 * f, 19 * f);
  ctx.fillStyle = '#2d2d44';
  ctx.fillRect(chairX - 9 * f, chairY - 11 * f, 18 * f, 17 * f);
  // Stitching detail on chair back
  ctx.fillStyle = '#3d3d5c';
  ctx.fillRect(chairX - 7 * f, chairY - 5 * f, 14 * f, 1 * f);
  ctx.fillRect(chairX - 7 * f, chairY + 0 * f, 14 * f, 1 * f);
  // Chair armrests
  ctx.fillStyle = '#333';
  ctx.fillRect(chairX - 14 * f, chairY + 3 * f, 4 * f, 5 * f);
  ctx.fillRect(chairX + 10 * f, chairY + 3 * f, 4 * f, 5 * f);

  // Side table with lamp (left of cabin)
  ctx.fillStyle = '#5c3d2e';
  ctx.fillRect(cx + 12 * f, cy + ch * 0.5, 28 * f, 4 * f);
  ctx.fillRect(cx + 14 * f, cy + ch * 0.5 + 4 * f, 3 * f, 12 * f);
  ctx.fillRect(cx + 37 * f, cy + ch * 0.5 + 4 * f, 3 * f, 12 * f);
  // Lamp on side table
  ctx.fillStyle = '#d69e2e';
  ctx.fillRect(cx + 24 * f, cy + ch * 0.5 - 14 * f, 5 * f, 14 * f);
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.moveTo(cx + 18 * f, cy + ch * 0.5 - 14 * f);
  ctx.lineTo(cx + 27 * f, cy + ch * 0.5 - 22 * f);
  ctx.lineTo(cx + 36 * f, cy + ch * 0.5 - 14 * f);
  ctx.fill();
  // Lamp glow
  ctx.fillStyle = 'rgba(254, 243, 199, 0.1)';
  ctx.beginPath();
  ctx.arc(cx + 27 * f, cy + ch * 0.5 - 6 * f, 18 * f, 0, Math.PI * 2);
  ctx.fill();

  // Filing cabinet (right side of cabin)
  ctx.fillStyle = '#4a5568';
  ctx.fillRect(cx + cw - 38 * f, cy + ch * 0.4, 24 * f, 36 * f);
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(cx + cw - 37 * f, cy + ch * 0.4 + 2 * f, 22 * f, 10 * f);
  ctx.fillRect(cx + cw - 37 * f, cy + ch * 0.4 + 13 * f, 22 * f, 10 * f);
  ctx.fillRect(cx + cw - 37 * f, cy + ch * 0.4 + 25 * f, 22 * f, 9 * f);
  // Drawer handles
  ctx.fillStyle = '#a0aec0';
  ctx.fillRect(cx + cw - 29 * f, cy + ch * 0.4 + 5 * f, 6 * f, 2 * f);
  ctx.fillRect(cx + cw - 29 * f, cy + ch * 0.4 + 16 * f, 6 * f, 2 * f);
  ctx.fillRect(cx + cw - 29 * f, cy + ch * 0.4 + 28 * f, 6 * f, 2 * f);

  // Small rug in cabin
  ctx.fillStyle = '#8b3a3a';
  ctx.fillRect(cx + cw * 0.25, cy + ch * 0.7, cw * 0.5, ch * 0.15);
  ctx.fillStyle = '#a04545';
  ctx.fillRect(cx + cw * 0.27, cy + ch * 0.72, cw * 0.46, ch * 0.11);
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(cx + cw * 0.4, cy + ch * 0.74, cw * 0.2, ch * 0.07);
}

function drawWindow(ctx, col, row, w, h, time) {
  const x = col * T, y = row * T, ww = w * T, hh = h * T;
  // Outer frame (wooden)
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(x - 4, y - 4, ww + 8, hh + 8);
  // Inner frame
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(x - 2, y - 2, ww + 4, hh + 4);
  // Sky glass (animated gradient)
  const shift = Math.sin(time / 5000) * 0.1;
  const grad = ctx.createLinearGradient(x, y, x, y + hh);
  grad.addColorStop(0, '#87ceeb');
  grad.addColorStop(0.5 + shift, '#b0e0f0');
  grad.addColorStop(1, '#70b8db');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, ww, hh);
  // Clouds
  const cloudX = x + ((time / 40) % (ww + 20)) - 10;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(cloudX, y + hh * 0.3, 6, 0, Math.PI * 2);
  ctx.arc(cloudX + 7, y + hh * 0.28, 7, 0, Math.PI * 2);
  ctx.arc(cloudX + 14, y + hh * 0.32, 5, 0, Math.PI * 2);
  ctx.fill();
  // Cross bars (white wooden frame)
  ctx.fillStyle = '#f5f0e8';
  ctx.fillRect(x + ww / 2 - 1, y, 3, hh);
  ctx.fillRect(x, y + hh / 2 - 1, ww, 3);
  // Glare
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(x + 3, y + 3, ww * 0.3, hh * 0.35);
  // Curtains (small)
  ctx.fillStyle = '#c9544d';
  ctx.fillRect(x - 3, y - 2, 5, hh * 0.6);
  ctx.fillRect(x + ww - 2, y - 2, 5, hh * 0.6);
  ctx.fillStyle = '#b5443d';
  ctx.fillRect(x - 3, y - 2, 5, 4);
  ctx.fillRect(x + ww - 2, y - 2, 5, 4);
}

/** Draw a wall clock */
function drawClock(ctx, cx, cy, time) {
  // Clock body
  ctx.fillStyle = '#654321';
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fill();
  // Face
  ctx.fillStyle = '#fff8e7';
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  // Hour marks
  ctx.fillStyle = '#333';
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    ctx.fillRect(cx + Math.cos(angle) * 6 - 0.5, cy + Math.sin(angle) * 6 - 0.5, 1, 1);
  }
  // Hands
  const sec = (time / 1000) % 60;
  const min = (time / 60000) % 60;
  // Minute hand
  const mAngle = (min / 60) * Math.PI * 2 - Math.PI / 2;
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(mAngle) * 5, cy + Math.sin(mAngle) * 5);
  ctx.stroke();
  // Second hand
  const sAngle = (sec / 60) * Math.PI * 2 - Math.PI / 2;
  ctx.strokeStyle = '#e53e3e';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sAngle) * 6, cy + Math.sin(sAngle) * 6);
  ctx.stroke();
  // Center dot
  ctx.fillStyle = '#333';
  ctx.beginPath();
  ctx.arc(cx, cy, 1, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw a bookshelf */
function drawBookshelf(ctx, col, row) {
  const x = Math.round(col * T), y = Math.round(row * T);
  const sw = T, sh = T * 2;
  // Shelf frame (dark wood)
  ctx.fillStyle = '#5c3d2e';
  ctx.fillRect(x, y, sw, sh);
  // Back panel
  ctx.fillStyle = '#7a5440';
  ctx.fillRect(x + 2, y + 2, sw - 4, sh - 4);
  // Shelves
  ctx.fillStyle = '#5c3d2e';
  ctx.fillRect(x, y + sh * 0.33, sw, 3);
  ctx.fillRect(x, y + sh * 0.66, sw, 3);
  // Books (colorful!)
  const bookColors = [
    ['#e53e3e', '#dd6b20', '#d69e2e', '#38a169'],
    ['#3182ce', '#805ad5', '#d53f8c', '#2b6cb0'],
    ['#e53e3e', '#38a169', '#d69e2e', '#805ad5'],
  ];
  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = y + shelf * (sh * 0.33) + 4;
    const colors = bookColors[shelf];
    let bx = x + 3;
    colors.forEach((color, i) => {
      const bw = 3 + (i % 2) * 2;
      const bh = sh * 0.28 - 2;
      ctx.fillStyle = color;
      ctx.fillRect(bx, sy, bw, bh);
      // Book spine line
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.fillRect(bx + bw / 2, sy, 1, bh);
      bx += bw + 1;
    });
  }
}

/** Draw a potted plant */
function drawPlant(ctx, col, row, time, size) {
  const x = Math.round(col * T + T / 2);
  const y = Math.round(row * T + T / 2);
  const s = size === 'large' ? 2.2 : 1.6;
  const sway = Math.sin(time / 1500 + col * 2) * 2;

  // Pot
  ctx.fillStyle = '#c9544d';
  ctx.fillRect(x - 6 * s, y + 2 * s, 12 * s, 10 * s);
  ctx.fillStyle = '#a0413b';
  ctx.fillRect(x - 7 * s, y + 1 * s, 14 * s, 4);
  // Pot rim highlight
  ctx.fillStyle = '#d96b63';
  ctx.fillRect(x - 7 * s, y + 1 * s, 14 * s, 1.5);
  // Soil
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(x - 5 * s, y - 0 * s, 10 * s, 4);

  // Trunk/stem
  ctx.fillStyle = '#6b8a3b';
  ctx.fillRect(x - 1.5, y - 10 * s + sway * 0.3, 3, 12 * s);

  // Leaves (pixel circles)
  const leafColors = ['#48bb78', '#38a169', '#68d391', '#2f855a', '#9ae6b4'];
  const leaves = size === 'large'
    ? [[-6, -14], [0, -18], [6, -14], [-4, -10], [4, -10], [-2, -16], [2, -12], [0, -20]]
    : [[-5, -12], [0, -15], [5, -12], [-2, -9], [2, -9]];
  leaves.forEach(([lx, ly], i) => {
    ctx.fillStyle = leafColors[i % leafColors.length];
    const r = (size === 'large' ? 7 : 6) + (i % 2);
    ctx.beginPath();
    ctx.arc(x + lx * s + sway, y + ly * s, r, 0, Math.PI * 2);
    ctx.fill();
  });
  // Leaf highlights
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  leaves.slice(0, 3).forEach(([lx, ly]) => {
    ctx.beginPath();
    ctx.arc(x + lx * s + sway - 1, y + ly * s - 1, 3, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** Draw a water cooler */
function drawWaterCooler(ctx, col, row) {
  const x = Math.round(col * T + T / 2);
  const y = Math.round(row * T);
  // Base
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(x - 6, y + 16, 12, 14);
  // Body
  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(x - 5, y + 4, 10, 14);
  // Water jug
  ctx.fillStyle = '#90cdf4';
  ctx.fillRect(x - 4, y - 4, 8, 10);
  ctx.fillStyle = '#63b3ed';
  ctx.fillRect(x - 4, y, 8, 4);
  // Cap
  ctx.fillStyle = '#4299e1';
  ctx.fillRect(x - 3, y - 6, 6, 3);
  // Spigot
  ctx.fillStyle = '#a0aec0';
  ctx.fillRect(x - 1, y + 14, 3, 3);
}

/** Draw a whiteboard */
function drawWhiteboard(ctx, col, row, w, h) {
  const x = col * T, y = row * T, ww = w * T, hh = h * T;
  // Frame
  ctx.fillStyle = '#a0aec0';
  ctx.fillRect(x - 2, y - 2, ww + 4, hh + 4);
  // Board
  ctx.fillStyle = '#f7fafc';
  ctx.fillRect(x, y, ww, hh);
  // Some "writing" lines
  ctx.strokeStyle = '#3182ce';
  ctx.lineWidth = 1;
  const lines = [0.2, 0.35, 0.5, 0.65];
  lines.forEach(pct => {
    const lw = ww * (0.4 + Math.random() * 0.4);
    ctx.beginPath();
    ctx.moveTo(x + 3, y + hh * pct);
    ctx.lineTo(x + 3 + lw, y + hh * pct);
    ctx.stroke();
  });
  // Red marker dot
  ctx.fillStyle = '#e53e3e';
  ctx.beginPath();
  ctx.arc(x + ww * 0.7, y + hh * 0.3, 3, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw a coffee machine */
function drawCoffeeMachine(ctx, col, row) {
  const x = Math.round(col * T + T / 2);
  const y = Math.round(row * T);
  // Table/counter
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(x - 10, y + 20, 20, 12);
  ctx.fillStyle = '#a0845c';
  ctx.fillRect(x - 10, y + 18, 20, 4);
  // Machine body
  ctx.fillStyle = '#2d3748';
  ctx.fillRect(x - 7, y + 2, 14, 18);
  // Machine front panel
  ctx.fillStyle = '#4a5568';
  ctx.fillRect(x - 5, y + 5, 10, 8);
  // Coffee dispenser
  ctx.fillStyle = '#1a202c';
  ctx.fillRect(x - 2, y + 13, 4, 5);
  // Status light (blinking green)
  ctx.fillStyle = '#48bb78';
  ctx.beginPath();
  ctx.arc(x + 4, y + 7, 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Steam (subtle)
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.beginPath();
  ctx.arc(x, y + 1, 3, 0, Math.PI * 2);
  ctx.fill();
  // Cup
  ctx.fillStyle = '#f7fafc';
  ctx.fillRect(x - 3, y + 14, 6, 5);
  ctx.fillStyle = '#805ad5';
  ctx.fillRect(x - 3, y + 14, 6, 2);
}

/** Draw a notice/pin board */
function drawNoticeBoard(ctx, col, row, w, h) {
  const x = Math.round(col * T), y = Math.round(row * T);
  const ww = Math.round(w * T), hh = Math.round(h * T);
  // Cork frame
  ctx.fillStyle = '#8b6f47';
  ctx.fillRect(x - 2, y - 2, ww + 4, hh + 4);
  // Cork board
  ctx.fillStyle = '#d4a76a';
  ctx.fillRect(x, y, ww, hh);
  // Cork texture dots
  ctx.fillStyle = 'rgba(139,111,71,0.2)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(x + 3 + (i * 7) % (ww - 6), y + 3 + (i * 11) % (hh - 6), 2, 2);
  }
  // Sticky notes
  const notes = [
    { color: '#fef08a', nx: 0.1, ny: 0.1, nw: 0.35, nh: 0.3 },
    { color: '#bbf7d0', nx: 0.55, ny: 0.05, nw: 0.35, nh: 0.35 },
    { color: '#bfdbfe', nx: 0.15, ny: 0.5, nw: 0.3, nh: 0.35 },
    { color: '#fecdd3', nx: 0.5, ny: 0.55, nw: 0.4, nh: 0.3 },
  ];
  notes.forEach(({ color, nx, ny, nw, nh }) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + ww * nx, y + hh * ny, ww * nw, hh * nh);
    // Pin
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(x + ww * (nx + nw / 2), y + hh * ny + 2, 1.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

/** Draw a coat rack */
function drawCoatRack(ctx, col, row) {
  const x = Math.round(col * T + T / 2);
  const y = Math.round(row * T);
  // Pole
  ctx.fillStyle = '#5c3d2e';
  ctx.fillRect(x - 1.5, y, 3, T * 1.5);
  // Base (tripod)
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(x - 8, y + T * 1.5 - 2, 16, 3);
  // Hooks
  ctx.fillStyle = '#a0845c';
  ctx.fillRect(x - 8, y + 4, 6, 2);
  ctx.fillRect(x + 2, y + 4, 6, 2);
  ctx.fillRect(x - 6, y + 12, 5, 2);
  ctx.fillRect(x + 1, y + 12, 5, 2);
  // Hanging coat (navy)
  ctx.fillStyle = '#2c3e6b';
  ctx.fillRect(x + 3, y + 5, 6, 14);
  ctx.fillRect(x + 2, y + 5, 2, 3);
  // Hanging scarf (red)
  ctx.fillStyle = '#c9544d';
  ctx.fillRect(x - 7, y + 5, 4, 18);
  ctx.fillStyle = '#b5443d';
  ctx.fillRect(x - 7, y + 5, 4, 2);
}

/** Draw a ceiling pendant light */
function drawCeilingLight(ctx, col, row, time) {
  const x = Math.round(col * T);
  const y = Math.round(row * T);
  // Shade (no cord)
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(x - 10, y);
  ctx.lineTo(x - 6, y - 8);
  ctx.lineTo(x + 6, y - 8);
  ctx.lineTo(x + 10, y);
  ctx.fill();
  // Bulb glow (subtle)
  ctx.fillStyle = 'rgba(255, 250, 205, 0.08)';
  ctx.beginPath();
  ctx.arc(x, y + 4, T * 1.2, 0, Math.PI * 2);
  ctx.fill();
  // Bulb
  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(x, y - 4, 3, 0, Math.PI * 2);
  ctx.fill();
}

/** Draw a floor mat */
function drawFloorMat(ctx, col, row, w, h) {
  const x = Math.round(col * T);
  const y = Math.round(row * T);
  const ww = Math.round(w * T);
  const hh = Math.round(h * T);
  ctx.fillStyle = '#4a6741';
  ctx.fillRect(x, y, ww, hh);
  ctx.fillStyle = '#5a7d4f';
  ctx.fillRect(x + 2, y + 2, ww - 4, hh - 4);
  // Border stripe
  ctx.fillStyle = '#3d5636';
  ctx.fillRect(x, y, ww, 2);
  ctx.fillRect(x, y + hh - 2, ww, 2);
  ctx.fillRect(x, y, 2, hh);
  ctx.fillRect(x + ww - 2, y, 2, hh);
}

/** Draw a desk (warm wood, detailed) */
function drawDesk(ctx, col, row, highlight, highlightColor) {
  const x = Math.round(col * T), y = Math.round(row * T);
  // Desk legs
  ctx.fillStyle = '#6b4226';
  ctx.fillRect(x - 4, y + T * 0.6, 3, T * 0.4);
  ctx.fillRect(x + T - 1, y + T * 0.6, 3, T * 0.4);
  // Desk surface (warm wood)
  const woodGrad = ctx.createLinearGradient(x - 8, y, x + T + 8, y);
  woodGrad.addColorStop(0, '#a0714d');
  woodGrad.addColorStop(0.5, '#b8885c');
  woodGrad.addColorStop(1, '#a0714d');
  ctx.fillStyle = highlight ? highlightColor + '25' : woodGrad;
  ctx.fillRect(x - 8, y, T + 16, T * 0.55);
  // Desk edge (front, darker)
  ctx.fillStyle = highlight ? highlightColor + '60' : '#7a5232';
  ctx.fillRect(x - 8, y + T * 0.55, T + 16, 4);
  // Desk surface highlight
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x - 6, y + 2, T + 12, T * 0.15);

  // Monitor frame (dark)
  ctx.fillStyle = '#2d2d2d';
  ctx.fillRect(x + 2, y - 1, T - 4, T * 0.42);
  // Screen
  if (highlight) {
    ctx.fillStyle = '#0a0a15';
    ctx.fillRect(x + 4, y + 1, T - 8, T * 0.36);
    ctx.fillStyle = highlightColor + '50';
    ctx.fillRect(x + 4, y + 1, T - 8, T * 0.36);
    // Text lines on screen
    ctx.fillStyle = highlightColor;
    for (let i = 0; i < 3; i++) {
      const lw = (T - 16) * (0.5 + Math.random() * 0.5);
      ctx.fillRect(x + 7, y + 4 + i * 3, lw, 1.5);
    }
    // Blinking cursor
    if (Math.floor(Date.now() / 500) % 2 === 0) {
      ctx.fillStyle = highlightColor;
      ctx.fillRect(x + 7, y + T * 0.28, 4, 3);
    }
  } else {
    // Off / standby screen
    ctx.fillStyle = '#0e0e1c';
    ctx.fillRect(x + 4, y + 1, T - 8, T * 0.36);
    // Dim standby dot
    ctx.fillStyle = '#2a2a4a';
    ctx.beginPath();
    ctx.arc(x + T / 2, y + T * 0.18, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Monitor stand
  ctx.fillStyle = '#2d2d2d';
  ctx.fillRect(x + T / 2 - 3, y + T * 0.38, 6, 5);
  ctx.fillRect(x + T / 2 - 6, y + T * 0.5, 12, 2);

  // Coffee mug on desk
  ctx.fillStyle = highlight ? '#e53e3e' : '#a0aec0';
  ctx.fillRect(x + T - 5, y + 4, 5, 6);
  ctx.fillStyle = highlight ? '#fc8181' : '#cbd5e0';
  ctx.fillRect(x + T - 5, y + 3, 5, 2);
}

/** Draw a pixel-art character — detailed with eyes, pupils, eyebrows, mouth.
 *  Supports 'f' (female) and 'm' (male) via def.gender.
 *  When greyed=true, renders in desaturated grey tones. */
function drawCharacter(ctx, x, y, def, bounce, isActive, glowColor, time, greyed) {
  const s = SCALE;
  const cx = Math.round(x);
  const cy = Math.round(y + bounce);
  const isFemale = def.gender === 'f';

  // When greyed, use desaturated colors
  const hair = greyed ? '#6b6b6b' : def.hairColor;
  const skin = greyed ? '#b0a89e' : def.skinColor;
  const shirt = greyed ? '#8a8a8a' : def.shirtColor;
  const skirt = greyed ? '#7a7a7a' : (def.skirtColor || darkenColor(def.shirtColor, 0.8));
  const glow = greyed ? null : glowColor;

  // Glow when active
  if (isActive && glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 16;
  }

  // ---- HAIR ----
  ctx.fillStyle = hair;
  if (isFemale) {
    // Longer, fuller hair
    ctx.fillRect(cx - 5.5 * s, cy - 14 * s, 11 * s, 2 * s);
    ctx.fillRect(cx - 5 * s, cy - 15 * s, 10 * s, 2 * s);
    // Side hair (longer, flowing down)
    ctx.fillRect(cx - 5.5 * s, cy - 12 * s, 2 * s, 7 * s);
    ctx.fillRect(cx + 3.5 * s, cy - 12 * s, 2 * s, 7 * s);
    // Bangs
    ctx.fillRect(cx - 4 * s, cy - 12 * s, 3 * s, 1.5 * s);
  } else {
    // Male hair
    ctx.fillRect(cx - 5 * s, cy - 13 * s, 10 * s, 2 * s);
    ctx.fillRect(cx - 4 * s, cy - 14 * s, 8 * s, 2 * s);
    ctx.fillRect(cx - 5 * s, cy - 11 * s, 2 * s, 2 * s);
    ctx.fillRect(cx + 3 * s, cy - 11 * s, 2 * s, 2 * s);
  }

  // ---- HEAD (skin) ----
  ctx.fillStyle = skin;
  ctx.fillRect(cx - 4 * s, cy - 11 * s, 8 * s, 7 * s);
  // Ears
  ctx.fillRect(cx - 5 * s, cy - 8 * s, 1 * s, 2 * s);
  ctx.fillRect(cx + 4 * s, cy - 8 * s, 1 * s, 2 * s);

  // ---- EYES (detailed) ----
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 3 * s, cy - 8 * s, 2.5 * s, 2 * s);
  ctx.fillRect(cx + 0.5 * s, cy - 8 * s, 2.5 * s, 2 * s);
  const eyeColor = greyed ? '#888' : (isActive ? glow : '#4a6fa5');
  ctx.fillStyle = eyeColor;
  ctx.fillRect(cx - 2.5 * s, cy - 7.5 * s, 1.5 * s, 1.5 * s);
  ctx.fillRect(cx + 1 * s, cy - 7.5 * s, 1.5 * s, 1.5 * s);
  ctx.fillStyle = '#111';
  ctx.fillRect(cx - 2 * s, cy - 7 * s, 1 * s, 1 * s);
  ctx.fillRect(cx + 1.5 * s, cy - 7 * s, 1 * s, 1 * s);
  ctx.fillStyle = '#fff';
  ctx.fillRect(cx - 2.5 * s, cy - 8 * s, 0.5 * s, 0.5 * s);
  ctx.fillRect(cx + 1 * s, cy - 8 * s, 0.5 * s, 0.5 * s);
  // Blink occasionally
  if (time && Math.floor(time / 3000) % 7 === 0 && Math.floor(time / 100) % 3 === 0) {
    ctx.fillStyle = skin;
    ctx.fillRect(cx - 3 * s, cy - 8 * s, 2.5 * s, 2 * s);
    ctx.fillRect(cx + 0.5 * s, cy - 8 * s, 2.5 * s, 2 * s);
  }

  // ---- EYELASHES (female only) ----
  if (isFemale) {
    ctx.fillStyle = '#111';
    ctx.fillRect(cx - 3.2 * s, cy - 8.3 * s, 2.8 * s, 0.4 * s);
    ctx.fillRect(cx + 0.3 * s, cy - 8.3 * s, 2.8 * s, 0.4 * s);
  }

  // ---- EYEBROWS ----
  ctx.fillStyle = hair;
  if (isActive) {
    ctx.fillRect(cx - 3 * s, cy - 9.5 * s, 2 * s, 0.8 * s);
    ctx.fillRect(cx + 1 * s, cy - 9.5 * s, 2 * s, 0.8 * s);
  } else {
    ctx.fillRect(cx - 3 * s, cy - 9 * s, 2.5 * s, isFemale ? 0.5 * s : 0.7 * s);
    ctx.fillRect(cx + 0.5 * s, cy - 9 * s, 2.5 * s, isFemale ? 0.5 * s : 0.7 * s);
  }

  // ---- NOSE ----
  ctx.fillStyle = darkenColor(greyed ? '#b0a89e' : def.skinColor, 0.85);
  ctx.fillRect(cx - 0.5 * s, cy - 6 * s, 1 * s, 1 * s);

  // ---- MOUTH ----
  if (isActive) {
    ctx.fillStyle = isFemale ? '#e74c6f' : '#c0392b';
    ctx.fillRect(cx - 1 * s, cy - 4.8 * s, 2 * s, 1 * s);
  } else {
    ctx.fillStyle = isFemale ? '#e74c6f' : '#c0392b';
    ctx.fillRect(cx - 1.5 * s, cy - 5 * s, 3 * s, 0.6 * s);
  }

  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;

  // ---- NECK ----
  ctx.fillStyle = skin;
  ctx.fillRect(cx - 1 * s, cy - 4 * s, 2 * s, 1.5 * s);

  // ---- BODY (shirt) ----
  ctx.fillStyle = shirt;
  ctx.fillRect(cx - 4 * s, cy - 3 * s, 8 * s, 7 * s);
  if (isFemale) {
    // V-neck collar
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(cx - 1.5 * s, cy - 3 * s);
    ctx.lineTo(cx, cy - 1 * s);
    ctx.lineTo(cx + 1.5 * s, cy - 3 * s);
    ctx.fill();
  } else {
    // Collar
    ctx.fillStyle = greyed ? '#999' : lightenColor(def.shirtColor, 1.2);
    ctx.fillRect(cx - 2 * s, cy - 3 * s, 4 * s, 1 * s);
    // Buttons
    ctx.fillStyle = greyed ? '#aaa' : '#e2e2e2';
    ctx.fillRect(cx - 0.3 * s, cy - 1 * s, 0.6 * s, 0.6 * s);
    ctx.fillRect(cx - 0.3 * s, cy + 1 * s, 0.6 * s, 0.6 * s);
  }

  // ---- ARMS ----
  ctx.fillStyle = shirt;
  ctx.fillRect(cx - 5.5 * s, cy - 2 * s, 1.5 * s, 5 * s);
  ctx.fillRect(cx + 4 * s, cy - 2 * s, 1.5 * s, 5 * s);
  // Hands
  ctx.fillStyle = skin;
  ctx.fillRect(cx - 5.5 * s, cy + 3 * s, 1.5 * s, 1.5 * s);
  ctx.fillRect(cx + 4 * s, cy + 3 * s, 1.5 * s, 1.5 * s);

  if (isFemale) {
    // ---- SKIRT ----
    ctx.fillStyle = skirt;
    // Flared skirt shape
    ctx.beginPath();
    ctx.moveTo(cx - 4 * s, cy + 3.5 * s);
    ctx.lineTo(cx - 5.5 * s, cy + 7 * s);
    ctx.lineTo(cx + 5.5 * s, cy + 7 * s);
    ctx.lineTo(cx + 4 * s, cy + 3.5 * s);
    ctx.fill();
    // Skirt highlight
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(cx - 2 * s, cy + 4 * s, 4 * s, 2 * s);
    // ---- LEGS (stockings) ----
    ctx.fillStyle = skin;
    ctx.fillRect(cx - 2.5 * s, cy + 7 * s, 2 * s, 2 * s);
    ctx.fillRect(cx + 0.5 * s, cy + 7 * s, 2 * s, 2 * s);
    // ---- SHOES (heels) ----
    ctx.fillStyle = '#2d2d2d';
    ctx.fillRect(cx - 3 * s, cy + 9 * s, 3 * s, 1 * s);
    ctx.fillRect(cx + 0 * s, cy + 9 * s, 3 * s, 1 * s);
    // Heel
    ctx.fillRect(cx - 2.5 * s, cy + 8.5 * s, 1 * s, 1.5 * s);
    ctx.fillRect(cx + 1.5 * s, cy + 8.5 * s, 1 * s, 1.5 * s);
  } else {
    // ---- LEGS (pants) ----
    ctx.fillStyle = greyed ? '#6a6a6a' : '#3b5998';
    ctx.fillRect(cx - 3.5 * s, cy + 4 * s, 3 * s, 4 * s);
    ctx.fillRect(cx + 0.5 * s, cy + 4 * s, 3 * s, 4 * s);
    // Belt
    ctx.fillStyle = '#4a3728';
    ctx.fillRect(cx - 4 * s, cy + 3.5 * s, 8 * s, 1 * s);
    // Belt buckle
    ctx.fillStyle = '#d69e2e';
    ctx.fillRect(cx - 0.5 * s, cy + 3.5 * s, 1 * s, 1 * s);
    // ---- SHOES ----
    ctx.fillStyle = '#4a3728';
    ctx.fillRect(cx - 4 * s, cy + 8 * s, 3.5 * s, 1.5 * s);
    ctx.fillRect(cx + 0.5 * s, cy + 8 * s, 3.5 * s, 1.5 * s);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(cx - 3.5 * s, cy + 8 * s, 2 * s, 0.5 * s);
    ctx.fillRect(cx + 1 * s, cy + 8 * s, 2 * s, 0.5 * s);
  }
}

/** Darken a hex color */
function darkenColor(hex, factor) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.round(r * factor)},${Math.round(g * factor)},${Math.round(b * factor)})`;
}

/** Lighten a hex color */
function lightenColor(hex, factor) {
  const r = Math.min(255, parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.min(255, parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.min(255, parseInt(hex.slice(5, 7), 16) * factor);
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

/** Draw an emote bubble above a character */
function drawEmoteBubble(ctx, x, y, text, alpha) {
  if (alpha <= 0) return;
  const bx = Math.round(x);
  const by = Math.round(y - 20 * SCALE);
  ctx.globalAlpha = alpha;
  // Bubble background (white, speech-bubble style)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx - 16, by - 14, 32, 24, 8);
  ctx.fill();
  ctx.strokeStyle = '#a0aec0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Bubble tail
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(bx - 4, by + 10);
  ctx.lineTo(bx, by + 18);
  ctx.lineTo(bx + 4, by + 10);
  ctx.fill();
  ctx.strokeStyle = '#a0aec0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(bx - 4, by + 10);
  ctx.lineTo(bx, by + 18);
  ctx.lineTo(bx + 4, by + 10);
  ctx.stroke();
  // White fill to cover border inside tail
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx - 5, by + 9, 10, 2);
  // Emoji text
  ctx.font = '20px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx, by - 2);
  ctx.globalAlpha = 1.0;
}

/** Draw a speech bubble with text (for boss query or agent typing) */
function drawSpeechBubble(ctx, x, y, text, color, maxWidth) {
  if (!text) return;
  const bx = Math.round(x);
  const by = Math.round(y - 28 * SCALE);
  const mw = maxWidth || 120;

  ctx.font = '10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Truncate text if too long
  let displayText = text;
  if (ctx.measureText(displayText).width > mw - 12) {
    while (displayText.length > 0 && ctx.measureText(displayText + '...').width > mw - 12) {
      displayText = displayText.slice(0, -1);
    }
    displayText += '...';
  }

  const tw = Math.min(mw, Math.max(50, ctx.measureText(displayText).width + 16));
  const th = 20;

  // Bubble background
  ctx.fillStyle = color || '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx - tw / 2, by - th / 2, tw, th, 5);
  ctx.fill();
  ctx.strokeStyle = '#718096';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Tail
  ctx.fillStyle = color || '#ffffff';
  ctx.beginPath();
  ctx.moveTo(bx - 3, by + th / 2);
  ctx.lineTo(bx, by + th / 2 + 6);
  ctx.lineTo(bx + 3, by + th / 2);
  ctx.fill();

  // Text
  ctx.fillStyle = '#1a202c';
  ctx.fillText(displayText, bx, by);
}

/** Draw animated typing dots "..." */
function drawTypingDots(ctx, x, y, time, color) {
  const bx = Math.round(x);
  const by = Math.round(y - 26 * SCALE);

  // Bubble
  ctx.fillStyle = '#f7fafc';
  ctx.beginPath();
  ctx.roundRect(bx - 22, by - 10, 44, 20, 7);
  ctx.fill();
  ctx.strokeStyle = (color || '#a0aec0') + '80';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Tail
  ctx.fillStyle = '#f7fafc';
  ctx.beginPath();
  ctx.moveTo(bx - 4, by + 10);
  ctx.lineTo(bx, by + 17);
  ctx.lineTo(bx + 4, by + 10);
  ctx.fill();

  // Three bouncing dots
  for (let i = 0; i < 3; i++) {
    const dotY = by + Math.sin((time / 300) + i * 1.2) * 3;
    ctx.fillStyle = color || '#4a5568';
    ctx.beginPath();
    ctx.arc(bx - 10 + i * 10, dotY, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draw a name label below a character */
function drawLabel(ctx, x, y, text, color) {
  const lx = Math.round(x);
  const ly = Math.round(y + 10 * SCALE);
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.8)';
  ctx.fillText(text, lx + 1, ly + 1);
  // Text
  ctx.fillStyle = color || '#cbd5e0';
  ctx.fillText(text, lx, ly);
}

/** Draw tool call text near desk */
function drawToolCall(ctx, x, y, toolName, color) {
  if (!toolName) return;
  const tx = Math.round(x);
  const ty = Math.round(y + 16 * SCALE);
  ctx.font = '11px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  // Background
  const text = '🔧 ' + toolName.replace(/_/g, ' ');
  const metrics = ctx.measureText(text);
  const pw = metrics.width + 8;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.fillRect(tx - pw / 2, ty - 1, pw, 12);
  ctx.strokeStyle = color + '60';
  ctx.lineWidth = 1;
  ctx.strokeRect(tx - pw / 2, ty - 1, pw, 12);
  // Text
  ctx.fillStyle = color;
  ctx.fillText(text, tx, ty);
}

/** Draw the orchestrator as a boss character in a suit */
function drawOrchestrator(ctx, col, row, isActive, eventCount, bounce, time, userMessage, mousePos) {
  const x = Math.round(col * T + T / 2);
  const y = Math.round(row * T + T / 2);
  const s = SCALE;
  // No pacing — boss walks via BossSprite now
  const cx = Math.round(x);
  const cy = Math.round(y + bounce * 0.7);

  // Shadow on floor
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath();
  ctx.ellipse(cx, Math.round(y) + 8 * s, 5.5 * s, 1.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glow when active
  if (isActive) {
    ctx.shadowColor = '#9333ea';
    ctx.shadowBlur = 16;
  }

  // ---- HAIR (slicked back, dark) ----
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(cx - 5 * s, cy - 14 * s, 10 * s, 2 * s);
  ctx.fillRect(cx - 4.5 * s, cy - 15 * s, 9 * s, 2 * s);
  ctx.fillRect(cx - 5 * s, cy - 12 * s, 1.5 * s, 2 * s);
  ctx.fillRect(cx + 3.5 * s, cy - 12 * s, 1.5 * s, 2 * s);
  // Hair shine
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(cx - 2 * s, cy - 14.5 * s, 4 * s, 1 * s);

  // ---- HEAD ----
  ctx.fillStyle = '#e8b88a';
  ctx.fillRect(cx - 4 * s, cy - 11 * s, 8 * s, 7 * s);
  // Ears
  ctx.fillRect(cx - 5 * s, cy - 8 * s, 1 * s, 2 * s);
  ctx.fillRect(cx + 4 * s, cy - 8 * s, 1 * s, 2 * s);

  // ---- EYES (track mouse) ----
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - 3 * s, cy - 8 * s, 2.5 * s, 2 * s);
  ctx.fillRect(cx + 0.5 * s, cy - 8 * s, 2.5 * s, 2 * s);

  // Compute pupil offset toward mouse
  const leftEyeCx = cx - 1.75 * s, rightEyeCx = cx + 1.75 * s, eyeCy = cy - 7 * s;
  const mdx = (mousePos?.x ?? cx) - cx;
  const mdy = (mousePos?.y ?? cy) - cy;
  const mDist = Math.sqrt(mdx * mdx + mdy * mdy) || 1;
  const maxShift = 0.6 * s;
  const px = (mdx / mDist) * maxShift;
  const py = (mdy / mDist) * Math.min(maxShift, maxShift * 0.6);

  const eyeColor = isActive ? '#9333ea' : '#2d3748';
  ctx.fillStyle = eyeColor;
  ctx.fillRect(cx - 2.5 * s + px, cy - 7.5 * s + py, 1.5 * s, 1.5 * s);
  ctx.fillRect(cx + 1 * s + px, cy - 7.5 * s + py, 1.5 * s, 1.5 * s);
  ctx.fillStyle = '#111';
  ctx.fillRect(cx - 2 * s + px, cy - 7 * s + py, 1 * s, 1 * s);
  ctx.fillRect(cx + 1.5 * s + px, cy - 7 * s + py, 1 * s, 1 * s);
  ctx.fillStyle = '#fff';
  ctx.fillRect(cx - 2.5 * s + px * 0.3, cy - 8 * s, 0.5 * s, 0.5 * s);
  ctx.fillRect(cx + 1 * s + px * 0.3, cy - 8 * s, 0.5 * s, 0.5 * s);
  // Blink
  if (time && Math.floor(time / 4000) % 5 === 0 && Math.floor(time / 100) % 3 === 0) {
    ctx.fillStyle = '#e8b88a';
    ctx.fillRect(cx - 3 * s, cy - 8 * s, 2.5 * s, 2 * s);
    ctx.fillRect(cx + 0.5 * s, cy - 8 * s, 2.5 * s, 2 * s);
  }

  // ---- EYEBROWS (thick, authoritative) ----
  ctx.fillStyle = '#1a1a2e';
  if (isActive) {
    ctx.fillRect(cx - 3 * s, cy - 9.8 * s, 2.5 * s, 1 * s);
    ctx.fillRect(cx + 0.5 * s, cy - 9.8 * s, 2.5 * s, 1 * s);
  } else {
    ctx.fillRect(cx - 3 * s, cy - 9.2 * s, 2.5 * s, 0.8 * s);
    ctx.fillRect(cx + 0.5 * s, cy - 9.2 * s, 2.5 * s, 0.8 * s);
  }

  // ---- NOSE ----
  ctx.fillStyle = darkenColor('#e8b88a', 0.85);
  ctx.fillRect(cx - 0.5 * s, cy - 6 * s, 1 * s, 1.2 * s);

  // ---- MOUTH ----
  if (isActive) {
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(cx - 1 * s, cy - 4.8 * s, 2 * s, 0.8 * s);
  } else {
    // Stern/neutral expression
    ctx.fillStyle = '#b56b5a';
    ctx.fillRect(cx - 1.5 * s, cy - 5 * s, 3 * s, 0.5 * s);
  }

  ctx.shadowBlur = 0;

  // ---- NECK ----
  ctx.fillStyle = '#e8b88a';
  ctx.fillRect(cx - 1 * s, cy - 4 * s, 2 * s, 1.5 * s);

  // ---- SUIT JACKET (dark charcoal) ----
  const suitColor = '#2d2d3d';
  ctx.fillStyle = suitColor;
  ctx.fillRect(cx - 4.5 * s, cy - 3 * s, 9 * s, 7.5 * s);
  // Lapels (V-shape, lighter)
  ctx.fillStyle = '#3d3d50';
  ctx.beginPath();
  ctx.moveTo(cx - 3 * s, cy - 3 * s);
  ctx.lineTo(cx - 1 * s, cy + 1 * s);
  ctx.lineTo(cx - 2 * s, cy + 1 * s);
  ctx.lineTo(cx - 4 * s, cy - 3 * s);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 3 * s, cy - 3 * s);
  ctx.lineTo(cx + 1 * s, cy + 1 * s);
  ctx.lineTo(cx + 2 * s, cy + 1 * s);
  ctx.lineTo(cx + 4 * s, cy - 3 * s);
  ctx.fill();
  // White shirt underneath (visible in V)
  ctx.fillStyle = '#f0f0f0';
  ctx.beginPath();
  ctx.moveTo(cx - 1 * s, cy - 3 * s);
  ctx.lineTo(cx, cy + 1 * s);
  ctx.lineTo(cx + 1 * s, cy - 3 * s);
  ctx.fill();
  // Tie (purple, boss color)
  ctx.fillStyle = '#7c3aed';
  ctx.beginPath();
  ctx.moveTo(cx - 0.5 * s, cy - 2.5 * s);
  ctx.lineTo(cx, cy + 2 * s);
  ctx.lineTo(cx + 0.5 * s, cy - 2.5 * s);
  ctx.fill();
  // Tie knot
  ctx.fillStyle = '#6d28d9';
  ctx.fillRect(cx - 0.6 * s, cy - 3 * s, 1.2 * s, 0.8 * s);
  // Suit pocket square (left breast)
  ctx.fillStyle = '#c084fc';
  ctx.fillRect(cx + 1.5 * s, cy - 1 * s, 1.5 * s, 1 * s);
  // Suit button
  ctx.fillStyle = '#555';
  ctx.fillRect(cx - 0.3 * s, cy + 2 * s, 0.6 * s, 0.6 * s);

  // ---- ARMS (suit sleeves) ----
  ctx.fillStyle = suitColor;
  ctx.fillRect(cx - 6 * s, cy - 2 * s, 1.5 * s, 5.5 * s);
  ctx.fillRect(cx + 4.5 * s, cy - 2 * s, 1.5 * s, 5.5 * s);
  // Shirt cuffs
  ctx.fillStyle = '#f0f0f0';
  ctx.fillRect(cx - 6 * s, cy + 3 * s, 1.5 * s, 0.8 * s);
  ctx.fillRect(cx + 4.5 * s, cy + 3 * s, 1.5 * s, 0.8 * s);
  // Hands
  ctx.fillStyle = '#e8b88a';
  ctx.fillRect(cx - 6 * s, cy + 3.8 * s, 1.5 * s, 1.5 * s);
  ctx.fillRect(cx + 4.5 * s, cy + 3.8 * s, 1.5 * s, 1.5 * s);

  // ---- LEGS (suit trousers) ----
  ctx.fillStyle = '#252535';
  ctx.fillRect(cx - 3.5 * s, cy + 4.5 * s, 3 * s, 4 * s);
  ctx.fillRect(cx + 0.5 * s, cy + 4.5 * s, 3 * s, 4 * s);
  // Belt
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(cx - 4 * s, cy + 4 * s, 8 * s, 0.8 * s);
  // Gold belt buckle
  ctx.fillStyle = '#d69e2e';
  ctx.fillRect(cx - 0.5 * s, cy + 4 * s, 1 * s, 0.8 * s);

  // ---- SHOES (polished dress shoes) ----
  ctx.fillStyle = '#111';
  ctx.fillRect(cx - 4 * s, cy + 8.5 * s, 3.5 * s, 1.5 * s);
  ctx.fillRect(cx + 0.5 * s, cy + 8.5 * s, 3.5 * s, 1.5 * s);
  // Shoe shine
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(cx - 3.5 * s, cy + 8.5 * s, 2 * s, 0.5 * s);
  ctx.fillRect(cx + 1 * s, cy + 8.5 * s, 2 * s, 0.5 * s);

  // Label — follows pacing position
  drawLabel(ctx, cx, y + 4, 'Boss', isActive ? '#fbbf24' : '#d69e2e');

  // Speech bubble with user query or emote
  if (isActive && userMessage) {
    drawSpeechBubble(ctx, cx, y - 6, userMessage, '#f0e6ff', 140);
  } else if (isActive) {
    const emotes = ['📋', '🔍', '📤', '⚙️'];
    const idx = Math.floor(time / 1500) % emotes.length;
    drawEmoteBubble(ctx, cx, y - 6, emotes[idx], 1);
  }
}

/** Draw the status bar at the bottom */
function drawStatusBar(ctx, agents, currentAgents, orchestratorActive) {
  const barY = (ROWS - 0.8) * T;
  // Background
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, barY, W, T * 0.8);
  ctx.fillStyle = '#1c1c2e';
  ctx.fillRect(0, barY, W, 1);

  // "LIVE" indicator
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const midY = barY + T * 0.4;

  if (currentAgents.size > 0 || orchestratorActive) {
    // Blinking dot
    if (Math.floor(Date.now() / 500) % 2 === 0) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(16, midY, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#22c55e';
    ctx.fillText('LIVE', 26, midY);
  }

  // Active agent names
  ctx.font = '11px monospace';
  ctx.fillStyle = '#4a5568';
  let textX = 75;
  agents.forEach(([agentId]) => {
    const def = resolveDef(agentId);
    const isActive = currentAgents.has(agentId);
    ctx.fillStyle = isActive ? def.shirtColor : '#2d3748';
    ctx.fillText('● ' + def.label, textX, midY);
    textX += ctx.measureText('● ' + def.label).width + 12;
  });
}

/* ═══════════════════════════════════════════════════════════════
   IDLE BEHAVIOR — Points of interest & random activities
   ═══════════════════════════════════════════════════════════════ */

// Places agents can wander to when idle
const POI = [
  { col: 11.2, row: 7.5, name: 'water_cooler' },  // Water cooler
  { col: 0.3,  row: 7.5, name: 'plant_left' },     // Plant area
  { col: 7.5,  row: 10.5, name: 'plant_right' },   // Plant area
  { col: 6,    row: 7,   name: 'hallway' },         // Center hallway
  { col: 3,    row: 7.5, name: 'chat_spot_1' },     // Chat spot
  { col: 8,    row: 7.5, name: 'chat_spot_2' },     // Chat spot
  { col: 5.5,  row: 10,  name: 'stretch' },         // Stretch spot
];

const IDLE_EMOTES = ['☕', '💬', '📱', '🤔', '😊', '📖', '🎵', '👋', '💭', '🥱'];
const CHAT_EMOTES = ['💬', '😂', '🤝', '👋', '😊', '🗣️'];

/* ═══════════════════════════════════════════════════════════════
   AMBIENT NPC — office dog
   ═══════════════════════════════════════════════════════════════ */

const DOG_PATROL = [
  { col: 1, row: 10 },
  { col: 5, row: 10 },
  { col: 8, row: 7 },
  { col: 11, row: 8 },
  { col: 11, row: 10.5 },
  { col: 6, row: 10.5 },
  { col: 3, row: 8 },
  { col: 0.5, row: 8 },
];

/** Draw a pixel-art dog */
function drawDog(ctx, x, y, bounce, time) {
  const s = SCALE * 0.7;
  const cx = Math.round(x);
  const cy = Math.round(y + bounce);

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.1)';
  ctx.beginPath();
  ctx.ellipse(cx, Math.round(y) + 5 * s, 5 * s, 1.2 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Body (golden brown)
  ctx.fillStyle = '#c9913f';
  ctx.fillRect(cx - 5 * s, cy - 1 * s, 10 * s, 5 * s);
  // Belly (lighter)
  ctx.fillStyle = '#e8c872';
  ctx.fillRect(cx - 4 * s, cy + 1 * s, 8 * s, 3 * s);

  // Head
  ctx.fillStyle = '#c9913f';
  ctx.fillRect(cx + 4 * s, cy - 4 * s, 6 * s, 5 * s);
  // Snout (lighter)
  ctx.fillStyle = '#e8c872';
  ctx.fillRect(cx + 6 * s, cy - 2 * s, 4 * s, 2.5 * s);
  // Nose
  ctx.fillStyle = '#2d1810';
  ctx.fillRect(cx + 9 * s, cy - 2 * s, 1.5 * s, 1 * s);
  // Eye
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(cx + 6 * s, cy - 3 * s, 1.2 * s, 1.2 * s);
  ctx.fillStyle = '#fff';
  ctx.fillRect(cx + 6.2 * s, cy - 3 * s, 0.4 * s, 0.4 * s);

  // Ears (floppy)
  ctx.fillStyle = '#a07030';
  ctx.fillRect(cx + 4 * s, cy - 5 * s, 2.5 * s, 2 * s);
  ctx.fillRect(cx + 8 * s, cy - 5 * s, 2 * s, 2 * s);

  // Legs (4)
  ctx.fillStyle = '#c9913f';
  ctx.fillRect(cx - 4 * s, cy + 4 * s, 2 * s, 2 * s);
  ctx.fillRect(cx - 1 * s, cy + 4 * s, 2 * s, 2 * s);
  ctx.fillRect(cx + 2 * s, cy + 4 * s, 2 * s, 2 * s);
  ctx.fillRect(cx + 5 * s, cy + 4 * s, 2 * s, 2 * s);
  // Paws
  ctx.fillStyle = '#e8c872';
  ctx.fillRect(cx - 4 * s, cy + 5.5 * s, 2.5 * s, 1 * s);
  ctx.fillRect(cx - 1 * s, cy + 5.5 * s, 2.5 * s, 1 * s);
  ctx.fillRect(cx + 2 * s, cy + 5.5 * s, 2.5 * s, 1 * s);
  ctx.fillRect(cx + 5 * s, cy + 5.5 * s, 2.5 * s, 1 * s);

  // Tail (wagging)
  const tailWag = Math.sin(time / 150) * 2;
  ctx.fillStyle = '#c9913f';
  ctx.fillRect(cx - 6 * s, cy - 2 * s + tailWag, 2 * s, 1.5 * s);
  ctx.fillRect(cx - 7 * s, cy - 3 * s + tailWag, 1.5 * s, 1.5 * s);
}

class DogSprite {
  constructor() {
    this.x = DOG_PATROL[0].col * T + T / 2;
    this.y = DOG_PATROL[0].row * T + T / 2;
    this.tx = this.x;
    this.ty = this.y;
    this.speed = 0.6;
    this.isSeated = true;
    this.patrolIdx = 0;
    this.waitTimer = 3000 + Math.random() * 4000;
  }

  update(dt) {
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 2) {
      this.x += (dx / dist) * this.speed * (dt * 0.06);
      this.y += (dy / dist) * this.speed * (dt * 0.06);
      this.isSeated = false;
    } else {
      this.x = this.tx;
      this.y = this.ty;
      this.isSeated = true;
    }

    if (this.isSeated) {
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.patrolIdx = (this.patrolIdx + 1) % DOG_PATROL.length;
        const next = DOG_PATROL[this.patrolIdx];
        this.tx = next.col * T + T / 2;
        this.ty = next.row * T + T / 2;
        this.waitTimer = 3000 + Math.random() * 5000;
      }
    }
  }
}

/* ═══════════════════════════════════════════════════════════════
   ANIMATION STATE (managed imperatively for canvas perf)
   ═══════════════════════════════════════════════════════════════ */

class AgentSprite {
  constructor(agentId, def, startAtDesk = false) {
    this.id = agentId;
    this.def = def;
    // Position: start at desk if pre-spawned idle, otherwise walk in from spawn
    if (startAtDesk) {
      this.x = def.desk.col * T + T / 2;
      this.y = def.desk.row * T + T / 2;
    } else {
      this.x = def.spawn ? def.spawn.col * T + T / 2 : def.desk.col * T + T / 2;
      this.y = def.spawn ? def.spawn.row * T + T / 2 : def.desk.row * T + T / 2;
    }
    // Target
    this.tx = def.desk.col * T + T / 2;
    this.ty = def.desk.row * T + T / 2;
    this.speed = 2.0; // px per frame
    this.isSeated = startAtDesk;
    // State
    this.isActive = false;
    this.isComplete = false;
    this.emote = '';
    this.emoteAlpha = 0;
    this.emoteTimer = 0;
    this.latestTool = null;
    this.toolTimer = 0;
    // Idle roaming
    this.idleState = 'desk';        // 'desk' | 'wandering' | 'at_poi' | 'returning'
    this.idleTimer = 3000 + Math.random() * 8000; // initial wait before first wander
    this.poiStayTimer = 0;
    this.currentPoi = null;
    this.idleSpeed = 0.8;           // slower walking when idle
  }

  setTarget(col, row) {
    this.tx = col * T + T / 2;
    this.ty = row * T + T / 2;
  }

  update(dt) {
    // Choose speed based on state
    const spd = this.isActive ? this.speed : (this.idleState === 'desk' ? this.speed : this.idleSpeed);

    // Move toward target
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 2) {
      this.x += (dx / dist) * spd * (dt * 0.06);
      this.y += (dy / dist) * spd * (dt * 0.06);
      this.isSeated = false;
    } else {
      this.x = this.tx;
      this.y = this.ty;
      this.isSeated = true;
    }

    // Emote fade
    if (this.emoteTimer > 0) {
      this.emoteTimer -= dt;
      this.emoteAlpha = Math.min(1, this.emoteTimer / 300);
    } else {
      this.emoteAlpha = this.isActive ? 1 : 0;
    }

    // Tool display fade
    if (this.toolTimer > 0) {
      this.toolTimer -= dt;
    } else {
      this.latestTool = null;
    }

    // Idle roaming behavior (only when not working)
    if (!this.isActive) {
      this.updateIdle(dt);
    } else {
      // Reset idle state when working
      this.idleState = 'desk';
      this.idleTimer = 2000 + Math.random() * 5000;
    }
  }

  updateIdle(dt) {
    switch (this.idleState) {
      case 'desk':
        // Sitting at desk, count down to next wander
        this.idleTimer -= dt;
        if (this.idleTimer <= 0 && this.isSeated) {
          const poi = POI[Math.floor(Math.random() * POI.length)];
          this.currentPoi = poi;
          this.setTarget(poi.col, poi.row);
          this.idleState = 'wandering';
        }
        break;

      case 'wandering':
        // Walking to POI
        if (this.isSeated) {
          this.idleState = 'at_poi';
          this.poiStayTimer = 3000 + Math.random() * 5000;
        }
        break;

      case 'at_poi':
        // Hanging out at POI
        this.poiStayTimer -= dt;
        if (this.poiStayTimer <= 0) {
          this.setTarget(this.def.desk.col, this.def.desk.row);
          this.idleState = 'returning';
        }
        break;

      case 'returning':
        // Walking back to desk
        if (this.isSeated) {
          this.idleState = 'desk';
          this.idleTimer = 5000 + Math.random() * 12000;
        }
        break;
    }
  }

  // Force return to desk (e.g. when called to work)
  recallToDesk() {
    this.idleState = 'desk';
    this.idleTimer = 3000 + Math.random() * 6000;
    this.currentPoi = null;
  }

  showEmote(emoji, duration = 2500) {
    this.emote = emoji;
    this.emoteTimer = duration;
    this.emoteAlpha = 1;
  }

  showTool(toolName) {
    this.latestTool = toolName;
    this.toolTimer = 3000;
  }
}

/* ═══════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════ */

// All known agent IDs for pre-populating the office
const ALL_AGENT_IDS = Object.keys(AGENT_DEFS);

/** Boss sprite — walks to agent desks to supervise */
class BossSprite {
  constructor() {
    this.x = ORCHESTRATOR_DESK.col * T + T / 2;
    this.y = ORCHESTRATOR_DESK.row * T + T / 2;
    this.tx = this.x;
    this.ty = this.y;
    this.speed = 1.8;
    this.isSeated = true;
    this.targetAgentId = null; // which agent the boss is visiting
    this.atAgent = false;      // arrived at agent desk?
    this.returning = false;
  }

  setTarget(col, row) {
    this.tx = col * T + T / 2;
    this.ty = row * T + T / 2;
    this.isSeated = false;
    this.atAgent = false;
  }

  goToAgent(agentId, def) {
    // Stand next to the agent's desk (offset slightly so they don't overlap)
    this.targetAgentId = agentId;
    this.returning = false;
    this.setTarget(def.desk.col + 1.2, def.desk.row);
  }

  goHome() {
    this.targetAgentId = null;
    this.returning = true;
    this.setTarget(ORCHESTRATOR_DESK.col, ORCHESTRATOR_DESK.row);
  }

  update(dt) {
    const dx = this.tx - this.x;
    const dy = this.ty - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 2) {
      this.x += (dx / dist) * this.speed * (dt * 0.06);
      this.y += (dy / dist) * this.speed * (dt * 0.06);
      this.isSeated = false;
      this.atAgent = false;
    } else {
      this.x = this.tx;
      this.y = this.ty;
      this.isSeated = true;
      if (this.targetAgentId && !this.returning) {
        this.atAgent = true;
      }
      if (this.returning && this.isSeated) {
        this.returning = false;
      }
    }
  }

  /** Get col/row in tile coords for drawOrchestrator */
  get col() { return (this.x - T / 2) / T; }
  get row() { return (this.y - T / 2) / T; }
}

export function PixelOffice({ orchestratorEvents, agentEvents, currentAgents, isWorkflowDone, latestUserMessage }) {
  const canvasRef = useRef(null);
  const spritesRef = useRef({});   // agentId → AgentSprite
  const prevStateRef = useRef({
    activeAgents: new Set(),
    toolCounts: {},
    orchCount: 0,
  });
  const rafRef = useRef(null);
  const lastTimeRef = useRef(0);
  const containerRef = useRef(null);
  const initializedRef = useRef(false);
  const npcsRef = useRef(new DogSprite());
  const bossRef = useRef(new BossSprite());
  const mousePosRef = useRef({ x: W / 2, y: H / 2 });

  // Pre-populate all agents at their desks on first render
  useEffect(() => {
    if (!initializedRef.current) {
      const sprites = spritesRef.current;
      ALL_AGENT_IDS.forEach(agentId => {
        if (!sprites[agentId]) {
          const def = resolveDef(agentId);
          sprites[agentId] = new AgentSprite(agentId, def, true); // startAtDesk = true
        }
      });
      initializedRef.current = true;
    }
  }, []);

  // Sync sprite state from props
  const syncSprites = useCallback(() => {
    const sprites = spritesRef.current;
    const prevState = prevStateRef.current;
    // Track agents forced inactive by handoff (backend never sends agent_message for them)
    if (!prevState.forcedInactive) prevState.forcedInactive = new Set();

    // Create sprites for agents that arrived via events (extras beyond the known set)
    Object.keys(agentEvents).forEach(agentId => {
      if (!sprites[agentId]) {
        const def = resolveDef(agentId);
        sprites[agentId] = new AgentSprite(agentId, def, false);
      }
    });

    // Update active/complete state & trigger emotes
    // First pass: detect which agent just became active (newest activation)
    let newlyActiveId = null;
    Object.entries(agentEvents).forEach(([agentId, data]) => {
      const wasActive = prevState.activeAgents.has(agentId);
      const isActive = currentAgents.has(agentId);
      if (isActive && !wasActive) {
        newlyActiveId = agentId;
      }
    });

    // If a new agent just activated, send all OTHER agents back to their desks
    if (newlyActiveId) {
      // Clear the new agent from forcedInactive if it was previously forced
      prevState.forcedInactive.delete(newlyActiveId);
      Object.values(sprites).forEach(sprite => {
        if (sprite.id !== newlyActiveId && sprite.id in agentEvents) {
          sprite.isActive = false;
          prevState.forcedInactive.add(sprite.id); // remember this agent was forced inactive
          sprite.setTarget(sprite.def.desk.col, sprite.def.desk.row);
          if (prevState.activeAgents.has(sprite.id)) {
            sprite.showEmote('✅', 3000);
          }
        }
      });
    }

    // Second pass: update each agent's state
    Object.entries(agentEvents).forEach(([agentId, data]) => {
      const sprite = sprites[agentId];
      if (!sprite) return;

      const wasActive = prevState.activeAgents.has(agentId);
      const isActive = currentAgents.has(agentId);

      // If a different agent just activated, this one is no longer the "real" active
      // Also respect forcedInactive from handoff detection
      const isReallyActive = prevState.forcedInactive.has(agentId) ? false :
        (newlyActiveId ? (agentId === newlyActiveId) : isActive);

      sprite.isActive = isReallyActive;
      sprite.isComplete = data.complete === true;

      // Became active → agent stays at desk and works, boss goes to them
      if (isReallyActive && !wasActive) {
        sprite.recallToDesk(); // cancel any idle wandering
        sprite.setTarget(sprite.def.desk.col, sprite.def.desk.row); // stay at desk
        sprite.showEmote('💻');
        // Boss walks to this agent's desk
        const boss = bossRef.current;
        console.log('[PixelOffice] Boss walking to agent:', agentId, 'at desk', sprite.def.desk);
        boss.goToAgent(agentId, sprite.def);
      }

      // Completed → show ✅, boss heads home
      if (!isReallyActive && wasActive && data.complete) {
        sprite.setTarget(sprite.def.desk.col, sprite.def.desk.row);
        sprite.showEmote('✅', 3000);
      }

      // No longer active (without complete flag) → back to desk
      if (!isReallyActive && wasActive && !data.complete) {
        sprite.setTarget(sprite.def.desk.col, sprite.def.desk.row);
      }

      // New tool call → 🔧
      if (data.toolCallsByTurn) {
        const allTools = Object.values(data.toolCallsByTurn).flat();
        const prevCount = prevState.toolCounts[agentId] || 0;
        if (allTools.length > prevCount) {
          const latestTool = allTools[allTools.length - 1];
          sprite.showEmote('🔧', 1800);
          sprite.showTool(latestTool);
          prevState.toolCounts[agentId] = allTools.length;
        }
      }
    });

    // Catch-all: any sprite not the currently active one AND not idle-wandering must head back to desk
    Object.values(sprites).forEach(sprite => {
      if (!sprite.isActive && sprite.idleState === 'desk') {
        const deskX = sprite.def.desk.col * T + T / 2;
        const deskY = sprite.def.desk.row * T + T / 2;
        if (Math.abs(sprite.tx - deskX) > 2 || Math.abs(sprite.ty - deskY) > 2) {
          sprite.setTarget(sprite.def.desk.col, sprite.def.desk.row);
        }
      }
    });

    // Update prev state
    prevState.activeAgents = new Set(currentAgents);
    prevState.orchCount = orchestratorEvents.length;
    // Clear forced inactive when no agents are active (new conversation)
    if (currentAgents.size === 0) prevState.forcedInactive.clear();

    // Boss logic: only send boss home when workflow is DONE (not between agent switches)
    const boss = bossRef.current;
    if (isWorkflowDone && boss.targetAgentId) {
      boss.goHome();
    }
  }, [agentEvents, currentAgents, orchestratorEvents, isWorkflowDone]);

  // Mouse tracking for boss eye follow
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleMouseMove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = W / rect.width;
      const scaleY = H / rect.height;
      mousePosRef.current = {
        x: (e.clientX - rect.left) * scaleX,
        y: (e.clientY - rect.top) * scaleY,
      };
    };
    canvas.addEventListener('mousemove', handleMouseMove);
    return () => canvas.removeEventListener('mousemove', handleMouseMove);
  }, []);

  // Animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = canvas.getContext('2d');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);

    function frame(timestamp) {
      const dt = lastTimeRef.current ? timestamp - lastTimeRef.current : 16;
      lastTimeRef.current = timestamp;
      const time = timestamp;

      // Sync props → sprites
      syncSprites();

      // Clear
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // Disable image smoothing for crisp pixels
      ctx.imageSmoothingEnabled = false;

      // Draw room
      drawRoom(ctx, time);

      // Boss desk in cabin (always drawn)
      drawDesk(ctx, ORCHESTRATOR_DESK.col, ORCHESTRATOR_DESK.row - 1, false, '#9333ea');

      // Update boss sprite
      const boss = bossRef.current;
      boss.update(dt);
      const orchActive = orchestratorEvents.length > 0 && currentAgents.size > 0;

      // Draw ALL agent desks (always visible)
      const sprites = spritesRef.current;
      Object.values(sprites).forEach(sprite => {
        drawDesk(ctx, sprite.def.desk.col, sprite.def.desk.row - 1, sprite.isActive, sprite.def.shirtColor);
      });

      // Update & draw ALL agent sprites (sorted by y for depth)
      const sortedSprites = Object.values(sprites).sort((a, b) => a.y - b.y);
      sortedSprites.forEach(sprite => {
        sprite.update(dt);
        const bounce = sprite.isActive
          ? Math.sin(time / 250) * 3
          : Math.sin(time / 1200 + sprite.x) * 1;

        drawCharacter(ctx, sprite.x, sprite.y, sprite.def, bounce, sprite.isActive, sprite.def.shirtColor, time, !sprite.isActive);
        drawLabel(ctx, sprite.x, sprite.y + 4, sprite.def.label, sprite.isActive ? sprite.def.shirtColor : '#4a5568');

        // Emote bubble — show typing dots when active, 💤 bubble when idle
        if (sprite.isActive && sprite.isSeated) {
          drawTypingDots(ctx, sprite.x, sprite.y, time, sprite.def.shirtColor);
        } else if (sprite.isActive && !sprite.isSeated) {
          // Walking to cabin — show dots too
          drawTypingDots(ctx, sprite.x, sprite.y, time, sprite.def.shirtColor);
        } else if (!sprite.isActive) {
          drawEmoteBubble(ctx, sprite.x, sprite.y - 6, '💤', 0.75);
        }

        // Tool call text
        if (sprite.latestTool && sprite.toolTimer > 0) {
          drawToolCall(ctx, sprite.x, sprite.y, sprite.latestTool, sprite.def.shirtColor);
        }
      });

      // Update & draw office dog
      const dog = npcsRef.current;
      dog.update(dt);
      const dogBounce = dog.isSeated ? 0 : Math.sin(time / 200) * 1.5;
      drawDog(ctx, dog.x, dog.y, dogBounce, time);
      // Dog label
      ctx.font = '7px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#8b6f47';
      ctx.fillText('🐕 Buddy', Math.round(dog.x), Math.round(dog.y + 6 * SCALE));

      // Draw boss sprite (walking or at desk)
      const bossIsAtAgent = boss.atAgent && boss.targetAgentId;
      const orchBounce = orchActive ? Math.sin(time / 300) * 3 : Math.sin(time / 1500) * 1;
      drawOrchestrator(ctx, boss.col, boss.row, orchActive || bossIsAtAgent, orchestratorEvents.length, orchBounce, time, bossIsAtAgent ? latestUserMessage : (boss.isSeated && !boss.returning ? latestUserMessage : null), mousePosRef.current);

      // Status bar — pass ALL sprites, not just event-driven ones
      const allAgentEntries = Object.entries(sprites).map(([id, s]) => [id, s.def]);
      drawStatusBar(ctx, allAgentEntries, currentAgents, orchActive);

      rafRef.current = requestAnimationFrame(frame);
    }

    rafRef.current = requestAnimationFrame(frame);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [syncSprites, orchestratorEvents, agentEvents, currentAgents, latestUserMessage]);

  return (
    <Box
      ref={containerRef}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'linear-gradient(180deg, #1a2332 0%, #0d1117 100%)',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          maxHeight: '100%',
          objectFit: 'contain',
          imageRendering: 'pixelated',
          borderRadius: 4,
        }}
      />
      {/* Legend */}
      <Box
        sx={{
          display: 'flex',
          gap: 1.5,
          mt: 1,
          px: 1,
          flexWrap: 'wrap',
          justifyContent: 'center',
        }}
      >
        {[
          { emoji: '💻', text: 'Working' },
          { emoji: '🔧', text: 'Tool Call' },
          { emoji: '✅', text: 'Done' },
          { emoji: '📋', text: 'Planning' },
        ].map(({ emoji, text }) => (
          <Box
            key={text}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              fontSize: '10px',
              fontFamily: 'monospace',
              color: '#4a5568',
            }}
          >
            <span style={{ fontSize: '12px' }}>{emoji}</span>
            {text}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
