"use strict";
const ClipIO = (() => {
  const makeCanvas = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };
  function wait(video, event) {
    return new Promise((resolve, reject) => {
      const end = (e) => {
        clearTimeout(timer);
        video.removeEventListener(event, end);
        video.removeEventListener("error", end);
        if (e?.type === event) resolve();
        else reject(Error("视频读取失败，请用浏览器支持的短视频。"));
      };
      const timer = setTimeout(end, 9000);
      video.addEventListener(event, end);
      video.addEventListener("error", end);
    });
  }
  async function read(file, update) {
    const video = document.createElement("video"),
      src = URL.createObjectURL(file);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    try {
      const ready = wait(video, "loadeddata");
      video.src = src;
      await ready;
      const duration = Math.min(video.duration, 4);
      if (!Number.isFinite(duration) || duration < 0.5) throw Error("需要至少 0.5 秒的可定位视频。");
      const ratio = Math.min(1, 960 / video.videoWidth, 540 / video.videoHeight);
      const w = 2 * Math.floor((video.videoWidth * ratio) / 2),
        h = 2 * Math.floor((video.videoHeight * ratio) / 2);
      if (h < 48 || w < 64) throw Error("视频尺寸太小或画幅太窄。");
      const c = makeCanvas(w, h).getContext("2d", { willReadFrequently: true });
      const frames = [],
        n = Math.min(40, Math.max(8, Math.round(duration * 10)));
      for (let i = 0; i < n; i++) {
        update(`取样 ${i + 1} / ${n}`);
        if (i) {
          const seeked = wait(video, "seeked");
          video.currentTime = (i * duration) / n;
          await seeked;
        }
        c.drawImage(video, 0, 0, w, h);
        frames.push(c.getImageData(0, 0, w, h).data);
      }
      return { frames, w, h, duration, name: file.name };
    } finally {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(src);
    }
  }
  function drawFrame(data, w, h) {
    const c = makeCanvas(w, h);
    c.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
    return c;
  }
  function concat(parts) {
    const total = parts.reduce((n, b) => n + b.byteLength, 0);
    const bytes = new Uint8Array(total);
    let pos = 0;
    for (const a of parts) {
      bytes.set(a, pos);
      pos += a.length;
    }
    return bytes;
  }
  function integer(n, width = 1) {
    while (n >= 256 ** width) width++;
    const bytes = new Uint8Array(width);
    for (let i = width - 1; i >= 0; i--) {
      bytes[i] = n % 256;
      n = Math.floor(n / 256);
    }
    return bytes;
  }
  function el(id, ...parts) {
    const body = concat(parts);
    let k = 1;
    while (body.length >= 128 ** k - 1) k++;
    return concat([integer(id), integer(body.length + 128 ** k, k), body]);
  }
  // Single VP8 track, one cluster, timestamps in milliseconds.
  function webm(frames, w, h, seconds) {
    const u = (id, n) => el(id, integer(n));
    const txt = (id, s) => el(id, new TextEncoder().encode(s));
    const head = el(
      0x1a45dfa3,
      u(0x4286, 1),
      u(0x42f7, 1),
      u(0x42f2, 4),
      u(0x42f3, 8),
      txt(0x4282, "webm"),
      u(0x4287, 2),
      u(0x4285, 2),
    );
    const duration = new Uint8Array(8);
    new DataView(duration.buffer).setFloat64(0, seconds * 1000);
    const info = el(
      0x1549a966,
      u(0x2ad7b1, 1000000),
      txt(0x4d80, "HaloDrift"),
      txt(0x5741, "HaloDrift"),
      el(0x4489, duration),
    );
    const tracks = el(
      0x1654ae6b,
      el(
        0xae,
        u(0xd7, 1),
        u(0x73c5, 1),
        u(0x83, 1),
        txt(0x86, "V_VP8"),
        u(0x23e383, Math.round((seconds * 1e9) / frames.length)),
        el(0xe0, u(0xb0, w), u(0xba, h)),
      ),
    );
    const cluster = el(
      0x1f43b675,
      u(0xe7, 0),
      ...frames.map(({ time, key, data }) =>
        el(0xa3, integer(0x81), integer(time, 2), integer(key ? 128 : 0), data),
      ),
    );
    return new Blob([head, el(0x18538067, info, tracks, cluster)], { type: "video/webm" });
  }
  async function encode(clip, corrected, progress) {
    const { w, h, duration, frames } = clip;
    if (typeof VideoEncoder === "undefined") throw Error("浏览器不支持编码，请用新版桌面 Chrome 或 Edge。");
    const config = {
      width: w,
      height: h,
      codec: "vp8",
      bitrate: 4000000,
      framerate: frames.length / duration,
      latencyMode: "quality",
    };
    if (!(await VideoEncoder.isConfigSupported(config)).supported)
      throw Error("当前浏览器不支持 VP8 输出。");
    const result = [];
    let issue;
    const encoder = new VideoEncoder({
      output(chunk) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        result.push({ data, key: chunk.type === "key", time: Math.round(chunk.timestamp / 1000) });
      },
      error(e) {
        issue = e;
      },
    });
    try {
      encoder.configure(config);
      for (let i = 0; i < frames.length; i++) {
        progress(`编码 ${i + 1} / ${frames.length}`);
        const frame = new VideoFrame(drawFrame(corrected(i), w, h), {
          timestamp: Math.round((i * duration * 1e6) / frames.length),
        });
        try {
          encoder.encode(frame, { keyFrame: i === 0 });
        } finally {
          frame.close();
        }
        if (encoder.encodeQueueSize > 5) await new Promise((resolve) => setTimeout(resolve, 10));
        if (issue) throw issue;
      }
      await encoder.flush();
      if (issue || result.length !== frames.length) throw Error("编码帧数不完整，请重新导出。");
      return webm(result, w, h, duration);
    } finally {
      if (encoder.state !== "closed") encoder.close();
    }
  }
  return { read, encode, drawFrame };
})();
