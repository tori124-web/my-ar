let img;
let buf;
let grain;
let dotLayer;
let codeLayer;
let gridLayer;
let drops = [];
let cobb = [];
let specks = [];
let t = 0;
let order = 0;
let deep = 0;
let iw, ih, x0, y0;
let showGuide = false;
let mxs = -1000;
let mys = -1000;
let speedS = 0;
let lastDropX = -1000;
let lastDropY = -1000;
let gw, gh;

// 手機比較不卡：12。想更細緻可改回 8，太卡可改 16
const STEP = 12;

// X 光圖左右各留的邊距（佔畫布寬度的比例，約一根手指）
const SIDE_MARGIN = 0.15;

// 按住時背景變深的速度（越小越慢）與深度（越大越深）
const DEEP_SPEED = 0.015;
const DEEP_AMOUNT = 80;

// AR 用固定尺寸（9:16）。想更順就調小，例如 450×800
function reelsSize() {
  return [540, 960];
}

function placeCanvas(c) {}

// 把螢幕上的觸控／滑鼠座標換算成畫布座標
// （因為畫布在網頁上被拉成滿版，但實際尺寸是 540×960）
function toCanvas() {
  let cv = document.querySelector('canvas.p5Canvas');
  if (!cv) return { x: -1000, y: -1000, present: false };
  let r = cv.getBoundingClientRect();
  let px = (mouseX / r.width) * width;
  let py = (mouseY / r.height) * height;
  let present = mouseX > 0 || mouseY > 0;
  return { x: px, y: py, present: present };
}

let spinePts = [0.535, 0.511, 0.451, 0.405, 0.394, 0.430, 0.468, 0.528, 0.570, 0.535, 0.475];

function spineX(v) {
  v = constrain(v, 0, 1);
  let n = spinePts.length - 1;
  let f = v * n;
  let i = min(floor(f), n - 1);
  let u = f - i;
  let p0 = spinePts[max(i - 1, 0)];
  let p1 = spinePts[i];
  let p2 = spinePts[i + 1];
  let p3 = spinePts[min(i + 2, n)];
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u
  );
}

function spX(v) {
  return x0 + spineX(v) * iw;
}

function spY(v) {
  return y0 + v * ih;
}

function tilt(v) {
  let h = 0.01;
  let dx = (spineX(v + h) - spineX(v - h)) / (2 * h) * iw;
  return atan2(dx, ih);
}

function wrap(d) {
  while (d > PI) d -= TWO_PI;
  while (d < -PI) d += TWO_PI;
  return d;
}

function lineX(px, py, dx, dy, qx, qy, ex, ey) {
  let cr = dx * ey - dy * ex;
  if (abs(cr) < 0.02) return null;
  let s = ((qx - px) * ey - (qy - py) * ex) / cr;
  return { x: px + s * dx, y: py + s * dy };
}

function arcPoints(cx, cy, pa, pb, r) {
  let a1 = atan2(pa.y - cy, pa.x - cx);
  let a2 = atan2(pb.y - cy, pb.x - cx);
  let diff = wrap(a2 - a1);
  if (abs(diff) > HALF_PI) diff -= Math.sign(diff) * PI;
  let pts = [];
  for (let k = 0; k <= 24; k++) {
    let ang = a1 + diff * k / 24;
    pts.push({ x: cx + cos(ang) * r, y: cy + sin(ang) * r });
  }
  return pts;
}

// X 光圖縮小、置中，左右留邊
function layout() {
  let maxW = width * (1 - SIDE_MARGIN * 2);
  let s = min(maxW / img.width, height / img.height);
  iw = img.width * s;
  ih = img.height * s;
  x0 = (width - iw) / 2;
  y0 = (height - ih) / 2;
  makeSpace();
  computeCobb();
}

function makeSpace() {
  gw = ceil(width / STEP);
  gh = ceil(height / STEP);
  buf = createImage(gw, gh);

  grain = new Float32Array(gw * gh);
  for (let i = 0; i < grain.length; i++) grain[i] = random(-7, 7);

  makeDots();
  makeCode();
  makeGrid();
}

