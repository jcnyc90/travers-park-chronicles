#!/usr/bin/env python3
"""
Travers Park Chronicles — True Northwest (NW) v3 Batch Generator
Updated 2026-12-22 after NW v2 visual rejection:
  - Anchors walk frames directly on the approved rear-3/4 NW idle poses
    (references/characters/m3-nw/v2/jusselia_nw_idle.png and spencer_nw_idle.png)
    instead of mirrored side/front walk sheets.
  - Adds strict anti-front-face, glasses, solid black sweatpants, consistent
    golden-tan cavapoo fur texture, and locked scale/camera-tilt guardrails.
Usage:
  pip install -q diffusers transformers accelerate sentencepiece protobuf pillow huggingface_hub rembg onnxruntime
  python3 pipeline/run_nw_v2.py
"""
import os
import shutil
import torch
from PIL import Image
from huggingface_hub import login
from diffusers import FluxKontextPipeline
from rembg import remove

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NW_V2_REFS = os.path.join(REPO_DIR, "references", "characters", "m3-nw", "v2")
OUT_DIR = os.environ.get("TPC_NW_OUT", "/content/tpc_nw_v3")


def load_anchor_png(path, side=1024):
    img = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    bg.alpha_composite(img)
    rgb = bg.convert("RGB")
    if rgb.size != (side, side):
        canvas = Image.new("RGB", (side, side), (255, 255, 255))
        scale = min((side * 0.85) / rgb.size[0], (side * 0.85) / rgb.size[1])
        resized = rgb.resize(
            (int(rgb.size[0] * scale), int(rgb.size[1] * scale)),
            Image.Resampling.LANCZOS,
        )
        canvas.paste(resized, ((side - resized.size[0]) // 2, (side - resized.size[1]) // 2))
        return canvas
    return rgb


def main():
    if not os.environ.get("HF_TOKEN"):
        login()

    j_anchor = load_anchor_png(os.path.join(NW_V2_REFS, "jusselia_nw_idle.png"))
    s_anchor = load_anchor_png(os.path.join(NW_V2_REFS, "spencer_nw_idle.png"))

    print("Loading FLUX.1-Kontext-dev onto GPU...")
    pipe = FluxKontextPipeline.from_pretrained(
        "black-forest-labs/FLUX.1-Kontext-dev",
        torch_dtype=torch.bfloat16,
    )
    pipe.enable_model_cpu_offload()

    os.makedirs(OUT_DIR, exist_ok=True)
    # Keep the approved rear-angle idle anchors in the output folder for easy contact-sheet checks
    for anchor_name in ("jusselia_nw_idle", "spencer_nw_idle"):
        shutil.copy2(
            os.path.join(NW_V2_REFS, f"{anchor_name}.png"),
            os.path.join(OUT_DIR, f"{anchor_name}.png"),
        )
        shutil.copy2(
            os.path.join(NW_V2_REFS, f"{anchor_name}_white.png"),
            os.path.join(OUT_DIR, f"{anchor_name}_white.png"),
        )

    j_lock = (
        "KEEP EXACT same rear-3/4 Northwest view walking AWAY up-left as reference image, "
        "exact same character height and centered scale, exact same hand-inked #181216 outline "
        "storybook illustration style, olive backpack squarely centered on back, dark curly afro, "
        "solid black hoodie, solid black sweatpants with NO white stripes, grey sneakers, "
        "thin dark glasses edge barely visible only if head turns slightly. "
        "NO front view, NO side profile turning toward camera, NO full face or eyes facing viewer, "
        "plain solid white background."
    )
    s_lock = (
        "KEEP EXACT same rear Northwest view walking AWAY up-left as reference image, "
        "exact same small golden-tan fluffy cavapoo body size and exact same soft painterly hand-inked "
        "fur texture (NO spiky fur, NO stippled dots, NO tight poodle curls, NO smooth flat cartoon fur), "
        "purple collar, floppy ears and curly tail facing viewer. "
        "DO NOT rotate dog toward camera, NO face, NO eyes, NO nose or snout visible, "
        "plain solid white background."
    )

    jobs = [
        ("jusselia_nw_walk_1", j_anchor, 211, f"Pose: left foot planted forward toward upper-left, right heel lifted behind mid-step. {j_lock}"),
        ("jusselia_nw_walk_2", j_anchor, 311, f"Pose: mid-stride passing pose, right knee passing close beside standing left leg, arms slightly relaxed. {j_lock}"),
        ("jusselia_nw_walk_3", j_anchor, 411, f"Pose: right foot planted forward toward upper-left, left heel lifted behind mid-step. {j_lock}"),
        ("jusselia_nw_walk_4", j_anchor, 511, f"Pose: mid-stride passing pose, left knee passing close beside standing right leg, arms gently swinging. {j_lock}"),
        ("spencer_nw_walk_1", s_anchor, 711, f"Pose: trotting away toward upper-left, right hind paw lifted and pushing back, tail slightly raised. {s_lock}"),
        ("spencer_nw_walk_2", s_anchor, 811, f"Pose: trotting away toward upper-left, left hind paw pushing back, slight forward weight shift. {s_lock}"),
        ("spencer_nw_walk_3", s_anchor, 911, f"Pose: trotting away toward upper-left, paws gathered underneath body mid-stride. {s_lock}"),
        ("spencer_nw_walk_4", s_anchor, 1011, f"Pose: trotting away toward upper-left, opposite hind stride extending, curly tail swinging gently. {s_lock}"),
    ]

    for name, ref_img, seed, prompt in jobs:
        print(f"Generating {name} (seed {seed})...")
        gen = torch.Generator(device="cpu").manual_seed(seed)
        img = pipe(
            image=ref_img,
            prompt=prompt,
            guidance_scale=3.5,
            num_inference_steps=28,
            generator=gen,
        ).images[0]
        img.save(os.path.join(OUT_DIR, f"{name}_white.png"))
        remove(img).save(os.path.join(OUT_DIR, f"{name}.png"))

    zip_path = shutil.make_archive(OUT_DIR, "zip", OUT_DIR)
    print("ALL DONE:", zip_path)


if __name__ == "__main__":
    main()
