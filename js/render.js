// =========================================================================
// 7. HI-DPI 2.5D DIORAMA & VOLUMETRIC LIGHTING RENDERER
// =========================================================================
function resizeCanvas() {
  const rect = wrapper.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  fxCanvas.width = Math.floor(window.innerWidth * dpr);
  fxCanvas.height = Math.floor(window.innerHeight * dpr);
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  layout.w = rect.width;
  layout.h = rect.height;
  layout.roofH = rect.width < 520 ? 40 : 50;
  layout.baseH = rect.width < 520 ? 34 : 42; // фундамент під першим поверхом
  layout.floorH = (rect.height - layout.roofH - layout.baseH) / NUM_FLOORS;
  refitShafts();
}

function floorToY(f) { return layout.roofH + (NUM_FLOORS - f) * layout.floorH + layout.floorH * 0.5; }
function getCabCenter(s, f) {
  return {
    x: getShaftX(s) + getShaftW(s) * 0.5,
    y: layout.roofH + (NUM_FLOORS - f) * layout.floorH + layout.floorH * 0.5
  };
}

function lerpColor(a, b, t) {
  const ah = parseInt(a.slice(1), 16), bh = parseInt(b.slice(1), 16);
  const ar = (ah >> 16) & 255, ag = (ah >> 8) & 255, ab = ah & 255;
  const br = (bh >> 16) & 255, bg = (bh >> 8) & 255, bb = bh & 255;
  return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
}

function getSkyColors(p) {
  if (p < 0.33) {
    const t = p / 0.33;
    return [lerpColor('#1e293b', '#1d4ed8', t), lerpColor('#fb923c', '#38bdf8', t)];
  } else if (p < 0.68) {
    const t = (p - 0.33) / 0.35;
    return [lerpColor('#1d4ed8', '#312e81', t), lerpColor('#38bdf8', '#f43f5e', t)];
  } else {
    const t = (p - 0.68) / 0.32;
    return [lerpColor('#312e81', '#070c1a', t), lerpColor('#f43f5e', '#172554', t)];
  }
}