/* ------------------------------------------------------------
   靜態材質層（純灰階）
   水彩髒污 + 垂直色帶 + 紙張顆粒 + 纖維 + 手繪圖表
   （墨點是可互動粒子；小字另外畫在 X 光圖前面）
------------------------------------------------------------ */
function makeDots() {
  dotLayer = createGraphics(width, height);
  dotLayer.pixelDensity(1);
  dotLayer.clear();
  let ctx = dotLayer.drawingContext;

  texStains(ctx);
  texBands(ctx);
  texGrain(ctx);
  texFibers(ctx);
  texSketch(ctx);
  texSpeckle();
}

// 水彩暈染的大塊深淺污漬
function texStains(ctx) {
  let count = floor(width * height / 45000) + 8;
  for (let i = 0; i < count; i++) {
    let x = random(width);
    let y = random(height);
    let r = random(60, 260);
    let dark = random() < 0.6;
    let a = random(0.08, 0.2);
    let g = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (dark) {
      g.addColorStop(0, 'rgba(18,18,18,' + a + ')');
      g.addColorStop(0.7, 'rgba(18,18,18,' + a * 0.5 + ')');
      g.addColorStop(1, 'rgba(18,18,18,0)');
    } else {
      g.addColorStop(0, 'rgba(228,228,228,' + a * 0.9 + ')');
      g.addColorStop(1, 'rgba(228,228,228,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

// 垂直流痕色帶
function texBands(ctx) {
  for (let x = 0; x < width; x += 3) {
    let col = noise(x * 0.012 + 200, 5);
    let colFine = noise(x * 0.12 + 300, 9);
    for (let y = 0; y < height; y += 8) {
      let m = noise(x * 0.004 + 400, y * 0.0035);
      let a = pow(col, 1.6) * m * 0.34 * (0.6 + colFine * 0.7);
      if (a < 0.02) continue;
      ctx.fillStyle = 'rgba(14,14,14,' + a + ')';
      ctx.fillRect(x, y, 3, 8);
    }
  }
  for (let x = 0; x < width; x += 3) {
    let col = noise(x * 0.02 + 700, 3);
    if (col < 0.58) continue;
    let a = (col - 0.58) * 0.6;
    ctx.fillStyle = 'rgba(232,232,232,' + a + ')';
    ctx.fillRect(x, 0, 3, height);
  }
}

// 每個像素的紙張顆粒
function texGrain(ctx) {
  let tmp = document.createElement('canvas');
  tmp.width = width;
  tmp.height = height;
  let tctx = tmp.getContext('2d');
  let id = tctx.createImageData(width, height);
  let d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    let r = Math.random() * 2 - 1;
    let c = r > 0 ? 255 : 0;
    d[i] = c;
    d[i + 1] = c;
    d[i + 2] = c;
    d[i + 3] = Math.pow(Math.abs(r), 2.4) * 70;
  }
  tctx.putImageData(id, 0, 0);
  ctx.drawImage(tmp, 0, 0);
}

// 紙張纖維
function texFibers(ctx) {
  let count = floor(width * height / 700);
  ctx.lineWidth = 0.6;
  for (let i = 0; i < count; i++) {
    let x = random(width);
    let y = random(height);
    let a = random(TWO_PI);
    let l = random(6, 26);
    let cx = x + cos(a + 0.6) * l * 0.5;
    let cy = y + sin(a + 0.6) * l * 0.5;
    ctx.strokeStyle = random() < 0.5
      ? 'rgba(255,255,255,' + random(0.05, 0.16) + ')'
      : 'rgba(10,10,10,' + random(0.06, 0.2) + ')';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cx, cy, x + cos(a) * l, y + sin(a) * l);
    ctx.stroke();
  }
}

// 手繪圖表、節點網絡、小拼貼
function texSketch(ctx) {
  let W = width;
  let H = height;
  let frames = [
    [0.04, 0.07, 0.36, 0.30],
    [0.60, 0.09, 0.36, 0.38],
    [0.05, 0.64, 0.42, 0.22],
    [0.58, 0.70, 0.22, 0.20]
  ];
  for (let fr of frames) {
    sketchFrame(ctx, fr[0] * W, fr[1] * H, fr[2] * W, fr[3] * H);
  }

  sketchNodes(ctx, W * 0.46, H * 0.22, min(W, H) * 0.09);
  sketchNodes(ctx, W * 0.50, H * 0.56, min(W, H) * 0.07);
  sketchNodes(ctx, W * 0.10, H * 0.52, min(W, H) * 0.05);

  // 小拼貼方塊
  for (let i = 0; i < 6; i++) {
    let w = random(40, 110);
    let h = random(36, 90);
    let x = random(W - w);
    let y = random(H - h);
    let g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(30,30,30,0.55)');
    g.addColorStop(0.55, 'rgba(130,130,130,0.38)');
    g.addColorStop(1, 'rgba(26,26,26,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(235,235,235,0.35)';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(x, y, w, h);
  }
}

function sketchFrame(ctx, fx, fy, fw, fh) {
  let g = max(10, fw / 28);
  let off = random(100);

  // 外框與格線
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = 'rgba(215,215,215,0.34)';
  ctx.strokeRect(fx, fy, fw, fh);
  ctx.beginPath();
  for (let x = fx + g; x < fx + fw; x += g) {
    ctx.moveTo(x, fy);
    ctx.lineTo(x, fy + fh);
  }
  for (let y = fy + g; y < fy + fh; y += g) {
    ctx.moveTo(fx, y);
    ctx.lineTo(fx + fw, y);
  }
  ctx.stroke();

  // 刻度
  ctx.strokeStyle = 'rgba(225,225,225,0.5)';
  ctx.beginPath();
  for (let x = fx; x <= fx + fw; x += g / 2) {
    ctx.moveTo(x, fy);
    ctx.lineTo(x, fy - 5);
  }
  for (let y = fy; y <= fy + fh; y += g / 2) {
    ctx.moveTo(fx, y);
    ctx.lineTo(fx - 5, y);
  }
  ctx.stroke();

  // 曲線族
  for (let c = 0; c < 8; c++) {
    ctx.strokeStyle = c % 2 === 0 ? 'rgba(16,16,16,0.55)' : 'rgba(220,220,220,0.5)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let i = 0; i <= 70; i++) {
      let u = i / 70;
      let env = exp(-pow((u - 0.55) / 0.3, 2));
      let h = (0.08 + env * (0.5 + 0.4 * noise(u * 2.6 + c * 0.2 + off, c * 0.6))) * (0.65 + c * 0.05);
      let x = fx + u * fw;
      let y = fy + fh - h * fh;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function sketchNodes(ctx, cx, cy, R) {
  let pts = [];
  for (let i = 0; i < 9; i++) {
    let a = random(TWO_PI);
    let r = R * sqrt(random());
    pts.push({ x: cx + cos(a) * r, y: cy + sin(a) * r });
  }
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = 'rgba(220,220,220,0.42)';
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    for (let k = 0; k < 2; k++) {
      let j = floor(random(pts.length));
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[j].x, pts[j].y);
    }
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(238,238,238,0.7)';
  for (let p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.4, 0, TWO_PI);
    ctx.fill();
  }
}

// 墨點：只產生粒子資料，實際繪製在 drawSpecks()（數量少、尺寸小）
function texSpeckle() {
  specks = [];
  for (let c = 0; c < 6; c++) {
    let cx = random(width);
    let cy = random(height);
    let spread = random(40, 160);
    let n = floor(random(40, 110));
    for (let i = 0; i < n; i++) {
      let x = cx + randomGaussian() * spread;
      let y = cy + randomGaussian() * spread;
      let r = 0.3 + pow(random(), 3) * 1.4;
      specks.push({ hx: x, hy: y, x: x, y: y, r: r, ph: random(TWO_PI), fs: random(0.4, 1.2) });
    }
  }
  for (let i = 0; i < 14; i++) {
    let x = random(width);
    let y = random(height);
    let r = 0.8 + pow(random(), 2) * 1.6;
    specks.push({ hx: x, hy: y, x: x, y: y, r: r, ph: random(TWO_PI), fs: random(0.4, 1.2) });
  }
}

// 左上小字：獨立一層，畫在 X 光圖前面（字更小）
function makeCode() {
  codeLayer = createGraphics(width, height);
  codeLayer.pixelDensity(1);
  codeLayer.clear();
  let ctx = codeLayer.drawingContext;
  let lines = [
    'A Scoliotic Patient',
    '//experimental',
    '//2015-11-04',
    '"TSPINE"',
    '"TSPINE"',
    '"HIP"',
    '"HIP"',
    'without corset',
    'patient 00868717',
    '  2015: 2016 ',
    '  2020: 2021',
  ];
  ctx.font = '7px monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i++) {
    let y = 14 + i * 9;
    if (y > height - 40) break;
    ctx.fillText(lines[i], 12, y);
  }
}

// 按住時出現的黑色細格線
function makeGrid() {
  gridLayer = createGraphics(width, height);
  gridLayer.pixelDensity(1);
  gridLayer.clear();
  let cell = 30;
  gridLayer.strokeWeight(0.5);
  gridLayer.stroke(0, 140);
  for (let x = 0; x <= width; x += cell) gridLayer.line(x, 0, x, height);
  for (let y = 0; y <= height; y += cell) gridLayer.line(0, y, width, y);
  gridLayer.strokeWeight(0.9);
  gridLayer.stroke(0, 190);
  for (let x = 0; x <= width; x += cell * 5) gridLayer.line(x, 0, x, height);
  for (let y = 0; y <= height; y += cell * 5) gridLayer.line(0, y, width, y);
}

function computeCobb() {
  cobb = [];
  let vs = [];
  let th = [];
  for (let v = 0.03; v <= 0.97; v += 0.01) {
    vs.push(v);
    th.push(tilt(v));
  }

  let ext = [];
  let W = 5;
  for (let i = W; i < vs.length - W; i++) {
    let isMax = true;
    let isMin = true;
    for (let j = i - W; j <= i + W; j++) {
      if (th[j] > th[i]) isMax = false;
      if (th[j] < th[i]) isMin = false;
    }
    if ((isMax || isMin) && (ext.length === 0 || vs[i] - ext[ext.length - 1].v > 0.05)) {
      ext.push({ v: vs[i], th: th[i] });
    }
  }
  if (ext.length < 2) {
    ext = [{ v: 0.05, th: tilt(0.05) }, { v: 0.95, th: tilt(0.95) }];
  }

  let half = iw * 0.3;
  let vw = iw * 0.045;

  for (let i = 0; i < ext.length - 1; i++) {
    let a = ext[i];
    let b = ext[i + 1];
    let P1 = { x: spX(a.v), y: spY(a.v) };
    let P2 = { x: spX(b.v), y: spY(b.v) };
    let mv = (a.v + b.v) / 2;
    let M = { x: spX(mv), y: spY(mv) };
    let sx = ((P1.x + P2.x) / 2 - M.x) >= 0 ? 1 : -1;

    let E1 = { x: cos(a.th), y: -sin(a.th) };
    let E2 = { x: cos(b.th), y: -sin(b.th) };
    let T1 = { x: sin(a.th), y: cos(a.th) };
    let T2 = { x: sin(b.th), y: cos(b.th) };

    let End1 = { x: P1.x + sx * half * E1.x, y: P1.y + sx * half * E1.y };
    let End2 = { x: P2.x + sx * half * E2.x, y: P2.y + sx * half * E2.y };

    let L = lineX(P1.x, P1.y, E1.x, E1.y, P2.x, P2.y, E2.x, E2.y);
    if (L) {
      let side1 = (L.x - P1.x) * sx * E1.x + (L.y - P1.y) * sx * E1.y;
      let side2 = (L.x - P2.x) * sx * E2.x + (L.y - P2.y) * sx * E2.y;
      if (side1 > 0 || side2 > 0 || dist(L.x, L.y, P1.x, P1.y) > iw * 1.6) L = null;
    }

    let start1 = L ? L : { x: P1.x - sx * half * E1.x, y: P1.y - sx * half * E1.y };
    let start2 = L ? L : { x: P2.x - sx * half * E2.x, y: P2.y - sx * half * E2.y };

    let Q = lineX(End1.x, End1.y, T1.x, T1.y, End2.x, End2.y, T2.x, T2.y);
    if (Q && dist(Q.x, Q.y, End1.x, End1.y) > iw * 2) Q = null;

    let item = {
      P1: P1, P2: P2, End1: End1, End2: End2,
      start1: start1, start2: start2,
      L: L, Q: Q,
      arcL: [], arcQ: [], sq1: null, sq2: null,
      dots: []
    };

    if (L) {
      let r = min(iw * 0.14, dist(L.x, L.y, P1.x, P1.y) * 0.6, dist(L.x, L.y, P2.x, P2.y) * 0.6);
      item.arcL = arcPoints(L.x, L.y, P1, P2, r);
    }
    if (Q) {
      let r = iw * 0.1;
      item.arcQ = arcPoints(Q.x, Q.y, End1, End2, r);
      item.qext1 = { x: Q.x + (Q.x - End1.x) * 0.12, y: Q.y + (Q.y - End1.y) * 0.12 };
      item.qext2 = { x: Q.x + (Q.x - End2.x) * 0.12, y: Q.y + (Q.y - End2.y) * 0.12 };

      let s = 14;
      let mk = function (E, End, sxv) {
        let ax = -sxv * E.x;
        let ay = -sxv * E.y;
        let bl = dist(Q.x, Q.y, End.x, End.y) + 0.001;
        let bx = (Q.x - End.x) / bl;
        let by = (Q.y - End.y) / bl;
        return [
          { x: End.x + ax * s, y: End.y + ay * s },
          { x: End.x + ax * s + bx * s, y: End.y + ay * s + by * s },
          { x: End.x + bx * s, y: End.y + by * s }
        ];
      };
      item.sq1 = mk(E1, End1, sx);
      item.sq2 = mk(E2, End2, sx);
    }

    item.dots = [
      { x: P1.x - vw * E1.x, y: P1.y - vw * E1.y },
      { x: P1.x + vw * E1.x, y: P1.y + vw * E1.y },
      { x: P2.x - vw * E2.x, y: P2.y - vw * E2.y },
      { x: P2.x + vw * E2.x, y: P2.y + vw * E2.y }
    ];

    cobb.push(item);
  }
}

async function setup() {
  pixelDensity(1);
  let s = reelsSize();
  createCanvas(s[0], s[1]);
  img = await loadImage('xray.jpg.jpg');
  img.filter(GRAY);
  layout();
}

function keyPressed() {
  if (key === 'd' || key === 'D') showGuide = !showGuide;
}

function mousePressed() {
  let m = toCanvas();
  if (m.present) drops.push({ x: m.x, y: m.y, age: 0, life: 150 });
}

function pushAway(px, py, amount) {
  let m = toCanvas();
  let dx = px - m.x;
  let dy = py - m.y;
  let d = sqrt(dx * dx + dy * dy) + 0.001;
  if (d < 160) {
    let f = (1 - d / 160) * amount;
    return [px + (dx / d) * f, py + (dy / d) * f];
  }
  return [px, py];
}

function updateMouse() {
  let m = toCanvas();
  let present = m.present;
  let tx = present ? m.x : -1000;
  let ty = present ? m.y : -1000;
  let px = mxs;
  let py = mys;
  mxs = lerp(mxs, tx, 0.12);
  mys = lerp(mys, ty, 0.12);
  let sp = dist(mxs, mys, px, py);
  if (sp > 200) sp = 0;
  speedS = lerp(speedS, sp, 0.1);

  if (present && dist(m.x, m.y, lastDropX, lastDropY) > 70) {
    drops.push({ x: m.x, y: m.y, age: 0, life: 110 });
    lastDropX = m.x;
    lastDropY = m.y;
    if (drops.length > 10) drops.shift();
  }
  for (let d of drops) d.age++;
  drops = drops.filter(function (d) { return d.age < d.life; });
}

function updateField() {
  buf.loadPixels();
  let px = buf.pixels;
  let tt = t * 0.6;
  let calm = 1 - order * 0.5;
  let swirl = constrain((1.1 + speedS * 0.12) * calm, 0, 3.2);
  let halfW = width / 2;
  let halfH = height / 2;

  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      let x = i * STEP;
      let y = j * STEP;
      let wx = x;
      let wy = y;

      let dx = x - mxs;
      let dy = y - mys;
      let f = exp(-(dx * dx + dy * dy) / (2 * 170 * 170));
      if (f > 0.002) {
        let ang = f * swirl;
        let c = cos(ang);
        let s = sin(ang);
        wx = mxs + dx * c - dy * s;
        wy = mys + dx * s + dy * c;
      }

      let ring = 0;
      for (let k = 0; k < drops.length; k++) {
        let dr = drops[k];
        let ddx = x - dr.x;
        let ddy = y - dr.y;
        let dd = sqrt(ddx * ddx + ddy * ddy) + 0.001;
        let kk = dd - dr.age * 5;
        let w = exp(-kk * kk / 1800) * (1 - dr.age / dr.life);
        wx += ddx / dd * w * 45;
        wy += ddy / dd * w * 45;
        ring += w;
      }

      let n = noise(wx * 0.0021 + 3.1, wy * 0.0021, tt) * 0.7 + noise(wx * 0.0055, wy * 0.0055 + 20, tt * 1.3) * 0.3;
      let n3 = noise(wx * 0.014, wy * 0.014, 7 + tt * 0.5);
      let band = noise(wx * 0.011 + 50, wy * 0.0014 + 10, tt * 0.8);
      let rim = exp(-pow((n - 0.5) * 8, 2));
      let soft = 0.5 + 0.5 * sin((n - 0.5) * 20);

      let g = 165
        - n * 80
        - (band - 0.5) * 70
        - rim * 26
        + soft * soft * 10
        + (n3 - 0.5) * 26
        + grain[j * gw + i]
        + f * 22
        + ring * 40;

      // 按住時：慢慢變深，水彩的明暗對比也變明顯
      g -= deep * DEEP_AMOUNT;
      g = 128 + (g - 128) * (1 + deep * 0.5);

      let vx = (x - halfW) / halfW;
      let vy = (y - halfH) / halfH;
      let vg = constrain(1 - (0.35 + deep * 0.45) * (vx * vx + vy * vy), 0.15, 1);
      g = constrain(g * vg, 0, 255);

      let o = (j * gw + i) * 4;
      px[o] = g;
      px[o + 1] = g;
      px[o + 2] = g;
      px[o + 3] = 255;
    }
  }
  buf.updatePixels();
}

