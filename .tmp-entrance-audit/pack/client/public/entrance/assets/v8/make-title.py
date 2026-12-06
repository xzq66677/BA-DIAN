from PIL import Image
im = Image.open('title-raw.png').convert('RGB')
r,g,b = im.split()
lum = Image.merge('L',[r.point(lambda v:v)]).point(lambda v:v)
lum = Image.blend(r.convert('L'), g.convert('L'), 0.5)
lum = Image.blend(lum, b.convert('L'), 0.25)
def a(v):
    if v <= 24: return 0
    t = min(1.0, (v-24)/120.0)
    return int((t**0.75)*255)
alpha = lum.point(a)
bbox = alpha.getbbox(); print('bbox', bbox)
alpha = alpha.crop(bbox)
# 金色垂直渐变填充（亮金 -> 暗金）
w,h = alpha.size
grad = Image.new('RGB',(1,h))
for y in range(h):
    t = y/max(1,h-1)
    top=(244,222,168); mid=(206,166,104); bot=(126,90,44)
    if t<0.55:
        k=t/0.55; c=tuple(int(top[i]+(mid[i]-top[i])*k) for i in range(3))
    else:
        k=(t-0.55)/0.45; c=tuple(int(mid[i]+(bot[i]-mid[i])*k) for i in range(3))
    grad.putpixel((0,y),c)
fill = grad.resize(alpha.size)
out = fill.convert('RGBA'); out.putalpha(alpha)
out.save('title-badian.png')
silver = Image.new('RGBA', alpha.size, (232,228,216,255)); silver.putalpha(alpha); silver.save('title-badian-silver.png')
print('out', out.size)
