"""Native frame-rate correction of one short, fixed-camera SDR shot."""

import argparse
import json
import math
import subprocess
import warnings
from pathlib import Path

import av
import numpy as np


def compare(rgb, ref):
    # Same interleaved columns and brightness model as the browser.
    def luma(values):
        return values @ np.array([0.2126, 0.7152, 0.0722])

    a, b = luma(rgb), luma(ref)
    valid = (a >= 12) & (b >= 12) & (rgb.max(2) < 250) & (ref.max(2) < 250)
    v = np.where(valid, np.log(np.maximum(a, 1) / np.maximum(b, 1)), np.nan)
    split = np.arange(rgb.shape[1]) % 3 == 1
    result = {}
    for key, mask in [("fit", ~split), ("hold", split)]:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            row = np.nanmedian(v[:, mask], axis=1)
        row[valid[:, mask].mean(1) < 0.22] = np.nan
        result[key] = [x if math.isfinite(x) else None for x in row.tolist()]
    return result


def inspect(path):
    profiles = []
    ref = None
    with av.open(str(path)) as source:
        stream = source.streams.video[0]
        rate = stream.average_rate
        w, h = stream.codec_context.width, stream.codec_context.height
        if not rate or not 1 <= float(rate) <= 240:
            raise ValueError("A known constant frame rate from 1 to 240 is required.")
        if not (48 <= h <= 4320 and 64 <= w <= 8192) or w % 2 or h % 2:
            raise ValueError("Expected even dimensions, 64–8192 wide by 48–4320 high.")
        count = min(w, 168)
        cols = np.floor((np.arange(count) + 0.5) * w / count).astype(int)
        stream.codec_context.thread_type = "SLICE"
        for i, frame in enumerate(source.decode(stream)):
            if i >= 600:
                raise ValueError("Use a single shot of 8–600 frames.")
            if frame.width != w or frame.height != h or frame.time is None:
                raise ValueError("Mixed dimensions or missing timestamps.")
            if getattr(frame, "rotation", 0):
                raise ValueError("Apply display rotation before processing.")
            if i == 0:
                first = frame.time
            if abs(frame.time - first - i / float(rate)) > max(
                0.002, float(stream.time_base) * 1.1
            ):
                raise ValueError(
                    "Variable frame timing. Convert to constant fps first."
                )
            sample = frame.to_ndarray(format="rgb24")[:, cols, :].copy()
            if ref is None:
                ref = sample
            profiles.append(compare(sample, ref))
    if len(profiles) < 8:
        raise ValueError("At least eight decoded frames required.")
    node = Path(__file__).with_name("analyze.cjs")
    out = subprocess.run(
        ["node", str(node)],
        input=json.dumps(profiles, allow_nan=False).encode(),
        capture_output=True,
        check=True,
    )
    model = json.loads(out.stdout)
    return model, w, h, rate, len(profiles)


def transform(model, h, strength, device):
    coeff = np.array([[row["a"], row["b"]] for row in model["gains"]])
    angle = (np.arange(h, dtype=np.float64) + 0.5) / h - 0.5
    angle *= 2 * math.pi * model["cycles"]
    factors = np.exp(
        -strength * (coeff @ np.stack([np.cos(angle), np.sin(angle)]))
    ).astype(np.float32)
    if device == "cuda":
        import torch

        if not torch.cuda.is_available():
            raise ValueError("PyTorch CUDA is unavailable.")
        gains = torch.from_numpy(factors).cuda()

        def process(rgb, i):
            data = torch.from_numpy(rgb).cuda()
            return (
                (data * gains[i, :, None, None])
                .round_()
                .clamp_(0, 255)
                .to(torch.uint8)
                .cpu()
                .numpy()
            )
    else:

        def process(rgb, i):
            data = rgb * factors[i, :, None, None]
            return np.rint(data, out=data).clip(0, 255, out=data).astype(np.uint8)

    return process


def render(src, dst, model, w, h, rate, strength, device):
    process = transform(model, h, strength, device)
    with (
        av.open(str(src)) as source,
        dst.open("xb") as sink,
        av.open(sink, mode="w", format="mp4") as target,
    ):
        stream = target.add_stream("libx264", rate=rate)
        stream.codec_context.width = w
        stream.codec_context.height = h
        stream.codec_context.pix_fmt = "yuv420p"
        stream.codec_context.options = {"crf": "16", "preset": "veryfast"}
        n = 0
        for i, frame in enumerate(source.decode(video=0)):
            rgb = frame.to_ndarray(format="rgb24")
            clean = process(rgb, i)
            output = av.VideoFrame.from_ndarray(clean, format="rgb24")
            output.pts = i
            output.time_base = 1 / rate
            for packet in stream.encode(output):
                target.mux(packet)
            n += 1
        if n != len(model["gains"]):
            raise ValueError("Source length changed during rendering.")
        for packet in stream.encode():
            target.mux(packet)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument(
        "output", nargs="?", type=Path, help="New silent MP4. Omit to inspect only."
    )
    parser.add_argument("--report", type=Path, help="Write a new JSON report.")
    parser.add_argument("--strength", type=float, default=1)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    args = parser.parse_args()
    if not 0 <= args.strength <= 1:
        parser.error("Strength must be in [0,1].")
    if args.output and args.output.suffix.lower() != ".mp4":
        parser.error("Use a new .mp4 path for the silent output.")
    for target in (args.output, args.report):
        if target is not None and target.exists():
            parser.error(f"Path already exists: {target.name}")
    if args.output and args.report and args.output.resolve() == args.report.resolve():
        parser.error("Output paths must differ.")
    model, w, h, rate, n = inspect(args.input)
    report = {
        "format": "halodrift/1",
        "width": w,
        "height": h,
        "rate": str(rate),
        "frames": n,
        "strength": args.strength,
        "model": model,
    }
    if args.report:
        with args.report.open("x", encoding="utf8") as file:
            json.dump(report, file, ensure_ascii=False, indent=2)
    print(json.dumps({k: v for k, v in model.items() if k != "gains"}))
    if not model["ok"]:
        print("Unreliable fit. No video written.")
        raise SystemExit(2)
    if args.output:
        render(args.input, args.output, model, w, h, rate, args.strength, args.device)
        print(f"Rendered {n} silent H.264 frames at {rate} fps.")


if __name__ == "__main__":
    main()
