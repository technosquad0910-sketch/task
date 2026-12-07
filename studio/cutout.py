"""Удаляет фон у спрайта. argv: model in.png out.png"""
import sys
from rembg import remove, new_session
from PIL import Image
s = new_session(sys.argv[1])
img = Image.open(sys.argv[2]).convert("RGB")
out = remove(img, session=s, alpha_matting=False)
bb = out.getbbox(); out = out.crop(bb)
out.save(sys.argv[3]); print("ok", sys.argv[3], out.size)
