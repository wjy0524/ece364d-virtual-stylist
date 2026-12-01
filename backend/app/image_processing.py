"""Shrink closet photos before they go to storage.

Phone photos are 3-5 MB each; the closet grid loads a dozen at once, which made
images slow or stall entirely on mobile. A 1280px JPEG keeps plenty of detail for
a 2-column grid and the detail screen at a few hundred KB.
"""

from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_SIDE = 1280
JPEG_QUALITY = 85


def shrink_image(data: bytes, content_type: str) -> tuple[bytes, str, str]:
    """Return (bytes, content_type, extension). Falls back to the original if Pillow
    can't read the file (e.g. HEIC without a plugin), so uploads never fail here."""
    try:
        with Image.open(BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)  # phones store rotation in EXIF
            img.thumbnail((MAX_SIDE, MAX_SIDE))
            if img.mode != "RGB":
                # flatten transparency onto white instead of black
                background = Image.new("RGB", img.size, (255, 255, 255))
                rgba = img.convert("RGBA")
                background.paste(rgba, mask=rgba.split()[-1])
                img = background
            out = BytesIO()
            img.save(out, "JPEG", quality=JPEG_QUALITY, optimize=True, progressive=True)
    except (UnidentifiedImageError, OSError, ValueError):
        ext = {"image/png": "png", "image/webp": "webp", "image/heic": "heic"}.get(content_type, "jpg")
        return data, content_type, ext
    return out.getvalue(), "image/jpeg", "jpg"
