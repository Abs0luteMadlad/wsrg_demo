import io
import base64
import pytest
from PIL import Image
from main import compress_image_to_base64


def make_jpeg_bytes(width=100, height=100):
    img = Image.new("RGB", (width, height), color=(200, 100, 50))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def make_png_rgba_bytes(width=100, height=100):
    img = Image.new("RGBA", (width, height), color=(200, 100, 50, 128))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_compress_returns_valid_base64():
    result = compress_image_to_base64(make_jpeg_bytes())
    decoded = base64.b64decode(result)
    assert len(decoded) > 0


def test_compress_resizes_large_image():
    large_bytes = make_jpeg_bytes(width=2000, height=1500)
    result = compress_image_to_base64(large_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert max(img.width, img.height) <= 1024


def test_compress_keeps_small_image_dimensions():
    small_bytes = make_jpeg_bytes(width=200, height=150)
    result = compress_image_to_base64(small_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert img.width == 200
    assert img.height == 150


def test_compress_converts_rgba_to_rgb():
    rgba_bytes = make_png_rgba_bytes()
    result = compress_image_to_base64(rgba_bytes)
    decoded = base64.b64decode(result)
    img = Image.open(io.BytesIO(decoded))
    assert img.mode == "RGB"
