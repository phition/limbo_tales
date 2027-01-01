import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

DIRS = [
    os.path.join('public', 'assets', 'portraits'),
    os.path.join('custom_assets', 'portraits')
]

TARGET_SIZE = (512, 512)

def process_and_save_portrait(src_path, output_filename):
    if not os.path.exists(src_path):
        print(f"[ERR] File not found: {src_path}")
        return False

    try:
        with Image.open(src_path) as pil_src:
            img_rgb_u8 = np.array(pil_src.convert('RGB'), dtype=np.uint8)
    except Exception as e:
        print(f"[ERR] Failed to load: {src_path} ({e})")
        return False

    # Border-connected white background mask using 4-connectivity
    white_candidates = np.all(img_rgb_u8 >= 238, axis=2)
    labeled, _ = ndimage.label(white_candidates)
    border_labels = np.unique(np.concatenate([
        labeled[0, :], labeled[-1, :], labeled[:, 0], labeled[:, -1]
    ]))
    border_labels = border_labels[border_labels != 0]
    bg_mask = np.isin(labeled, border_labels).astype(np.uint8)
    char_mask = ((1 - bg_mask) * 255).astype(np.uint8)

    # Anti-alias mask identically to GaussianBlur((3, 3), 0.8)
    char_mask_smooth = np.clip(
        ndimage.gaussian_filter(char_mask.astype(np.float32), sigma=0.8, truncate=1.5),
        0, 255
    ).astype(np.uint8)

    # Vectorized color unmatting
    alpha = char_mask_smooth.astype(np.float32) / 255.0
    img_rgb = img_rgb_u8.astype(np.float32)
    alpha_clamped = np.clip(alpha, 1e-4, 1.0)[:, :, None]
    unmatted = (img_rgb - 255.0 * (1.0 - alpha[:, :, None])) / alpha_clamped
    unmatted = np.clip(unmatted, 0, 255).astype(np.uint8)

    rgba = np.dstack((unmatted, char_mask_smooth))
    pil_img = Image.fromarray(rgba, 'RGBA')

    # Downscale cleanly to 512x512
    if pil_img.size != TARGET_SIZE:
        pil_img = pil_img.resize(TARGET_SIZE, Image.Resampling.LANCZOS)

    # Save as WebP
    for d in DIRS:
        os.makedirs(d, exist_ok=True)
        out_path = os.path.join(d, output_filename)
        pil_img.save(out_path, 'WEBP', quality=95, method=6)
        print(f"[OK] Saved {out_path} ({pil_img.size[0]}x{pil_img.size[1]} RGBA WebP)")

    return True

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print("Usage: python process_portrait_03.py <src_path> <output_filename.webp>")
        sys.exit(1)
    src = sys.argv[1]
    dest = sys.argv[2]
    process_and_save_portrait(src, dest)
