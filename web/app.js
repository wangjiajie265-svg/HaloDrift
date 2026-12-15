"use strict";
const $ = (id) => document.getElementById(id);
let clip,
  model,
  profiles,
  mode = "split",
  strength = 1,
  index = 0,
  busy = true,
  playing = false,
  epoch = 0;
const canvas = $("image");
const ctx = canvas.getContext("2d");
const stat = (msg) => ($("status").textContent = msg);
function corrected(i) {
  return Halo.apply(clip.frames[i], clip.w, clip.h, model, i, strength);
}
function playback(go) {
  playing = go;
  $("play").textContent = go ? "Ⅱ" : "▶";
  if (go) {
    epoch = performance.now() - (index * clip.duration * 1000) / clip.frames.length;
    requestAnimationFrame(tick);
  }
}
function tick(now) {
  if (!playing) return;
  const next =
    Math.floor(((Math.max(0, now - epoch) / 1000) * clip.frames.length) / clip.duration) %
    clip.frames.length;
  if (index !== next) {
    index = next;
    draw();
  }
  requestAnimationFrame(tick);
}
function timeline() {
  const c = $("line").getContext("2d"),
    n = clip.frames.length;
  c.clearRect(0, 0, 1200, 84);
  for (let i = 0; i < n; i++) {
    const gain = Halo.rowGain(model, i, 42, strength);
    const step = 1200 / n;
    for (let y = 0; y < 42; y++) {
      const g = gain[y];
      c.fillStyle = g >= 1 ? "#abed98" : "#ff926a";
      c.globalAlpha = 0.2 + 0.8 * Math.min(1, Math.abs(Math.log(g)) * 3);
      c.fillRect(i * step, y * 2, step - 4, 2);
    }
  }
  c.globalAlpha = 1;
}
function phase() {
  let s = "";
  for (let k = 0; k < 5; k++) {
    const v = 16 + 32 * k;
    s += `<path d="M8 ${v}H152M${v} 8V152" stroke="#374242" stroke-width=".7"/>`;
  }
  if (model.ok) {
    const { gains, center } = model;
    const scale = Math.min(62 / center.radius, 70 / Math.max(...gains.map((p) => Math.hypot(p.a, p.b))));
    s += `<circle cx="80" cy="80" r="${scale * center.radius}" fill="none" stroke="#82968d" stroke-width="1.35" stroke-dasharray="4 4"/>`;
    const dot = gains[index];
    s += `<path d="M80 80L${80 + dot.a * scale} ${80 - dot.b * scale}" stroke="#b4ed87" stroke-width="1.25"/>`;
    for (let i = 0; i < gains.length; i++) {
      const { a, b } = gains[i];
      s += `<circle cx="${80 + a * scale}" cy="${80 - b * scale}" r="2.45" fill="#81e7b5"/>`;
    }
    s += `<circle cx="${80 + dot.a * scale}" cy="${80 - dot.b * scale}" r="5.2" fill="#d4ff7b" stroke="#112726" stroke-width="1.7"/>`;
  }
  $("orbit").innerHTML = s;
}
function alignSplit() {
  if (!clip) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const area = Math.min(w, (h * clip.w) / clip.h),
    start = (w - area) / 2;
  $("split").style.left = start + "px";
  $("split").style.width = area + "px";
  $("divider").style.left = start + (+$("split").value * area) / 100 + "px";
}
new ResizeObserver(alignSplit).observe(canvas);
function draw() {
  const { w, h, frames } = clip;
  const split = +$("split").value;
  const raw = mode === "raw" || mode === "split" || !model.ok;
  if (raw) ctx.putImageData(new ImageData(frames[index], w, h), 0, 0);
  if (model.ok && mode === "map") {
    const gain = Halo.rowGain(model, index, h, strength);
    for (let y = 0; y < h; y++) {
      ctx.fillStyle = "#1b2225";
      ctx.fillRect(0, y, w, 1);
      ctx.fillStyle = gain[y] >= 1 ? "#a0efbc" : "#fc8962";
      ctx.globalAlpha = Math.min(1, Math.abs(Math.log(gain[y])) * 2.8);
      ctx.fillRect(0, y, w, 1);
      ctx.globalAlpha = 1;
    }
  } else if (model.ok && mode !== "raw") {
    const start = mode === "split" ? Math.round((w * split) / 100) : 0;
    if (start < w) ctx.putImageData(new ImageData(corrected(index), w, h), 0, 0, start, 0, w - start, h);
  }
  $("split").hidden = $("divider").hidden = mode !== "split";
  $("left").hidden = mode === "fix" || (mode === "split" && split < 21);
  $("left").textContent = mode === "map" ? "增益图" : "原片";
  $("right").hidden = mode === "map" || mode === "raw" || (mode === "split" && split > 79);
  alignSplit();
  $("time").value = index;
  $("marker").style.left = ((index + 0.5) * 100) / frames.length + "%";
  $("frame").textContent = String(index + 1).padStart(2, "0");
  $("count").textContent = " / " + frames.length;
  phase();
}
function summary() {
  $("freq").textContent = model.ok ? model.cycles.toFixed(3) : "—";
  $("arc").textContent = model.ok ? ((model.center.arc * 180) / Math.PI).toFixed(1) + "°" : "—";
  $("fit").textContent = model.ok ? "通过检验" : "未校正";
  $("value").textContent = Math.round(strength * 100) + "%";
  $("amount").value = Math.round(strength * 100);
  $("amount").style.setProperty("--level", $("amount").value + "%");
  const metrics = model.ok
    ? Halo.validate(
        profiles,
        Halo.atoms(clip.h, model.cycles),
        model.gains.map((g) => ({ a: g.a - model.gains[0].a, b: g.b - model.gains[0].b })),
        strength,
      )
    : null;
  $("drop").textContent = metrics ? (metrics.drop * 100).toFixed(1) + "%" : "—";
  $("before").textContent = metrics ? metrics.before.toFixed(4) : "—";
  $("after").textContent = metrics ? metrics.after.toFixed(4) : "—";
  $("bar").style.width = metrics ? Math.min(100, 100 * (1 - metrics.drop)) + "%" : "0%";
  $("detail").textContent = model.ok ? "独立采样列检验帧间变化。静止条纹需目视检查。" : model.reason;
  timeline();
  draw();
  return metrics;
}
function select(name) {
  mode = name;
  document
    .querySelectorAll("[data-mode]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === name)));
  draw();
}
function lock(value) {
  busy = value;
  if (value) playback(false);
  for (const el of document.querySelectorAll("body > header button,main button,main input")) {
    const needsModel =
      ["export", "amount", "png"].includes(el.id) || (el.dataset.mode && el.dataset.mode !== "raw");
    el.disabled = busy || (!model?.ok && needsModel) || (!clip && el.closest("main"));
  }
}
async function task(work) {
  lock(true);
  try {
    await work();
  } catch (e) {
    stat(e.message || "处理失败，请检查视频。");
  } finally {
    lock(false);
  }
}
async function analyze(data) {
  stat("正在分离横纹…");
  await new Promise((resolve) => setTimeout(resolve, 20));
  const { frames, w, h, name } = data;
  const rows = frames.map((v) => Halo.sample(v, frames[0], w, h)),
    result = Halo.analyze(rows);
  clip = data;
  model = result;
  profiles = rows;
  index = 0;
  strength = model.ok ? 1 : 0;
  $("name").textContent = name;
  $("format").textContent = w + " × " + h + "　" + data.duration.toFixed(2) + " s";
  $("time").max = frames.length - 1;
  canvas.width = w;
  canvas.height = h;
  stat(model.ok ? "●　分析完成　/　仅在本地处理" : "●　已保留原片");
  $("split").value = "46";
  select(model.ok ? "split" : "raw");
  summary();
}
function save(blob, ext) {
  if (!blob) throw Error("输出失败。");
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = "HaloDrift." + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  stat("已生成 " + a.download);
}
$("play").onclick = () => playback(!playing);
$("reset").onclick = () => {
  playback(false);
  index = 0;
  draw();
};
$("time").oninput = (e) => {
  playback(false);
  index = +e.target.value;
  draw();
};
$("split").oninput = draw;
$("amount").oninput = (e) => {
  strength = +e.target.value / 100;
  summary();
};
for (const b of document.querySelectorAll("[data-mode]")) b.onclick = () => select(b.dataset.mode);
$("open").onclick = () => $("file").click();
$("file").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file && !busy) task(async () => analyze(await ClipIO.read(file, stat)));
};
$("demo").onclick = () => task(() => analyze(studioScene()));
$("json").onclick = () => {
  playback(false);
  const { w, h, duration, frames } = clip;
  save(
    new Blob(
      [
        JSON.stringify(
          {
            format: "halodrift/preview/1",
            width: w,
            height: h,
            duration,
            frames: frames.length,
            strength,
            metrics: summary(),
            model,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
    "json",
  );
};
$("png").onclick = () => {
  playback(false);
  const c = ClipIO.drawFrame(corrected(index), clip.w, clip.h);
  c.toBlob((blob) => save(blob, "png"));
};
$("export").onclick = () => task(async () => save(await ClipIO.encode(clip, corrected, stat), "webm"));
$("why").onclick = $("help").onclick = () => {
  playback(false);
  $("guide").showModal();
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) playback(false);
});
document.addEventListener("keydown", (e) => {
  if (
    busy ||
    !clip ||
    $("guide").open ||
    e.target.tagName === "INPUT" ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey
  )
    return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    playback(false);
    index = (index + (e.key === "ArrowRight" ? 1 : -1) + clip.frames.length) % clip.frames.length;
    draw();
  }
});
task(() => analyze(studioScene()));
