import os
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

TARGET_SIZE = (256, 256)

DIRS = [
    os.path.join('public', 'assets', 'custom_uploaded', 'icons'),
    os.path.join('custom_assets', 'custom_uploaded', 'icons'),
]

# Optional backup path
BACKUP_ROOT = r'C:\Users\phiti\OneDrive\문서\My Games\newProjectVive'
if os.path.exists(BACKUP_ROOT):
    DIRS.append(os.path.join(BACKUP_ROOT, 'public', 'assets', 'custom_uploaded', 'icons'))
    DIRS.append(os.path.join(BACKUP_ROOT, 'custom_assets', 'custom_uploaded', 'icons'))

def process_and_save_icon(src_path, output_filenames):
    if not os.path.exists(src_path):
        print(f"[ERR] File not found: {src_path}")
        return False

    try:
        with Image.open(src_path) as pil_src:
            has_alpha = pil_src.mode in ('RGBA', 'LA') or ('transparency' in pil_src.info)
            pil_rgba = pil_src.convert('RGBA')
            rgba_arr = np.array(pil_rgba, dtype=np.uint8)
            img_rgb_u8 = rgba_arr[:, :, :3]
    except Exception as e:
        print(f"[ERR] Failed to load: {src_path} ({e})")
        return False

    corner_alphas = [
        int(rgba_arr[0, 0, 3]),
        int(rgba_arr[0, -1, 3]),
        int(rgba_arr[-1, 0, 3]),
        int(rgba_arr[-1, -1, 3]),
    ]
    fg_alpha_ratio = float(np.mean(rgba_arr[:, :, 3] > 16))

    if has_alpha and max(corner_alphas) <= 10 and 0.02 <= fg_alpha_ratio <= 0.98:
        pil_img = pil_rgba
    else:
        # Border-connected pure-white background mask using 4-connectivity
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
        pil_img = Image.fromarray(rgba)

    # Downscale cleanly to 256x256
    if pil_img.size != TARGET_SIZE:
        pil_img = pil_img.resize(TARGET_SIZE, Image.Resampling.LANCZOS)

    if isinstance(output_filenames, str):
        output_filenames = [output_filenames]

    for fname in output_filenames:
        if not fname.endswith('.webp'):
            fname += '.webp'
        for d in DIRS:
            os.makedirs(d, exist_ok=True)
            out_path = os.path.join(d, fname)
            pil_img.save(out_path, 'WEBP', quality=95, method=6)
            print(f"[OK] Saved {out_path} ({pil_img.size[0]}x{pil_img.size[1]} RGBA WebP)")

    return True

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print("Usage: python process_game_icons.py <src_path> <dest1.webp> [dest2.webp ...]")
        sys.exit(1)
    process_and_save_icon(sys.argv[1], sys.argv[2:])
