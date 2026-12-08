const crypto = require('node:crypto');
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

function generateTableToken() {
  return crypto.randomBytes(8).toString('hex');
}

function buildTableQrSvg(targetUrl, { size = 240, marginModules = 2 } = {}) {
  const safeUrl = String(targetUrl || '').trim();
  if (!safeUrl) {
    throw new Error('URL de destino do QR Code não informada.');
  }

  const qr = new QRCode(-1, QRErrorCorrectLevel.M);
  qr.addData(safeUrl);
  qr.make();

  const count = qr.getModuleCount();
  const totalModules = count + marginModules * 2;
  const rects = [];

  for (let row = 0; row < count; row += 1) {
    for (let col = 0; col < count; col += 1) {
      if (qr.isDark(row, col)) {
        rects.push(`<rect x="${col + marginModules}" y="${row + marginModules}" width="1" height="1" fill="#111827"/>`);
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${size}" height="${size}" role="img" aria-label="QR Code de Mesa">`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...rects,
    '</svg>',
  ].join('');
}

function buildPublicTableUrl(tableNumber, token, baseUrl) {
  const rawBase = String(
    baseUrl ||
      process.env.FRONTEND_PUBLIC_URL ||
      'https://shimaoriental.tech'
  ).replace(/\/+$/, '');
  return `${rawBase}/html/cardapio.html?mesa=${Number(tableNumber)}&token=${encodeURIComponent(String(token || ''))}`;
}

module.exports = {
  generateTableToken,
  buildTableQrSvg,
  buildPublicTableUrl,
};
