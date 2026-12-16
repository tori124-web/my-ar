let bodyPose;
let video;
let poses = [];
let started = false;
let hasBody = false;
let hasHips = false;
let prevMid = null;
let t = 0;
let near = 0;
let still = 1;
let meas = 0;

// 平滑後的身體狀態：頸部(n)、骨盆(p)、肩寬、肩線與骨盆線的傾斜角
const C = { nx: 0, ny: 0, px: 0, py: 0, sw: 120, sAng: 0, hAng: 0 };

// 肩寬占畫面寬度的比例：小於 NEAR_MIN 算「很遠」，大於 NEAR_MAX 算「很近」
const NEAR_MIN = 0.18;
const NEAR_MAX = 0.5;
const SMOOTH = 0.25;       // 追蹤平滑度（越小越穩、越慢）
const MEASURE_SPEED = 0.035; // 量測出現的速度（越小越慢）

function preload() {
  bodyPose = ml5.bodyPose();
}

function setup() {
  pixelDensity(1);
  createCanvas(windowWidth, windowHeight);
  Object.assign(C, fallbackTarget());
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}

function mousePressed() {
  if (!started) startCamera();
}

function startCamera() {
  video = createCapture({ video: { facingMode: 'user' }, audio: false });
  video.hide();
  bodyPose.detectStart(video, function (results) { poses = results; });
  started = true;
}

// 沒人在鏡頭前時，脊椎待在畫面中央
function fallbackTarget() {
  return {
    nx: width / 2, ny: height * 0.32,
    px: width / 2, py: height * 0.68,
    sw: width * 0.3, sAng: 0, hAng: 0
  };
}

// 影片座標 → 畫面座標（影片是鏡像、置中、cover 填滿）
function toScreen(kx, ky) {
  let vw = video.elt.videoWidth;
  let vh = video.elt.videoHeight;
  let s = max(width / vw, height / vh);
  let ox = (width - vw * s) / 2;
  let oy = (height - vh * s) / 2;
  return { x: width - (ox + kx * s), y: oy + ky * s };
}

function updateBody() {
  let tg = null;
  hasBody = false;
  hasHips = false;
  let ready = video && video.elt && video.elt.videoWidth > 0;

  if (ready && poses.length > 0) {
    let kp = poses[0].keypoints;
    let get = function (name) {
      for (let k of kp) {
        if (k.name === name && k.confidence > 0.3) return toScreen(k.x, k.y);
      }
      return null;
    };
    let ls = get('left_shoulder');
    let rs = get('right_shoulder');

    if (ls && rs) {
      let a = ls.x < rs.x ? ls : rs;
      let b = ls.x < rs.x ? rs : ls;
      let nx = (a.x + b.x) / 2;
      let ny = (a.y + b.y) / 2;
      let sw = dist(a.x, a.y, b.x, b.y);
      let sAng = atan2(b.y - a.y, b.x - a.x);

      let lh = get('left_hip');
      let rh = get('right_hip');
      let px, py, hAng;
      if (lh && rh && min(lh.y, rh.y) > ny + sw * 0.6) {
        let ha = lh.x < rh.x ? lh : rh;
        let hb = lh.x < rh.x ? rh : lh;
        px = (ha.x + hb.x) / 2;
        py = (ha.y + hb.y) / 2;
        hAng = atan2(hb.y - ha.y, hb.x - ha.x);
        hasHips = true;
      } else {
        // 拍不到髖部：沿著肩線的垂直方向往下估一個骨盆位置
        px = nx - sin(sAng) * sw * 1.5;
        py = ny + cos(sAng) * sw * 1.5;
        hAng = sAng * 0.4;
      }
      tg = { nx: nx, ny: ny, px: px, py: py, sw: sw, sAng: sAng, hAng: hAng };
      hasBody = true;
    }
  }

  let T = tg || fallbackTarget();
  let k = hasBody ? SMOOTH : 0.03;
  for (let key in C) C[key] = lerp(C[key], T[key], k);

  // 距離：肩寬越大越近
  let targetNear = hasBody ? constrain(map(C.sw / width, NEAR_MIN, NEAR_MAX, 0, 1), 0, 1) : 0;
  near = lerp(near, targetNear, 0.1);

  // 靜止程度：肩膀中點移動越慢越靜止
  if (hasBody) {
    if (prevMid) {
      let sp = dist(C.nx, C.ny, prevMid.x, prevMid.y) / C.sw;
      still = lerp(still, constrain(1 - sp * 14, 0, 1), 0.08);
    }
    prevMid = { x: C.nx, y: C.ny };
  } else {
    still = lerp(still, 0, 0.05);
    prevMid = null;
  }

  let target = near * (0.35 + 0.65 * still);
  if (mouseIsPressed) target = 1;
  meas = lerp(meas, target, MEASURE_SPEED);
}

