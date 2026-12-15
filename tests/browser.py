import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("path", type=Path, nargs="?", default=Path("dist/HaloDrift.html"))
parser.add_argument("--channel")
parser.add_argument("--screens", type=Path)
args = parser.parse_args()
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel=args.channel)
    page = browser.new_page(offline=True, viewport={"width": 1400, "height": 950})
    page.set_default_timeout(24000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda req: errors.append(req.url) if req.url.startswith("http") else None,
    )
    page.goto(args.path.resolve().as_uri())
    page.wait_for_function("!busy && model?.ok")
    loc = page.locator
    for width in (1400, 1024, 820, 320, 390):
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            width
        )
        if args.screens and width in (1400, 390):
            args.screens.mkdir(exist_ok=True, parents=True)
            img = "preview.png" if width == 1400 else "mobile.png"
            page.screenshot(path=args.screens / img, full_page=True)
    page.set_viewport_size({"width": 1350, "height": 965})
    assert abs(page.evaluate("model.cycles") - 5.37) < 0.003
    assert page.evaluate("model.check.drop>.98")
    page.click("#play")
    page.wait_for_function("index>=2")
    page.click("#play")
    page.click("#reset")
    page.keyboard.press("ArrowRight")
    assert page.evaluate("index===1")
    page.click("[data-mode=map]")
    assert loc("#split").is_hidden()
    page.click("[data-mode=split]")
    loc("#split").fill("28")
    loc("#amount").fill("0")
    assert loc("#drop").inner_text() == "0.0%"
    loc("#amount").fill("100")

    def download(sel):
        with page.expect_download() as d:
            page.click(sel)
        return d.value.path().read_bytes()

    cfg = json.loads(download("#json"))
    assert len(cfg["model"]["gains"]) == 32 and "name" not in cfg
    assert download("#png").startswith(b"\x89PNG")
    output = download("#export")
    assert output[:4] == bytes.fromhex("1a45dfa3")
    page.wait_for_function("!busy")

    def load(payload):
        loc("#file").set_input_files(
            {"name": "clip.webm", "mimeType": "video/webm", "buffer": payload}
        )

    load(output)
    page.wait_for_function("!busy && clip.name==='clip.webm'")
    assert page.evaluate("clip.frames.length===32 && clip.w===960 && clip.h===540")
    assert loc("#export").is_disabled()
    page.click("#demo")
    page.wait_for_function("!busy && model.ok")
    page.evaluate("""async()=>{
      const blob=await ClipIO.encode(clip,i=>clip.frames[i],()=>{});
      const files=new DataTransfer();
      files.items.add(new File([blob],"raw.webm",{type:"video/webm"}));
      document.querySelector("#file").files=files.files;
      document.querySelector("#file").dispatchEvent(new Event("change"));
    }""")
    page.wait_for_function("!busy && clip.name==='raw.webm'")
    assert page.evaluate("model.ok && Math.abs(model.cycles-5.37)<.04")
    page.evaluate("""()=>{
      clip.w=300;clip.h=500;canvas.width=300;canvas.height=500;
      document.getElementById("split").value="25";
      alignSplit();
    }""")
    positions = page.evaluate("""()=>{
      const d=document.querySelector('#divider').getBoundingClientRect(),v=canvas.getBoundingClientRect();
      return [d.x+1,v.x+v.width/2-.25*v.height*.6]
    }""")
    assert abs(positions[0] - positions[1]) < 1.5
    load(b"not valid media")
    page.wait_for_function(
        "!busy && document.getElementById('status').textContent.includes('读取失败')"
    )
    page.click("#help")
    assert loc("#guide").is_visible()
    assert not errors, errors
    browser.close()
    print("PASS offline desktop, mobile, interactions and exports")
