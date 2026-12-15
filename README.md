# HaloDrift · 横纹校正台

Correct a moving band of light in a locked-off shot, even when the clip covers only part of the lighting cycle. HaloDrift estimates the stripe already present in the **first frame** by fitting a circle to the changing coefficients of a single spatial wave. A separate set of image columns can veto the correction.

[Download the offline lab](https://github.com/wangjiajie265-svg/HaloDrift/releases/latest/download/HaloDrift.html) · [Mobile](docs/mobile.png) · [Synthetic H.264 input](docs/source.mp4) · [Corrected MP4](docs/result.mp4)

![A cassette in a split view with moving dark stripes at left and a recovered phase arc at right](docs/preview.png)

## 试用

下载 HTML，用新版 Chrome 或 Edge 打开。点击播放，拖动中线比较同一帧两侧。转动的磁带卷轴与滚动横纹由程序绘制，算法只接收模拟画面的像素。

- 在「打开视频」中选择机位固定、亮暗横纹上下移动的 SDR 片段。建议使用单个镜头。视频留在本地。
- 网页在前 4 秒内等间隔取样，最多 40 帧，按比例缩小到 960 × 540 以内。左右方向键逐帧观察，切换「增益图」查看提亮和压暗的区域。
- 网页导出校正后的完整预览帧、无声 WebM 抽帧短片和不含原始画面的 JSON。完整帧率处理见下方命令行。
- 右下角数字衡量留出列相对首帧的行亮度变化。固定的条纹在差分里会抵消，请结合原图目视检查。没有足够证据时程序保留原画、关闭图像和视频导出。

## Native-size command line

Use Python 3.12 and Node 22. From a source checkout in a virtual environment, run

```sh
python -m pip install numpy av
python tools/halodrift.py docs/source.mp4 --report analysis.json
python tools/halodrift.py docs/source.mp4 corrected.mp4 --strength 0.9
```

The second command uses two passes. It samples each decoded frame, sends row profiles over stdin to the same JavaScript solver used in the browser, then applies one gain per row at full resolution. The optional `--device cuda` applies the pixel gains using a CUDA build of PyTorch. Decoding, the profile estimator, model fit and H.264 encoding use the CPU. The extra transfers can outweigh GPU benefits.

Use 8–600 constant-rate SDR frames with even dimensions, width 64–8192, height 48–4320 and 1–240 fps. Choose new output paths. Output is silent H.264 at the input rate with timestamps starting at zero. Audio, metadata, rotation, variable frame timing and HDR are outside the workflow. If the fit fails a check, the CLI exits with code 2 and writes no video. A requested JSON report can still explain the rejection. The browser report describes sampled preview frames. The CLI always estimates coefficients from its own input.

## Why the circle matters

Let y be the pixel-center height divided by the image height, minus 0.5. The assumed log brightness of a stationary surface in an encoded SDR frame is

```text
scene(x, y) + global(t) + a(t) cos(2π f y) + b(t) sin(2π f y).
```

If the stripe shifts with nearly constant strength, the pair (a, b) travels around a circle centered on zero. Frame differences cancel stationary texture but give only the translated pair (a(t)−a(0), b(t)−b(0)). The center of this new circle is (−a(0), −b(0)). Subtracting it gives the coefficient pair for each frame. Centering the pairs by their temporal mean instead can leave a stationary pattern when phases are unevenly sampled.

1. Sample up to 168 columns per row. Reserve every third column for validation. Mask dark and clipped pixels. Take row medians of log luminance ratios to frame zero.
2. Scan 1–18 cycles per picture height, limited to one cycle per six rows. Refine the strongest peak, then fit cosine, sine and a free offset per frame using robust weights.
3. Fit the coefficient circle with iterative radial weighting. Reject poorly distributed phases, arcs below 1.65 radians, radial RMS scatter above 8%, or a single radius deviation over 20%. These are engineering heuristics.
4. Check the change on held-out columns. After removing per-frame offsets the RMS of log row ratios must drop by at least 45% at full strength. The dashboard reports the result at your selected strength.
5. Multiply RGB by the exponential of the negative fitted stripe. The global brightness term stays untouched.

The held-out score cannot prove the recovered center is correct. Even a strong score may coexist with a stationary artifact. Multiple moving bands, large moving subjects, camera movement, colored lights, clipped pixels and scene cuts can violate the model. The algorithm never recovers details lost to clipping. Check the gain map and compare a few frames visually.

## Reproduce the synthetic test

```sh
python tools/exercise.py trial
python tools/exercise.py trial-hd --hd --device cuda
```

Each command creates a new directory, generates a moving patch over a static textured chart, encodes a striped H.264 shot, runs the two-pass correction and decodes the output. The test checks frame count, timestamps, spatial frequency and RGB error in the rightmost 10% against the known clean chart. The temporal-centering baseline is given the true relative stripe field. It gets no second encoding penalty.

| 48 frames at 1920 × 1080, 24 fps | RGB RMS error in 8-bit levels |
| --- | ---: |
| Decoded input | 20.93 |
| Temporal centering with known relative gains | 14.39 |
| Decoded HaloDrift output | 2.92 |

The input stripe travels 2.82 radians. HaloDrift estimated 5.37511 cycles against a true 5.375. The held-out residual dropped by 98.34%. The CPU and CUDA pixel paths agreed byte-for-byte on every eighth frame before encoding on one RTX 5090 Laptop GPU with PyTorch 2.7.1+cu128 and PyAV 15.1. Measurements are specific to this synthetic scene. No general real-camera performance claim is intended.

## Build and test

```sh
python build.py
node --test tests/core.test.js
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The standard-library build creates `dist/HaloDrift.html`. The browser test checks the split view, controls, JSON and PNG exports, VP8/WebM encode and reload, bad input and portrait alignment. The browser needs WebCodecs with VP8 support for WebM export. The other controls are independent of that encoder.

MIT license.