// 脊椎上的點：u=0 在頸部，u=1 在骨盆，超出範圍就沿直線延伸到畫面外
function spineP(u) {
  let dx = C.px - C.nx;
  let dy = C.py - C.ny;
  let len = sqrt(dx * dx + dy * dy) + 0.001;
  let nxn = -dy / len;
  let nyn = dx / len;
  let d = C.hAng - C.sAng;
  let amp = constrain(C.sw * (0.1 + 0.9 * abs(d)), 0, C.sw * 0.5) * (d >= 0 ? 1 : -1) * (1 + 0.08 * sin(t * 2));
  let o = amp * sin(TWO_PI * constrain(u, 0, 1));
  return {
    x: C.nx + dx * u + nxn * o,
    y: C.ny + dy * u + nyn * o,
    dx: dx / len, dy: dy / len,
    nx: nxn, ny: nyn
  };
}

function drawVideo() {
  if (!video || !video.elt || video.elt.videoWidth === 0) return;
  let vw = video.elt.videoWidth;
  let vh = video.elt.videoHeight;
  let s = max(width / vw, height / vh);
  push();
  translate(width, 0);
  scale(-1, 1);
  tint(60 + meas * 110);
  image(video, (width - vw * s) / 2, (height - vh * s) / 2, vw * s, vh * s);
  pop();
  noTint();
}

function drawRibbons() {
  let dyp = max(C.py - C.ny, C.sw * 0.5);
  let uTop = -C.ny / dyp - 0.05;
  let uBot = (height - C.ny) / dyp + 0.05;
  let span = uBot - uTop;
  let steps = constrain(floor(height / 4), 80, 260);
  let free = (1 - near) * (1 - meas);

  for (let k = 0; k < 5; k++) {
    let phase = (k * TWO_PI) / 5;
    let turns = (2.5 + k * 0.5) * (height / 520) * (1 - meas * 0.6);
    let band = 0.5 + 0.3 * sin(t + k);

    for (let i = 0; i < steps; i++) {
      let uu = i / steps;
      let P = spineP(uTop + uu * span);

      let a = uu * TWO_PI * turns + t * 2 + phase;
      let b = a + band * (0.8 + 0.5 * sin(uu * 4 - t));
      let r = C.sw * (0.28 + 0.2 * sin(uu * 6 + t + k)) * (1 + (1 - near) * 0.7) * (1 - meas * 0.65);

      // 遠的時候，點線會從脊椎上飄開
      let dr = (noise(uu * 3 + k * 10, t * 0.5) - 0.5) * C.sw * 1.6 * free;

      let x1 = P.x + P.nx * (sin(a) * r + dr);
      let y1 = P.y + P.ny * (sin(a) * r + dr);
      let x2 = P.x + P.nx * (sin(b) * r + dr) + P.dx * (cos(b) - cos(a)) * r * 0.3;
      let y2 = P.y + P.ny * (sin(b) * r + dr) + P.dy * (cos(b) - cos(a)) * r * 0.3;
      let z = cos((a + b) / 2);

      if (z > 0) {
        stroke(255, 120 + z * 100);
        strokeWeight(1);
      } else {
        stroke(140, 170);
        strokeWeight(1.2);
      }
      line(x1, y1, x2, y2);

      if (i % 2 === 0) {
        stroke(255, 200);
        strokeWeight(2.5);
        point(x1, y1);
      }
    }
  }
}

