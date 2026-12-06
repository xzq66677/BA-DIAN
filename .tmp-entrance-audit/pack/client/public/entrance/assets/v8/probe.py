from PIL import Image
im = Image.open('title-raw.png').convert('RGB')
w,h = im.size
for p in [(2,2),(w-3,2),(2,h-3),(w-3,h-3),(w//2,2),(w//2,h//2)]:
    print(p, im.getpixel(p))
# 统计亮度
hist = im.convert('L').histogram()
total = w*h
acc=0
for i,c in enumerate(hist):
    acc+=c
    if acc > total*0.5:
        print('median lum', i); break
print('p95', next(i for i in range(256) if sum(hist[:i+1])>total*0.95))
