#!/usr/bin/env python3
"""Generate Whats-Flow (quart-ai) desktop icons & Squirrel installer splash GIF.

Reads source brand assets from public/brand/:
  - public/brand/quart-icon.png         -> public/icon.png (256x256), tray-icon.png (32x32), icon.ico
  - public/brand/quart-mascot-wave.png  -> public/installer-splash.gif (Squirrel loadingGif)

Usage: python scripts/generate-icons.py
"""
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, "public")
BRAND = os.path.join(PUBLIC, "brand")


def main():
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        if os.path.exists(os.path.join(PUBLIC, "icon.ico")) and os.path.exists(
            os.path.join(PUBLIC, "installer-splash.gif")
        ):
            print("[icons] Pillow not installed; keeping pre-generated quart-ai icons.")
            return
        print("[icons] ERROR: Pillow is required (`pip install pillow`).", file=sys.stderr)
        sys.exit(1)

    icon_src = os.path.join(BRAND, "quart-icon.png")
    mascot_src = os.path.join(BRAND, "quart-mascot-wave.png")
    if not os.path.exists(icon_src):
        print(f"[icons] Missing {icon_src}", file=sys.stderr)
        sys.exit(1)

    base_icon = Image.open(icon_src).convert("RGBA")

    # 1. Window/app icon (256x256) and tray icon (32x32)
    icon_256 = base_icon.resize((256, 256), Image.Resampling.LANCZOS)
    icon_256.save(os.path.join(PUBLIC, "icon.png"), format="PNG")

    tray_32 = base_icon.resize((32, 32), Image.Resampling.LANCZOS)
    tray_32.save(os.path.join(PUBLIC, "tray-icon.png"), format="PNG")

    # 2. Multi-resolution Windows .ico for Electron + Squirrel Setup.exe
    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    icon_256.save(os.path.join(PUBLIC, "icon.ico"), format="ICO", sizes=ico_sizes)
    print("[icons] Generated public/icon.png, public/tray-icon.png, public/icon.ico")

    # 3. Animated Squirrel.Windows loadingGif (460x320) featuring the quart-ai mascot
    if os.path.exists(mascot_src):
        W, H = 460, 320
        bg_color = (8, 17, 36)       # #081124 deep quart navy
        card_color = (14, 27, 54)    # #0e1b36
        accent_blue = (37, 99, 235)  # #2563eb quart blue
        bright_blue = (96, 165, 250) # #60a5fa
        text_white = (241, 245, 249)
        text_muted = (148, 163, 184)

        mascot = Image.open(mascot_src).convert("RGBA")
        # Crop transparent/white margins slightly if needed and fit cleanly
        bbox = mascot.getbbox()
        if bbox:
            mascot = mascot.crop(bbox)
        mascot.thumbnail((165, 165), Image.Resampling.LANCZOS)

        badge = base_icon.resize((28, 28), Image.Resampling.LANCZOS)

        try:
            font_title = ImageFont.truetype("arialbd.ttf", 24)
            font_sub = ImageFont.truetype("arialbd.ttf", 13)
            font_small = ImageFont.truetype("arial.ttf", 12)
        except Exception:
            font_title = ImageFont.load_default()
            font_sub = ImageFont.load_default()
            font_small = ImageFont.load_default()

        frames = []
        num_frames = 20
        for i in range(num_frames):
            t = i / num_frames
            bob_y = int(round(math.sin(t * 2 * math.pi) * 6))

            frame = Image.new("RGBA", (W, H), bg_color + (255,))
            draw = ImageDraw.Draw(frame)

            # Outer subtle card border
            draw.rounded_rectangle(
                [(12, 12), (W - 12, H - 12)],
                radius=18,
                fill=card_color,
                outline=(37, 99, 235, 90),
                width=2,
            )

            # Mascot centered near top-middle with gentle bounce
            mx = (W - mascot.width) // 2
            my = 28 + bob_y
            frame.alpha_composite(mascot, (mx, my))

            # Brand badge + title
            title_y = 202
            frame.alpha_composite(badge, (132, title_y))
            draw.text((168, title_y + 2), "Whats-Flow", fill=text_white, font=font_title)

            # Powered by quart-ai subtitle
            draw.text((178, title_y + 32), "by quart-ai", fill=bright_blue, font=font_sub)

            # Animated installation progress bar
            bar_x1, bar_y1, bar_x2, bar_y2 = 64, 266, W - 64, 274
            draw.rounded_rectangle([(bar_x1, bar_y1), (bar_x2, bar_y2)], radius=4, fill=(30, 41, 59))
            bar_w = bar_x2 - bar_x1
            pulse_w = 110
            pulse_x = bar_x1 + int(((bar_w + pulse_w) * t)) - pulse_w
            px1 = max(bar_x1, pulse_x)
            px2 = min(bar_x2, pulse_x + pulse_w)
            if px2 > px1:
                draw.rounded_rectangle([(px1, bar_y1), (px2, bar_y2)], radius=4, fill=accent_blue)

            draw.text((152, 282), "Installing Whats-Flow...", fill=text_muted, font=font_small)

            frames.append(frame.convert("P", palette=Image.Palette.ADAPTIVE, colors=256))

        splash_path = os.path.join(PUBLIC, "installer-splash.gif")
        frames[0].save(
            splash_path,
            save_all=True,
            append_images=frames[1:],
            duration=65,
            loop=0,
            optimize=True,
        )
        print("[icons] Generated public/installer-splash.gif")


if __name__ == "__main__":
    main()
