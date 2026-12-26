// All paths use a local bounding box. The public anchor is its bottom center.
(() => {
  'use strict';

  const paths = new Map();
  const TAU = 2 * Math.PI;
  const { sin, cos } = Math;

  function shape(c, d, rule = 'nonzero') {
    let path = paths.get(d);
    if (!path) {
      path = new Path2D(d);
      paths.set(d, path);
    }
    c.fill(path, rule);
  }

  function stroke(c, weight, ...points) {
    c.lineWidth = weight;
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.stroke();
  }

  function disc(c, x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }

  function light(c, color, x, y, r, alpha = 1) {
    if (!color) return;
    c.save();
    c.fillStyle = color;
    c.globalAlpha *= alpha;
    disc(c, x, y, r);
    c.globalAlpha *= .18;
    disc(c, x, y, r * 2.4);
    c.restore();
  }

  function stripe(c, color, x, y, w, h) {
    if (!color) return;
    c.save();
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
    c.restore();
  }

  function muzzle(c, flash, x, y, length = 8, angle = 0) {
    if (!flash) return;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(length * (.45 + .55 * flash) / 10, length / 10);
    c.globalAlpha *= flash;
    c.fillStyle = '#ff9943';
    shape(c, 'M-.4 -1L6 -4 4 -1.5 12 .4 4 1 6 3.4 -.4 1Z');
    c.fillStyle = '#fffad9';
    shape(c, 'M-.4 -1L7 0 -.4 1Z');
    c.restore();
  }

  // A planted foot travels backwards under the hip. During swing it clears the
  // ground and the knee bends forwards, preserving both segment lengths.
  function leg(c, hip, height, phase, moving, front) {
    const f = ((phase / TAU) % 1 + 1) % 1;
    const t = Math.max(0, 2 * f - 1);
    const swing = sin(t * Math.PI);
    const ankleX = moving ? (f <= .5 ? 6.5 - 26 * f : -6.5 * cos(Math.PI * t) - 1.7 * swing) : front ? 5.8 : -7.3;
    const ankleY = moving ? 34 - 5 * swing : 34;
    const dx = ankleX - hip;
    const dy = ankleY - height;
    const d = Math.hypot(dx, dy);
    const bend = Math.sqrt(Math.max(0, 7.91 ** 2 - d * d / 4)) / d;
    const kneeX = hip + dx / 2 + dy * bend;
    const kneeY = height + dy / 2 - dx * bend;
    c.save();
    c.translate(hip, height);
    c.rotate(Math.atan2(hip - kneeX, kneeY - height));
    shape(c, 'M-2.1 -1.2L2.1 -.7Q2.7 .6 2.5 2.7L2.9 3 2.8 5 2.3 5.2 2 6.5Q3 8 1.5 9L-1.7 9 -2.1 7.6 -1.6 7.2 -2.4 6.7 -2.1 6 -2.5 4.4 -2.7 2.5Z');
    c.restore();
    c.save();
    c.translate(kneeX, kneeY);
    c.rotate(Math.atan2(kneeX - ankleX, ankleY - kneeY));
    shape(c, 'M-1.6 -1.6Q1.2 -2.1 2.2 -1L2.3 .2 1.7 1.6 1.6 2.1 1.9 2.8 1.4 3.4 1.6 5.3 1.3 5.4 1.5 8.5H-1.4L-1.6 5.5 -2 5.1 -2 4.5 -1.8 4.3 -2.2 3.8 -2.1 2.6 -1.7 1.1 -1.9 .7Z');
    c.restore();
    c.save();
    c.translate(ankleX, ankleY);
    if (moving) c.rotate(swing * (1.13 - 1.6 * t));
    shape(c, 'M-1.6 -.8L1.2 -1.2Q1.7 .1 3 .2Q4.5 .3 4.3 1.65L3.8 1.95H1L.6 1.6H-.2L-.4 2H-1.8Z');
    c.restore();
  }

  const hipX = { rifle: 10, smg: 9, sniper: 10, rocket: 13, medic: 11, heavy: 11 };
  function soldier(c, id, color, time, move, flash, detail) {
    const phase = time * (id === 'smg' ? 11.8 : id === 'heavy' ? 7.7 : 8.9);
    const hipY = move ? 19.4 + .72 * cos(phase * 2) : 19.8 + .2 * sin(3 * time);
    const heavy = id === 'heavy';
    c.translate(hipX[id], 0);
    leg(c, -1, hipY, phase, move, false);
    leg(c, 1, hipY, phase + Math.PI, move, true);
    c.translate(0, hipY - 20);
    if (id === 'smg') c.transform(1, 0, -.19, .97, 3.8, .6);
    else if (move) c.transform(1, 0, -.07, 1, 1.4, 0);
    // Webbing, hip pouches, neck and a peaked steel helmet.
    shape(c, 'M-4 11Q-3 8.4 -1 7.6L.6 7.2 1.4 4 4.9 4 4.4 7.9 6 9.4 6.4 13.7 5.3 15.5 5.5 16.1 4.4 17.4 5 18.3 4.6 20.2 3 20.4 2.3 21.8Q-1 23.3 -4.6 21L-4.3 20.1 -5.7 19.8 -5.3 17.2 -4.2 17.1 -4.4 16.2Z');
    shape(c, 'M-.7 4.6L-.4 3.7Q-.2 -.15 3.9 .2Q6.5 .6 6.8 3.3L7.9 3.9 7.8 4.5 6.3 4.4 6.8 5.6 6.25 5.8 6 6.8 5.6 7.4 3 7 .9 5.5 -.3 5.4Z');
    shape(c, 'M-.4 3L.3 1.2 2 .4 2.5 .9 3.7 1 4 .1 5 .3 5.3 1.4 6 1.5 6.4 1 7.3 1.4 7.3 2.5 6.6 2.7 6.5 3.6Z');
    if (id === 'medic') {
      // Stowed carbine, radio whip and trauma kit.
      stroke(c, .6, -6, 10, -8, 2);
      shape(c, 'M-10 12L-8 8 -3 8 -2 18 -10 18ZM-2 12L5 15 9 10 13 11 11 13 6 19 -2 16Z');
      stroke(c, 1.35, 4, 16, 12, 7);
      shape(c, 'M6 16H14V23H6Z M9.2 17H10.8V18.7H12.5V20.3H10.8V22H9.2V20.3H7.5V18.7H9.2Z', 'evenodd');
      stroke(c, 1.1, 8, 17, 9, 14, 12, 14, 13, 17);
      stripe(c, color, -8.6, 12, 5, 1.6);
      stripe(c, color, -7, 10.4, 1.7, 5);
      stripe(c, color, 1, 2.6, 6, 1.1);
      return;
    }
    if (id === 'sniper') {
      // Hood with a ragged ghillie cape.
      shape(c, 'M-9 22L-8.5 17 -9.1 18.3 -8 14 -10 16 -8.9 12.5 -9.6 13 -8 10.6 -7.4 8.4 -6.8 9 -6.4 7.1 -5.5 8 -4.9 5.8 -4.2 6.6 -3.4 3.7 -2.7 4.4 -1.1 1.7 -.7 2.6 1 1.2 2.5 1 3.4 0 4 1 5 .4 6 1.7 6.4 1.5 8.3 3 7.4 3.2 8.7 4.8 1 6 -3.4 20 -4 19 -4.7 21 -5.7 19 -6.9 22 -6.9 18Z');
    } else if (id === 'smg') {
      // A lightweight plate carrier and extended night optics.
      shape(c, 'M-7 9H-2L-4 17H-7ZM6 2H10V5H6Z');
      stroke(c, .65, -5, 11, -8, 4);
    } else {
      shape(c, 'M-9 13L-8.5 11.8 -9 11.5 -8.5 9 -7 8.3 -7.3 7Q-6.2 6.2 -4 6.8L-3.6 6.4 -2.4 7 -1.3 10 -3 16 -6.2 16.7 -7.1 16.3 -8.6 16.5 -8.9 15.9 -8.5 14.6Z');
      stroke(c, .3, -7, 15, -7.3, 17.2, -5.5, 15.7);
      if (id === 'rifle') stroke(c, .31, -6.6, 8.8, -7.5, 3.4);
    }
    if (heavy) {
      shape(c, 'M-11 6L-5 6 -4 17 -11 17ZM-6 8L-1 6 6 8 7 12 4 20 -5 18ZM-2 6L-1 1 3 0 7 1 8 7 5 7 5 5Z');
      stroke(c, 1.2, 8, 17, 7, 20, 4, 22, 1, 20);
    }
    // A firing pose and a lower, looser carry for running.
    const gunY = id === 'rocket' ? 8 : heavy ? 14 : 10;
    c.save();
    c.translate(-flash * 1.25, gunY);
    if (move && !flash) c.rotate(id === 'rocket' ? -.1 : .11 + .06 * sin(phase));
    c.lineCap = c.lineJoin = 'round';
    stroke(c, 2.2, 4, 11 - gunY, 8.1, 15.3 - gunY, 13, 1);
    stroke(c, 2.7, .5, 10 - gunY, 1.4, 15 - gunY, 7, 2);
    disc(c, 12.5, 1.2, 1.3);
    disc(c, 6.6, 2, 1.4);
    let barrel;
    if (id === 'rifle') {
      shape(c, 'M0 -1H4V-1.3H11V-1H16V1H12Q12.6 3.5 14.2 4.6L12.4 5.3Q10.7 3.9 10.3 1H7L6 4H4L5 1H0Z');
      c.fillRect(14, -.5, 8, .92);
      c.fillRect(20.5, -.8, 1.5, 1.45);
      c.fillRect(16, -1.78, .55, 1.9);
      c.fillRect(7.5, -2.55, 2.5, 1.5);
      stroke(c, .26, 5, 4.9, 9.2, 5.7, 13.4, 3, 15.8, .5);
      barrel = 22;
    } else if (id === 'smg') {
      c.fillRect(1, -.6, 7, 1.4);
      shape(c, 'M6 -1.6H14V-.8H16V.8H13V2H11V6H9V2H5Z');
      barrel = 16;
    } else if (id === 'sniper') {
      shape(c, 'M0 -1.3H12V-.9H16V1H11V4H8V1H6L5 2H0Z');
      c.fillRect(5, -3.6, 6.5, 1.6);
      c.fillRect(7, -2.6, 1.8, 2);
      c.fillRect(11, -4, 1.5, 2.5);
      c.fillRect(15, -.65, 15, 1.2);
      c.fillRect(26, -1.2, 4, 2.3);
      stroke(c, .55, 17, 0, 19.4, 4.8);
      stroke(c, .55, 17, 0, 17.4, 4.2);
      c.fillRect(8.2, -4.1, 1.2, 1);
      c.fillRect(23.6, -.9, .8, 1.8);
      barrel = 30;
    } else if (id === 'rocket') {
      shape(c, 'M-13 -2.6H-12L-8 -1.4H-6V-1.7H-5V-1.4H6V-1.8H11V-1.2H14V-1.5H15V-.9H17L19 -2.15H20L24 -.4V.4L20 2.15H19L17 1H12V1.7H8V5H6V1.7H2V1H-8L-12 2.6H-13Z');
      c.fillRect(10, -3.7, .8, 2);
      c.fillRect(9.1, -4.2, 2.4, 1.15);
      stroke(c, .34, -8, 1, -7, 3.4, -6, 4, -4, 1.1);
      barrel = 24;
    } else {
      shape(c, 'M0 -2H13V-1H21V-2H24V1.8H21V1H14V2H9V5H4V2H0Z');
      stroke(c, 1, 16, 0, 20, 5);
      stroke(c, 1, 4, -2, 5, -4, 9, -4, 10, -2);
      barrel = 24;
    }
    muzzle(c, flash, barrel, 0, heavy ? 11 : 7);
    c.restore();
    stripe(c, color, heavy ? -9 : -7.5, 10, detail ? 2.5 : 4, detail ? .75 : 1.65);
    stripe(c, color, 4.6, 3.8, detail ? 2 : 3, detail ? .7 : 1.1);
  }

  function wheel(c, x, y, r, phase) {
    c.beginPath();
    c.arc(x, y, r * .73, 0, TAU);
    c.lineWidth = .54 * r;
    c.stroke();
    disc(c, x, y, r * .25);
    if (r > 5) {
      for (let i = 0; i < 3; i++) {
        const a = phase + i * TAU / 3;
        stroke(c, .9, x, y, x + r * .54 * cos(a), y + r * .54 * sin(a));
      }
    }
  }

  function tracks(c, x, y, w, count, phase) {
    c.save();
    c.translate(x, y);
    c.lineJoin = 'round';
    stroke(c, 2.2, 5, 0, w - 4, 0, w, 3, w - 6, 11, 6, 11, 0, 3, 5, 0);
    const step = (w - 9) / count;
    for (let i = 0; i < count; i++) {
      wheel(c, 4.5 + step * (i + .5), 5.8, Math.min(5.2, step / 2), phase);
    }
    c.restore();
  }

  function machineGun(c, x, y) {
    c.save();
    c.translate(x, y);
    shape(c, 'M-7 -5H1L3 -4H11V-3H2V-2H0V1H-3V-2H-6L-7 -1Z');
    c.restore();
  }

  function scout(c, color, time, move, flash) {
    const phase = move ? time * 10 : 0;
    wheel(c, 12, 29, 7, phase);
    wheel(c, 45, 29, 7, phase);
    // Open roll cage and windshield.
    shape(c, 'M2 16H19L22 9H34L40 16 53 18 55 22H58V25H53Q45 15 37 25L36 29H21Q16 15 4 25H1Z M21 16H26V11H23ZM28 11V16H37L33 11Z', 'evenodd');
    c.fillRect(1, 13, 4, 10);
    stroke(c, .7, 6, 16, 2, .5);
    stroke(c, 1.8, 14, 17, 14, 5);
    machineGun(c, 16, 6);
    disc(c, 10, 9, 2.3);
    stroke(c, 3.7, 8, 17, 10, 12, 15, 9);
    stripe(c, color, 22, 20, 8, 2.2);
    light(c, color, 52, 20, 1.3);
    muzzle(c, flash, 27, 2, 9);
  }

  function apc(c, color, time, move, flash) {
    const phase = move ? time * 10 : 0;
    for (const x of [10, 24, 41, 55]) wheel(c, x, 30.5, 6.5, phase);
    stroke(c, .8, 5, 12, 3, 0);
    shape(c, 'M0 13H5L7 10H39L43 12H50L56 17 68 21 65 26H61L58 23H7L4 27H2Z M45 13H49L53 17H45Z', 'evenodd');
    c.fillRect(9, 8, 9, 4);
    shape(c, 'M23 11V6L27 4H38L42 8V12Z');
    c.fillRect(39, 6, 16, 1.6);
    c.fillRect(28, 2, 6, 2.5);
    stripe(c, color, 7, 15, 10, 2.4);
    for (let x = 22; x < 39; x += 6) stripe(c, color, x, 15, 3.4, 1.4);
    muzzle(c, flash, 55, 6.5, 10);
  }

  function roadWheels(c, phase, detail) {
    c.lineJoin = 'round';
    stroke(c, 1.8, 4, 28, 57, 28, 59, 30, 58, 32.5, 52, 38.8, 9, 38.8, 2.2, 32, 2.2, 30, 4, 28);
    disc(c, 5.4, 30.1, 2.9);
    disc(c, 55.8, 30.1, 2.9);
    for (let i = 0; i < 7; i++) {
      const x = 9.5 + i * 7;
      c.save();
      c.translate(x, 34.25);
      c.rotate(phase + i);
      c.beginPath();
      c.arc(0, 0, 2.74, 0, TAU);
      c.lineWidth = 1.64;
      c.stroke();
      disc(c, 0, 0, 1.28);
      if (detail) {
        for (let k = 0; k < 6; k++) {
          c.rotate(TAU / 6);
          c.fillRect(-.25, .9, .5, 1.3);
        }
      }
      c.restore();
    }
    if (detail) {
      for (let i = 0; i < 22; i++) c.fillRect(8.5 + i * 2, 39.4, 1.4, .6);
      for (let i = 0; i < 5; i++) {
        c.fillRect(1.8 + 1.45 * i, 32.1 + i * 1.43, 1.15, 1.2);
        c.fillRect(58.2 - 1.45 * i, 32.1 + i * 1.43, 1.15, 1.2);
      }
    }
  }

  function tank(c, color, time, move, flash, detail) {
    roadWheels(c, move ? time * 11 : 0, detail);
    // Angled glacis, armoured side skirts, mud flaps and exhaust box.
    shape(c, 'M.8 22H6V21H11L13 19.6H42L45 20.7 52 21 59 24.4 62 24.8 62 26 59.6 27.1 57 29.5H4L2.4 28H1.1Z');
    shape(c, 'M0 23H2L3.6 29 1.2 32H.6L1 28ZM2 18.7Q1.3 18.7 1 19.4V21H6V18.7ZM6.7 17.8H9V21.3H6.7Z');
    c.fillRect(2, 20.8, 2.9, 1.5);
    c.fillRect(6, 21, 4.5, 1.6);
    c.fillRect(53.4, 22.1, 1.7, 1.4);
    shape(c, 'M47 21.8V20.5H51L51.6 21.3H54V22.6H47ZM55 23L56 21.4H57L58.5 24.4Z');
    for (let i = 0; i < 7; i++) c.fillRect(5 + i * 7.3, 29, 6.9, 1.7 + .6 * (i === 6));
    c.save();
    c.translate(-flash * 3, 0);
    // Turret bustle with a luggage rack and whip antennas.
    stroke(c, .42, 12.5, 14, 10.8, .4);
    stroke(c, .36, 16, 13, 15, 4.1);
    shape(c, 'M6.4 12.7H10L12 11.8H16L21 9.9H36L41 11.5 47 14V16.8L42 19.4H37V20.3H18L15 18.1H8.6L6.4 16Z');
    shape(c, 'M8 11H11V13H8ZM11.8 9.5H13V12H11.8ZM17 10H19V12H17ZM21 10V8.9H24V8.1H27V10ZM35 10V8H37.3V10.4Z');
    stroke(c, .65, 6.4, 15.4, 4.2, 14.7, 4.2, 11.6, 8.6, 11.6);
    stroke(c, .55, 5.5, 11.6, 5.5, 15.1);
    // Roof weapon, pintle and sights.
    shape(c, 'M26 10L27 8H29V7H30.5V9H33V10ZM24 4.3H26V4H32L32.8 4.5H36V5.7H30L29.5 6.7H27V5.9L24 6.2Z');
    c.fillRect(33, 4.8, 9.2, .62);
    c.fillRect(41, 4.55, 1.8, 1.05);
    c.fillRect(26, 3.3, .6, 1);
    c.fillRect(34.5, 3.6, .6, 1);
    c.fillRect(29.4, 5.5, .86, 2);
    stroke(c, .36, 27, 6.4, 27.1, 7.7, 28.3, 7.7, 28.7, 6.2);
    stroke(c, .6, 41.3, 12.7, 42.8, 10.2);
    stroke(c, .68, 42.4, 13.2, 44.1, 10.8);
    stroke(c, .68, 43.4, 13.8, 45.1, 11.7);
    if (detail) {
      stripe(c, color, 18.5, 13.8, 5.3, 1.1);
      stripe(c, color, 24.4, 13.8, 1.1, 1.1);
    } else stripe(c, color, 19, 13, 9, 2.5);
    c.translate(44, 16);
    shape(c, 'M0 -2.3H4V-1.6H9V-1.25H14V-1.6H19L20 -1H33V-1.55H36V1.55H33V1H20L19 1.6H14V1.25H9V1.6H4V2.3H0Z');
    muzzle(c, flash, 36, 0, 18);
    c.restore();
    light(c, color, 55, 25, detail ? .67 : 1.2);
  }

  // Orient the entire cradle, including barrel spacing and recoil, so a
  // passing aircraft can be tracked continuously over the zenith.
  function autocannons(c, count, length, time, flash) {
    const cycle = time * (count === 4 ? 17 : 12);
    const active = Math.floor(cycle) % count;
    for (let i = 0; i < count; i++) {
      const kick = active === i ? flash : 0;
      const y = (i - (count - 1) / 2) * 6;
      const tip = length + (i % 2 ? 1 : -1) - kick * 3.2;
      c.fillRect(-4, y - 2.1, 17 - kick * 2, 4.2);
      c.fillRect(11, y - 1, tip - 11, 2);
      c.fillRect(tip - 4.5, y - 1.7, 4.5, 3.4);
      c.fillRect(15 - kick * 2, y - 1.6, 2.4, 3.2);
      muzzle(c, kick, tip, y, 13 + 3 * sin(time * 41));
    }
  }

  function flak(c, color, time, move, flash, detail, aim = -.4) {
    tracks(c, 2, 32, 52, 5, move ? time * 10 : 0);
    shape(c, 'M0 27L5 23H46L56 30V33H0ZM10 24L12 14H29L38 19 40 24Z');
    // Open tracking dish facing to the rear.
    stroke(c, 1.6, 16, 15, 13, 8);
    shape(c, 'M5 12Q17 14 15 1Z');
    stroke(c, .8, 6, 12, 5, 2, 15, 1);
    disc(c, 5, 2, 1.5);
    c.save();
    c.translate(32, 20);
    c.rotate(aim);
    autocannons(c, 2, 34, time, flash);
    c.restore();
    disc(c, 32, 20, 6.3);
    stripe(c, color, 14, 18, 8, 2.2);
    light(c, color, 50, 29, 1.3);
  }

  function howitzer(c, color, time, move, flash) {
    tracks(c, 4, 37, 58, 6, move ? time * 10 : 0);
    shape(c, 'M3 32H48L57 31 65 36V39H2ZM0 15L6 14H32L41 22V32H4L3 26H0ZM8 12H27V15H8Z');
    stroke(c, .75, 5, 17, 2, 2);
    machineGun(c, 17, 13);
    c.save();
    c.translate(32, 24);
    c.rotate(-.389);
    c.translate(-6 * flash, 0);
    shape(c, 'M0 -5H18V-3H24V-1.65H48V-3.1H55V3.1H48V1.65H24V3H16V5H0Z');
    muzzle(c, flash, 55, 0, 22);
    c.restore();
    stripe(c, color, 9, 21, 11, 2.5);
    light(c, color, 58, 35, 1.2);
  }

  function maus(c,color,time,move,flash){
    tracks(c,2,41,88,8,move?time*8:0);
    shape(c,'M0 28L10 21H72L92 30V42H4L0 37Z M7 10L14 3H45L56 10V24H7Z M19 3V0H33V4Z');
    shape(c,'M48 11H69V13H105V18H68V20H48Z');
    stroke(c,1,10,10,7,0);
    c.fillRect(60,17,12,6);
    for(let i=0;i<6;i++)light(c,color,10+i*12,34,1);
    light(c,color,43,8,2);
    muzzle(c,flash,105,15,18);
  }
  function behemoth(c, color, time, move, flash) {
    const phase = move ? time * 10 : 0;
    tracks(c, 2, 36, 32, 3, phase);
    tracks(c, 38, 36, 32, 3, phase);
    shape(c, 'M0 24H17V21H55V24H61L74 30 71 37H4L0 34ZM2 16H10V23H2Z');
    stroke(c, .8, 14, 16, 11, 0);
    stroke(c, .7, 17, 16, 16, 6);
    shape(c, 'M10 11H22L27 7H45L56 14 53 24H13L10 20ZM29 5H41V8H29Z');
    machineGun(c, 36, 5);
    for (let i = 0; i < 2; i++) {
      c.save();
      c.translate(49 - flash * 3 - i * 3, 13 + i * 6);
      shape(c, 'M0 -2.6H14V-1.5H33V-2.3H41V2.3H33V1.5H14V2.6H0Z');
      muzzle(c, flash, 41, 0, 17);
      c.restore();
    }
    stripe(c, color, 19, 15, 12, 3);
    for (let x = 7; x <= 23; x += 7) stripe(c, color, x, 28, 4, 2);
    light(c, color, 66, 31, 1.5);
  }

  function rotor(c, x, y, radius, time) {
    c.save();
    c.translate(x, y);
    c.fillRect(-1, -.8, 2, 5.2);
    const sweep = time * 26;
    // Two orthogonal pairs of blades in perspective.
    for (let i = 0; i < 2; i++) {
      const a = sweep + i * Math.PI / 2;
      const dx = radius * cos(a);
      const dy = 1.35 * sin(a);
      stroke(c, 1.4, -dx, -dy, dx, dy);
    }
    c.restore();
  }

  function drone(c, color, time, move, flash) {
    rotor(c, 9, 2, 9, time);
    rotor(c, 37, 2, 9, -time);
    shape(c, 'M6 5H12L13 7 17 9 20 7H27L30 9 34 7V5H40V9L31 12 28 15H18L15 12 6 9Z');
    stroke(c, 1.4, 10, 19, 13, 19, 17, 13);
    stroke(c, 1.4, 36, 19, 33, 19, 29, 13);
    disc(c, 24, 15, 3.8);
    c.fillRect(25, 15, 6, 1.25);
    light(c, color, 26, 16, 1.45);
    stripe(c, color, 20, 9.5, 6, 1.5);
    muzzle(c, flash, 31, 16, 6, .35);
  }

  function heli(c, color, time, move, flash, detail) {
    // Scissored main blades and pitch links above the gear housing.
    const sweep = 31 * (1 - .12 * sin(time * 31) ** 2);
    const skew = .81 * cos(time * 29);
    stroke(c, .94, 46 - sweep, 2 + skew, 46, 2, 46 + sweep, 2 - skew);
    stroke(c, .53, 47 - sweep, 2 - skew, 46, 2, 45 + sweep, 2 + skew);
    c.fillRect(43.6, 1.2, 4.8, 1.3);
    c.fillRect(45.2, 1, 1.7, 5.6);
    stroke(c, .5, 43.8, 2.2, 44.7, 6);
    stroke(c, .5, 48.5, 2.2, 47.2, 6);
    c.save();
    c.translate(6, 9);
    c.rotate(time * 24 + .4);
    stroke(c, 1.05, -6.25, 0, 6.25, 0);
    stroke(c, 1.05, 0, -6.25, 0, 6.25);
    c.restore();
    // Tapered tail boom, stabilizers and a stepped tandem canopy.
    shape(c, 'M1 5.1H5L13 12.7 31 13.6 35.8 11.7 37 8.6 41.8 6.8 42.4 5.2H49L52.6 8.6H56Q58 8.6 59.3 9.9L62.3 12.5H64.7L69.2 16.9 72 17.5Q74.1 18.6 73.2 21L72.1 22.3 65 22.1 60 24H44L34 20 31 18 12.5 15.1 10 20.1H7.8L8.3 14.7 5.8 12.1Z M54 9.9H57L61 13.6 54 13.3Z M62.5 13.7H64L67.7 17 62.5 16.5Z', 'evenodd');
    shape(c, 'M2.1 11.7H9V13H2.1ZM27.2 9H33L35 8.3H42V12H34L32 11.2H27.2ZM34 15.5H50V18H31Z');
    // Tail skid, wire cutters and underslung pods.
    stroke(c, .55, 9, 18, 6.6, 21, 5.6, 21);
    stroke(c, .52, 56, 9.6, 55, 6);
    stroke(c, .58, 59, 23, 61, 25.4);
    stroke(c, .5, 21, 13.5, 20, 11);
    disc(c, 55, 12.6, .78);
    disc(c, 63.5, 16, .68);
    disc(c, 72.6, 21.1, 1.58);
    disc(c, 53.4, 24.9, 1.72);
    shape(c, 'M36 19H46L48 20V22.2H36ZM62 21H67V23H65.3V24.8H62.1Z');
    c.fillRect(62.1, 24, 6, 1.8);
    stroke(c, .9, 67, 25, 76.6, 26);
    c.fillRect(75.6, 25, 1.4, 1.9);
    stroke(c, 1.1, 36.4, 20, 32, 28.5);
    stroke(c, .62, 39.6, 22, 32, 28.5);
    stroke(c, 1.2, 54, 23, 58.8, 28.5);
    stroke(c, .68, 57, 23, 58.8, 28.5);
    wheel(c, 32, 28.8, 1.95, 0);
    wheel(c, 58.8, 28.7, 2.2, 0);
    stripe(c, color, 39, 16.5, detail ? 5.4 : 8, detail ? 1.15 : 2);
    light(c, color, 6, 9, detail ? .76 : 1.15);
    muzzle(c, flash, 77, 26, 10, .1);
  }

  function beacon(c, color, x, y, time, radius) {
    const t = time % 1.46;
    light(c, color, x, y, radius, t < .09 || (t > .19 && t < .28) ? 1 : .45);
  }

  function fighter(c, color, time, move, flash) {
    // Offset vertical fins, a bubble canopy and a low swept wing.
    shape(c, 'M2 1H8L21 12 24 12 17 5 21 5 32 12 38 12Q44 12 46 10Q51 8 56 12L62 14 74 17 60 19 51 19 46 22 32 22 15 21 9 19 5 19V15L0 14V13L9 13Z M47 11Q50 9.5 54 12L48 12Z', 'evenodd');
    shape(c, 'M21 20L10 25H19L40 20ZM3 15H9V20H3ZM39 21L44 23H50L52 20Z');
    shape(c, 'M12 24L15 26H27L30 27 27 28H12Z M33 21H35V24H42L44 25H30V24H33Z');
    c.fillRect(2, 16, 3, 3.5);
    if (move && color) {
      const t = sin(time * 59) * 2;
      c.save();
      c.fillStyle = '#ff9d58';
      c.beginPath();
      c.moveTo(2, 16);
      c.lineTo(t - 11, 18);
      c.lineTo(2, 20);
      c.fill();
      c.fillStyle = '#ffeab1';
      shape(c, 'M2 16.4L-5 18 2 19.3Z');
      c.restore();
    }
    beacon(c, color, 6, 4.5, time, 1.25);
    stripe(c, color, 34, 16, 8, 1.9);
    c.fillRect(48, 18.5, 16, 1.55);
    muzzle(c, flash, 64, 20, 12);
  }

  function kamikaze(c, color, time, move, flash) {
    // Single radial engine, framed canopy and tapered low wings. Keep the
    // propeller legible in a still silhouette as well as during the dive.
    shape(c, 'M5 12L2 4Q2 1 6 1Q10 1 15 11L24 11L17 3Q16 1 20 1L23 2L31 11Z');
    shape(c, 'M1 13Q2 11 10 11L23 10L29 6Q32 4 39 5L43 9H51Q55 10 54 16Q54 19 48 19L34 20L9 15Z M30 10L32 7H35V10Z M36 7H38L41 10H36Z','evenodd');
    shape(c, 'M0 17L6 13H15L7 18H1Z M27 17L20 24Q19 26 26 25L43 17Z M34 19L36 22H44L48 20L41 18Z M54 12Q64 14 54 16Z');
    c.save();
    c.translate(56,14);
    if(move){
      c.save();
      c.globalAlpha*=.24;
      shape(c,'M0 -12C5 -12 5 12 0 12C-5 12 -5 -12 0 -12Z');
      c.restore();
      c.scale(1,sin(time*48));
    }
    shape(c,'M0 0Q-3 -5 -1 -12Q2 -13 1 -5L0 0Q3 5 1 12Q-2 13 -1 5Z');
    c.restore();
    stripe(c,color,48,10,1.7,8);
    stripe(c,color,14,12,5,1.5);
    light(c,color,6,4,1,.75+.25*sin(time*12));
    muzzle(c,flash,53,17,12);
  }

  function veil(c,color,time,move,flash){
    bomber(c,color,time,move,flash);
    shape(c,'M8 10L1 1H5L17 12Z M20 20H39L43 26H22Z M46 23H65L61 27H48Z');
    for(let i=0;i<3;i++)light(c,color,24+i*6,23,1.4);
  }
  function bomber(c, color, time, move, flash) {
    // Heavy high-wing bomber with a glazed nose, paired engine pods and
    // a bomb bay whose doors open around the release point at (52,23).
    shape(c, 'M0 12H7L3 0H10L24 11 38 12 23 4H32L55 10 66 9Q72 7 78 11L81 14Q88 15 88 18Q87 22 78 22L66 23H40L20 20 7 16 1 15Z M69 11H73V13H69Z M74.5 11H76.5L79 13H74.5Z', 'evenodd');
    shape(c, 'M36 16L13 25 27 25 57 17ZM14 15L3 19 9 20 25 16Z M67 20V24H73V20Z');
    c.fillRect(8, 10, 3, 4);
    stroke(c, .8, 62, 11, 63, 7);
    for (const x of [17, 34]) {
      c.fillRect(x + 3, 22, 2.4, 5);
      c.fillRect(x + 8, 22, 2.4, 5);
      c.fillRect(x - 2, 27, 4, 3);
      c.fillRect(x, 26, 12, 5);
      c.fillRect(x + 10, 25, 3, 6);
      if (move) light(c, color && '#ffb561', x - 2, 28.5, .9, .8 + .2 * sin(time * 35));
    }
    beacon(c, color, 8, 3, time, 1.3);
    stripe(c, color, 50, 14.5, 11, 2.2);
    for (const dir of [-1, 1]) {
      c.save();
      c.translate(52 + dir * 5.5, 22.4);
      c.scale(-dir, 1);
      c.rotate(1.17 * flash);
      c.fillRect(0, -.7, 5.5, 2.4);
      c.restore();
    }
    if (flash) {
      light(c, '#ff9c4e', 52, 23.5, 4 * flash, .7);
      light(c, '#ffebaa', 52, 23.5, 2 * flash);
    }
  }

  function gunship(c, color, time, move, flash) {
    // Tandem rotors over a high rear pylon and a heavy, glazed forward cabin.
    rotor(c, 23, 2, 23, time);
    rotor(c, 66, 7, 24, -time);
    shape(c, 'M12 7H20V5H27V7H30L34 15H55L59 11H62V10H70V13L74 14 82 22Q85 29 77 30H30L21 25 17 12H12Z M70 16H73L77 20H70Z M63 16H68V20H63Z M39 19H42V22H39Z M44 19H47V22H44Z M49 19H52V22H49Z', 'evenodd');
    c.fillRect(19, 24, 24, 3);
    c.fillRect(37, 25, 13, 4);
    stroke(c, 1.8, 29, 28, 29, 33);
    stroke(c, 1.8, 70, 28, 73, 33);
    disc(c, 29, 33, 2.4);
    disc(c, 73, 33, 2.4);
    c.fillRect(51, 28, 10, 4);
    stroke(c, 1.8, 60, 31, 68, 34);
    light(c, color, 19.5, 9, 1.25);
    stripe(c, color, 26, 18, 8, 2.1);
    muzzle(c, flash, 68, 34, 10, .36);
  }

  function airship(c, color, time, move, flash) {
    shape(c, 'M30 9L13 1H6L9 13 0 16 9 20 6 32H13L31 25Z');
    shape(c, 'M7 16Q34 -.5 72 2Q95 3 100 16Q96 29 72 30Q33 32 7 16Z');
    shape(c, 'M34 31L40 30 42 27H74L76 32 72 36H40Z');
    for (const x of [22, 52]) {
      c.fillRect(x + 2, 26, 2, 6);
      c.fillRect(x - 2, 29, 10, 4);
      const sweep = 5.3 * cos(time * 26);
      stroke(c, 1.2, x - 2, 31 - sweep, x - 2, 31 + sweep);
    }
    for (let i = 0; i < 5; i++) stripe(c, color, 55 + i * 4, 31, 2, 1.5);
    stripe(c, color, 24, 15, 13, 2.5);
    light(c, color, 96, 16, 1.5);
    muzzle(c, flash, 68, 36, 12, 1.2);
  }

  function rail(c, x, y, span, height = 6) {
    const sections = Math.ceil(span / 6);
    c.fillRect(x, y - height, span, .85);
    for (let i = 0; i <= sections; i++) c.fillRect(x + span * i / sections, y - height, .9, height);
  }

  function lattice(c, x, top, bottom, w1, w2, stages) {
    const row = (bottom - top) / stages;
    const taper = (w2 - w1) / stages;
    stroke(c, 1.85, x - w1, top, x - w2, bottom);
    stroke(c, 1.85, x + w1, top, x + w2, bottom);
    for (let i = 0; i < stages; i++) {
      const y = top + row * i;
      const w = w1 + i * taper;
      stroke(c, 1.1, x - w, y, x + w, y, x - w - taper, y + row);
      stroke(c, 1.1, x - w, y, x + w + taper, y + row);
    }
  }

  function mine(c, color, time) {
    // A walking beam with a linked pitman, eccentric and polished rod.
    shape(c, 'M0 50H3V45L7 38H16L20 46H43V39H56V50H60V56H0Z');
    lattice(c, 28, 13, 48, 1.8, 10.5, 3);
    const a = time * 2.35;
    const tilt = -.15 + .235 * sin(a);
    disc(c, 11, 38, 6.5);
    stroke(c, 2.5, 11 + 5 * cos(a), 38 - 5 * sin(a), 28 - 21 * cos(tilt), 13 - 21 * sin(tilt));
    stroke(c, 1.35, 28 + 25 * cos(tilt), 13 + 25 * sin(tilt), 53, 42);
    c.save();
    c.translate(28, 13);
    c.rotate(tilt);
    shape(c, 'M-24 -3H17L20 -7H24Q31 1 24 11L20 11 17 2H-24Z');
    c.restore();
    c.fillRect(47, 36, 9, 4);
    c.fillRect(43, 32, 2, 9);
    light(c, color, 28, 13, 1.45);
    stripe(c, color, 6, 47, 10, 2);
  }

  function factory(c, color, time) {
    shape(c, 'M0 33L6 31 8 1H15L17 30 20 28 21 11H29L30 33 40 25V33L55 25V31H60V43H64V56H0Z');
    c.fillRect(6.5, 0, 10, 3);
    c.fillRect(20, 10, 10, 3);
    rail(c, 5, 21, 13, 4);
    c.fillRect(4, 21, 15, 2);
    stroke(c, 2, 30, 39, 30, 20, 44, 20, 44, 32);
    stroke(c, 1.3, 37, 36, 37, 17, 49, 17, 49, 31);
    shape(c, 'M54 25V19Q58 13 62 19V35H54Z');
    for (let i = 0; i < 5; i++) stripe(c, color, 7 + i * 7, 38, 4.5, 2.5);
    light(c, color, 11.5, 1.5, 1.5, .65 + .35 * sin(time * 3));
  }

  function bunker(c, color, time, move, flash) {
    // Recessed embrasure, stepped revetment and a low casemate.
    shape(c, 'M0 25H3L8 13H12V8H8L14 2H40L47 8H44V15H48L54 25H58V30H0Z M17 9H39V13H17Z', 'evenodd');
    c.fillRect(37, 10, 16, 3.5);
    c.fillRect(50, 10.5, 10, 1.7);
    stripe(c, color, 18, 18, 8, 2.1);
    muzzle(c, flash, 60, 11, 10);
  }

  function tower(c, color, time, move, flash, detail, aim = 0) {
    lattice(c, 22, 37, 71, 8, 14, 3);
    // Maintenance ladder, cabin and elevated gun platform.
    c.fillRect(1, 70, 42, 6);
    c.fillRect(9, 67, 26, 4.5);
    c.fillRect(6, 34, 34, 4);
    c.fillRect(17, 37, 1.1, 31);
    c.fillRect(23, 37, 1.1, 31);
    for (let y = 40; y < 68; y += 4.5) c.fillRect(17, y, 6, 1);
    rail(c, 6, 34, 32);
    shape(c, 'M11 34V19H7L13 13H29L36 19H33V34Z M15 20H22V25H15ZM24 20H30V25H24Z', 'evenodd');
    stroke(c, 1.1, 12, 16, 12, 0);
    c.fillRect(9, 6, 6, 1);
    c.fillRect(25, 11, 9, 5);
    c.save();
    c.translate(31, 10);
    c.rotate(aim);
    c.translate(-flash * 1.7, 0);
    shape(c, 'M-7 -3H8L11 -1V2H4V4H-5Z M-1 -5H3V-2H-1Z');
    c.fillRect(10, -.95, 12, 1.9);
    c.fillRect(19, -1.5, 3, 3);
    muzzle(c, flash, 22, 0, 12 + 3 * sin(time * 46));
    c.restore();
    disc(c, 31, 10, 4.4);
    stripe(c, color, 15, 28, 9, 2.1);
    light(c, color, 12, 1.4, 1.4, .7 + .3 * sin(4 * time));
  }

  function sam(c, color, time, move, flash) {
    shape(c, 'M0 46H4V39H14V36H22L26 27 36 29 40 39H51L59 46V50H0Z');
    disc(c, 30, 30, 6);
    c.save();
    c.translate(29, 25.5);
    c.rotate(-.81);
    for (let i = -1; i <= 1; i++) {
      c.save();
      c.translate(0, 9 * i);
      shape(c, 'M-18 -3H16V-2H21L27 0 21 2H16V3H-18Z');
      muzzle(c, i === 0 ? flash : 0, 27, 0, 14);
      c.restore();
    }
    c.fillRect(-14, -11, 4, 22);
    c.fillRect(8, -11, 4, 22);
    c.restore();
    stripe(c, color, 11, 42, 10, 2.5);
    light(c, color, 44, 42, 1.25);
  }

  function cannon(c, color, time, move, flash) {
    shape(c, 'M0 35L8 26H15V23H38V26H46L52 35H57V40H0Z');
    c.save();
    c.translate(-3 * flash, 0);
    shape(c, 'M5 12L16 8H31L42 15 38 23H10Z M12 7H23V10H12Z');
    c.translate(34, 15);
    shape(c, 'M0 -4H12V-2H26V-3H32V3H26V2H12V4H0Z');
    muzzle(c, flash, 32, 0, 20);
    c.restore();
    stripe(c, color, 13, 15, 10, 2.4);
    c.fillRect(17, 3, 3, 7);
    c.fillRect(12, 1, 10, 3);
  }

  function wall(c, color, time) {
    // Dragon's teeth, braced Czech hedgehogs and coils of barbed wire.
    shape(c, 'M1 25H4L7 14H15L18 23H23L26 11H35L42 30H47L50 22H55L59 36V39H0V35H34V25Z');
    for (const x of [4, 24, 42]) {
      stroke(c, 3, x + 2.5, 26, x + 15, 8);
      stroke(c, 3, x + 9, 26, x, 10);
      stroke(c, 1.5, x - 1.8, 11.2, x + 2, 8.8);
      stroke(c, 1.5, x + 13, 6.8, x + 17, 9.2);
    }
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      c.ellipse(8 + i * 6.8, 8, 4.5, 7, .65, 0, TAU);
      c.lineWidth = 1;
      c.stroke();
    }
    shape(c, 'M1 31L5 25H35L38 29V38H1Z M7 28L11 28 8 34H4Z M15 28H19L16 34H12Z M23 28H27L24 34H20Z', 'evenodd');
    if (color) {
      c.save();
      c.strokeStyle = color;
      for (let x = 6; x < 30; x += 8) stroke(c, 3.1, x, 34, x + 3.2, 28);
      c.restore();
    }
    light(c, color, 46, 16, 1.6, .65 + .35 * sin(time * 4));
  }

  function landmine(c, color, time) {
    c.save();
    c.translate(6,0);
    shape(c, 'M1 16L4 9L12 7L15 3H27L30 7L38 9L41 16Z');
    c.fillRect(6,16,30,2);
    for(const x of [8,21,34]) c.fillRect(x-1,1,2,8);
    light(c,color,21,10,2,.65+.35*sin(time*6));
    c.restore();
  }

  function scrambler(c, color, time) {
    lattice(c,30,17,52,5,13,2);
    shape(c,'M1 60L6 43H17L19 49H42L45 43H54L59 60Z');
    for(const x of [9,30,51]){
      const top=x===30?2:13;
      stroke(c,2,x,top,x,31,30,36);
      for(let i=0;i<3;i++) c.fillRect(x-5,top+5+i*5,10,2);
      light(c,color,x,top,2,.6+.4*sin(time*4-x));
    }
    c.fillRect(26,20,8,12);
  }

  function radar(c, color, time) {
    // A cardinal sweep on a tapered open-frame pedestal.
    lattice(c, 31, 39, 65, 6, 16, 2);
    c.fillRect(4, 64, 55, 6);
    c.fillRect(16, 38, 31, 4);
    rail(c, 16, 38, 30, 4);
    disc(c, 31, 35, 6);
    c.save();
    c.translate(31, 29);
    c.rotate(.42 + .25 * sin(time * 1.45));
    shape(c, 'M-27 -7Q0 23 27 -7Q0 -.1 -27 -7Z');
    stroke(c, 1.6, -25, -6, 0, -20, 25, -6);
    stroke(c, 1.4, -10, 0, 0, -20, 9, 0);
    c.fillRect(-3, -23, 6, 7);
    light(c, color, 0, -22, 2, .55 + .45 * sin(time * 5));
    c.restore();
    stripe(c, color, 23, 38.8, 15, 1.7);
    if (color) {
      c.save();
      c.translate(31, 35);
      c.strokeStyle = color;
      c.lineWidth = 1.45;
      const opacity = c.globalAlpha;
      for (let i = 0; i < 2; i++) {
        const t = (time * 1.4 + i * .5) % 1;
        c.globalAlpha = opacity * .85 * (1 - t);
        c.beginPath();
        c.arc(0, 0, 32 + 9 * t, -.96, -.32);
        c.stroke();
      }
      c.restore();
    }
  }

  function flame(c, color, time, move, flash) {
    // Vertical pressure vessels feed the burner through a flexible hose.
    shape(c, 'M1 51H6V45H28L35 49H48L55 56H61V61H1ZM4 44V17Q4 11 10 11Q16 11 16 17V44Z M18 45V11Q18 5 24 5Q30 5 30 11V45Z');
    c.fillRect(3, 40, 29, 5.6);
    c.fillRect(2, 24, 29, 3);
    c.fillRect(8.8, 6, 2.5, 8);
    c.fillRect(7, 6, 6, 1.8);
    c.fillRect(22.7, 1, 2.5, 8);
    c.fillRect(20, 0, 8, 2);
    c.beginPath();
    c.moveTo(26, 7);
    c.bezierCurveTo(33, 1, 41, 2, 39, 20);
    c.moveTo(27, 33);
    c.bezierCurveTo(35, 42, 49, 37, 48, 24);
    c.lineWidth = 2.5;
    c.stroke();
    shape(c, 'M30 48L35 29 34 16H45L48 19H54V17H58V27H54V25H45L41 29 43 47Z');
    stripe(c, color, 8.5, 29, 3, 8.5);
    stripe(c, color, 22.5, 29, 3, 8.5);
    c.save();
    c.translate(58, 22);
    c.scale(1 + .14 * sin(time * 18) + flash * .85, 1 + .14 * sin(time * 13));
    if (color) c.fillStyle = '#ff934e';
    shape(c, 'M0 2Q1 -1 3 -6Q6 -3 4 0L6 -1Q5 3 0 2Z');
    if (color) {
      c.fillStyle = '#ffe8ac';
      shape(c, 'M0 2Q0 0 3 -1Q3 2 0 2Z');
    }
    c.restore();
  }

  function mortar(c, color, time, move, flash) {
    // A heavy tube seated between an adjustable bipod and a ground plate.
    shape(c, 'M0 33H7V30H18L21 27H32L36 32H53L56 35H64V40H0Z M3 30V22L6 18 9 22V30Z M11 30V22L14 18 17 22V30Z');
    stroke(c, 3.3, 39, 17, 54, 33);
    stroke(c, 2.7, 40, 17, 39, 33);
    stroke(c, 1.8, 40, 25, 47, 25);
    stroke(c, 1.8, 18, 12, 22, 9, 31, 18);
    c.save();
    c.translate(23, 33);
    c.rotate(-.81);
    c.translate(-flash * 3.5, 0);
    shape(c, 'M-2 -7H8V-5H15V-6H20V-4H28V-5.4H32V5.4H28V4H20V6H15V5H8V7H-2Z');
    c.restore();
    disc(c, 37, 19, 5);
    stripe(c, color, 14, 34, 12, 2.6);
    light(c, color, 37, 19, 1.55);
  }

  function missile(c, color, time, move, flash) {
    // A single large guided interceptor, raised on a hydraulic cradle.
    shape(c, 'M0 47H7L11 40H19L24 31H39L44 41H51L58 46H64V52H0Z');
    stroke(c, 2.6, 40, 41, 46, 23);
    stroke(c, 1.8, 34, 35, 48, 24);
    c.save();
    c.translate(29, 24);
    c.rotate(-.67 + .025 * sin(time * 1.7));
    c.translate(-flash * 2, 0);
    shape(c, 'M-23 -4H-19L-21 -13H-17L-7 -5H8L5 -10H8L17 -5H21Q28 -4 32 0Q28 4 21 5H16L8 10H5L8 5H-7L-17 12H-21L-19 4H-23Z');
    c.fillRect(-25, -3, 4, 6);
    c.fillRect(-25, 12, 47, 2.5);
    stripe(c, color, 17, -4.6, 2.4, 9.2);
    c.restore();
    stripe(c, color, 22, 43.5, 16, 2.3);
  }

  function toroid(c, color, time, flash) {
    c.fillRect(-2.5, 5, 5, 23);
    for (let i = 0; i < 4; i++) {
      const a = 11.5 - i;
      c.fillRect(-a, 10.5 + i * 5.2, a * 2, 2.9);
      light(c, color, (a - 1) * sin(5 * time - i), 12 + 5.2 * i, 1.15);
    }
    disc(c, 0, 0, 8);
    c.fillRect(-10.2, -1.7, 20.4, 3.4);
    light(c, color, .5, -1, 2 + flash * 2, .75 + .25 * cos(6 * time));
  }

  function tesla(c, color, time, move, flash) {
    // A concentric interrupter stack and twin counter-electrodes.
    shape(c, 'M1 77H8L15 67H20L26 50V36H38V50L44 67H51L57 77H63V82H1Z M30 46H34V67H30Z');
    c.fillRect(14, 65, 36, 4);
    c.fillRect(18, 50, 28, 4);
    c.fillRect(19, 40, 26, 5);
    for (const side of [-1, 1]) {
      const x = 32 + side * 23;
      stroke(c, 3.6, 32 + side * 13, 66, x, 41, x, 24);
      disc(c, x, 23, 3.8);
      c.fillRect(x - 4, 31, 8, 2);
      c.fillRect(x - 4, 36, 8, 2);
      if (color) {
        c.save();
        c.strokeStyle = color;
        const t = Math.floor(time * 13);
        stroke(c, 1 + flash, x, 23, x - side * (4 + 4 * cos(t)), 13 + 4 * sin(t),
          x - 9 * side, 15 + 2 * cos(t), 32 + side * 6, 9);
        c.restore();
      }
    }
    stripe(c, color, 20, 72, 24, 2.3);
    c.translate(32, 10);
    toroid(c, color, time, flash);
  }

  function frost(c, color, time, move, flash) {
    // An open cryostat suspends a faceted crystal over slotted cooling fins.
    shape(c, 'M4 70H9L13 63H21V52L8 34 6 17 16 25 18 37 26 44H42L50 34 51 26 59 17 58 36 46 52V63H52L58 70H62V75H4Z');
    c.fillRect(16, 53, 36, 3);
    c.fillRect(16, 59, 36, 2.5);
    shape(c, 'M25 39L19 22 22 13 29 24 30 34Z M40 33L42 19 49 12 48 24 43 37Z');
    c.save();
    c.translate(35, 16 + 2 * sin(time * 3));
    const k = .87 + .13 * cos(time * 2);
    c.scale(k, 1);
    shape(c, 'M0 -15L7 -4 4 10 0 21 -5 8 -7 -4Z M0 -9L-3 -3 -1 8Z', 'evenodd');
    if (color) {
      c.fillStyle = '#9df4ff';
      shape(c, 'M1 -10L5 -3 1 9Z');
      light(c, '#c8ffff', 0, -1, 1.4 + 2.4 * flash);
    }
    c.restore();
    for (let x = 22; x < 45; x += 5) stripe(c, color, x, 65, 2.6, 4);
  }

  function laser(c, color, time, move, flash) {
    // A suspended focusing optic between two angular mirrors.
    shape(c, 'M0 58H6L10 51H22V38L8 29V13L17 2H40L45 7H21L14 15V26L25 33H41L48 27 54 30 44 40H36V50H43L53 56H61V64H0Z M26 40H32V50H26Z', 'evenodd');
    c.fillRect(17, 46, 24, 3);
    c.fillRect(16, 51, 31, 3);
    c.fillRect(11, 16, 12, 3.5);
    disc(c, 30, 16, 9);
    shape(c, 'M35 13H43V9H49V12H55V9H59V23H55V20H49V23H43V19H35Z');
    if (color) {
      c.save();
      c.translate(30, 16);
      c.rotate(2 * time);
      c.strokeStyle = color;
      c.lineWidth = 1.7;
      for (let i = 0; i < 3; i++) {
        c.rotate(TAU / 3);
        c.beginPath();
        c.arc(0, 0, 6, .15, 1.55);
        c.stroke();
      }
      c.restore();
    }
    light(c, color, 30, 16, 2 + 2 * flash);
    light(c, color, 58.5, 16, 1.7 + 1.8 * flash);
    stripe(c, color, 18, 55, 13, 2.1);
  }

  function accelerator(c, color, time, flash) {
    // Two parallel conducting rails leave a narrow slot visible against the sky.
    shape(c, 'M0 -6H11V-3.6H37V-5H43V-1.3H0Z M0 6H11V3.6H37V5H43V1.3H0Z');
    for (let i = 0; i < 4; i++) {
      const x = 13 + i * 5;
      c.fillRect(x, -6, 2.8, 12);
      if (color) {
        c.save();
        c.globalAlpha *= .6 + .4 * sin(8 * time - i);
        stripe(c, color, x + .4, -4.5, 2, 9);
        c.restore();
      }
    }
    light(c, color, 41, 0, flash * 2);
  }

  function railgun(c, color, time, move, flash) {
    shape(c, 'M0 50H5L11 35H18L21 17H28L38 41H51L56 52H65V57H0Z M21 38H30L24 24Z', 'evenodd');
    c.fillRect(11, 33, 26, 4);
    stroke(c, 3, 39, 16, 49, 43);
    stroke(c, 1.7, 36, 23, 41, 43);
    c.save();
    c.translate(-4 * flash, 0);
    shape(c, 'M1 9L9 5H16V2H22V5H28V23H6L1 18Z');
    c.fillRect(4, 0, 3, 9);
    c.translate(24, 14);
    accelerator(c, color, time, flash);
    c.restore();
    stripe(c, color, 10, 44, 10, 2.5);
  }

  function sonic(c, color, time, move, flash) {
    // A prominent flared horn and two independently pitched satellite horns.
    shape(c, 'M3 73H10V61L21 50V23H29V54L42 65H51V75H3Z M14 69V64L21 56V69Z', 'evenodd');
    stroke(c, 2.3, 22, 49, 12, 49, 12, 18, 28, 10);
    c.fillRect(6, 21, 22, 14);
    c.fillRect(17, 48, 16, 4);
    for (const i of [-1, 1]) {
      c.save();
      c.translate(25, 28 + 13.5 * i);
      c.rotate(i * .41);
      shape(c, 'M-1 -2H7Q15 -2 20 -6V6Q15 2 7 2H-1Z');
      c.fillRect(18, -7.4, 2.7, 14.8);
      c.restore();
    }
    c.save();
    c.translate(25, 28);
    c.scale(1 + .075 * flash, 1);
    shape(c, 'M0 -5H8Q19 -5 29 -13V13Q19 5 8 5H0Z');
    c.fillRect(28, -15, 4.2, 30);
    stripe(c, color, 29, -10, 2, 20);
    c.restore();
    light(c, color, 12, 28, 2, .72 + .28 * sin(time * 5));
  }

  function flakTower(c, color, time, move, flash, detail, aim = -.53) {
    // A quad automatic battery on a low revolving barbette.
    shape(c, 'M0 58L8 48H14V44H21V34H39V44H50V48H54L64 58V63H0Z');
    c.fillRect(10, 40, 40, 4);
    stroke(c, 1.4, 7, 40, 5, 14, 15, 14);
    c.fillRect(3, 11, 9, 3);
    stroke(c, .9, 7, 11, 7, 7);
    stroke(c, 1.4, 7, 30, 14, 30);
    shape(c, 'M9 20H26L38 30V39H12Z M13 23H19V28H13Z', 'evenodd');
    c.save();
    c.translate(27, 30);
    c.rotate(aim);
    autocannons(c, 4, 35, time, flash);
    c.restore();
    disc(c, 27, 30, 9);
    light(c, color, 27, 30, 2);
    stripe(c, color, 18, 51, 13, 2.5);
  }

  function inferno(c, color, time, move, flash) {
    tracks(c, 3, 27, 54, 6, move ? time * 10 : 0);
    shape(c, 'M0 21H28V15L35 10H47L52 16V20L60 24V28H1ZM3 14Q3 8 9 8H21Q27 8 27 14Q27 20 21 20H9Q3 20 3 14Z');
    c.fillRect(9, 6, 3, 16);
    c.fillRect(19, 6, 3, 16);
    stroke(c, 1.9, 15, 9, 15, 3, 31, 3, 38, 12);
    stroke(c, 1.2, 7, 8, 7, 2);
    c.fillRect(5, 1, 4, 1.5);
    c.fillRect(49, 14, 11, 4);
    c.fillRect(57, 12, 5, 8);
    shape(c, 'M54 25L61 21 64 21 60 28 63 33 60 33Z');
    stripe(c, color, 34, 14, 8, 2.4);
    c.save();
    c.translate(62, 16);
    c.scale(1 + flash, 1 + .12 * cos(time * 19));
    if (color) c.fillStyle = '#ff9849';
    shape(c, 'M0 1Q3 -2 2 -6Q5 -4 4 -1L6 -2Q6 3 0 1Z');
    c.restore();
  }

  function coil(c, color, time, move, flash) {
    for (const x of [10, 24, 43, 57]) wheel(c, x, 42.7, 6.3, move ? time * 10 : 0);
    shape(c, 'M0 30H8V27H20L23 25H46L50 29H56L67 37V40H63L59 36H7L3 39H0Z M50 31H55L59 34H50Z', 'evenodd');
    stroke(c, 2, 14, 29, 10, 18, 10, 13);
    stroke(c, 2, 54, 30, 58, 18, 58, 13);
    for (const x of [10, 58]) {
      disc(c, x, 12, 3);
      c.fillRect(x - 3, 17, 6, 2);
      if (color) {
        c.save();
        c.strokeStyle = color;
        const d = x < 35 ? -1 : 1;
        const a = Math.floor(time * 15);
        stroke(c, 1 + flash, x, 12, x - d * 9, 7 + sin(a) * 4,
          35 + d * 11, 14 + cos(a) * 4, 35 + d * 5, 9);
        c.restore();
      }
    }
    stripe(c, color, 14, 31, 9, 2.2);
    c.translate(35, 8);
    c.scale(.9, .74);
    toroid(c, color, time, flash);
  }

  function lancer(c, color, time, move, flash) {
    tracks(c, 4, 35, 64, 7, move ? time * 9 : 0);
    shape(c, 'M0 29H10V25H22L27 20H39L44 27H49L52 23H61L66 29 75 33V36H1Z M56 25H60L63 29H56Z', 'evenodd');
    stroke(c, .95, 11, 28, 5, 8);
    c.save();
    c.translate(31, 19);
    c.rotate(-.39);
    for (let i = 0; i < 2; i++) {
      c.save();
      c.translate(i * 3 - flash * 2, -5 + i * 10);
      shape(c, 'M-17 -3H14V-2H21Q26 -2 29 0Q26 2 21 2H14V3H-17Z');
      c.fillRect(-16, -4, 3, 8);
      c.fillRect(10, -3.8, 4, 7.6);
      stripe(c, color, 17, -2, 2, 4);
      c.restore();
    }
    c.fillRect(-8, -4, 3, 10);
    c.fillRect(-2, -4, 5, 10);
    c.restore();
    disc(c, 34, 23, 5);
    stripe(c, color, 14, 29, 11, 2.6);
  }

  function breaker(c, color, time, move, flash) {
    // Low casemate, sloped glacis and a long recoiling rail with a split brake.
    tracks(c, 2, 23, 58, 6, move ? time * 9 : 0);
    stroke(c, .85, 9, 16, 6, 1);
    stroke(c, .8, 13, 13, 12, 5);
    shape(c, 'M0 16H11L18 8H35L46 18H54L64 23 55 27H46L43 25H7L1 22Z M3 12H10V17H3Z M18 6H29V10H18Z M21 3H27V7H21Z M31 5H37V10H31Z');
    machineGun(c, 23, 5.5);
    shape(c, 'M0 20H57L61 24H4Z M5 23H16L14 29H8Z M17 23H29L28 29H16Z M30 23H42L43 29H30Z M43 23H56L53 29H45Z');
    for(let i=0;i<3;i++)stripe(c,color,16+i*4,14,2.6,2.6);
    light(c,color,54,21,1.2);
    c.translate(35-flash*4,12);
    shape(c, 'M-4 -3L5 -4 11 -2.4H23V-1.5H42V-3H51V3H42V1.5H23V2.4H11L5 5H-4Z M44 -1.5H46V1.5H44Z M48 -1.5H50V1.5H48Z','evenodd');
    for(let i=0;i<3;i++){
      c.fillRect(11+i*4,-3.7,2.4,7.4);
      stripe(c,color,11.5+i*4,-1.6,1.4,3.2);
    }
    light(c,color,42,0,flash*2);
    muzzle(c,flash,51,0,17);
  }

  function cryo(c, color, time, move, flash) {
    const phase = move ? time * 9 : 0;
    tracks(c, 1.5, 35, 29, 3, phase);
    tracks(c, 36, 35, 29, 3, phase);
    shape(c, 'M0 29L9 25H42L54 27 67 33V36H0ZM8 25L5 13 8 6 13 11 16 25Z M18 25L14 8 19 0 23 9 22 25Z M23 25L26 14 32 9 33 15 28 25Z');
    shape(c, 'M31 26L36 16 30 5H49L55 9H37L41 15 37 23H53L48 27ZM42 16L50 11 65 16 50 21Z M48 16L54 14 58 16Z', 'evenodd');
    c.fillRect(6, 21, 23, 2);
    stripe(c, color, 13, 28, 10, 2.4);
    light(c, color && '#9aeaff', 51, 16, 2 + flash * 2, .65 + .35 * sin(time * 5));
  }

  function volley(c, color, time, move, flash) {
    for (const x of [10, 24, 48, 66]) wheel(c, x, 44, 6, move ? time * 10 : 0);
    shape(c, 'M1 33H47L51 29V22H67L73 30 78 32V39H3Z M56 24H60V30H56Z M62 24H66L70 30H62Z', 'evenodd');
    shape(c, 'M12 34H23L32 22 38 34Z');
    c.fillRect(76, 36, 4, 3);
    c.fillRect(48, 20, 19, 2);
    c.save();
    c.translate(25, 19);
    c.rotate(-.51);
    for (let i = -2; i <= 2; i++) {
      c.fillRect(-20, i * 4.4 - 1.5, 40, 3);
      c.fillRect(19, i * 4.4 - 1, 4 - flash * (i + 2), 2);
    }
    c.fillRect(-16, -11, 4, 22);
    c.fillRect(9, -11, 4, 22);
    c.restore();
    stripe(c, color, 55, 33, 10, 2.6);
    light(c, color, 74, 35, 1.1);
  }

  function duct(c, color, x, y, time, move) {
    // Armoured lift fan housing with a short downward jet.
    c.save();
    c.translate(x, y);
    shape(c, 'M-9 -9H9V-5L6 -2V0H-6V-2L-9 -5Z');
    if (color) {
      c.fillStyle = '#ffb370';
      c.scale(1, (move ? 1 : .62) * (.83 + .17 * cos(time * 31 + x)));
      shape(c, 'M-4 0H4L1.8 5 0 3 -2 6Z');
    }
    c.restore();
  }

  function fortress(c, color, time, move, flash, detail, aim) {
    // An armoured sky battleship with a tiered bridge, a dorsal air defence
    // mount and a pair of articulated guns beneath the keel.
    shape(c, 'M0 23H8L15 27H45L56 23H100L110 27H131L138 24H150L141 38 126 41 119 46H38L24 41H11L5 37H1Z M20 30H39V33H20Z M113 31H132L128 34H113Z', 'evenodd');
    shape(c, 'M44 26V18H55V13H50V9H75L83 16H94V24ZM61 10V5H73V10Z');
    rail(c, 26, 27, 18, 4);
    rail(c, 84, 16, 11, 4);
    stroke(c, 1.3, 54, 10, 54, 0);
    stroke(c, 1.2, 62, 8, 62, 1, 70, 1);
    c.fillRect(49, 4, 10, 1.5);
    shape(c, 'M14 26L7 11H14L28 28Z M29 24V16H35V24Z');
    machineGun(c, 32, 16);
    c.fillRect(104, 20, 15, 10);
    c.save();
    c.translate(112, 20);
    c.rotate(aim ?? 0);
    shape(c, 'M-5 -4H7V4H-5ZM5 -3H22V-1H5ZM5 1H21V3H5Z');
    if (aim !== undefined) muzzle(c, flash, 21, 0, 10);
    c.restore();
    disc(c, 112, 20, 5.5);
    duct(c, color, 20, 49, time, move);
    duct(c, color, 131, 48, time, move);
    const mainFlash = aim === undefined ? flash : 0;
    for (const x of [53, 105]) {
      c.save();
      c.translate(x, 50);
      c.rotate(.29);
      c.translate(-mainFlash * 2, 0);
      shape(c, 'M-12 -5H4L12 -1V3H5L1 6H-9Z M10 -1H24V-2H28V3H24V2H10Z');
      muzzle(c, mainFlash, 28, .5, 15);
      c.restore();
      disc(c, x, 47, 7.8);
    }
    for (const x of [57, 63, 69, 75]) stripe(c, color, x, 14, 4, 2.4);
    for (let x = 58; x <= 93; x += 7) stripe(c, color, x, 36, 4, 2);
    light(c, color, 137, 30, 1.7);
    beacon(c, color, 54, 1, time, 1.45);
  }

  function pod(c, color, x, y, time) {
    c.save();
    c.translate(x, y);
    shape(c, 'M-11 -1H-8V-3H4Q11 -3 11 0Q10 3 3 3H-8V1H-11Z');
    const r = 7 * cos(time * 26);
    stroke(c, 1.4, -11, -r, -11, r);
    light(c, color, 6, 0, 1.2);
    c.restore();
  }

  function zeppelin(c, color, time, move, flash) {
    // A rigid envelope with a cruciform tail, braced external engines and
    // an open truss supporting the bomb gondola.
    shape(c, 'M31 13L13 1H4L8 13 0 20 8 25 3 39H14L33 24Z');
    shape(c, 'M8 20Q36 1 91 1Q131 1 140 19Q138 32 108 37Q47 42 8 20Z');
    stroke(c, 1.5, 50, 32, 71, 48, 79, 35, 89, 48, 101, 35, 106, 47, 120, 32);
    shape(c, 'M63 46H114L108 52H100L97 55H79L74 52H66Z');
    stroke(c, 1.9, 32, 28, 39, 39, 43, 30);
    stroke(c, 1.9, 48, 30, 51, 41, 57, 32);
    pod(c, color, 44, 41, time);
    c.fillRect(100, 0, 5, 3.2);
    for (let i = 0; i < 4; i++) stripe(c, color, 76 + i * 6, 48, 3.5, 1.8);
    for (const x of [97, 101, 105]) stripe(c, color, x, 19, 2.1, 5);
    beacon(c, color, 9, 4, time, 1.45);
    light(c, color, 135, 19, 1.6);
    if (flash) light(c, '#ffc66a', 89, 54, 4 * flash);
  }

  function carrier(c, color, time, move, flash, deck = 10) {
    // An uninterrupted flight deck runs past an offset command island.
    shape(c, 'M2 25H152L147 30H61L49 35H23L5 29ZM14 35H78L94 30H105V44H95L88 48H35L31 44H14Z');
    shape(c, 'M19 26V18H25L23 12H20V9H45V13H41L44 23H56V26Z M27 11H32V15H27Z M34 11H39V15H34Z', 'evenodd');
    c.fillRect(29, 5, 10, 5);
    stroke(c, 1.4, 32, 6, 32, 0);
    stroke(c, 1, 36, 7, 36, 3, 41, 3);
    rail(c, 4, 25, 15, 4);
    // Icons and enemy ships use a fixed silhouette. Only the owning side
    // receives the actual number waiting on the flight deck.
    for (let i = 0; i < 10 && i < deck; i++) {
      c.save();
      c.translate(57 + i * 9.7, 23);
      c.scale(.39, .60);
      shape(c, 'M-12 -6H-9L-5 -2H5L13 1 3 2H-10Z M-4 0H-2V4H-4ZM5 0H7V4H5Z');
      c.fillRect(-3, -3.5, 4, 2);
      light(c, color, -8, -.2, 1);
      c.restore();
    }
    c.fillRect(131, 30, 6, 13);
    stroke(c, 2, 132, 41, 142, 28);
    c.fillRect(96, 42, 45, 3);
    duct(c, color, 25, 49, time, move);
    duct(c, color, 85, 49, time, move);
    duct(c, color, 132, 49, time, move);
    for (let x = 46; x < 70; x += 6) stripe(c, color, x, 39, 4, 2.5);
    for (let i = 0; i < 3; i++) light(c, color, 109 + 7 * i, 42, 1.6, .59 + .4 * sin(8 * time - i));
    beacon(c, color, 32, 1, time, 1.4);
    if (flash) light(c, color, 124, 42, 5 * flash);
  }

  function storm(c, color, time, move, flash) {
    // Two separated gas cells over a suspended induction cage.
    shape(c, 'M5 17Q14 4 55 4Q95 3 121 17L108 21H24Z M0 28L23 24H107L126 28Q107 39 68 39Q28 39 0 28Z');
    c.fillRect(23, 18, 5, 9);
    c.fillRect(64, 19, 6, 8);
    c.fillRect(103, 17, 5, 11);
    shape(c, 'M31 18L18 2 9 1 14 17H6L2 9 0 24Z M115 19L120 9 123 12 121 26Z');
    c.fillRect(28, 35, 7, 12);
    pod(c, color, 34, 46, time);
    stroke(c, 3.6, 52, 34, 65, 52, 74, 52);
    stroke(c, 3.6, 115, 31, 111, 52, 107, 52);
    c.fillRect(88, 36, 6, 20);
    for (let i = 0; i < 3; i++) c.fillRect(79 + 2 * i, 39 + 5 * i, 24 - 4 * i, 3);
    disc(c, 91, 57, 7);
    for (const x of [74, 107]) {
      disc(c, x, 52, 3.7);
      if (color) {
        c.save();
        c.strokeStyle = '#8ce5ff';
        const t = Math.floor(time * 17);
        stroke(c, 1.5 + flash, x, 52, x - 5 * Math.sign(x - 91), 57 + 4 * sin(t),
          (91 + x) / 2, 55 + 3 * cos(t), 91, 57);
        c.restore();
      }
    }
    light(c, color, 91, 57, 2.5 + 2 * flash);
    stripe(c, color, 50, 29, 14, 2.3);
    beacon(c, color, 14, 6, time, 1.4);
  }

  function support(c, color, time, move, flash) {
    // A rescue gondola with outriggers, auxiliary rotors and articulated claws.
    shape(c, 'M22 16Q24 0 62 0Q100 0 102 16Q99 24 62 25Q25 24 22 16Z');
    stroke(c, 2.2, 34, 21, 42, 32, 51, 22, 55, 32);
    stroke(c, 2.2, 69, 32, 78, 21, 84, 34, 92, 19);
    rotor(c, 15, 12, 15, time);
    rotor(c, 109, 12, 15, -time);
    shape(c, 'M8 16H21L24 24 40 32H84L100 24 103 16H116L114 25 87 39 82 45H39L35 39 10 25Z M55 32H60V27H65V32H70V37H65V42H60V37H55Z', 'evenodd');
    shape(c, 'M51 24H74V32H65V27H60V32H51Z');
    for (const dir of [-1, 1]) {
      c.save();
      c.translate(62 + dir * 22, 41);
      c.scale(dir, 1);
      c.rotate(.08 * sin(3 * time) + .14 * flash);
      stroke(c, 2.4, 0, 0, 11, 8, 20, 5);
      disc(c, 11, 8, 2.7);
      stroke(c, 1.8, 28, 5, 23, 2, 19, 5, 25, 11, 30, 9);
      c.restore();
    }
    stripe(c, color, 60, 27, 5, 15);
    stripe(c, color, 55, 32, 15, 5);
    c.fillRect(67, 44, 10, 6);
    light(c, color, 72, 49, 2 + 2 * flash);
    beacon(c, color, 14, 20, time, 1.55);
    beacon(c, color, 109, 20, time, 1.55);
  }

  function bastion(c, color, time, move, flash) {
    // Air defence cruiser with a rotating search array and paired launch racks.
    shape(c, 'M0 21H8L18 26H59L70 31H124L134 28 130 37 117 43H29L11 37H2Z M22 31H36V34H22Z M94 35H119V38H94Z', 'evenodd');
    shape(c, 'M13 27L4 7H11L30 28Z M32 26V22H39V18H60L70 29Z');
    c.fillRect(41, 15, 8, 5);
    c.save();
    c.translate(46, 12);
    c.rotate(.38 + sin(time * 1.5) * .2);
    shape(c, 'M-15 -2Q0 16 15 -2Z');
    stroke(c, 1.25, -14, -2, 0, -10, 14, -2);
    disc(c, 0, -10, 1.9);
    c.restore();
    for (const x of [73, 101]) {
      c.fillRect(x - 5, 25, 11, 10);
      c.save();
      c.translate(x, 24);
      c.rotate(x === 73 ? -.94 : -.56);
      for (const i of [-1, 0, 1]) {
        c.save();
        c.translate(0, i * 6);
        shape(c, 'M-8 -2H10V-1H17L22 0 17 1H10V2H-8Z');
        c.fillRect(-6, -3, 3, 6);
        if (x === 101 && !i) muzzle(c, flash, 22, 0, 11);
        c.restore();
      }
      c.restore();
      disc(c, x, 24, 5);
      light(c, color, x, 24, 1.6);
    }
    duct(c, color, 33, 49, time, move);
    duct(c, color, 99, 49, time, move);
    stripe(c, color, 45, 21, 11, 2.4);
    beacon(c, color, 9, 10, time, 1.45);
  }

  function flag(c, color, time) {
    c.fillRect(80, 1, 2.3, 52);
    disc(c, 81, 1.8, 1.8);
    c.save();
    c.translate(82, 4);
    const drift = sin(3 * time);
    const wave = cos(3 * time);
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(13, -5 * drift, 22, 5 + wave * 6, 42, 2 + 3 * drift);
    c.lineTo(34, 11 + drift * 3);
    c.lineTo(42, 21 + drift * 3);
    c.bezierCurveTo(24, 25 + wave * 6, 13, 18 - drift * 5, 0, 19);
    const ink = c.strokeStyle;
    if (color) c.fillStyle = color;
    c.fill();
    if (color) {
      c.fillStyle = ink;
      c.translate(10, 10 - drift * 1.5);
      shape(c, 'M-4 -6L3 0 -4 6 -4 2 0 0 -4 -2ZM3 -6L10 0 3 6 3 2 7 0 3 -2Z');
    }
    c.restore();
  }

  function dish(c, color, time) {
    // A braced parabolic reflector suspended over the forward observation deck.
    stroke(c, 3, 109, 91, 116, 77, 124, 90);
    disc(c, 116, 77, 4);
    c.save();
    c.translate(117, 72);
    c.rotate(.54 + .16 * sin(time * 1.5));
    shape(c, 'M-19 -7Q0 20 19 -7Q0 -3 -19 -7Z');
    stroke(c, 1.15, -17, -6, 0, -17, 17, -6);
    stroke(c, 1.15, 0, 0, 0, -17);
    disc(c, 0, -17, 2.3);
    light(c, color, .5, -17.6, 1.1, .8);
    c.restore();
  }

  function base(c, color, time, move, flash) {
    const blink = .4 + .6 * Math.max(0, sin(time * 4));
    // Aerial tower, guy wires and a slack cable running to the keep.
    stroke(c, .8, 0, 111, 22, 44, 50, 103);
    lattice(c, 22, 39, 111, 2, 9, 6);
    c.fillRect(21, 15, 2, 28);
    c.fillRect(16, 53, 12, 2);
    c.fillRect(14, 67, 16, 2);
    c.fillRect(16, 32, 12, 1.4);
    c.fillRect(19, 27, 6, 1.4);
    c.fillRect(25, 35, 2.5, 9);
    c.beginPath();
    c.moveTo(22, 42);
    c.quadraticCurveTo(34, 87, 54, 59);
    c.moveTo(22, 56);
    c.quadraticCurveTo(35, 90, 54, 75);
    c.lineWidth = .9;
    c.stroke();
    light(c, color, 22, 15, 1.9, blink);

    // Layered command block, observation slit and roof equipment.
    flag(c, color, time);
    c.fillRect(47, 27, 1.2, 39);
    c.fillRect(51, 41, 1.4, 22);
    c.fillRect(43, 36, 8, 1.1);
    c.fillRect(56, 51, 25, 8);
    c.fillRect(63, 47, 13, 5);
    c.fillRect(68, 40, 2, 7);
    c.fillRect(82, 50, 10, 9);
    c.fillRect(86, 44, 2, 7);
    rail(c, 47, 57, 51);
    shape(c, 'M42 56H100V61L96 63V77H99V80L93 86V117H49V82L46 79V76H48V62H42Z');
    c.fillRect(42, 75, 59, 4);
    rail(c, 41, 75, 60, 5.5);
    for (let i = 0; i < 5; i++) stripe(c, color, 53 + i * 8.1, 64, 6, 3.6);
    light(c, color, 96, 57, 1.45, blink);
    // Open staircase between the rear barracks and the command balcony.
    stroke(c, 1.4, 30, 103, 50, 76);
    stroke(c, 1.1, 29, 97, 47, 72);
    for (let i = 0; i <= 6; i++) c.fillRect(29 + 3 * i, 102 - 4 * i, 6, 1.6);
    c.fillRect(35, 89, 1.2, 8);
    c.fillRect(41, 81, 1.2, 8);
    dish(c, color, time);
    c.fillRect(99, 89, 34, 4);
    rail(c, 100, 89, 31, 5);
    c.fillRect(106, 87, 21, 3);
    c.fillRect(103, 92, 24, 24);
    for (let i = 0; i < 3; i++) stripe(c, color, 108 + i * 5, 96, 3.5, 2);

    // Concrete aprons, blast doors, vents and a raised gun emplacement.
    shape(c, 'M0 113H5V103H43L48 96H80L87 103H99L105 106H135V116H154L164 140H170V152H0Z');
    c.fillRect(2, 102, 32, 4);
    rail(c, 4, 103, 27);
    c.fillRect(14, 98, 8, 4);
    c.fillRect(4, 113, 40, 2);
    c.fillRect(42, 94, 17, 5);
    c.fillRect(56, 91, 24, 6);
    c.fillRect(82, 106, 63, 9);
    rail(c, 92, 107, 39, 7);
    shape(c, 'M123 107L129 101H145L150 106V109H123Z');
    c.fillRect(131, 99, 10, 3);
    c.fillRect(146, 104, 24 - 3 * flash, 3);
    c.fillRect(166 - 3 * flash, 103, 6, 5);
    muzzle(c, flash, 172, 105, 20);
    for (const x of [15, 22, 29, 108, 115, 122, 129]) stripe(c, color, x, 119, 4.8, 2.5);
    light(c, color, 149, 122, 1.8);
    light(c, color, 49, 128, 1.6);
    light(c, color, 84, 128, 1.6);
    if (color) {
      c.fillStyle = color;
      shape(c, 'M56 114L66 106 76 114V118L66 111 56 118ZM56 122L66 114 76 122V126L66 119 56 126Z');
    }
  }

  // The specialists share a gait and body armour. Their packs, helmets,
  // equipment and upper-body poses are drawn separately at the hip.
  function operator(c, x, y, time, moving, cadence) {
    const phase = time * cadence;
    const hip = moving ? 19.4 + .7 * cos(phase * 2) : 19.8 + .2 * sin(3 * time);
    c.translate(x, y - 36);
    leg(c, -1, hip, phase, moving, false);
    leg(c, 1, hip, phase + Math.PI, moving, true);
    c.translate(0, hip - 20);
    if (moving) c.transform(1, 0, -.075, 1, 1.5, 0);
    c.lineJoin = c.lineCap = 'round';
    shape(c, 'M-4 11Q-3.5 8 .7 7L1.3 4H5L4.5 8 6 10 6 15 4.5 16.5 5.2 19.7 3.6 21 3 22H-3.5L-4 20 -5.6 20 -5.5 17 -4 17Z');
  }

  function sapper(c, color, time, move) {
    operator(c, 14, 36, time, move, 15);
    // A low visor, a pair of charges on the pack, and a live hand switch.
    shape(c, 'M-3 5Q-3 .1 2 .1Q6 0 7 3L9 5H6L5 8H1L-1 6H-4Z');
    shape(c, 'M-12 7L-6 5 -4 8 -5 19 -12 19Z M-7 4H-4V17H-7Z');
    stroke(c, 1, -11, 7, -9, 3, -7, 4);
    const swing = move ? sin(time * 15) * 3.5 : 0;
    stroke(c, 2.9, 0, 10, -6 - swing, 14, -7 - swing, 17);
    stroke(c, 2.8, 4, 10, 7 + swing, 14, 11 + swing, 10);
    c.fillRect(9 + swing, 6, 3, 5);
    stripe(c, color, 2, 3.1, 4, 1.5);
    stripe(c, color, -11, 9, 5, 1.6);
    light(c, color && '#ffae4f', 10.5 + swing, 6, 1.25, .7 + .28 * sin(time * 19));
  }

  function ram(c, color, time, move) {
    // Sloped impact nose and arched armoured payload over a short chassis.
    tracks(c, 3, 24, 48, 5, move ? time * 14 : 0);
    shape(c, 'M2 23L7 17H40L50 21 57 26 47 29H1Z M9 17V11Q12 4 22 4H28Q36 5 41 17Z');
    shape(c, 'M40 12L57 19 60 31H54L47 21H38Z M1 11H5V23H1Z M23 1H27V6H23Z');
    stroke(c, 1.6, 4, 15, 0, 4);
    stripe(c, color, 7, 21, 9, 2.5);
    stripe(c, color, 36, 21, 7, 2.5);
    if (color) {
      c.save();
      c.fillStyle = '#ffac4a';
      shape(c, 'M15 17L19 10H23L19 17ZM23 17L27 10H31L27 17ZM31 17L34 12L37 17Z');
      c.restore();
    }
    light(c, color && '#ffc05d', 25, 2, 1.9, .7 + .28 * sin(time * 18));
  }

  function mortarCrew(c, color, time, move, flash) {
    const tube = 'M0 -2.6H6V-2H17V-2.8H20V-2H28V-2.7H31V2.7H28V2H20V2.8H17V2H6V2.6H0Z';
    const helmet = 'M-4 4Q-4 -.6 .5 0Q4 .1 4.6 3L6 4H4L4.4 5.5 3.5 5.7 3.2 7.4H0L-2 5Z';
    if (move && !flash) {
      // Shoulder the tube with the bipod folded underneath.
      operator(c, 20, 36, time, true, 8.6);
      c.save();
      c.translate(3, 0);
      shape(c, helmet);
      stripe(c, color, 1.5, 3.3, 3, 1.1);
      c.restore();
      shape(c, 'M-11 9L-6 7 -3 9 -3 17 -10 18Z');
      stroke(c, 2.5, 3, 11, 8, 15, 14, 9);
      stroke(c, 3, 0, 10, 1, 16, 6, 12);
      c.translate(-12, 12);
      c.rotate(-.12 + .035 * sin(time * 8.6));
      shape(c, tube);
      c.fillRect(-2, -5, 2.3, 10);
      stroke(c, 1.4, 2, 5, 18, 4, 19, 1);
      stripe(c, color, 4, -1.1, 4, 2.2);
      return;
    }
    c.lineCap = c.lineJoin = 'round';
    // Rear shin on the ground, forward knee supporting the loading arm.
    shape(c, 'M2 29L4 30 5 32 11 31 8 26 12 24 16 31Q18 35 14 36H.5Z');
    shape(c, 'M9 26L20 21Q24 21 23 25L22 33 26 34V36H18L19 26 12 29Z');
    c.save();
    c.translate(13 - 1.2 * flash, 7 + .4 * sin(time * 3));
    shape(c, 'M-5 9L-1 6 0 4H3L4 9 6 12 2 19 -5 21 -7 17Z M-11 9L-9 5 -4 6 -5 16 -12 15Z');
    shape(c, helmet);
    stroke(c, 2.8, 1, 10, 5, 15, 13, 9 + flash * 3);
    stroke(c, 2.5, 3, 10, 8, 12, 14, 13);
    c.save();
    c.translate(13, 8 + flash * 3);
    c.rotate(.28);
    shape(c, 'M-1.6 1L-1.2 -4 0 -7 1.3 -4 1.6 1 2 4H-2Z');
    c.restore();
    stripe(c, color, -10, 9, 4, 1.7);
    stripe(c, color, 1.5, 3.3, 3.2, 1.2);
    c.restore();
    // A fixed ground plate and a braced bipod keep the muzzle at (39,5).
    c.fillRect(20, 33, 11, 3);
    stroke(c, 1.9, 32, 35, 34, 16, 44, 35);
    stroke(c, 1, 33, 26, 39, 26);
    c.translate(25, 32.66);
    c.rotate(-1.102);
    c.translate(-1.5 * flash, 0);
    shape(c, tube);
    stripe(c, color, 17.5, -1.7, 2, 3.4);
    muzzle(c, flash, 31, 0, 11);
  }

  function psychic(c, color, time, move, flash) {
    operator(c, 13, 40, time, move, 8);
    // Split coat, signal pack and a suspended induction loop.
    c.save();
    c.translate(-3, 10);
    c.rotate(.08 * sin(time * 4) + (move ? .23 : 0));
    shape(c, 'M-2 0L2 0 0 15 -2 12 -6 18 -5 14 -9 16 -5 8Z');
    c.restore();
    shape(c, 'M-9 7H-4V16H-9ZM-2 5Q-1 -1 4 .2L7.5 2 9 5H7V7L2 6Z');
    stroke(c, .8, -7, 8, -10, 0);
    c.beginPath();
    c.arc(2, 4, 7.3, .15, TAU);
    c.lineWidth = 1.2;
    c.stroke();
    disc(c, 2, -3, 1.2);
    stroke(c, 2.9, .6, 10, -1.2, 15, -3.8, 7);
    stroke(c, 2.7, 4.2, 10, 9, 13, 13.5 + flash, 10);
    shape(c, 'M12 11L13 6 14 6 14.5 8 17 6.5 17 8 15 10Z');
    stripe(c, color, 4, 2.9, 3.5, 1.25);
    stripe(c, color, -8, 9, 2.2, 4.5);
    if (color) {
      c.save();
      c.strokeStyle = '#d6a2ff';
      c.lineWidth = .9;
      for (let i = 0; i < 2; i++) {
        const t = (time * 1.8 + i * .5) % 1;
        c.globalAlpha = .8 - .65 * t;
        c.beginPath();
        c.arc(15, 9, 1 + t * 5 + flash * 2, -.99, .99);
        c.stroke();
      }
      c.restore();
      light(c, '#ebcbff', 15, 9, .9 + 1.8 * flash);
    }
  }

  function pyro(c, color, time, move, flash) {
    operator(c, 13, 37, time, move, 8.2);
    // Insulated hood, respirator and two pressure cylinders.
    shape(c, 'M-2 8Q-2 0 3 0Q8 0 8 5L8.4 6 7.3 9 4 8ZM-5 12L-3 7 1 8 5 15 3 20 -4 20Z');
    disc(c, 7.7, 7, 1.55);
    stroke(c, .8, 8, 7, 6, 10, 4, 9);
    for (const x of [-12, -7]) {
      c.fillRect(x, 6, 4.2, 12);
      disc(c, x + 2.1, 6, 2.1);
      c.fillRect(x + 1.5, 2.3, 1.2, 3.2);
    }
    c.fillRect(-12.7, 13, 11, 2);
    c.fillRect(-12.7, 17, 11, 2);
    c.beginPath();
    c.moveTo(-10, 18);
    c.bezierCurveTo(-4, 24, 7, 24, 10, 16);
    c.lineWidth = 1.4;
    c.stroke();
    stroke(c, 3, .3, 10, 2, 15, 7, 15);
    stroke(c, 2.7, 5, 11, 9, 17, 13, 14);
    shape(c, 'M4 13H9V12H14V13H18V11.5H21V16.5H18V15H9V18H7V15H4Z');
    stripe(c, color, -11, 9, 7, 1.8);
    stripe(c, color, 4, 3.4, 4, 1.3);
    c.translate(21, 14);
    c.scale(.9 + .1 * sin(25 * time) + flash * 2, .84 + .12 * cos(time * 32));
    if (color) c.fillStyle = '#ffa349';
    shape(c, 'M0 1Q3 -2 2 -5Q5 -3 3.5 1L5 0Q3 3 0 1Z');
  }

  function grenadier(c, color, time, move, flash) {
    operator(c, 12, 38, time, move, 9);
    shape(c, 'M-1 5Q-1 .1 3 .1Q7 0 7 3L9 4H7L6.5 7H3L2 5Z M-8 12L-5 9 -3 10 -3 19 -8 18Z');
    for (let i = 0; i < 3; i++) disc(c, 6 - i * .6, 10.5 + i * 3.2, 1.9);
    stroke(c, 2.7, 4, 11, 10, 14, 15, 11);
    stroke(c, 1, 14, 11, 17, 10);
    c.save();
    c.translate(0, 10);
    // A high wind-up followed by a forward throw and recovery.
    c.rotate(flash * 1.9 + .06 * sin(3 * time));
    stroke(c, 2.9, 0, 0, -6, -.7, -8, -7);
    disc(c, -8, -7.4, 1.5);
    if (!flash) {
      disc(c, -7.3, -9.6, 2.1);
      stroke(c, .8, -7, -10, -5, -11, -4, -9.2);
    }
    c.restore();
    stripe(c, color, 3.5, 3.6, 3.2, 1.1);
    stripe(c, color, -7.2, 14, 3.5, 1.7);
  }

  function hunter(c, color, time, move, flash) {
    operator(c, 11, 37, time, move, 8.1);
    shape(c, 'M-1 5Q-1 0 4 0L7 1.8 8 5H6.8L6.1 8H1ZM-10 7H-4L-2 15 -9 17Z M-8 7L-9 4 -4 3 -3 7Z');
    stroke(c, 3.2, 0, 10, 1.7, 16, 7, 12);
    stroke(c, 2.9, 5, 11, 10, 16, 14, 12);
    c.save();
    c.translate(-flash * 2, 11);
    if (move && !flash) c.rotate(.14 + .04 * sin(8 * time));
    shape(c, 'M-3 -1V2H6L5 4H8V2H11L12 5H15L14 2H18V1H29V2.4H34V-2.4H29V-1H23V-2H7V-1Z M30 -1H31V1H30Z M32 -1H33V1H32Z', 'evenodd');
    c.fillRect(9, -4.6, 8, 2.9);
    c.fillRect(16, -5.1, 1.6, 4);
    stroke(c, .9, 21, 0, 25, 6);
    stroke(c, .9, 21, 0, 22, 5.4);
    muzzle(c, flash, 34, 0, 11);
    c.restore();
    stripe(c, color, -8, 9.5, 4.3, 1.6);
    stripe(c, color, 4, 3.6, 3.2, 1.2);
  }

  function prismLens(c, color, time, flash) {
    // A floating triangular optic with an open frame and refracting core.
    c.save();
    c.translate(0, 1.1 * sin(time * 2.5));
    shape(c, 'M0 -11L12 8H-12Z M0 -5L-6 5H6Z', 'evenodd');
    if (color) {
      light(c, '#eaffff', 0, 1.6, 1.6 + flash * 4);
      stripe(c, '#ff85d7', -6, 5, 4, 1.5);
      stripe(c, '#95f8ff', -2, 5, 4, 1.5);
      stripe(c, '#ffe49f', 2, 5, 4, 1.5);
    }
    c.restore();
  }

  function prismTank(c, color, time, move, flash) {
    const phase = move ? time * 9 : 0;
    tracks(c, 2, 39, 33, 3, phase);
    tracks(c, 40, 39, 35, 3, phase);
    shape(c, 'M0 29H12L15 24H28L40 31H54L58 28H67L78 36 74 40H0Z M12 21H25V25H12Z M5 27V16H9V27Z');
    stroke(c, .9, 15, 23, 11, 6);
    stroke(c, 2, 9, 21, 13, 23);
    shape(c, 'M31 30L35 26 27 14 31 9 39 23H64L70 15H74L66 29 55 31H50L38 29 42 34Z');
    c.fillRect(42, 28, 12, 5);
    c.fillRect(38, 22, 28, 3);
    light(c, color, 70, 35, 1.7);
    stripe(c, color, 12, 30.5, 10, 2.5);
    c.translate(51.5, 12);
    prismLens(c, color, time, flash);
  }

  function apocalypse(c, color, time, move, flash, detailed, aim, barrel = 0) {
    // Tandem glacis plates, three track bogies and twin recoiling breeches.
    for (const x of [2, 28, 54]) tracks(c, x, 44, 24, 2, move ? time * 8 : 0);
    shape(c, 'M0 28H15V24H55V28H66L73 31 82 32 85 39 79 45H3Z M5 25H12V29H5Z M7 20L14 13H23V10H43L56 16 60 23 54 32H11Z');
    shape(c, 'M1 9H10L17 15V23H7L2 20Z M3 4H8V10H3Z M27 6H40V13H27Z');
    stroke(c, .9, 14, 16, 12, .2);
    stroke(c, .8, 17, 16, 17, 5);
    for (const x of [44, 47, 50]) stroke(c, 1.6, x, 15, x + 2.4, 10);
    machineGun(c, 35, 6);
    for (const side of [-1, 1]) {
      c.save();
      const recoil = side === (barrel ? 1 : -1) ? flash : 0;
      c.translate(53 - recoil * 6, 24 + side * 3);
      shape(c, 'M0 -4H14V-2.1H22V-1.5H34V-2.4H44V2.4H34V1.5H22V2.1H14V4H0Z M36 -1H38V1H36Z M40 -1H42V1H40Z', 'evenodd');
      muzzle(c, recoil, 44, 0, 22);
      c.restore();
    }
    shape(c, 'M76 41L87 31H91L87 44 90 51 78 48Z');
    for (const x of [19, 26, 33]) stripe(c, color, x, 19, 4.5, 3);
    stripe(c, color, 12, 35, 9, 2);
    light(c, color, 71, 36, 1.65);
  }

  function prism(c, color, time, move, flash) {
    // Forked optical bench and tapered, slotted centre column.
    shape(c, 'M0 73H7L12 64H20L25 36H20V31H43V36H39L45 64H50L57 73H63V78H0Z M31 38H33L36 62H28Z', 'evenodd');
    for (const dir of [-1, 1]) {
      c.save();
      c.translate(32, 0);
      c.scale(dir, 1);
      shape(c, 'M7 34L21 23 26 6 29 17 27 25 13 43 10 64H18L14 71H7L3 46Z');
      stroke(c, 2, 20, 25, 16, 11);
      disc(c, 16, 11, 2.5);
      light(c, color, 16, 11, 1.2, .65 + .35 * cos(time * 4));
      c.restore();
    }
    c.fillRect(17, 28, 30, 4);
    stripe(c, color, 22, 69, 19, 2.6);
    c.translate(33, 15);
    c.scale(1.18, 1.18);
    prismLens(c, color, time, flash);
  }

  function antitank(c, color, time, move, flash) {
    // Towed field gun with a folding trail, an angled shield and slotted brake.
    stroke(c, 3.4, 1, 35, 8, 34, 24, 18, 32, 18);
    stroke(c, 2.2, 10, 34, 30, 21);
    stroke(c, 2.2, 20, 18, 30, 30);
    c.fillRect(0, 34, 9, 4);
    c.save();
    c.translate(-flash * 4.2, 0);
    shape(c, 'M7 11H18V8H30V11H47V12H60V10H68V16H60V14H47V15H36V18H10Z M62 12H64V14H62Z', 'evenodd');
    c.fillRect(13, 7, 3, 5);
    c.fillRect(11, 5, 6, 2);
    muzzle(c, flash, 68, 13, 21);
    c.restore();
    shape(c, 'M22 0H30L34 8V20L40 26H20Z M24 4H29V7H24Z', 'evenodd');
    wheel(c, 29, 27, 10.9, .6);
    stripe(c, color, 22.8, 10, 8, 2.5);
    light(c, color, 29, 27, 1.55);
  }

  function acid(c, color, time, move, flash) {
    // A spherical reservoir on a ring stand, with a raised pressure line.
    shape(c, 'M0 56H5V51H40V44H52L59 56H64V61H0Z M17 12V4H25V12Z M14 6V3H29V6Z');
    stroke(c, 2.5, 19, 8, 19, 1.5, 39, 1.5, 39, 19);
    stroke(c, 3.1, 11, 35, 8, 52, 18, 36, 29, 51, 30, 34);
    disc(c, 19, 26, 17);
    c.fillRect(.5, 22, 37, 4);
    c.fillRect(5, 34, 29, 3.5);
    shape(c, 'M35 45L38 27 34 25V17H50V15H58V25H55L48 27 45 45Z');
    stroke(c, 2, 45, 17, 45, 9, 54, 9, 54, 15);
    if (color) {
      for (let i = 0; i < 4; i++) {
        const p = (time * .6 + i * .25) % 1;
        light(c, '#c1fa61', 15 + 5 * sin(i * 15 + p * 3), 33 - p * 17, 1.35, sin(p * Math.PI));
      }
      light(c, '#c1fa61', 57, 20, 1.5 + flash * 2);
      const p = time * 1.2 % 1;
      light(c, '#c1fa61', 55, 23 + p * p * 17, 1.6, 1 - p);
    }
    stripe(c, color, 13, 54, 16, 2.6);
  }

  function jammer(c, color, time, move, flash) {
    // Paired, counter-rotating inductors surrounding the pulse generator.
    shape(c, 'M1 70H8L16 53H21V47H43V53H48L56 70H63V75H1Z M18 63H46V67H18Z', 'evenodd');
    stroke(c, 3, 20, 54, 8, 36, 8, 22);
    stroke(c, 3, 44, 54, 56, 36, 56, 22);
    c.fillRect(27, 36, 10, 14);
    c.fillRect(21, 41, 22, 3);
    c.fillRect(4, 14, 8, 16);
    c.fillRect(52, 14, 8, 16);
    stripe(c, color, 24, 56, 16, 2.4);
    c.translate(32, 21);
    disc(c, 0, 0, 5.8);
    light(c, color, 0, 0, 2 + 2.6 * flash, .75 + .25 * sin(time * 7));
    for (let i = 0; i < 2; i++) {
      c.save();
      c.rotate(i ? -time * 1.2 : time * .8);
      const radius = i ? 10.3 : 17;
      for (let j = 0; j < 3; j++) {
        c.rotate(TAU / 3);
        c.beginPath();
        c.arc(0, 0, radius, .15, 1.85);
        c.lineWidth = 3.5;
        c.stroke();
        disc(c, radius, 2, 2.8);
        light(c, color, radius, 2, 1.15);
      }
      c.restore();
    }
  }

  function harpoon(c, color, time, move, flash) {
    // A net launcher with articulated bow limbs, a barbed bolt and winch.
    shape(c, 'M2 57H7L15 48H21V36H35L39 48H48L56 57H61V62H2Z M25 40H32V47H25Z', 'evenodd');
    stroke(c, 2.1, 20, 53, 13, 38, 35, 22, 46, 52);
    c.save();
    c.translate(29, 30);
    c.rotate(-.62);
    c.translate(-flash * 2, 0);
    shape(c, 'M-24 -3H17V3H-24Z M17 -1H25L23 -5 35 0 23 5 25 1H17Z');
    for (const dir of [-1, 1]) {
      c.save();
      c.scale(1, dir);
      shape(c, 'M8 0H14L12 10 -1 26 -5 25 7 9Z');
      stroke(c, 1.2, -4, 25, -21 + 22 * flash, 0);
      c.restore();
    }
    c.restore();
    wheel(c, 27, 32, 7.4, time * .55);
    light(c, color, 27, 32, 1.7);
    stripe(c, color, 17, 53, 17, 2.6);
  }

  function battery(c, color, time, move, flash) {
    // Five staggered tubes held by three steel collars on the elevating rack.
    shape(c, 'M0 58H4L10 49H18V45H46V49H54L63 58H68V63H0Z');
    stroke(c, 3.4, 21, 47, 31, 27, 48, 50);
    stroke(c, 2.6, 45, 48, 48, 24, 55, 49);
    c.fillRect(13, 41, 33, 5);
    c.save();
    c.translate(30, 27);
    c.rotate(-.68);
    const active = Math.floor(time * 13) % 5;
    for (let i = 0; i < 5; i++) {
      const y = (i - 2) * 6.3;
      const shift = i % 2 * 3;
      c.fillRect(-21 + shift, y - 1.9, 42, 3.8);
      c.fillRect(20 + shift, y - 1, 4, 2);
      if (active === i) muzzle(c, flash, 24 + shift, y, 12);
    }
    for (const x of [-15, -4, 13]) c.fillRect(x, -16, 3.5, 32);
    c.restore();
    disc(c, 28, 30, 6.8);
    light(c, color, 28, 30, 1.8);
    for (const x of [20, 27, 34, 41]) stripe(c, color, x, 54, 4, 2.5);
  }

  // Render-only close-air support. The swept wing is seen from slightly above.
  function strike(c, color, time, move, flash) {
    shape(c, 'M0 0H10L66 8 76 8 85 11 112 16 95 19 81 20 76 22 18 32H6L23 24 17 24 28 19 41 19 47 16 40 13 26 13 15 8 21 8Z M75 10H79L87 13 78 12.5Z M41 9L58 12 48 12Z M43 23L60 20 51 20Z', 'evenodd');
    for (const side of [-1, 1]) {
      c.save();
      c.translate(28 + side * 2, 16 + side * 5.3);
      shape(c, 'M-4 -2.3H10L19 0 10 2.3H-4Z');
      if (color) {
        const plume = move ? 1 + .14 * sin(48 * time + side) : .46;
        c.translate(-4, 0);
        c.scale(plume, 1);
        c.fillStyle = '#739dff';
        shape(c, 'M0 -2L-18 0 0 2Z');
        c.fillStyle = '#e1f7ff';
        shape(c, 'M0 -1.2L-10 0 0 1.2Z');
        light(c, '#afeaff', 0, 0, 1.65);
      }
      c.restore();
    }
    beacon(c, color, 7, 1.65, time, 1.35);
    beacon(c, color, 14, 30.4, time, 1.35);
    stripe(c, color, 64, 15, 7, 1.7);
    if (flash) light(c, '#ffe49f', 64, 23, flash * 3);
  }

  function engineer(c,color,t,m,f,detail){
    c.save();soldier(c,"rifle",color,t,m,f,detail);c.restore();
    for(const x of [0,4]){
      c.fillRect(x,8,3.4,12);c.fillRect(x+1,6,1.5,2);
      if(color){c.save();c.fillStyle=color;c.fillRect(x,11,3.4,1);c.restore();}
    }
  }
  function listener(c,color,t,m){
    for(const x of [10,24,43,57])wheel(c,x,48,6,m?t*10:0);
    shape(c,"M0 43V29H40L45 26H54L67 38V44Z M46 29H53L60 36H46Z","evenodd");
    c.fillRect(18,15,4,15);stroke(c,1.4,10,29,10,5);
    c.translate(22,15);c.rotate(-.42+.19*sin(t*2));
    shape(c,"M-17 -4Q0 19 17 -4Z");stroke(c,1.4,0,3,0,-11);
    if(color){c.fillStyle=color;c.fillRect(-2,-13,4,3);}
  }
  function aegis(c,color,t,m){
    for(const x of [10,25,49,64])wheel(c,x,45,7,m?t*9:0);
    shape(c,"M1 41V29L9 23H45L49 18H59L73 32V41Z M51 22H58L65 30H51Z","evenodd");
    for(const x of [7,12,17,22])c.fillRect(x,14,3,11);
    c.fillRect(27,13,12,13);
    c.beginPath();c.arc(33,14,10,0,TAU);c.fill();
    c.save();c.translate(33,14);c.rotate(-.52+.11*sin(3*t));
    c.fillRect(0,-4,21,8);c.fillRect(16,-6,6,12);
    if(color){c.fillStyle=color;c.fillRect(20,-4,2,8);c.fillRect(-5,-2,6,4);}
    c.restore();
    if(color){c.fillStyle=color;for(const x of [10,16,22])c.fillRect(x,30,4,2);}
  }
  function interceptor(c,color,t){
    shape(c,"M0 65V57L8 49H16V37H23V20H41V37H50V49H56L64 57V65Z");
    c.beginPath();c.arc(32,20,12,Math.PI,2*Math.PI);c.fill();
    for(const x of [8,13,47,52]){c.fillRect(x,3,4,40);c.fillRect(x-1,6,6,7);}
    if(color){c.fillStyle=color;c.fillRect(23,22,18,2);c.fillRect(30+7*sin(t*4),17,4,3);}
  }
  function convoy(c,color,t,move){
    for(const x of [10,24,55])wheel(c,x,30,7,move?t*10:0);
    shape(c,"M0 26V5L5 1H38L42 5V22H44V7H56L63 17L68 19V26Z M48 10H55L59 17H48Z","evenodd");
    if(color){
      c.fillStyle="#ffd269";
      c.fillRect(4,17,34,2);c.fillRect(63,21,4,2);
      shape(c,"M16 6L23 10L16 14V12H10V8H16Z");
    }
  }
  const models = {
    convoy:[68,37,convoy],
    engineer:[32,36,engineer], listener:[68,54,listener], aegis:[74,52,aegis], interceptor:[64,65,interceptor],
    rifle: [32, 36, soldier], smg: [27, 36, soldier], sniper: [40, 36, soldier],
    rocket: [37, 36, soldier], medic: [26, 36, soldier], heavy: [36, 36, soldier],
    scout: [58, 36, scout], apc: [68, 37, apc], tank: [80, 40, tank],
    flak: [68, 44, flak], howitzer: [84, 49, howitzer], behemoth: [90, 48, behemoth],
    drone: [46, 20, drone], heli: [78, 31, heli], fighter: [74, 28, fighter],
    kamikaze: [60, 26, kamikaze],
    veil:[88,31,veil], maus:[106,50,maus], bomber: [88, 31, bomber], gunship: [90, 36, gunship], airship: [100, 36, airship],
    mine: [60, 56, mine], factory: [64, 56, factory], bunker: [60, 30, bunker],
    tower: [54, 76, tower], sam: [60, 50, sam], cannon: [66, 40, cannon],
    wall: [60, 39, wall], radar: [64, 70, radar], landmine:[54,18,landmine], scrambler:[60,60,scrambler],
    flame: [64, 61, flame], mortar: [64, 40, mortar], missile: [64, 52, missile],
    tesla: [64, 82, tesla], frost: [64, 75, frost], laser: [64, 64, laser],
    rail: [68, 57, railgun], sonic: [64, 75, sonic], flakTower: [64, 63, flakTower],
    inferno: [68, 39, inferno], coil: [68, 49, coil], lancer: [76, 47, lancer],
    breaker: [86, 35, breaker], cryo: [68, 47, cryo], volley: [80, 50, volley],
    fortress: [150, 64, fortress], zeppelin: [140, 56, zeppelin], carrier: [152, 55, carrier],
    storm: [126, 64, storm], support: [124, 56, support], bastion: [134, 55, bastion],
    psychic: [34, 40, psychic], pyro: [38, 37, pyro], grenadier: [30, 38, grenadier],
    hunter: [46, 37, hunter], prismTank: [79, 51, prismTank], apocalypse: [100, 56, apocalypse],
    prism: [64, 78, prism], antitank: [68, 38, antitank], acid: [64, 61, acid],
    jammer: [64, 75, jammer], harpoon: [64, 62, harpoon], battery: [68, 63, battery],
    mortarCrew: [46, 36, mortarCrew], sapper: [30, 36, sapper], ram: [60, 36, ram],
    base: [172, 152, base],
    strike: [112, 32, strike],
  };
  const widths = {};
  const ratios = {};
  for (const [id, [w, h]] of Object.entries(models)) {
    widths[id] = w;
    ratios[id] = h / w;
  }

  function draw(c, id, side, size = widths[id], phase = 0, move = false, flash = 0,
                silhouette = false, ink = '#03060d', aim = undefined, barrel = 0, deck = undefined) {
    const [w, h, render] = models[id];
    // A plain silhouette can also be an animated rim behind another model.
    const color = silhouette ? null : side === 0 ? '#52f5d0' : '#ff6a58';
    c.save();
    c.scale(side === 0 ? size / w : -size / w, size / w);
    c.translate(-w / 2, -h);
    c.strokeStyle = c.fillStyle = ink;
    c.lineCap = 'butt';
    c.lineJoin = 'miter';
    if (render === soldier) soldier(c, id, color, phase, move, flash, size >= 112);
    else if (render === carrier) carrier(c, color, phase, move, flash, deck);
    else render(c, color, phase, move, flash, size >= 112,
      Number.isFinite(aim) ? aim : undefined, barrel);
    c.restore();
  }

  // A small atlas of turbulent billows. Sample the same relief under four
  // temperatures so cooling doesn't replace a puff with a different shape.
  const puffSize=88;
  const clamp01=n=>Math.min(1,Math.max(0,n));
  const smooth=n=>{const x=clamp01(n);return x*x*(3-2*x);};
  const smokeFrames=[];
  let billows;
  function* smokeAtlas() {
    const sheet=globalThis.document?.createElement?.("canvas");
    if(!sheet)return null;
    const n=puffSize;
    sheet.width=n*4;sheet.height=n*2;
    const g=sheet.getContext("2d");
    const image=g?.createImageData?.(sheet.width,sheet.height);
    if(!image?.data)return null;
    const palette=[
      [0x11131f,0x242633,0x454453,0x696675,0xb2a9a4],
      [0x151421,0x36212a,0x60302c,0xb45731,0xffb668],
      [0x3b1c25,0x832917,0xdb4812,0xff9726,0xffe299],
      [0xb3390f,0xfc7617,0xffc541,0xffefa5,0xfffdeb]
    ];
    // Stable, tileable noise. Turbulence distorts both the silhouette and
    // the surface normals that catch the moonlight above the fire.
    const noise=new Float32Array(4096);
    let seed=471;
    for(let i=0;i<noise.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      noise[i]=seed/2147483648-1;
    }
    const sample=(x,y)=>noise[(x&63)+((y&63)<<6)];
    function field(x,y) {
      const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);
      return (sample(i,j)*(1-u)+sample(i+1,j)*u)*(1-v)
        +(sample(i,j+1)*(1-u)+sample(i+1,j+1)*u)*v;
    }
    const height=new Float32Array(n*n);
    for(let row=0;row<2;row++){
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        if(x===0 && y%4===0)yield;
        const u=(x+.5)*2/n-1,v=(y+.5)*2/n-1;
        let a=u*2.65+row*17,b=v*2.65+9;
        const dx=field(a,b),dy=field(a+16,b+31);
        a+=dx*.22;b+=dy*.22;
        const f=field(a,b)*.29+field(a*2,b*2)*.13+field(a*4,b*4)*.058+
          field(a*8,b*8)*.021+field(a*16,b*16)*.009;
        const d=1-u*u-v*v;
        height[y*n+x]=d-.28+f*.88;
      }
      for(let y=2;y<n-2;y++)for(let x=2;x<n-2;x++){
        if(x===2 && y%4===0)yield;
        const i=y*n+x,h=height[i];
        if(h<=0)continue;
        const dx=(height[i+2]-height[i-2])*3.25,dy=(height[i+2*n]-height[i-2*n])*3.25;
        const lighting=(.85*dy+.52*dx)/Math.sqrt(1+dx*dx+dy*dy);
        const shade=clamp01(.24+.4*h+.49*lighting);
        const k=Math.min(3,Math.floor(shade*4)),f=shade*4-k;
        const alpha=255*smooth(h/.43)*smooth((n/2-Math.max(Math.abs(x-n/2),Math.abs(y-n/2)))/7);
        for(let t=0;t<4;t++){
          const p=4*((y+row*n)*sheet.width+x+t*n);
          const a=palette[t][k],b=palette[t][k+1];
          for(let j=0;j<3;j++){
            const shift=16-8*j;
            image.data[p+j]=((a>>shift)&255)*(1-f)+((b>>shift)&255)*f;
          }
          image.data[p+3]=alpha;
        }
      }
    }
    g.putImageData(image,0,0);
    return sheet;
  }

  // Prepare the noise texture over several idle slices on the menu. Keep the
  // animation frames lazy, and finish synchronously if a blast occurs first.
  const atlasJob=smokeAtlas();
  function prepareSmoke(deadline) {
    const until=deadline?performance.now()+2:Infinity;
    while(billows===undefined) {
      const next=atlasJob.next();
      if(next.done)billows=next.value;
      else if(deadline && (performance.now()>=until || deadline.timeRemaining()<2)){
        requestIdleCallback(prepareSmoke);
        return;
      }
    }
  }
  globalThis.requestIdleCallback?.(prepareSmoke);

  function puff(c,x,y,w,h,turn,heat,opacity,variant) {
    if(opacity<=.005)return;
    const tone=clamp01(heat)*3,base=Math.floor(tone),mix=tone-base;
    c.save();
    c.translate(x,y);
    c.rotate(turn);
    c.globalAlpha*=clamp01(opacity);
    if(billows) {
      const r=(variant&1)*puffSize;
      c.drawImage(billows,base*puffSize,r,puffSize,puffSize,-w,-h,2*w,2*h);
      if(mix>.01){
        c.globalAlpha*=mix;
        c.drawImage(billows,(base+1)*puffSize,r,puffSize,puffSize,-w,-h,2*w,2*h);
      }
    } else {
      c.fillStyle=["#494555","#893827","#f9791b","#ffe28d"][Math.round(tone)];
      c.beginPath();c.ellipse(0,0,w*.8,h*.8,0,0,TAU);c.fill();
    }
    c.restore();
  }

  function mushroom(c,t) {
    const rise=1-Math.exp(-3.8*t);
    const bloom=1-Math.exp(-6.5*t);
    const w=10+32*bloom+5*t,h=7+58*rise+t*16;
    const roll=t*5.4,drift=7*t*t;
    const heat=1-smooth((t-.09)/.63);
    // The stem accelerates upward. Faster gas in the middle feeds the
    // rolling underside of the cap, cooler wisps peel off at the sides.
    for(let i=0;i<17;i++){
      const p=(i/17+t*1.1)%1, phase=i*2.4+roll;
      const r=5+6*bloom+11*(2*p-1)**2;
      const x=p*drift+sin(phase)*r*.47+2*sin(p*9+t*7);
      const y=-p*h-4;
      const light=heat*(.5+.22*cos(phase)+.16*p);
      const alpha=smooth(p*9)*smooth((1-p)*7)*(1-smooth((t-.53)/.43)*(1-p));
      puff(c,x,y,r,r*1.24,phase*.54,light,alpha,i);
    }
    if(heat>.04)for(let i=0;i<6;i++){
      const p=(i/6+t*1.55)%1;
      puff(c,p*drift+sin(i*4+t*10)*3,-p*h-6,4+3*heat,9+p*8,sin(roll+i)*.27,
        heat*.82+.18,heat*smooth(p*8)*smooth((1-p)*5),i);
    }

    // A boiling central dome with an outward-rolling torus. Start at the
    // far rim so lobes along the near edge cast a ragged shadow on the fire.
    const cap=-h;
    puff(c,drift,cap-w*.13,w*1.07,w*.66,-.06,heat*.7,1,0);
    for(let i=0;i<15;i++){
      const a=i*2.4,r=w*(.23+.12*sin(i*29)+.16);
      const x=drift+w*cos(a)*.61;
      const y=cap-w*(.1+.34*Math.abs(sin(a)))+w*.08*cos(roll+i*4);
      puff(c,x,y,r,r*.93,a+sin(a)*roll*.38,heat*(.42+.32*cos(i*9-roll)),.92,i);
    }
    for(let i=0;i<22;i++){
      const a=TAU*(i+.31)/22+Math.PI;
      const spin=roll+i*.87;
      const band=w*(.67+.13*sin(spin));
      const r=w*(.32+.07*sin(i*4.58)+.02*cos(spin));
      const x=drift+cos(a)*band;
      const y=cap+w*(.05+.14*sin(a)+.14*cos(spin));
      const light=heat*(.49+.27*cos(spin)+.1*sin(a));
      puff(c,x,y,r*1.25,r,cos(a)*roll*.68+i*.73,light,.95,i);
    }
    for(let i=0;i<9;i++){
      const p=(i-4)/4, a=i*2.1+roll;
      const x=drift+w*(p*.72+.035*sin(a)),y=cap+w*(.22-.13*p*p+.055*cos(a));
      puff(c,x,y,w*.25,w*.18,p*roll*.4,heat*(.86+.12*sin(a)),.9-.48*Math.abs(p),i);
    }
    if(heat>.02) {
      c.save();
      c.globalCompositeOperation="lighter";
      c.globalAlpha*=.55*heat;
      Scenery.glow(c,drift,cap+w*.2,w*.82,"#ff7823");
      c.restore();
    }
  }

  // All simultaneous blasts share at most 29 lazily drawn 30 Hz frames
  // (under 9 MiB of pixels). Shock waves, embers and dust remain per event.
  function cloudFrame(age) {
    const index=Math.floor(age*30+.00001);
    if(smokeFrames[index])return smokeFrames[index];
    if(billows===undefined)prepareSmoke();
    if(!billows)return null;
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=280;
    const ctx=canvas.getContext("2d");
    ctx.setTransform(2,0,0,2,140,240);
    mushroom(ctx,index/30);
    smokeFrames[index]=canvas;
    return canvas;
  }

  function chargeCloud(c,e,age,altitude=e.y,radius=95) {
    if(age<0 || age>=.96)return;
    const {glow}=Scenery;
    const jet=e.ram || e.id==="kamikaze";
    const airborne=jet && altitude>18;
    const size=jet?radius/81:e.id==="ram"?1.18:1;
    const frame=cloudFrame(age);
    const fade=1-smooth((age-.45)/.51);
    const seed=e.seq??0;
    c.save();
    c.translate(e.x,jet?-altitude:-2);
    c.scale(size,size);
    if(age<.33) {
      const p=age/.33,r=81*(1-(1-p)**3);
      c.globalAlpha=(1-p)**2;
      glow(c,0,-9,68,"#ff9623");
      c.beginPath();c.ellipse(0,0,r,2+(airborne?.61:.11)*r,0,0,TAU);
      c.strokeStyle="#ffe29c";c.lineWidth=1.2+2*(1-p);c.stroke();
    }
    c.globalAlpha=fade;
    if(!airborne)for(let i=-5;i<=5;i++){
      const p=i/5,r=1-Math.exp(-age*7);
      const x=p*(12+45*r),y=-3-r*(4+3*sin(i+seed));
      puff(c,x,y,9+10*r,6+4*r,p*.23,Math.max(0,.74-1.6*age)-Math.abs(p)*.4,.73,i+seed);
    }
    c.save();
    c.scale(seed%2?1:-1,1);
    if(frame)c.drawImage(frame,-70,-120,140,140);
    else mushroom(c,age);
    c.restore();

    // The initial incandescent core collapses into the darkening column.
    if(age<.24) {
      const flash=1-smooth(age/.24),r=11+16*sin(Math.PI*age/.24);
      c.save();
      c.globalAlpha=flash;
      glow(c,0,-10,r*2.1,"#ffb52b");
      c.globalCompositeOperation="lighter";
      glow(c,0,-10,r*1.08,"#fff6cb");
      for(let i=0;i<3;i++){
        const a=seed+i*TAU/3;
        puff(c,r*.25*cos(a),-11+r*.21*sin(a),r*.76,r*.58,a,1,.74,i);
      }
      c.restore();
    }
    // Fragments cool and fall under gravity. Airbursts eject in all
    // directions. Dust and ground strikes end at the road.
    for(let i=0;i<15;i++){
      const a=airborne?seed+i*2.4:Math.PI*(i+.45)/15;
      const speed=100+55*sin(seed+i*7.1),t=age;
      const x=cos(a)*speed*t,y=-sin(a)*speed*t+116*t*t;
      if(y>(airborne?altitude/size:2))continue;
      const tail=.041*(1-t);
      c.globalAlpha=fade*(.72+.28*sin(i+age*39));
      c.strokeStyle=i%3?"#ffae4a":"#fff4b7";
      stroke(c,1.6-t,x-cos(a)*speed*tail,y+(sin(a)*speed-t*232)*tail,x,y);
    }
    c.restore();
  }

  globalThis.Art = Object.freeze({ draw, chargeCloud, widths: Object.freeze(widths), ratios: Object.freeze(ratios) });
})();
