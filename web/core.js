"use strict";
const Halo = (() => {
  const tau = 2 * Math.PI;
  const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
  function median(a) {
    if (!a.length) return null;
    a.sort((x, y) => x - y);
    return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
  }
  function sample(frame, ref, width, height) {
    const fit = [],
      hold = [];
    for (let y = 0; y < height; y++) {
      const groups = [[], []],
        counts = [0, 0];
      const count = Math.min(168, width);
      for (let j = 0; j < count; j++) {
        const i = 4 * (y * width + Math.floor(((j + 0.5) * width) / count));
        const lane = +(j % 3 === 1);
        counts[lane]++;
        const a = frame[i] * 0.2126 + frame[i + 1] * 0.7152 + frame[i + 2] * 0.0722;
        const b = ref[i] * 0.2126 + ref[i + 1] * 0.7152 + ref[i + 2] * 0.0722;
        if (
          Math.min(a, b) < 12 ||
          Math.max(frame[i], frame[i + 1], frame[i + 2], ref[i], ref[i + 1], ref[i + 2]) >= 250
        )
          continue;
        groups[lane].push(Math.log(a / b));
      }
      for (let lane = 0; lane < 2; lane++)
        (lane ? hold : fit).push(groups[lane].length >= counts[lane] * 0.22 ? median(groups[lane]) : null);
    }
    return { fit, hold };
  }
  function atoms(h, f) {
    const c = new Float64Array(h),
      s = new Float64Array(h);
    for (let i = 0; i < h; i++) {
      const angle = tau * f * ((i + 0.5) / h - 0.5);
      c[i] = Math.cos(angle);
      s[i] = Math.sin(angle);
    }
    return { c, s };
  }
  // Solve the two normal equations after projecting out the per-frame offset.
  function least(rows, basis, weight) {
    const { c, s } = basis;
    let n = 0,
      x = 0,
      y = 0,
      z = 0,
      xx = 0,
      xy = 0,
      yy = 0,
      xz = 0,
      yz = 0,
      zz = 0;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i];
      if (v === null) continue;
      const a = c[i],
        b = s[i],
        q = weight ? weight[i] : 1;
      n += q;
      x += q * a;
      y += q * b;
      z += q * v;
      xx += q * a * a;
      xy += q * a * b;
      yy += q * b * b;
      xz += q * a * v;
      yz += q * b * v;
      zz += q * v * v;
    }
    if (n < 3) return null;
    xx -= (x * x) / n;
    yy -= (y * y) / n;
    xy -= (x * y) / n;
    xz -= (x * z) / n;
    yz -= (y * z) / n;
    const det = xx * yy - xy * xy;
    if (det < 1e-7 * n * n) return null;
    const a = (xz * yy - yz * xy) / det,
      b = (yz * xx - xz * xy) / det;
    const power = a * xz + b * yz;
    return {
      a,
      b,
      dc: (z - a * x - b * y) / n,
      power,
      residue: Math.sqrt(Math.max(0, zz - (z * z) / n - power) / n),
    };
  }
  function robust(rows, basis) {
    let fit = least(rows, basis);
    if (!fit) return null;
    for (let pass = 0; pass < 3; pass++) {
      const r = rows.map((v, i) =>
        v === null ? null : Math.abs(v - fit.dc - fit.a * basis.c[i] - fit.b * basis.s[i]),
      );
      const cut = Math.max(0.008, 2.6 * median(r.filter((v) => v !== null)));
      const w = r.map((v) => (v === null ? 0 : Math.min(1, cut / (v + 1e-12))));
      fit = least(rows, basis, w);
      if (!fit) return null;
    }
    return fit;
  }
  function frequency(profiles, h) {
    const max = Math.min(18, Math.floor(h / 6));
    const score = (f) => {
      const basis = atoms(h, f);
      let power = 0;
      for (const rows of profiles) power += least(rows, basis)?.power || 0;
      return power;
    };
    let best = 1,
      value = -1;
    for (let f = 1; f <= max; f += 0.125) {
      const p = score(f);
      if (p > value) {
        best = f;
        value = p;
      }
    }
    let a = Math.max(1, best - 0.125),
      b = Math.min(max, best + 0.125);
    for (let step = 0; step < 22; step++) {
      const f = a + (b - a) / 3,
        g = b - (b - a) / 3;
      if (score(f) > score(g)) b = g;
      else a = f;
    }
    return (a + b) / 2;
  }
  // Center of the observed coefficient circle recovers the unknown reference stripe.
  function circle(points) {
    let weights = points.map(() => 1),
      result;
    for (let pass = 0; pass < 4; pass++) {
      const w = weights.reduce((a, b) => a + b, 0);
      let x = 0,
        y = 0;
      for (const [i, p] of points.entries()) {
        x += (p.a * weights[i]) / w;
        y += (p.b * weights[i]) / w;
      }
      let xx = 0,
        yy = 0,
        xy = 0,
        xz = 0,
        yz = 0;
      for (const [i, p] of points.entries()) {
        const dx = p.a - x,
          dy = p.b - y,
          v = (dx * dx + dy * dy) / 2,
          q = weights[i];
        xx += q * dx * dx;
        yy += q * dy * dy;
        xy += q * dx * dy;
        xz += q * dx * v;
        yz += q * dy * v;
      }
      const det = xx * yy - xy * xy;
      if (det < 1e-15 || det / (xx + yy) ** 2 < 0.008) return null;
      const a = x + (xz * yy - yz * xy) / det,
        b = y + (yz * xx - xz * xy) / det;
      const radii = points.map((p) => Math.hypot(p.a - a, p.b - b));
      const radius = median([...radii]);
      const delta = radii.map((v) => Math.abs(v - radius));
      const cut = Math.max(0.002, median([...delta]) * 2.8);
      weights = delta.map((v) => Math.min(1, cut / (v + 1e-12)));
      const angles = points.map((p) => Math.atan2(p.b - b, p.a - a)).sort((a, b) => a - b);
      let gap = angles[0] + tau - angles.at(-1);
      for (let i = 1; i < angles.length; i++) gap = Math.max(gap, angles[i] - angles[i - 1]);
      const scatter = Math.sqrt(delta.reduce((s, d) => s + d * d, 0) / points.length);
      result = { a, b, radius, arc: tau - gap, scatter };
    }
    return result;
  }
  function validate(profiles, basis, coeff, strength) {
    let before = 0,
      after = 0,
      count = 0;
    for (const [i, { hold }] of profiles.entries()) {
      const { a, b } = coeff[i];
      let n = 0,
        x = 0,
        y = 0,
        xx = 0,
        yy = 0;
      for (let j = 0; j < hold.length; j++) {
        const v = hold[j];
        if (v === null) continue;
        const r = v - strength * (a * basis.c[j] + b * basis.s[j]);
        x += v;
        y += r;
        xx += v * v;
        yy += r * r;
        n++;
      }
      if (n > 1) {
        before += Math.max(0, xx - (x * x) / n);
        after += Math.max(0, yy - (y * y) / n);
        count += n;
      }
    }
    before = Math.sqrt(before / Math.max(1, count));
    after = Math.sqrt(after / Math.max(1, count));
    return { before, after, drop: before > 1e-10 ? 1 - after / before : 0 };
  }
  function analyze(profiles) {
    const n = profiles?.length,
      h = profiles?.[0]?.fit?.length;
    if (!Array.isArray(profiles) || n < 8 || n > 600 || !Number.isInteger(h) || h < 48 || h > 4320)
      throw Error("需要 8–600 帧，高度 48–4320。");
    let coverage = 1;
    for (const p of profiles) {
      for (const row of [p?.fit, p?.hold]) {
        if (
          !Array.isArray(row) ||
          row.length !== h ||
          row.some((v) => v !== null && (!Number.isFinite(v) || Math.abs(v) > 4))
        )
          throw Error("行数据无效。");
        coverage = Math.min(coverage, row.filter((v) => v !== null).length / h);
      }
    }
    const reject = (reason, extras = {}) => ({ ok: false, reason, coverage, ...extras });
    if (coverage < 0.65) return reject("可用行太少，请避开大面积过暗或过曝。");
    const samples = Array.from(
      { length: Math.min(26, n) },
      (_, i) => profiles[Math.round(((n - 1) * i) / (Math.min(26, n) - 1))].fit,
    );
    const f = frequency(samples, h),
      basis = atoms(h, f);
    const coeff = profiles.map((p) => robust(p.fit, basis));
    if (coeff.some((p) => !p)) return reject("无法稳定拟合，请更换镜头。");
    const center = circle(coeff);
    if (!center || center.arc < 1.65) return reject("相位变化不足，请选取横条移动更明显的片段。");
    if (center.radius < 0.014 || center.radius > 0.62 || center.scatter > center.radius * 0.08)
      return reject("条纹幅度不稳定或过弱，请尝试其他片段。");
    const check = validate(profiles, basis, coeff, 1);
    if (check.drop < 0.45 || check.before < 0.012)
      return reject("独立采样列的改善不足，保留原片。", { check });
    const gains = coeff.map((p) => ({ a: p.a - center.a, b: p.b - center.b }));
    if (
      gains.some(
        ({ a, b }) =>
          Math.hypot(a, b) > 0.7 || Math.abs(Math.hypot(a, b) - center.radius) > 0.2 * center.radius,
      )
    )
      return reject("个别帧增益异常，保留原片。");
    return { ok: true, cycles: f, center, coverage, check, gains };
  }
  function rowGain(model, i, height, strength) {
    if (!model.ok) return new Float64Array(height).fill(1);
    const { a, b } = model.gains[i];
    const { c, s } = atoms(height, model.cycles);
    return c.map((x, j) => Math.exp(-strength * (a * x + b * s[j])));
  }
  function apply(frame, w, h, model, id, strength = 1) {
    const gain = rowGain(model, id, h, strength);
    const data = new Uint8ClampedArray(frame.length);
    for (let y = 0; y < h; y++)
      for (let k = y * w * 4; k < (y + 1) * w * 4; k += 4) {
        data[k] = frame[k] * gain[y];
        data[k + 1] = frame[k + 1] * gain[y];
        data[k + 2] = frame[k + 2] * gain[y];
        data[k + 3] = frame[k + 3];
      }
    return data;
  }
  return { sample, analyze, atoms, apply, rowGain, circle, validate };
})();
if (typeof module !== "undefined") module.exports = Halo;