function drawSpecks() {
  let ctx = drawingContext;
  let calm = 1 - order * 0.85;

  for (let s of specks) {

    let tx = s.hx + sin(t * 0.8 * s.fs + s.ph) * 2.5 * calm;
    let ty = s.hy + cos(t * 0.6 * s.fs + s.ph * 1.3) * 2.5 * calm;

    let tw = 0.5 + 0.5 * sin(t * 1.5 * s.fs + s.ph);
    let a = pow(tw, 1.6) * 0.65;

    let dx = tx - mxs;
    let dy = ty - mys;
    let d2 = dx * dx + dy * dy;
    let f = exp(-d2 / (2 * 110 * 110));
    if (f > 0.002) {
      let d = sqrt(d2) + 0.001;
      tx += dx / d * f * 10;
      ty += dy / d * f * 10;
      a += f * 0.2;
    }
    for (let k = 0; k < drops.length; k++) {
      let dr = drops[k];
      let ddx = tx - dr.x;
      let ddy = ty - dr.y;
      let dd = sqrt(ddx * ddx + ddy * ddy) + 0.001;
      let kk = dd - dr.age * 5;
      if (abs(kk) > 60) continue;
      let w = exp(-kk * kk / 1800) * (1 - dr.age / dr.life);
      tx += ddx / dd * w * 12;
      ty += ddy / dd * w * 12;
    }
    s.x += (tx - s.x) * 0.08;
    s.y += (ty - s.y) * 0.08;

    a *= calm;
    if (a < 0.02) continue;

    ctx.fillStyle = 'rgba(8,8,8,' + a.toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, TWO_PI);
    ctx.fill();
  }
}

