"use strict";
function studioScene() {
  const canvas = document.createElement("canvas");
  const w = (canvas.width = 960),
    h = (canvas.height = 540);
  const c = canvas.getContext("2d", { willReadFrequently: true }),
    tau = 2 * Math.PI;
  function box(x, y, width, height, r, color, edge = "", lw = 1) {
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    if (color) {
      c.fillStyle = color;
      c.fill();
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = lw;
      c.stroke();
    }
  }
  function dot(x, y, r, color, edge = "", lw = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fillStyle = color;
    c.fill();
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = lw;
      c.stroke();
    }
  }
  function path(d, color, edge = "", lw = 1) {
    const p = new Path2D(d);
    if (color) {
      c.fillStyle = color;
      c.fill(p);
    }
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = lw;
      c.stroke(p);
    }
  }
  function label(str, x, y, font, color) {
    c.font = font;
    c.fillStyle = color;
    c.fillText(str, x, y);
  }
  function grad(x, y, x1, y1, colors) {
    const g = c.createLinearGradient(x, y, x1, y1);
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
    return g;
  }
  const bg = c.createRadialGradient(305, -70, 60, 460, 260, 695);
  bg.addColorStop(0, "#8eab8c");
  bg.addColorStop(0.54, "#477a70");
  bg.addColorStop(1, "#163c3b");
  box(0, 0, w, h, 0, bg);
  c.save();
  c.translate(480, 270);
  c.rotate(-0.21);
  for (let i = -20; i < 21; i++) {
    box(i * 36, -650, 1, 1300, 0, i % 5 ? "#ccdfbd2e" : "#c9dfb751");
    box(-820, i * 36, 1640, 1, 0, i % 5 ? "#ccdfbd2e" : "#c9dfb751");
  }
  for (let x = -12; x <= 12; x += 4) {
    for (let y = -8; y <= 8; y += 4) {
      c.fillStyle = "#d1dec17d";
      c.fillRect(x * 36 - 5, y * 36, 11, 1.5);
      c.fillRect(x * 36, y * 36 - 5, 1.5, 11);
    }
  }
  c.restore();
  // A pencil beside the tape.
  c.save();
  c.translate(55, 372);
  c.rotate(0.33);
  c.shadowColor = "#0b271fca";
  c.shadowOffsetX = 7;
  c.shadowOffsetY = 9;
  c.shadowBlur = 9;
  box(-12, -93, 24, 310, 1, "#be6123");
  c.shadowColor = "transparent";
  box(-12, -94, 24, 311, 1, grad(-12, 0, 12, 0, ["#9e4517", "#dda741", "#d99632", "#773917"]));
  path("M-12 -93L0 -149L12 -93Q7 -100 3 -92Q-3 -103 -7 -92Q-9 -98 -12 -93", "#e5c687");
  path("M-3.6 -132L0 -149L3.6 -132Z", "#263532");
  c.rotate(Math.PI / 2);
  label("HB     /     2", 11, 4, "bold 12px monospace", "#563c23");
  c.restore();
  c.save();
  c.translate(488, 259);
  c.rotate(0.105);
  c.shadowColor = "#071c18da";
  c.shadowBlur = 36;
  c.shadowOffsetX = 12;
  c.shadowOffsetY = 31;
  box(-330, -201, 660, 414, 22, "#251d18");
  c.shadowColor = "transparent";
  box(
    -330,
    -201,
    660,
    414,
    22,
    grad(-340, 0, 330, 0, ["#9e8259", "#d7c9a9", "#92836a", "#605446"]),
    "#382e22",
    2,
  );
  box(
    -330,
    -205,
    660,
    409,
    22,
    grad(-240, -245, 184, 198, ["#e5dfc3", "#d8ca9f", "#baab82"]),
    "#f3e9c99c",
    3,
  );
  box(-322, -197, 644, 394, 16, null, "#695c4561", 2);
  for (let j = 0; j < 12; j++)
    for (const sign of [-1, 1]) {
      box(sign * 303 - 6, -95 + j * 15, 12, 6, 2, "#93896c", "#f0e1b2", 1);
    }
  box(-283, -168, 566, 262, 17, "#8c7652", "#ecdfbf", 3);
  box(-280, -164, 560, 254, 15, "#f2e5bf", "#423b28", 1.4);
  box(-276, -71, 552, 132, 1, "#db5225");
  box(-276, 48, 552, 31, 2, "#c7411e");
  box(-276, 68, 552, 7, 0, "#f4ab3e");
  box(-276, 78, 552, 6, 1, "#243d38");
  box(-260, -146, 54, 53, 6, "#27322e");
  label("A", -250, -105, "900 39px Arial", "#f4e5bd");
  label("SUN DIAL", -185, -105, "italic 900 44px Arial", "#273634");
  label("90", 178, -101, "italic 900 59px Arial", "#d9421c");
  path("M-187 -96H162M-187 -89H162", null, "#283734", 2);
  label("NORMAL  /  I", -255, 15, "bold 11px monospace", "#ffe1a6");
  label("STEREO", 201, 15, "bold 12px monospace", "#ffe1a6");
  box(-180, -63, 360, 124, 60, "#d3c3a0", "#f8e6bb", 4);
  box(-177, -61, 354, 120, 59, grad(0, -59, 8, 60, ["#161d1b", "#4e4d41", "#101815"]), "#594728", 3);
  box(-67, -34, 134, 66, 5, "#121918", "#bbb490", 1.6);
  box(-64, -30, 128, 58, 4, "#768370");
  c.save();
  c.beginPath();
  c.rect(-63, -29, 126, 56);
  c.clip();
  dot(-118, 0, 89, "#412820", "#211611", 6);
  dot(118, 0, 73, "#3a241c", "#201611", 6);
  for (let i = 0; i < 8; i++) {
    c.strokeStyle = "#98644480";
    c.lineWidth = 0.8;
    c.beginPath();
    c.arc(-118, 0, 67 + i * 2.4, 0, tau);
    c.stroke();
  }
  path("M-65 -30L-35 -30L-5 28H-36Z", "#fff9ce31");
  c.restore();
  for (let i = -5; i <= 5; i++) box(i * 10, -26, 1, i % 5 ? 5 : 10, 0, "#eae6c8");
  label("0   50   100", -38, 46, "11px monospace", "#f5ebc7");
  for (const x of [-118, 118]) {
    dot(x, 0, 48, "#171810", "#71644a", 2);
    dot(x, 0, 35, "#bbb69b", "#e2d3ae", 4);
    dot(x, 0, 26, "#171c1b");
  }
  path("M-229 200L-196 111Q-194 106 -184 106H184Q194 106 196 111L229 200Z", "#af9c75", "#827451", 2);
  for (let j = 0; j < 18; j++) {
    const a = 189 + j * 1.75;
    box(-a, 112 + j * 4.8, a * 2, 1.8, 0, "#ead9ae91");
  }
  for (const x of [-145, -91, 91, 145]) {
    dot(x, 163, 18, "#d8c192", "#9d8d64", 2);
    dot(x, 163, 12, "#132923", "#77684a", 2);
  }
  for (const [x, y] of [
    [-301, -176],
    [301, -176],
    [-301, 175],
    [301, 175],
    [0, 135],
  ]) {
    dot(x, y, 12, "#998458", "#e6dbba", 2);
    dot(x, y, 8, "#504d40");
    path(`M${x - 5} ${y + 2}l10 -4M${x - 2} ${y - 5}l4 10`, null, "#161c19", 2.5);
  }
  c.restore();
  const still = c.getImageData(0, 0, w, h);
  let seed = 472;
  for (let n = 0; n < still.data.length; n += 4) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647 - 0.5) * 12;
    for (let ch = 0; ch < 3; ch++) still.data[n + ch] = still.data[n + ch] * 0.86 + noise;
  }
  const frames = [];
  for (let i = 0; i < 32; i++) {
    c.putImageData(still, 0, 0);
    c.save();
    c.translate(488, 259);
    c.rotate(0.105);
    for (const x of [-118, 118]) {
      c.save();
      c.translate(x, 0);
      c.rotate(i * (x > 0 ? 0.066 : 0.051));
      for (let k = 0; k < 6; k++) {
        c.rotate(tau / 6);
        box(-4, -31, 8, 14, 1, "#b1ac91");
        dot(0, -41, 2.4, "#a1946a");
      }
      c.restore();
    }
    c.restore();
    const pixels = c.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) {
      const g = Math.exp(0.321 * Math.cos(5.37 * tau * ((y + 0.5) / h - 0.5) + 0.62 + i * 0.102));
      for (let j = y * w * 4; j < (y + 1) * w * 4; j += 4) {
        for (let k = 0; k < 3; k++) pixels[j + k] *= g;
      }
    }
    frames.push(pixels);
  }
  return { w, h, frames, duration: 3.2, name: "磁带工作台 · 模拟片段" };
}
