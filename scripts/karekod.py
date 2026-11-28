import sys
from reportlab.graphics.barcode.qrencoder import QRCode, QRErrorCorrectLevel
from PIL import Image, ImageDraw

qr = QRCode(None, QRErrorCorrectLevel.M)
qr.addData(sys.argv[1])
qr.make()
margin, scale = 4, 18
size = (qr.getModuleCount() + margin * 2) * scale
image = Image.new('RGB', (size, size), 'white')
draw = ImageDraw.Draw(image)
for row, modules in enumerate(qr.modules):
    for column, enabled in enumerate(modules):
        if enabled:
            x, y = (column + margin) * scale, (row + margin) * scale
            draw.rectangle((x, y, x + scale - 1, y + scale - 1), fill='#0b1221')
image.save(sys.argv[2], optimize=True)