function drawBloomGlow(c, x, y, r, rgbaCenter) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0.5, x, y, r);
  g.addColorStop(0, rgbaCenter);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function render() {
  const { w, h, roofH, lobbyW, floorH } = layout;
  ctx.clearRect(0, 0, w, h);
  if (!state) return;

  const now = performance.now() / 1000;
  const ph = getCurrentPhase();
  const [skyTop, skyBot] = getSkyColors(ph.sky);

  ctx.save();
  if (cameraShake > 0) {
    ctx.translate((Math.random() - 0.5) * 6 * cameraShake * 4, (Math.random() - 0.5) * 6 * cameraShake * 4);
  }

  // 1. Dynamic Sky, Clouds & Cityscape
  const skyGrad = ctx.createLinearGradient(0, 0, 0, roofH + 16);
  skyGrad.addColorStop(0, skyTop); skyGrad.addColorStop(1, skyBot);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, roofH + 12);

  ctx.fillStyle = `rgba(255,255,255,${ph.sky > 0.7 ? 0.06 : 0.16})`;
  for (let i = 0; i < 4; i++) {
    const cx = ((now * (8 + i * 3) + i * 240) % (w + 120)) - 60;
    const cy = 10 + (i % 2) * 11;
    ctx.beginPath(); ctx.ellipse(cx, cy, 34, 7.5, 0, 0, Math.PI * 2); ctx.fill();
  }

  for (const b of SKYLINE) {
    const bx = b.xFrac * w, bw = b.wFrac * w + 6, by = roofH - b.h * 0.60;
    ctx.fillStyle = 'rgba(10, 16, 32, 0.75)';
    ctx.fillRect(bx, by, bw, roofH - by);
    const cols = Math.max(2, Math.floor(bw / 7));
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = ((b.winSeed + r * 5 + c * 3) % 7) < 3;
        if (!lit) continue;
        ctx.fillStyle = (c + r) % 2 === 0 ? 'rgba(253, 224, 71, 0.55)' : 'rgba(56, 189, 248, 0.45)';
        ctx.fillRect(bx + 3 + c * 6, by + 4 + r * 6, 3, 3.5);
      }
    }
  }

  // 2. Rooftop Machine Room
  drawRoofMachineRoom(ctx, now, roofH);

  // 3. Building Cutaway Background
  ctx.fillStyle = '#090f1d';
  ctx.fillRect(0, roofH, w, h - roofH);

  const slabH = 6;
  for (let f = 1; f <= NUM_FLOORS; f++) {
    const topY = roofH + (NUM_FLOORS - f) * floorH;
    const slabY = topY + floorH - slabH;
    const isLobby = f === 1;

    // Corridor wall with vertical gradient + recessed ceiling shadow
    const floorBg = ctx.createLinearGradient(0, topY, 0, slabY);
    if (isLobby) {
      floorBg.addColorStop(0, '#23304d');
      floorBg.addColorStop(0.55, '#19243d');
      floorBg.addColorStop(1, '#11192d');
    } else {
      floorBg.addColorStop(0, f % 2 === 0 ? '#18243e' : '#1b2845');
      floorBg.addColorStop(0.6, '#121c32');
      floorBg.addColorStop(1, '#0c1324');
    }
    ctx.fillStyle = floorBg;
    ctx.fillRect(0, topY, lobbyW, floorH - slabH);

    // Recessed stairwell silhouette in background (2.5D depth)
    if (!isLobby && lobbyW > 118) {
      ctx.fillStyle = 'rgba(6, 10, 20, 0.35)';
      ctx.fillRect(lobbyW * 0.25, topY + 4, 24, floorH - slabH - 4);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(lobbyW * 0.25 + 2, slabY - 2);
      ctx.lineTo(lobbyW * 0.25 + 22, topY + 10);
      ctx.stroke();
      // Stair steps
      ctx.fillStyle = 'rgba(51, 65, 85, 0.28)';
      for (let st = 0; st < 4; st++) {
        const sx = lobbyW * 0.25 + 3 + st * 4.5;
        const sy = slabY - 5 - st * 6;
        ctx.fillRect(sx, sy, 5, 3);
      }
    }

    if (isLobby) {
      // Arched glass street entrance
      ctx.fillStyle = skyBot;
      ctx.beginPath(); ctx.roundRect(5, topY + floorH * 0.12, 22, floorH * 0.78, [11, 11, 0, 0]); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath(); ctx.roundRect(5, topY + floorH * 0.12, 10, floorH * 0.78, [11, 0, 0, 0]); ctx.fill();
      ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.4; ctx.stroke();

      // Lobby concierge desk & lamp (hidden if very narrow)
      if (lobbyW > 125) {
        const dx = 33;
        ctx.fillStyle = '#451a03'; ctx.fillRect(dx, slabY - floorH * 0.34, 28, floorH * 0.34);
        ctx.fillStyle = '#b45309'; ctx.fillRect(dx - 2, slabY - floorH * 0.38, 32, 3.5);
        drawBloomGlow(ctx, dx + 20, slabY - floorH * 0.48, 18, 'rgba(253, 224, 71, 0.42)');
        ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(dx + 20, slabY - floorH * 0.48, 2.8, 0, Math.PI * 2); ctx.fill();
      }
      if (lobbyW > 155) {
        ctx.fillStyle = '#9a3412'; ctx.fillRect(70, slabY - 11, 8, 11);
        ctx.fillStyle = '#16a34a'; ctx.beginPath(); ctx.arc(74, slabY - 15, 6, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // Warm ceiling downlight cone
      const lx = lobbyW * 0.62;
      const cone = ctx.createLinearGradient(0, topY, 0, slabY);
      cone.addColorStop(0, 'rgba(253, 224, 71, 0.16)');
      cone.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(lx - 6, topY + 1); ctx.lineTo(lx + 6, topY + 1);
      ctx.lineTo(lx + 32, slabY); ctx.lineTo(lx - 32, slabY);
      ctx.fill();
    }

    // Backlit Architectural Floor Plaque
    const pxPlaque = isLobby ? 31 : 6;
    ctx.fillStyle = isLobby ? '#f59e0b' : '#1e293b';
    ctx.beginPath(); ctx.roundRect(pxPlaque, topY + 5, 20, 18, 5); ctx.fill();
    ctx.strokeStyle = isLobby ? '#fef08a' : 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = isLobby ? '#0f172a' : '#f8fafc';
    ctx.font = '800 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(f), pxPlaque + 10, topY + 14.5);

    // Call Buttons (▲ ▼) with Zero-Lag Bloom
    const waiting = state.waitingByFloor[f];
    const hasUp = waiting.some(p => p.toFloor > f);
    const hasDn = waiting.some(p => p.toFloor < f);
    const cbx = lobbyW - 7;
    const cby = topY + (floorH - slabH) * 0.32;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.roundRect(cbx - 5, cby, 10, 18, 3); ctx.fill();

    if (hasUp) drawBloomGlow(ctx, cbx, cby + 5.5, 11, 'rgba(52, 211, 153, 0.55)');
    ctx.fillStyle = hasUp ? '#34d399' : '#334155';
    ctx.beginPath(); ctx.moveTo(cbx, cby + 3); ctx.lineTo(cbx - 3, cby + 7.5); ctx.lineTo(cbx + 3, cby + 7.5); ctx.fill();

    if (hasDn) drawBloomGlow(ctx, cbx, cby + 12.5, 11, 'rgba(251, 191, 36, 0.55)');
    ctx.fillStyle = hasDn ? '#fbbf24' : '#334155';
    ctx.beginPath(); ctx.moveTo(cbx, cby + 15); ctx.lineTo(cbx - 3, cby + 10.5); ctx.lineTo(cbx + 3, cby + 10.5); ctx.fill();

    // Thick 2.5D Textured Concrete Floor Slab with Bevel
    ctx.fillStyle = TEXTURES.concrete || '#1e293b';
    ctx.fillRect(0, slabY, lobbyW + 6, slabH);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, slabY, lobbyW + 6, 1.2);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(0, slabY + slabH - 1.5, lobbyW + 6, 1.5);

    // Waiting Passengers (staggered badge heights on narrow screens)
    const spacing = Math.min(26, (lobbyW - 44) / Math.max(1, waiting.length));
    const stagger = spacing < 20;
    for (let i = 0; i < waiting.length; i++) {
      if (state.walkingIds.has(waiting[i].id)) continue;
      const badgeShift = stagger ? (i % 2 === 0 ? 0 : -6) : 0;
      drawPassenger(ctx, lobbyW - 20 - i * spacing, slabY, waiting[i], floorH, now, false, 0, topY, 0, badgeShift);
    }
  }

  // 4. 2.5D Recessed Shafts, Volumetric Lights, Dust Motes & Elevator Cabins
  const shaftH = NUM_FLOORS * floorH;
  drawFoundation(ctx, roofH + shaftH);
  let dragBadge = null; // малюємо після всіх шахт, щоб сусідня його не закрила
  for (let s = 0; s < NUM_SHAFTS; s++) {
    const shaft = state.shafts[s];
    const sx = getShaftX(s), shaftW = getShaftW(s);
    if (shaftW < 12) continue;
    if (shaft.locked) { drawShaftPeek(ctx, s, now, shaftH); continue; }
    const innerX = sx + 3, innerW = shaftW - 6;

    // Deep 2.5D Recessed Shaft Wall + Side Bevels
    const depthGrad = ctx.createLinearGradient(innerX, 0, innerX + innerW, 0);
    depthGrad.addColorStop(0, '#03060d');
    depthGrad.addColorStop(0.14, '#080e1c');
    depthGrad.addColorStop(0.5, '#0b1326');
    depthGrad.addColorStop(0.86, '#080e1c');
    depthGrad.addColorStop(1, '#03060d');
    ctx.fillStyle = depthGrad;
    ctx.fillRect(innerX, roofH, innerW, shaftH);

    // Concrete structural divider columns between shafts
    ctx.fillStyle = TEXTURES.concrete || '#1e293b';
    ctx.fillRect(sx, roofH, 3.5, shaftH);
    ctx.fillRect(sx + shaftW - 3.5, roofH, 3.5, shaftH);

    // Floor-level concrete beams inside recessed shaft
    for (let f = 1; f <= NUM_FLOORS; f++) {
      const sy = roofH + (NUM_FLOORS - f) * floorH + floorH - slabH;
      ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
      ctx.fillRect(innerX + 3, sy, innerW - 6, 3);
    }

    const brand = BRAND_MAP[shaft.brandId];
    const cabC = getCabCenter(s, shaft.y);
    const springPx = shaft.springOffset * 10;
    const cabY = cabC.y + springPx;
    const cabW = Math.max(20, Math.min(shaftW - 16, layout.cabMax)); // щойно куплена шахта на мить вужча за кабіну
    const cabH = Math.max(34, floorH - 8);

    // Volumetric Light Cones cast UP and DOWN the shaft from the cabin
    if (!shaft.blackoutPaused && shaft.state !== 'broken') {
      ctx.save();
      ctx.beginPath(); ctx.rect(innerX, roofH, innerW, shaftH); ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      const coneLen = floorH * 2.4;
      const upG = ctx.createLinearGradient(0, cabY - cabH * 0.5, 0, cabY - cabH * 0.5 - coneLen);
      upG.addColorStop(0, `rgba(${brand.lightRgb}, ${brand.lightAlpha})`);
      upG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = upG;
      ctx.beginPath();
      ctx.moveTo(cabC.x - cabW * 0.42, cabY - cabH * 0.48);
      ctx.lineTo(cabC.x + cabW * 0.42, cabY - cabH * 0.48);
      ctx.lineTo(innerX + innerW, cabY - cabH * 0.48 - coneLen);
      ctx.lineTo(innerX, cabY - cabH * 0.48 - coneLen);
      ctx.fill();

      const dnG = ctx.createLinearGradient(0, cabY + cabH * 0.5, 0, cabY + cabH * 0.5 + coneLen);
      dnG.addColorStop(0, `rgba(${brand.lightRgb}, ${brand.lightAlpha})`);
      dnG.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = dnG;
      ctx.beginPath();
      ctx.moveTo(cabC.x - cabW * 0.42, cabY + cabH * 0.48);
      ctx.lineTo(cabC.x + cabW * 0.42, cabY + cabH * 0.48);
      ctx.lineTo(innerX + innerW, cabY + cabH * 0.48 + coneLen);
      ctx.lineTo(innerX, cabY + cabH * 0.48 + coneLen);
      ctx.fill();

      // Illuminated dust motes floating inside light beams
      for (const m of DUST_MOTES) {
        if (m.shaftIdx !== s) continue;
        const mx = innerX + m.rx * innerW + Math.sin(now * 1.4 + m.phase) * 3;
        const my = roofH + m.ry * shaftH;
        const dCab = Math.abs(my - cabY);
        if (dCab < coneLen) {
          const alpha = (1 - dCab / coneLen) * 0.55;
          ctx.fillStyle = `rgba(${brand.lightRgb}, ${alpha})`;
          ctx.beginPath(); ctx.arc(mx, my, m.size, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();
    }

    // KONE neon motion trail
    if (shaft.brandId === 'kone' && shaft.trail.length > 0) {
      for (const tr of shaft.trail) {
        const tc = getCabCenter(s, tr.y);
        ctx.fillStyle = `rgba(34, 211, 238, ${tr.alpha * 0.34})`;
        ctx.beginPath();
        ctx.roundRect(tc.x - shaftW * 0.34, tc.y - floorH * 0.38, shaftW * 0.68, floorH * 0.76, 6);
        ctx.fill();
      }
    }

    // Metallic guide rails
    ctx.fillStyle = 'rgba(148,163,184,0.22)';
    ctx.fillRect(sx + 9, roofH, 2.5, shaftH);
    ctx.fillRect(sx + shaftW - 11.5, roofH, 2.5, shaftH);

    // Passenger destination highlights & Queue markers
    const cabDests = new Set(shaft.passengers.map(p => p.toFloor));
    for (let f = 1; f <= NUM_FLOORS; f++) {
      const topY = roofH + (NUM_FLOORS - f) * floorH;
      if (cabDests.has(f)) {
        ctx.fillStyle = `rgba(16, 185, 129, ${0.14 + Math.sin(now * 6) * 0.06})`;
        ctx.beginPath(); ctx.roundRect(sx + 6, topY + 3, shaftW - 12, floorH - slabH - 4, 6); ctx.fill();
      }
      const qPos = shaft.queue.indexOf(f);
      const isTarget = shaft.targetFloor === f;
      if (isTarget || qPos >= 0) {
        const bx = sx + shaftW - 16, by = topY + (floorH - slabH) * 0.5;
        drawBloomGlow(ctx, bx, by, 14, isTarget ? 'rgba(56, 189, 248, 0.5)' : 'rgba(251, 191, 36, 0.45)');
        ctx.fillStyle = isTarget ? '#38bdf8' : '#fbbf24';
        ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#020617';
        ctx.font = '800 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(isTarget ? '★' : String(qPos + 1), bx, by + 0.5);
      }
    }

    // Drag & Drop highlight + side-offset Floor Preview Badge
    if (dragState.active && dragState.dragging && dragState.shaftIdx === s && dragState.targetFloor !== null) {
      const ty = roofH + (NUM_FLOORS - dragState.targetFloor) * floorH;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.fillRect(sx + 5, ty + 2, shaftW - 10, floorH - 8);
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(sx + 5, ty + 2, shaftW - 10, floorH - 8);
      ctx.setLineDash([]);

      dragBadge = { x: s === NUM_SHAFTS - 1 ? sx - 18 : sx + shaftW + 18, y: ty + floorH * 0.5 };
    }

    // Soft pulse hint on available shafts when player taps left lobby
    if (shaftHintTimer > 0 && !shaft.locked && !shaft.blackoutPaused) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${Math.min(0.9, shaftHintTimer * 1.4)})`;
      ctx.lineWidth = 3;
      ctx.strokeRect(innerX + 1.5, roofH + 1.5, innerW - 3, shaftH - 3);
      ctx.restore();
    }

    // Counterweight
    const cwC = getCabCenter(s, (NUM_FLOORS + 1) - shaft.y);
    const cwX = sx + shaftW - 16;
    ctx.strokeStyle = 'rgba(148,163,184,0.28)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cwX + 3, roofH); ctx.lineTo(cwX + 3, cwC.y - 10); ctx.stroke();
    ctx.fillStyle = '#334155'; ctx.fillRect(cwX, cwC.y - 10, 6, 20);

    // Hoist Cables
    ctx.strokeStyle = (shaft.brandId === 'kone' || shaft.brandId === 'otis') ? 'rgba(56,189,248,0.55)' : 'rgba(148,163,184,0.5)';
    ctx.lineWidth = (shaft.brandId === 'kone' || shaft.brandId === 'otis') ? 3.5 : 2;
    ctx.beginPath(); ctx.moveTo(cabC.x, roofH); ctx.lineTo(cabC.x, cabY - cabH * 0.5); ctx.stroke();

    const visibleInCab = shaft.passengers.filter(p => !state.walkingIds.has(p.id));
    const vibX = (shaft.brandId === 'sovlift' && shaft.state === 'moving') ? Math.sin(now * 48) * 1.0 : 0;
    const shakeX = shaft.shakeTimer > 0 ? (Math.random() - 0.5) * 6 : 0;
    drawElevatorCab(ctx, shaft.brandId, cabC.x + vibX + shakeX, cabY, cabW, cabH, {
      doorProgress: shaft.doorProgress, floorNum: Math.round(shaft.y),
      passengers: visibleInCab, isBroken: shaft.state === 'broken',
      brokenProg: shaft.brokenClicks / shaft.brokenClicksNeeded,
      arrivalPulse: shaft.arrivalPulse, isSelected: s === selectedShaftIdx && !state.isDemo,
      blackoutPaused: shaft.blackoutPaused, load: getShaftWeight(shaft), capacity: brand.weightCap, now
    });

    // Subtle panoramic glass sheen over KONE/Schindler shafts
    if (shaft.brandId === 'kone' || shaft.brandId === 'schindler') {
      ctx.save();
      ctx.beginPath(); ctx.rect(innerX, roofH, innerW, shaftH); ctx.clip();
      const gl = ctx.createLinearGradient(innerX, roofH, innerX + innerW, roofH + shaftH * 0.45);
      gl.addColorStop(0, 'rgba(255,255,255,0.06)');
      gl.addColorStop(0.5, 'rgba(255,255,255,0.0)');
      gl.addColorStop(1, 'rgba(255,255,255,0.03)');
      ctx.fillStyle = gl;
      ctx.fillRect(innerX, roofH, innerW, shaftH);
      ctx.restore();
    }

    if (shaft.blackoutPaused) {
      ctx.fillStyle = 'rgba(12, 18, 34, 0.55)';
      ctx.fillRect(innerX, roofH, innerW, shaftH);
    }
  }

  if (dragBadge) {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath(); ctx.roundRect(dragBadge.x - 18, dragBadge.y - 14, 36, 28, 8); ctx.fill();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(dragState.targetFloor), dragBadge.x, dragBadge.y + 0.5);
  }

  // 5. Walkers (with boarding micro-jump arc!)
  for (const wk of state.walkers) {
    const topY = roofH + (NUM_FLOORS - wk.floor) * floorH;
    const slabY = topY + floorH - slabH;
    let jumpH = 0;
    if (wk.isBoarding) {
      const total = Math.max(1, Math.abs(wk.targetX - wk.startX));
      const prog = Math.max(0, Math.min(1, Math.abs(wk.x - wk.startX) / total));
      if (prog > 0.65) {
        const jt = (prog - 0.65) / 0.35;
        jumpH = Math.sin(jt * Math.PI) * 6.5;
      }
    }
    drawPassenger(ctx, wk.x, slabY, wk.passenger, floorH, now, true, wk.walkPhase, topY, jumpH, 0);
  }

  // 6. Particles
  for (const pt of state.particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 7. Floating Popups
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const pop of state.popups) {
    ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
    ctx.font = '800 12px "Manrope", sans-serif';
    const half = ctx.measureText(pop.text).width / 2 + 4;
    const popX = Math.max(half, Math.min(w - half, pop.shaftIdx === null ? pop.x : getCabCenter(pop.shaftIdx, 1).x));
    ctx.fillStyle = '#020617'; ctx.fillText(pop.text, popX + 1, pop.y + 1.5);
    ctx.fillStyle = pop.color; ctx.fillText(pop.text, popX, pop.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

// Край наступної шахти: глуха стіна з табличкою ціни. Натискання відкриває шахту
function drawShaftPeek(c, s, now, wallH) {
  const { roofH, floorH } = layout;
  const x = getShaftX(s) + 2, width = getShaftW(s) - 2;
  const { cost } = getNextShaftOffer();
  const canUnlock = state.coins >= cost;
  const cx = x + width * 0.5, cy = roofH + wallH * 0.5;

  c.save();
  c.beginPath(); c.rect(x, roofH, width, wallH); c.clip();
  c.fillStyle = TEXTURES.concrete || '#1e293b';
  c.fillRect(x, roofH, width, wallH);
  c.fillStyle = 'rgba(9, 14, 28, 0.62)';
  c.fillRect(x, roofH, width, wallH);
  c.fillStyle = 'rgba(148, 163, 184, 0.14)';
  for (let f = 1; f < NUM_FLOORS; f++) c.fillRect(x, roofH + f * floorH - 6, width, 2);
  const shade = c.createLinearGradient(x, 0, x + Math.min(width, 26), 0);
  shade.addColorStop(0, 'rgba(0, 0, 0, 0.6)'); shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  c.fillStyle = shade; c.fillRect(x, roofH, width, wallH);

  const plateW = Math.min(width - 2, 112), plateH = Math.min(150, wallH - 12);
  const color = canUnlock ? '#34d399' : '#facc15';
  if (canUnlock) drawBloomGlow(c, cx, cy, plateH * 0.75, `rgba(52, 211, 153, ${0.34 + Math.sin(now * 4) * 0.14})`);
  c.fillStyle = canUnlock ? '#064e3b' : '#0f172a';
  c.beginPath(); c.roundRect(cx - plateW / 2, cy - plateH / 2, plateW, plateH, 9); c.fill();
  c.strokeStyle = color; c.lineWidth = canUnlock ? 2.2 : 1.4; c.stroke();

  // Плюс, назва вздовж таблички й ціна
  c.strokeStyle = color; c.lineWidth = 3; c.lineCap = 'round';
  const py = cy - plateH / 2 + 16;
  c.beginPath(); c.moveTo(cx - 6, py); c.lineTo(cx + 6, py); c.moveTo(cx, py - 6); c.lineTo(cx, py + 6); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#e2e8f0';
  c.font = '800 10px "Unbounded", sans-serif';
  if (plateH >= 120) { // на телефоні боком лишаються тільки плюс і ціна
    c.save(); c.translate(cx, cy + 1);
    if (width < 90) c.rotate(-Math.PI / 2);
    c.fillText(`ШАХТА ${s + 1}`, 0, 0); c.restore();
  }
  c.fillStyle = canUnlock ? '#6ee7b7' : '#fde68a';
  c.font = '800 11px "JetBrains Mono", monospace';
  c.fillText(String(cost), cx, cy + plateH / 2 - 21);
  c.fillText('₴', cx, cy + plateH / 2 - 9);
  c.restore();
}

function drawRoofMachineRoom(c, now, roofH) {
  const slab = c.createLinearGradient(0, roofH - 7, 0, roofH);
  slab.addColorStop(0, '#334155'); slab.addColorStop(1, '#0f172a');
  c.fillStyle = slab; c.fillRect(0, roofH - 7, layout.w, 7);

  const beaconGlow = 0.45 + Math.sin(now * 5) * 0.45;
  c.fillStyle = '#475569'; c.fillRect(14, roofH - 22, 3, 15);
  drawBloomGlow(c, 15.5, roofH - 24, 12, `rgba(244, 63, 94, ${beaconGlow * 0.85})`);
  c.fillStyle = '#fb7185'; c.beginPath(); c.arc(15.5, roofH - 24, 2.5, 0, Math.PI * 2); c.fill();

  for (let s = 0; s < NUM_SHAFTS; s++) {
    const sh = state.shafts[s];
    const sx = getShaftX(s), shaftW = getShaftW(s);
    if (shaftW < 12) continue;
    c.fillStyle = 'rgba(15, 23, 42, 0.84)';
    c.beginPath(); c.roundRect(sx + 4, 5, shaftW - 8, roofH - 11, 8); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1.2; c.stroke();

    if (!sh.locked && sh.brandId) {
      const r = Math.min(11, roofH * 0.26);
      const cx = sx + shaftW * 0.5, cy = roofH * 0.47;
      c.save(); c.translate(cx, cy); c.rotate(sh.sheaveAngle);
      c.strokeStyle = sh.blackoutPaused ? '#64748b' : '#cbd5e1'; c.lineWidth = 2.2;
      c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.moveTo(0, -r); c.lineTo(0, r); c.stroke();
      c.restore();
    }
  }
}

const WRENCH_PATH = new Path2D('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z');

// Фундамент на всю ширину будинку: плита, палі й ґрунт. Від кількості та ширини шахт не залежить
function drawFoundation(c, top) {
  const { w, h } = layout;
  const slabH = 12, depth = h - top;

  const soil = c.createLinearGradient(0, top, 0, h);
  soil.addColorStop(0, '#2b2119'); soil.addColorStop(1, '#120d0a');
  c.fillStyle = soil; c.fillRect(0, top, w, depth);
  for (let i = 0; i < w / 12; i++) {
    // Розсип сталий між кадрами, але без помітних рядів
    const rx = (i * 0.618) % 1, ry = (i * i * 0.377) % 1;
    c.fillStyle = i % 3 === 0 ? 'rgba(148, 163, 184, 0.30)' : 'rgba(180, 140, 100, 0.22)';
    c.beginPath();
    c.ellipse(rx * w, top + slabH + 4 + ry * (depth - slabH - 7), 2 + i % 3, 1.3 + i % 2, 0, 0, Math.PI * 2);
    c.fill();
  }

  // Палі, що розширюються донизу
  const piles = Math.max(4, Math.round(w / 92)), step = w / piles, pileH = depth - slabH - 6;
  c.beginPath();
  for (let i = 0; i < piles; i++) {
    const px = step * (i + 0.5), py = top + slabH;
    c.moveTo(px - 9, py); c.lineTo(px + 9, py); c.lineTo(px + 9, py + pileH - 5);
    c.lineTo(px + 15, py + pileH); c.lineTo(px - 15, py + pileH); c.lineTo(px - 9, py + pileH - 5);
    c.closePath();
  }
  c.rect(0, top, w, slabH);
  c.fillStyle = '#475569'; c.fill();
  c.globalAlpha = 0.55; c.fillStyle = TEXTURES.concrete || '#1e293b'; c.fill(); c.globalAlpha = 1;
  c.fillStyle = 'rgba(255, 255, 255, 0.22)'; c.fillRect(0, top, w, 1.5);
  c.fillStyle = 'rgba(0, 0, 0, 0.40)'; c.fillRect(0, top + slabH - 2, w, 2);
}

function drawElevatorCab(c, brandId, cx, cy, w, h, opts) {
  const { doorProgress = 0, floorNum = 1, passengers = [], isBroken = false, brokenProg = 0, arrivalPulse = 0, isSelected = false, blackoutPaused = false, load = 0, capacity = 0, now = 0 } = opts;
  const x = cx - w / 2, y = cy - h / 2;
  c.save();

  // Drop shadow behind cabin for 2.5D pop
  c.fillStyle = 'rgba(0, 0, 0, 0.45)';
  c.beginPath(); c.roundRect(x + 2, y + 3, w, h, 6); c.fill();

  if (brandId === 'sovlift') {
    c.fillStyle = '#4e3f2d'; c.beginPath(); c.roundRect(x, y, w, h, 3); c.fill();
    c.fillStyle = TEXTURES.wood || '#785a3c';
    c.fillRect(x + 4, y + 6, w - 8, h - 10);
    // Old inner metal grille bars
    c.strokeStyle = 'rgba(30, 24, 18, 0.45)'; c.lineWidth = 1;
    for (let gx = x + 9; gx < x + w - 7; gx += 7) {
      c.beginPath(); c.moveTo(gx, y + 7); c.lineTo(gx, y + h - 5); c.stroke();
    }
    const fl = Math.sin(now * 24) * Math.sin(now * 7) > 0.72 ? 0.25 : 0.85;
    const g = c.createRadialGradient(cx, y + 8, 1, cx, y + 12, w * 0.48);
    g.addColorStop(0, `rgba(253,224,71,${fl})`); g.addColorStop(1, 'rgba(253,224,71,0)');
    c.fillStyle = g; c.fillRect(x + 4, y + 6, w - 8, h - 10);
  } else if (brandId === 'huinyan') {
    c.fillStyle = '#475569'; c.beginPath(); c.roundRect(x, y, w, h, 3); c.fill();
    const ig = c.createLinearGradient(x, y, x, y + h);
    ig.addColorStop(0, '#cbd5e1'); ig.addColorStop(1, '#64748b');
    c.fillStyle = ig; c.fillRect(x + 4, y + 6, w - 8, h - 10);
    c.fillStyle = '#e0f2fe'; c.fillRect(x + 10, y + 6, w - 20, 3);
    c.fillStyle = '#facc15'; c.fillRect(x + 4, y + h - 5, w - 8, 2);
  } else if (brandId === 'otis') {
    c.fillStyle = '#334155'; c.beginPath(); c.roundRect(x, y, w, h, 5); c.fill();
    c.fillStyle = TEXTURES.metal || '#64748b';
    c.fillRect(x + 4, y + 7, w - 8, h - 11);
    const sheen = c.createLinearGradient(x, y, x + w, y + h);
    sheen.addColorStop(0, 'rgba(255,255,255,0.22)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0.02)'); sheen.addColorStop(1, 'rgba(15,23,42,0.25)');
    c.fillStyle = sheen; c.fillRect(x + 4, y + 7, w - 8, h - 11);
    c.fillStyle = '#ffffff'; c.fillRect(x + 6, y + 7, w - 12, 2.5);
    c.fillStyle = '#0ea5e9'; c.fillRect(x + w - 9, y + 10, 3.5, h - 16);
  } else if (brandId === 'schindler') {
    c.fillStyle = '#18181b'; c.beginPath(); c.roundRect(x, y, w, h, 6); c.fill();
    const sg = c.createLinearGradient(x, y, x, y + h);
    sg.addColorStop(0, '#3f3f46'); sg.addColorStop(1, '#18181b');
    c.fillStyle = sg; c.fillRect(x + 4, y + 7, w - 8, h - 11);
    c.fillStyle = '#f43f5e'; c.fillRect(x + 5, y + 8, 2.8, h - 14); c.fillRect(x + w - 7.8, y + 8, 2.8, h - 14);
    c.fillStyle = '#f59e0b'; c.fillRect(x + 6, y + h - 5, w - 12, 2);
  } else if (brandId === 'kone') {
    c.fillStyle = '#070d1f'; c.beginPath(); c.roundRect(x, y, w, h, 7); c.fill();
    const h1 = (now * 42) % 360;
    const ag = c.createLinearGradient(x, y, x + w, y + h);
    ag.addColorStop(0, `hsla(${h1}, 90%, 58%, 0.60)`);
    ag.addColorStop(0.5, `hsla(${(h1 + 80) % 360}, 90%, 52%, 0.44)`);
    ag.addColorStop(1, 'rgba(15,23,42,0.85)');
    c.fillStyle = ag; c.fillRect(x + 4, y + 7, w - 8, h - 11);
  }

  // Passengers inside cabin
  if (passengers.length > 0 && !isBroken) {
    const cnt = Math.min(passengers.length, 5);
    const step = (w - 16) / Math.max(1, cnt);
    for (let i = 0; i < cnt; i++) {
      const px = x + 8 + step * (i + 0.5), py = y + h - 5;
      c.fillStyle = passengers[i].isVip ? '#fde047' : '#f1f5f9';
      c.beginPath(); c.arc(px, py - 13, 3.1, 0, Math.PI * 2); c.fill();
      c.fillStyle = passengers[i].isVip ? '#d97706' : '#38bdf8';
      c.fillRect(px - 3, py - 9, 6, 9);
    }
  }

  // Animated sliding doors
  const half = (w - 8) * 0.5;
  const cw = Math.max(0, half * (1 - doorProgress));
  if (cw > 0.5) {
    const lx = x + 4, rx = x + w - 4 - cw, dy = y + 6, dh = h - 10;
    if (brandId === 'sovlift') c.fillStyle = '#4a503d';
    else if (brandId === 'huinyan') c.fillStyle = '#71717a';
    else if (brandId === 'otis') {
      const st = c.createLinearGradient(x, dy, x + w, dy + dh);
      st.addColorStop(0, '#64748b'); st.addColorStop(0.5, '#e2e8f0'); st.addColorStop(1, '#475569');
      c.fillStyle = st;
    } else if (brandId === 'schindler') c.fillStyle = 'rgba(24,24,27,0.68)';
    else c.fillStyle = 'rgba(14,165,233,0.20)';
    c.fillRect(lx, dy, cw, dh); c.fillRect(rx, dy, cw, dh);
    c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1;
    c.strokeRect(lx, dy, cw, dh); c.strokeRect(rx, dy, cw, dh);
  }

  // Glossy diagonal glass glare streaks on modern & panoramic lifts
  if (brandId === 'otis' || brandId === 'schindler' || brandId === 'kone') {
    c.save();
    c.beginPath(); c.roundRect(x + 3, y + 6, w - 6, h - 9, 4); c.clip();
    c.fillStyle = brandId === 'kone' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.13)';
    c.beginPath();
    c.moveTo(x + 6, y + 6); c.lineTo(x + 17, y + 6);
    c.lineTo(x + 2, y + h); c.lineTo(x - 6, y + h);
    c.closePath(); c.fill();

    if (brandId === 'kone') {
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.beginPath();
      c.moveTo(x + 22, y + 6); c.lineTo(x + 27, y + 6);
      c.lineTo(x + 12, y + h); c.lineTo(x + 7, y + h);
      c.closePath(); c.fill();
    }
    c.restore();
  }

  // Frame border
  c.strokeStyle = isSelected ? '#38bdf8' : (brandId === 'kone' ? '#22d3ee' : brandId === 'schindler' ? '#f43f5e' : '#94a3b8');
  c.lineWidth = isSelected ? 2.5 : 1.5;
  c.beginPath(); c.roundRect(x, y, w, h, brandId === 'kone' ? 7 : 4); c.stroke();

  if (brandId === 'kone' && arrivalPulse > 0.05) {
    c.strokeStyle = `rgba(34,211,238,${arrivalPulse})`; c.lineWidth = 3.5;
    c.beginPath(); c.roundRect(x - 2, y - 2, w + 4, h + 4, 9); c.stroke();
  }

  // Скільки місць у кабіні вже зайнято (у магазині місткість не передаємо)
  if (capacity > 0 && !isBroken) {
    const seatW = (w - 12) / capacity;
    c.fillStyle = 'rgba(2, 6, 23, 0.85)';
    c.fillRect(x + 5, y + h - 6, w - 10, 5);
    for (let i = 0; i < capacity; i++) {
      c.fillStyle = i >= load ? '#475569' : load >= capacity ? '#fbbf24' : '#38bdf8';
      c.fillRect(x + 6 + i * seatW + 0.75, y + h - 5, seatW - 1.5, 3);
    }
  }

  // Floor LED Pill with soft glow
  c.fillStyle = '#020617';
  c.beginPath(); c.roundRect(cx - 12, y + 1, 24, 7.5, 2); c.fill();
  c.fillStyle = brandId === 'sovlift' ? '#fbbf24' : (brandId === 'huinyan' || brandId === 'schindler') ? '#fb7185' : '#38bdf8';
  c.font = '800 7.5px "JetBrains Mono", monospace';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(String(floorNum), cx, y + 5);

  // Destination Chips clamped safely inside cab width
  if (passengers.length > 0 && !isBroken && !blackoutPaused) {
    const dests = [...new Set(passengers.map(p => p.toFloor))].sort((a, b) => a - b);
    const maxFit = Math.max(2, Math.min(3, Math.floor((w - 10) / 15.5)));
    const chips = dests.length > maxFit
      ? [...dests.slice(0, maxFit - 1).map(String), `+${dests.length - (maxFit - 1)}`]
      : dests.map(String);

    const chW = 14;
    let sx = cx - (chips.length * (chW + 2) - 2) / 2;
    for (const lbl of chips) {
      c.fillStyle = '#0f172a';
      c.beginPath(); c.roundRect(sx, cy - 6, chW, 13.5, 3.5); c.fill();
      c.strokeStyle = lbl.startsWith('+') ? '#fbbf24' : '#38bdf8'; c.lineWidth = 1.1; c.stroke();
      c.fillStyle = '#f8fafc';
      c.font = '800 8.5px "JetBrains Mono", monospace';
      c.fillText(lbl, sx + chW / 2, cy + 1);
      sx += chW + 2;
    }
  }

  // Blackout Generator Pause Badge
  if (blackoutPaused && !isBroken) {
    c.fillStyle = 'rgba(245, 158, 11, 0.88)';
    c.beginPath(); c.roundRect(x + 4, cy - 9, w - 8, 18, 4); c.fill();
    c.fillStyle = '#0f172a';
    c.font = '800 8px "Unbounded", sans-serif';
    c.fillText('ПАУЗА', cx, cy + 0.5);
  }

  // Broken Wrench Progress Ring
  if (isBroken) {
    const pulse = 0.72 + Math.sin(now * 14) * 0.22;
    c.fillStyle = `rgba(225, 29, 72, ${pulse})`;
    c.beginPath(); c.roundRect(x, y, w, h, 5); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, 12, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#38bdf8';
    c.beginPath(); c.arc(cx, cy, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * brokenProg); c.stroke();
    c.save();
    c.translate(cx - 7.2, cy - 7.2); c.scale(0.6, 0.6);
    c.strokeStyle = '#ffffff'; c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round';
    c.stroke(WRENCH_PATH);
    c.restore();
  }

  c.restore();
}

function drawPassenger(c, x, bottomY, p, floorH, now, isWalking, walkPhase, floorTopY = 0, jumpH = 0, badgeShift = 0) {
  const sc = Math.max(0.66, Math.min(1.04, floorH / 58));
  const ratio = Math.max(0, p.patience / p.maxPatience);
  const mood = ratio > 0.5 ? 'ok' : ratio > 0.25 ? 'warn' : 'angry';

  let bob = 0, leg = 0;
  if (isWalking) {
    bob = Math.abs(Math.sin(walkPhase)) * -2.2 * sc - jumpH;
    leg = Math.sin(walkPhase) * 3.8 * sc;
  } else if (mood === 'angry') {
    bob = Math.abs(Math.sin(now * 16 + p.bobPhase)) * -2.2 * sc;
  } else {
    bob = Math.sin(now * 3.2 + p.bobPhase) * 0.6 * sc;
  }

  c.save();
  c.translate(x, bottomY);

  // Ground contact shadow
  const shScale = Math.max(0.5, 1 - jumpH * 0.05);
  c.fillStyle = 'rgba(0,0,0,0.38)';
  c.beginPath(); c.ellipse(0, -0.5, 6.5 * sc * shScale, 2 * sc * shScale, 0, 0, Math.PI * 2); c.fill();

  c.translate(0, bob);

  // Emotional Aura Bloom behind nervous/angry passengers or VIP golden glow
  if (!isWalking && mood === 'angry') {
    const pulse = 0.35 + (Math.sin(now * 14) + 1) * 0.22;
    drawBloomGlow(c, 0, -16 * sc, 18 * sc, `rgba(244, 63, 94, ${pulse})`);
  } else if (!isWalking && mood === 'warn') {
    drawBloomGlow(c, 0, -16 * sc, 14 * sc, 'rgba(251, 191, 36, 0.24)');
  } else if (p.isVip) {
    drawBloomGlow(c, 0, -16 * sc, 16 * sc, 'rgba(250, 204, 21, 0.45)');
  }

  // Legs
  c.strokeStyle = '#334155'; c.lineWidth = 2.4 * sc; c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-2.3 * sc, -8 * sc); c.lineTo(-2.3 * sc - leg, -1);
  c.moveTo(2.3 * sc, -8 * sc); c.lineTo(2.3 * sc + leg, -1);
  c.stroke();

  // Torso by Archetype
  const a = p.arch;
  if (a === 'courier') {
    c.fillStyle = '#facc15'; c.beginPath(); c.roundRect(-9.5 * sc, -20 * sc, 6.5 * sc, 11 * sc, 2); c.fill();
    c.fillStyle = '#f97316'; c.beginPath(); c.roundRect(-5 * sc, -19 * sc, 10 * sc, 11.5 * sc, 3); c.fill();
  } else if (a === 'manager') {
    c.fillStyle = '#1e3a8a'; c.beginPath(); c.roundRect(-5 * sc, -19 * sc, 10 * sc, 11.5 * sc, 3); c.fill();
    c.fillStyle = '#f43f5e'; c.fillRect(-1 * sc, -18 * sc, 2 * sc, 6 * sc);
    c.fillStyle = '#78350f'; c.fillRect(4.5 * sc, -10 * sc, 5 * sc, 4 * sc);
  } else if (a === 'grandma') {
    c.fillStyle = '#7e22ce'; c.beginPath(); c.roundRect(-5.5 * sc, -18 * sc, 11 * sc, 11 * sc, 4); c.fill();
    c.fillStyle = '#16a34a'; c.fillRect(5 * sc, -10 * sc, 4.5 * sc, 5.5 * sc);
  } else if (a === 'student') {
    c.fillStyle = '#0ea5e9'; c.beginPath(); c.roundRect(-5 * sc, -19 * sc, 10 * sc, 11.5 * sc, 3.5); c.fill();
  } else if (a === 'fashionista') {
    c.fillStyle = '#ec4899';
    c.beginPath(); c.moveTo(-4 * sc, -19 * sc); c.lineTo(4 * sc, -19 * sc); c.lineTo(6 * sc, -7 * sc); c.lineTo(-6 * sc, -7 * sc); c.closePath(); c.fill();
    c.fillStyle = '#fbbf24'; c.fillRect(5 * sc, -11 * sc, 4 * sc, 4 * sc);
  } else if (a === 'builder') {
    c.fillStyle = '#eab308'; c.beginPath(); c.roundRect(-5.5 * sc, -19 * sc, 11 * sc, 11.5 * sc, 2.5); c.fill();
    c.fillStyle = '#f8fafc'; c.fillRect(-5.5 * sc, -13 * sc, 11 * sc, 2 * sc);
  } else {
    c.fillStyle = '#0f172a'; c.beginPath(); c.roundRect(-5.5 * sc, -19 * sc, 11 * sc, 12 * sc, 3); c.fill();
    c.fillStyle = '#fbbf24'; c.fillRect(-1.5 * sc, -18 * sc, 3 * sc, 5 * sc);
  }

  // Head
  const hy = -24 * sc, hr = 4.9 * sc;
  c.fillStyle = mood === 'angry' ? '#fca5a5' : '#fde68a';
  c.beginPath(); c.arc(0, hy, hr, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#0f172a';
  c.fillRect(-2 * sc, hy - 0.8 * sc, 1.2 * sc, 1.2 * sc);
  c.fillRect(0.8 * sc, hy - 0.8 * sc, 1.2 * sc, 1.2 * sc);

  if (a === 'builder') {
    c.fillStyle = '#facc15'; c.beginPath(); c.arc(0, hy - 1 * sc, hr + 1, Math.PI, 0); c.fill();
  } else if (a === 'courier') {
    c.fillStyle = '#ea580c'; c.beginPath(); c.arc(0, hy - 1 * sc, hr + 0.5, Math.PI, 0); c.fill();
  } else if (a === 'student') {
    c.strokeStyle = '#38bdf8'; c.lineWidth = 1.8 * sc;
    c.beginPath(); c.arc(0, hy, hr + 1, Math.PI * 1.1, -Math.PI * 0.1); c.stroke();
  } else if (a === 'vip') {
    c.fillStyle = '#fbbf24';
    c.beginPath(); c.moveTo(-3.5 * sc, hy - hr); c.lineTo(-2 * sc, hy - hr - 3 * sc); c.lineTo(0, hy - hr - 1 * sc); c.lineTo(2 * sc, hy - hr - 3 * sc); c.lineTo(3.5 * sc, hy - hr); c.closePath(); c.fill();
  }

  // Speech-Bubble Target Floor Badge (clamped & staggered on narrow screens)
  if (!isWalking) {
    const minLocalBy = (floorTopY + 10) - (bottomY + bob);
    const by = Math.max(minLocalBy, hy - hr - 10.5 + badgeShift);
    const r = 8.2;
    const ringColor = mood === 'ok' ? '#34d399' : mood === 'warn' ? '#fbbf24' : '#fb7185';
    const bgColor = mood === 'angry' && Math.sin(now * 16) > 0 ? '#e11d48' : '#0f172a';

    c.fillStyle = bgColor;
    c.beginPath(); c.arc(0, by, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = ringColor; c.lineWidth = 2.1;
    c.beginPath(); c.arc(0, by, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio); c.stroke();

    c.fillStyle = '#ffffff';
    c.font = '800 9px "JetBrains Mono", monospace';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(p.toFloor), 0, by + 0.5);

    if (a === 'builder') {
      c.fillStyle = '#facc15';
      c.font = '800 7.5px "JetBrains Mono", monospace';
      c.fillText('2×', 11.5, by + 2);
    } else if (a === 'courier') {
      c.fillStyle = '#fb923c';
      c.font = '800 7.5px "Manrope", sans-serif';
      c.fillText('⚡₴', 12.5, by + 2);
    }
  }

  c.restore();
}

function updateAndRenderFlyingCoins(dt) {
  fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  for (let i = flyingCoins.length - 1; i >= 0; i--) {
    const fc = flyingCoins[i];
    fc.t += dt / fc.dur;
    fc.spin += dt * 16;
    if (fc.t < 0) continue;
    if (fc.t >= 1) {
      flyingCoins.splice(i, 1);
      popCashPill();
      continue;
    }
    const u = 1 - fc.t;
    const x = u * u * fc.sx + 2 * u * fc.t * fc.cx + fc.t * fc.t * fc.ex;
    const y = u * u * fc.sy + 2 * u * fc.t * fc.cy + fc.t * fc.t * fc.ey;
    const rx = Math.max(2, Math.abs(Math.cos(fc.spin)) * 6);

    fxCtx.fillStyle = '#fbbf24';
    fxCtx.beginPath(); fxCtx.ellipse(x, y, rx, 6, 0, 0, Math.PI * 2); fxCtx.fill();
    fxCtx.strokeStyle = '#fef08a'; fxCtx.lineWidth = 1.4; fxCtx.stroke();
  }
}
