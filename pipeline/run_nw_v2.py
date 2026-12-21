#!/usr/bin/env python3
"""
Travers Park Chronicles — True Northwest (NW) v2 Batch Generator
Designed to run on a GPU host (e.g. Google Colab G4) over SSH/Termius with zero manual uploads.
Usage:
  pip install -q diffusers transformers accelerate sentencepiece protobuf pillow huggingface_hub rembg onnxruntime
  python3 pipeline/run_nw_v2.py
"""
import os
import shutil
import torch
from PIL import Image, ImageOps
from huggingface_hub import login
from diffusers import FluxKontextPipeline
from rembg import remove

REPO_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPRITES = os.path.join(REPO_DIR, "web", "assets", "sprites", "m3")
OUT_DIR = os.environ.get("TPC_NW_OUT", "/content/tpc_nw_v2")


def load_first_frame(path, expected_frames):
    img = Image.open(path).convert("RGBA")
    w, h = img.size
    if w > h * 1.6:
        img = img.crop((0, 0, w // expected_frames, h))
    bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
    bg.alpha_composite(img)
    side = max(bg.size[0], bg.size[1], 768)
    canvas = Image.new("RGB", (side, side), (255, 255, 255))
    scale = min((side * 0.82) / bg.size[0], (side * 0.82) / bg.size[1])
    resized = bg.convert("RGB").resize(
        (int(bg.size[0] * scale), int(bg.size[1] * scale)),
        Image.Resampling.LANCZOS,
    )
    canvas.paste(resized, ((side - resized.size[0]) // 2, (side - resized.size[1]) // 2))
    return canvas


def main():
    if not os.environ.get("HF_TOKEN"):
        login()

    j_guide = ImageOps.mirror(load_first_frame(os.path.join(SPRITES, "jusselia_walk.png"), 4))
    s_guide = ImageOps.mirror(load_first_frame(os.path.join(SPRITES, "spencer_walk.png"), 6))

    print("Loading FLUX.1-Kontext-dev onto GPU...")
    pipe = FluxKontextPipeline.from_pretrained(
        "black-forest-labs/FLUX.1-Kontext-dev",
        torch_dtype=torch.bfloat16,
    )
    pipe.enable_model_cpu_offload()

    os.makedirs(OUT_DIR, exist_ok=True)
    jobs = [
        ("jusselia_nw_idle", j_guide, 101, "Rear view facing up-left, zero face or eyes visible. Back of curly afro, olive backpack centered, black hoodie, black sweatpants, grey sneakers. Standing still. Hand-inked storybook style, plain white background."),
        ("jusselia_nw_walk_1", j_guide, 202, "Rear view walking up-left, zero face visible. Olive backpack on back, black hoodie, black sweatpants, grey sneakers. Left leg stepping forward, right heel lifted behind. Hand-inked storybook style, plain white background."),
        ("jusselia_nw_walk_2", j_guide, 303, "Rear view walking up-left, zero face visible. Olive backpack on back, black hoodie, black sweatpants, grey sneakers. Both knees close together mid-stride passing pose. Hand-inked storybook style, plain white background."),
        ("jusselia_nw_walk_3", j_guide, 404, "Rear view walking up-left, zero face visible. Olive backpack on back, black hoodie, black sweatpants, grey sneakers. Right leg stepping forward, left heel lifted behind. Hand-inked storybook style, plain white background."),
        ("jusselia_nw_walk_4", j_guide, 505, "Rear view walking up-left, zero face visible. Olive backpack on back, black hoodie, black sweatpants, grey sneakers. Right leg straight under body, left foot tucked behind passing. Hand-inked storybook style, plain white background."),
        ("spencer_nw_idle", s_guide, 606, "Small fluffy golden cavapoo dog, purple collar, rear view facing AWAY up-left. Show curly tail, fluffy back, floppy ears from behind, zero eyes or nose visible. Standing still. Hand-inked storybook style, plain white background."),
        ("spencer_nw_walk_1", s_guide, 707, "Small fluffy golden cavapoo dog, purple collar, rear view trotting AWAY up-left. Zero eyes or nose visible. Right rear leg pushing back, tail raised. Hand-inked storybook style, plain white background."),
        ("spencer_nw_walk_2", s_guide, 808, "Small fluffy golden cavapoo dog, purple collar, rear view trotting AWAY up-left. Zero eyes or nose visible. Left rear leg stretched back, body dipping forward. Hand-inked storybook style, plain white background."),
        ("spencer_nw_walk_3", s_guide, 909, "Small fluffy golden cavapoo dog, purple collar, rear view trotting AWAY up-left. Zero eyes or nose visible. All paws tucked close under body mid-hop. Hand-inked storybook style, plain white background."),
        ("spencer_nw_walk_4", s_guide, 1010, "Small fluffy golden cavapoo dog, purple collar, rear view trotting AWAY up-left. Zero eyes or nose visible. Opposite stride, curly tail swinging right. Hand-inked storybook style, plain white background."),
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
