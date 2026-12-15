"""Run a complete SDR round trip with a moving calibration target and known gain."""

import argparse
import math
import time
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from halodrift import inspect, render, transform


def generate(folder, h, n):
    w = h * 16 // 9
    y, x = np.mgrid[:h, :w].astype("float32")
    u = x / w
    v = y / h
    base = np.stack(
        (
            48 + 70 * u + 20 * np.cos(v * 60),
            46 + 95 * v,
            116 + 42 * np.sin((u + v) * 23),
        ),
        axis=2,
    )
    base[(x % (w // 8) < w * 0.003) | (y % (h // 6) < h * 0.007)] = 154
    theta = 2 * np.pi * 5.375 * ((np.arange(h) + 0.5) / h - 0.5)
    phi = np.linspace(-0.4, 2.42, n)
    stripes = 0.26 * np.cos(theta + phi[:, None])
    with (
        (folder / "source.mp4").open("xb") as sink,
        av.open(sink, "w", format="mp4") as out,
    ):
        stream = out.add_stream("libx264", rate=24)
        stream.codec_context.width = w
        stream.codec_context.height = h
        stream.codec_context.pix_fmt = "yuv420p"
        stream.codec_context.options = {"crf": "18", "preset": "veryfast"}
        for i in range(n):
            rgb = base.copy()
            rgb[
                ((u - 0.2 - 0.61 * i / n) * w / h) ** 2
                + (v - 0.45 - 0.1 * math.sin(i * 0.23)) ** 2
                < 0.1**2
            ] = [168, 68, 22]
            data = np.rint(
                rgb * np.exp(stripes[i]).astype("float32")[:, None, None]
            ).astype("uint8")
            frame = av.VideoFrame.from_ndarray(data, format="rgb24")
            frame.pts = i
            frame.time_base = Fraction(1, 24)
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
    return stripes, base


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="A new folder")
    parser.add_argument("--hd", action="store_true")
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    args.folder.mkdir()
    n = 48 if args.hd else 18
    stripe, base = generate(args.folder, 1080 if args.hd else 180, n)
    src = args.folder / "source.mp4"
    dst = args.folder / "result.mp4"
    start = time.perf_counter()
    model, w, h, rate, frames = inspect(src)
    assert model["ok"], model
    assert len(model["gains"]) == frames == n and rate == 24
    print("analysis", round(time.perf_counter() - start, 3), "s", flush=True)
    start = time.perf_counter()
    render(src, dst, model, w, h, rate, 1, args.device)
    print("render", round(time.perf_counter() - start, 3), "s", flush=True)
    cpu = transform(model, h, 1, "cpu")
    chosen = transform(model, h, 1, args.device)
    delta = 0
    errors = []
    # Rightmost 10% of the scene is a static textured witness.
    sl = (slice(None), slice(w * 9 // 10, None))
    ref = base[sl]
    with av.open(str(src)) as original, av.open(str(dst)) as corrected:
        for i, (a, b) in enumerate(
            zip(original.decode(video=0), corrected.decode(video=0), strict=True)
        ):
            assert a.time == b.time
            data = a.to_ndarray(format="rgb24")
            if i % 8 == 0:
                diff = cpu(data, i).astype("int16") - chosen(data, i)
                delta = max(delta, int(np.abs(diff).max()))
            uncorrected = data[sl]
            result = b.to_ndarray(format="rgb24")[sl]
            # Oracle temporal centering sees true RELATIVE gain and leaves its mean.
            oracle = uncorrected * np.exp(stripe.mean(0) - stripe[i])[:, None, None]
            errors.append(
                [np.mean((im - ref) ** 2) for im in (uncorrected, oracle, result)]
            )
    assert len(errors) == n
    rms = np.sqrt(np.mean(errors, axis=0))
    print(
        "frames",
        n,
        "size",
        w,
        h,
        "cycles",
        model["cycles"],
        "held-out drop",
        model["check"]["drop"],
    )
    print("RGB RMS input / oracle temporal centering / decoded output", rms.tolist())
    print("max CPU/device byte delta", delta)
    assert delta <= 1 and abs(model["cycles"] - 5.375) < 0.04 and rms[2] < rms[1] * 0.55


if __name__ == "__main__":
    main()
