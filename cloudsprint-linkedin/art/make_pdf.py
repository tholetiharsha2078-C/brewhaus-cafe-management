#!/usr/bin/env python3
"""
Build a multi-page LinkedIn carousel PDF from rendered slide images.

Chrome's --print-to-pdf drops background-clip:text and some clipping, which
breaks the gradient wordmark. Rendering PNGs first and wrapping them in a PDF
gives byte-exact fidelity.

Usage:
    python3 make_pdf.py out/cloudsprint-carousel-*.png out/CloudSprint-Carousel.pdf
"""
import glob
import os
import struct
import subprocess
import sys
import tempfile

PT_PER_PX = 0.75  # CSS px -> PDF pt (96dpi -> 72dpi)


def jpeg_bytes(png_path, quality=92):
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
        tmp_path = tmp.name
    subprocess.run(
        ["sips", "-s", "format", "jpeg", "-s", "formatOptions", str(quality),
         png_path, "--out", tmp_path],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
    )
    with open(tmp_path, "rb") as f:
        data = f.read()
    os.unlink(tmp_path)
    return data


def img_size(path):
    out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", path],
                         capture_output=True, text=True, check=True).stdout
    w = int([l for l in out.splitlines() if "pixelWidth" in l][0].split(":")[1])
    h = int([l for l in out.splitlines() if "pixelHeight" in l][0].split(":")[1])
    return w, h


def build(images, out_path):
    pages = []
    for p in images:
        w, h = img_size(p)
        pages.append({"jpeg": jpeg_bytes(p), "w": w, "h": h})

    objects = []  # 1-based indexing via helper

    def add(body, stream=None):
        objects.append((body, stream))
        return len(objects)

    catalog_num = None
    pages_num = None
    page_nums, content_nums, image_nums = [], [], []

    # Reserve object numbers by building content + images first.
    for pg in pages:
        w_pt, h_pt = pg["w"] * PT_PER_PX, pg["h"] * PT_PER_PX
        content = f"q {w_pt:.2f} 0 0 {h_pt:.2f} 0 0 cm /Im0 Do Q".encode()
        content_nums.append(add(None, content))
        image_nums.append(add(
            f"<< /Type /XObject /Subtype /Image /Width {pg['w']} /Height {pg['h']} "
            f"/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode "
            f"/Length {len(pg['jpeg'])} >>",
            pg["jpeg"],
        ))

    for i, pg in enumerate(pages):
        w_pt, h_pt = pg["w"] * PT_PER_PX, pg["h"] * PT_PER_PX
        page_nums.append(add(
            f"<< /Type /Page /Parent PAGES_NUM 0 R /MediaBox [0 0 {w_pt:.2f} {h_pt:.2f}] "
            f"/Resources << /XObject << /Im0 {image_nums[i]} 0 R >> >> "
            f"/Contents {content_nums[i]} 0 R >>"
        ))

    kids = " ".join(f"{n} 0 R" for n in page_nums)
    pages_num = add(f"<< /Type /Pages /Kids [{kids}] /Count {len(page_nums)} >>")
    catalog_num = add(f"<< /Type /Catalog /Pages {pages_num} 0 R >>")

    # Patch the forward reference to the pages object.
    objects[page_nums[0] - 1] = (
        objects[page_nums[0] - 1][0].replace("PAGES_NUM", str(pages_num)),
        objects[page_nums[0] - 1][1],
    )
    for n in page_nums[1:]:
        objects[n - 1] = (objects[n - 1][0].replace("PAGES_NUM", str(pages_num)), None)

    buf = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0] * (len(objects) + 1)
    for i, (body, stream) in enumerate(objects, start=1):
        offsets[i] = len(buf)
        buf += f"{i} 0 obj\n".encode()
        if stream is None:
            buf += body.encode() + b"\n"
        else:
            if body is None:
                body = f"<< /Length {len(stream)} >>"
            buf += body.encode() + b"\nstream\n" + stream + b"\nendstream\n"
        buf += b"endobj\n"

    xref_at = len(buf)
    buf += f"xref\n0 {len(objects) + 1}\n".encode()
    buf += b"0000000000 65535 f \n"
    for i in range(1, len(objects) + 1):
        buf += f"{offsets[i]:010d} 00000 n \n".encode()
    buf += (f"trailer\n<< /Size {len(objects) + 1} /Root {catalog_num} 0 R >>\n"
            f"startxref\n{xref_at}\n%%EOF\n").encode()

    with open(out_path, "wb") as f:
        f.write(buf)
    return len(pages), len(buf)


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit("usage: make_pdf.py <out.pdf> <slide1.png> [slide2.png ...]")
    out = sys.argv[1]
    imgs = []
    for arg in sys.argv[2:]:
        imgs.extend(sorted(glob.glob(arg)) if any(c in arg for c in "*?[") else [arg])
    n, size = build(imgs, out)
    print(f"{out}: {n} pages, {size/1024/1024:.2f} MB")