// 脊椎線段延伸到畫布上下邊時用的範圍（以 X 光圖高度為單位）
function spineRange() {
  let vTop = -y0 / ih - 0.02;
  let vBot = (height - y0) / ih + 0.02;
  return [vTop, vBot];
}

function drawGlow() {
  let ctx = drawingContext;
  let breath = 0.75 + 0.25 * sin(t * 2.2);
  let rg = spineRange();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let vv = rg[0]; vv <= rg[1] + 0.001; vv += 0.025) {
    let x = spX(vv);
    let y = spY(vv);
    let r = iw * 0.55;
    let g = ctx.createRadialGradient(x, y, 0, x, y, r);
    let a = 0.05 * breath;
    g.addColorStop(0, 'rgba(238,238,238,' + a + ')');
    g.addColorStop(0.45, 'rgba(215,215,215,' + a * 0.4 + ')');
    g.addColorStop(1, 'rgba(205,205,205,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

function seg(ax, ay, bx, by, e) {
  line(ax, ay, ax + (bx - ax) * e, ay + (by - ay) * e);
}

function drawPoly(pts) {
  beginShape();
  for (let p of pts) vertex(p.x, p.y);
  endShape();
}

function drawCobb() {
  if (order < 0.03) return;
  let e = order * order * (3 - 2 * order);
  let al = 235 * order;

  for (let c of cobb) {
    stroke(255, 150, 60, al * 0.55);
    strokeWeight(1.2);
    seg(c.P1.x - iw * 0.28, c.P1.y, c.P1.x + iw * 0.28, c.P1.y, e);
    seg(c.P2.x - iw * 0.28, c.P2.y, c.P2.x + iw * 0.28, c.P2.y, e);

    stroke(205, 225, 255, al);
    strokeWeight(1.4);
    seg(c.P1.x, c.P1.y, c.start1.x, c.start1.y, e);
    seg(c.P1.x, c.P1.y, c.End1.x, c.End1.y, e);
    seg(c.P2.x, c.P2.y, c.start2.x, c.start2.y, e);
    seg(c.P2.x, c.P2.y, c.End2.x, c.End2.y, e);

    strokeWeight(1);
    noFill();
    if (c.Q) {
      seg(c.End1.x, c.End1.y, c.qext1.x, c.qext1.y, e);
      seg(c.End2.x, c.End2.y, c.qext2.x, c.qext2.y, e);
      stroke(205, 225, 255, al * 0.9);
      drawPoly(c.arcQ);
      stroke(205, 225, 255, al * 0.6);
      drawPoly(c.sq1);
      drawPoly(c.sq2);
    }
    if (c.L) {
      stroke(205, 225, 255, al * 0.9);
      drawPoly(c.arcL);
    }

    noStroke();
    fill(255, 90, 60, al);
    for (let d of c.dots) circle(d.x, d.y, 7);
  }
}

function draw() {
  if (!img || !buf) return;

  let target = mouseIsPressed ? 1 : 0;
  order = lerp(order, target, 0.05);
  deep = lerp(deep, target, DEEP_SPEED);
  t += 0.008 * (1 - order * 0.8);

  updateMouse();
  updateField();

  background(0);
  image(buf, 0, 0, width, height);
  image(dotLayer, 0, 0);
  drawSpecks();

  if (order > 0.02) {
    tint(255, 255 * order);
    image(gridLayer, 0, 0);
    noTint();
  }

  tint(255, 215);
  image(img, x0, y0, iw, ih);
  noTint();

  // 左上小字：畫在 X 光圖前面
  image(codeLayer, 0, 0);

  drawGlow();

  // 脊椎絲帶：從畫布上緣延伸到下緣
  let rg = spineRange();
  let span = rg[1] - rg[0];
  let ribbons = 5;
  let steps = ceil(140 * span);

  for (let k = 0; k < ribbons; k++) {
    let phase = (k * TWO_PI) / ribbons;
    let turns = (3 + k * 0.6) * (1 - order * 0.7) * span;
    let band = 0.5 + 0.3 * sin(t + k);

    for (let i = 0; i < steps; i++) {
      let u = i / steps;
      let vv = rg[0] + u * span;
      let x = spX(vv);
      let y = spY(vv);

      let a = u * TWO_PI * turns + t * 2 + phase;
      let r = iw * (0.06 + 0.05 * sin(u * 6 * span + t + k)) * (1 - order * 0.65);
      let b = a + band * (0.8 + 0.5 * sin(u * 4 * span - t));

      let x1 = x + sin(a) * r;
      let x2 = x + sin(b) * r;
      let y2 = y + (cos(b) - cos(a)) * r * 0.3;
      let z = cos((a + b) / 2);

      let amt = 45 * (1 - order);
      let p1 = pushAway(x1, y, amt);
      let p2 = pushAway(x2, y2, amt);

      if (z > 0) {
        stroke(255, 120 + z * 100);
        strokeWeight(1);
      } else {
        stroke(140, 170);
        strokeWeight(1.2);
      }
      line(p1[0], p1[1], p2[0], p2[1]);

      if (i % 2 === 0) {
        stroke(255, 200);
        strokeWeight(2.5);
        point(p1[0], p1[1]);
      }
    }
  }

  drawCobb();

  if (showGuide) {
    noFill();
    stroke(255, 0, 0);
    strokeWeight(2);
    beginShape();
    for (let vv = 0; vv <= 1.001; vv += 0.01) {
      vertex(spX(vv), spY(vv));
    }
    endShape();
    fill(255, 0, 0);
    noStroke();
    for (let i = 0; i < spinePts.length; i++) {
      circle(spX(i / (spinePts.length - 1)), spY(i / (spinePts.length - 1)), 8);
    }
  }

  noStroke();
  fill(255, 150);
  textSize(12);
  textAlign(CENTER);
}