"""Product photo limits and format detection.

The format is taken from the file's first bytes, never from the client's Content-Type or file
name, and only raster formats are accepted (no SVG), so a stored file can only ever be served
and shown as an image.
"""

MAX_IMAGE_BYTES = 2 * 1024 * 1024  # Stays well under the 4.5 MB request limit on Vercel.
MAX_IMAGES_PER_PRODUCT = 6


def detect_image_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


def image_url(image_id: int) -> str:
    """API-relative address of a stored photo; the frontend prefixes it with its API base."""
    return f"/catalog/images/{image_id}"
