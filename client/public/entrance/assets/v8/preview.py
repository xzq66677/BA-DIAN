from PIL import Image, ImageFilter, ImageEnhance
logo = Image.open('title-badian.png').convert('RGBA')
# 裁掉最下方游离笔触（如果存在）
w,h = logo.size
logo = logo.crop((0,0,w,int(h*0.96)))
bg = Image.new('RGBA',(1600,900),(9,14,22,255))
lw = 820
logo2 = logo.resize((lw, int(logo.height*lw/logo.width)), Image.LANCZOS)
# 暖金色调
gold = Image.new('RGBA', logo2.size, (214,176,116,255))
gold.putalpha(logo2.getchannel('A'))
glow = gold.filter(ImageFilter.GaussianBlur(18))
bg.alpha_composite(glow, (110, 210))
bg.alpha_composite(gold, (110, 210))
bg.convert('RGB').save('preview-title.jpg', quality=88)
print('ok')