function drawBar(cx, cy, w, ang, al, label) {
  let ux = cos(ang);
  let uy = sin(ang);
  let ax = cx - ux * w / 2;
  let ay = cy - uy * w / 2;
  let bx = cx + ux * w / 2;
  let by = cy + uy * w / 2;
  let e = meas * meas * (3 - 2 * meas);

  // 水平參考線
  stroke(255, 150, 60, al * 0.55);
  strokeWeight(1.2);
  line(ax - w * 0.35, ay, ax + w * 0.35, ay);
  line(bx - w * 0.35, by, bx + w * 0.35, by);

  // 量測線（隨量測程度向兩端延伸）
  stroke(205, 225, 255, al);
  strokeWeight(1.4);
  line(ax - ux * w * 0.5 * e, ay - uy * w * 0.5 * e, bx + ux * w * 0.5 * e, by + uy * w * 0.5 * e);

  noStroke();
  fill(255, 90, 60, al);
  circle(ax, ay, 7);
  circle(bx, by, 7);

  // 角度數字
  fill(205, 225, 255, al);
  textFont('monospace');
  textSize(11);
  let txt = label + ' ' + nf(abs(degrees(ang)), 1, 1) + '°';
  if (bx + 110 > width) {
    textAlign(RIGHT, BOTTOM);
    text(txt, ax - 12, ay - 6);
  } else {
    textAlign(LEFT, BOTTOM);
    text(txt, bx + 12, by - 6);
  }
}

function drawMeasure() {
  if (meas < 0.03) return;
  let al = 235 * meas;

  // 格線
  strokeWeight(0.6);
  let cell = 30;
  for (let x = 0; x <= width; x += cell) {
    stroke(215, 230, 255, round(x / cell) % 5 === 0 ? 70 * meas : 30 * meas);
    line(x, 0, x, height);
  }
  for (let y = 0; y <= height; y += cell) {
    stroke(215, 230, 255, round(y / cell) % 5 === 0 ? 70 * meas : 30 * meas);
    line(0, y, width, y);
  }

  // 被量測的脊椎
  noFill();
  stroke(205, 225, 255, al * 0.7);
  strokeWeight(1.2);
  beginShape();
  for (let i = 0; i <= 30; i++) {
    let P = spineP(i / 30);
    vertex(P.x, P.y);
  }
  endShape();

  drawBar(C.nx, C.ny, C.sw, C.sAng, al, 'SHOULDER');
  drawBar(C.px, C.py, C.sw * 0.8, C.hAng, al, hasHips ? 'PELVIS' : 'PELVIS~');

  // Cobb 角
  let m = spineP(0.5);
  let cobbTxt = 'COBB ' + nf(abs(degrees(C.hAng - C.sAng)), 1, 1) + '°';
  noStroke();
  fill(205, 225, 255, al);
  textFont('monospace');
  textSize(12);
  if (m.x + C.sw * 0.5 + 100 > width) {
    textAlign(RIGHT, CENTER);
    text(cobbTxt, m.x - C.sw * 0.5, m.y);
  } else {
    textAlign(LEFT, CENTER);
    text(cobbTxt, m.x + C.sw * 0.5, m.y);
  }
}

function drawHint() {
  noStroke();
  textFont('sans-serif');
  textAlign(CENTER, CENTER);
  if (!started) {
    fill(255, 230);
    textSize(16);
    text('點一下開始', width / 2, height * 0.5);
    fill(255, 120);
    textSize(11);
    text('會使用前鏡頭，影像只在你的手機裡運算，不會上傳', width / 2, height * 0.5 + 28);
    text('靠近：被量測　後退：流動　按住：固定', width / 2, height * 0.5 + 48);
  } else if (!hasBody) {
    fill(255, 90 + 60 * sin(t * 3));
    textSize(12);
    text('讓肩膀進入畫面', width / 2, height - 40);
  } else {
    fill(255, 90);
    textSize(11);
    text('靠近：被量測　後退：流動　按住：固定', width / 2, height - 28);
  }
}

function draw() {
  t += 0.012 * (1 - meas * 0.7);
  updateBody();

  background(0);
  drawVideo();
  drawRibbons();
  drawMeasure();
  drawHint();
}
