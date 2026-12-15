const H = require("../web/core.js");
const test = require("node:test"),
  assert = require("node:assert/strict");
function clean(cycles = 5.67, arc = 3.23, amplitude = 0.18, missing = false) {
  const h = 145;
  return Array.from({ length: 30 }, (_, i) => {
    const phi = 0.7 + (i * arc) / 29;
    const rows = Array.from({ length: h }, (_, j) => {
      if (missing && (j < 10 || j > 137)) return null;
      const t = 2 * Math.PI * cycles * ((j + 0.5) / h - 0.5);
      return 0.07 * Math.sin(i) + amplitude * (Math.cos(t + phi) - Math.cos(t + 0.7));
    });
    return { fit: rows, hold: rows.slice() };
  });
}
for (const [freq, arc] of [
  [1.05, 2.2],
  [3.4, 3.2],
  [6, 5.86],
  [10.456, 9],
  [17.8, 12],
]) {
  test("recover spatial cycles " + freq + " over phase arc " + arc, () => {
    const m = H.analyze(clean(freq, arc, 0.15, true));
    assert.ok(m.ok, m.reason);
    assert.ok(Math.abs(m.cycles - freq) < 0.0002);
    assert.ok(m.check.drop > 0.998);
    for (const [i, g] of m.gains.entries()) {
      assert.ok(Math.abs(g.a - 0.15 * Math.cos(0.7 + (arc * i) / 29)) < 0.0002);
      assert.ok(Math.abs(g.b + 0.15 * Math.sin(0.7 + (arc * i) / 29)) < 0.0002);
    }
  });
}
test("small arc, constant light, weak gain and excessive gain are rejected", () => {
  for (const args of [
    [5, 1.2],
    [3, 0],
    [4, 5, 0],
    [4, 5, 0.004],
    [4, 5, 0.8],
  ])
    assert.equal(H.analyze(clean(...args)).ok, false);
});
test("independent columns can veto the fit", () => {
  const p = clean();
  p.forEach((row) => (row.hold = row.hold.map((v) => -v)));
  const m = H.analyze(p);
  assert.ok(!m.ok && m.check.drop < 0);
});
test("frame-dependent amplitude violates the model", () => {
  const p = clean(6, 11);
  p.forEach((row, i) => {
    if (i % 2 === 1) row.fit = row.hold = row.fit.map((v) => v * 0.15);
  });
  assert.ok(!H.analyze(p).ok);
});
test("missing, malformed and impossible samples", () => {
  for (const v of [
    null,
    [],
    clean().slice(0, 6),
    [{ fit: [], hold: [] }],
    clean().map((p) => ({ ...p, fit: [NaN, ...p.fit.slice(1)] })),
  ])
    assert.throws(() => H.analyze(v));
  const dark = new Uint8ClampedArray(4 * 120 * 64);
  const p = H.sample(dark, dark, 120, 64);
  assert.ok(p.fit.every((v) => v === null));
  assert.ok(!H.analyze(new Array(9).fill(p)).ok);
});
test("8-bit recovery with occlusion and stable image-row detail", () => {
  const w = 180,
    h = 120;
  const frames = [],
    ground = [];
  for (let t = 0; t < 24; t++) {
    const raw = new Uint8ClampedArray(w * h * 4),
      clean = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const g = Math.exp(0.25 * Math.sin(2 * Math.PI * 3.22 * ((y + 0.5) / h - 0.5) + 0.1 * t));
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        for (let ch = 0; ch < 3; ch++) {
          const v = x >= 4 * t && x < 4 * t + 18 ? 130 : 75 + ((x * ch + 3 * y) % 60);
          clean[i + ch] = v;
          raw[i + ch] = v * g;
        }
        clean[i + 3] = raw[i + 3] = 255;
      }
    }
    frames.push(raw);
    ground.push(clean);
  }
  const m = H.analyze(frames.map((frame) => H.sample(frame, frames[0], w, h)));
  assert.ok(m.ok, m.reason);
  assert.deepEqual(H.apply(frames[0], w, h, m, 0, 0), frames[0]);
  assert.deepEqual(H.apply(frames[0], w, h, { ok: false }, 0), frames[0]);
  for (let i = 0; i < frames.length; i++) {
    const out = H.apply(frames[i], w, h, m, i);
    for (let j = 0; j < out.length; j++) assert.ok(Math.abs(out[j] - ground[i][j]) <= 2);
  }
});
test("circle has translation invariance and rejects line segments", () => {
  const points = Array.from({ length: 30 }, (_, i) => ({
    a: 0.17 * Math.cos(i * 0.12) - 0.04,
    b: 0.17 * Math.sin(i * 0.12) + 0.031,
  }));
  const c = H.circle(points);
  assert.ok(
    Math.abs(c.radius - 0.17) < 1e-9 && Math.abs(c.a + 0.04) < 1e-8 && Math.abs(c.b - 0.031) < 1e-8,
  );
  assert.equal(H.circle(points.map((p) => ({ ...p, a: 0 }))), null);
});
