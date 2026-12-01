const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_MENU_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const UPLOADS_ROOT_DIR = path.resolve(__dirname, '../../uploads');
const UPLOADS_MENU_DIR = path.join(UPLOADS_ROOT_DIR, 'menu');
const UPLOAD_PUBLIC_PREFIX = '/uploads/menu/';
const SAFE_UPLOAD_FILENAME = /^[0-9a-f-]{36}\.(jpg|png|webp|avif)$/;

// Identifica formato de imagem raster pelos magic bytes reais (impede SVG/HTML disfarçado)
function detectImageFormat(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
        return null;
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { ext: 'jpg', mime: 'image/jpeg' };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
    ) {
        return { ext: 'png', mime: 'image/png' };
    }

    // WEBP: RIFF....WEBP
    if (
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
        return { ext: 'webp', mime: 'image/webp' };
    }

    // AVIF: ....ftypavif ou ....ftypavis
    if (buffer.toString('ascii', 4, 8) === 'ftyp') {
        const brand = buffer.toString('ascii', 8, 12);
        if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
            return { ext: 'avif', mime: 'image/avif' };
        }
    }

    return null;
}

function ensureUploadsMenuDir(uploadDir = UPLOADS_MENU_DIR) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Grava o binário validado com nome UUID aleatório e retorna o caminho público /uploads/menu/<uuid>.<ext>
async function saveUploadedMenuImage(buffer, { uploadDir = UPLOADS_MENU_DIR } = {}) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return { error: 'Arquivo de imagem vazio ou não enviado' };
    }
    if (buffer.length > MAX_MENU_IMAGE_BYTES) {
        return { error: 'A imagem deve ter no máximo 5MB', status: 413 };
    }

    const detected = detectImageFormat(buffer);
    if (!detected) {
        return { error: 'Arquivo de imagem inválido: envie JPG, PNG, WEBP ou AVIF de até 5MB' };
    }

    ensureUploadsMenuDir(uploadDir);
    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const fullPath = path.join(uploadDir, filename);
    await fs.promises.writeFile(fullPath, buffer, { mode: 0o644 });

    return {
        url: `${UPLOAD_PUBLIC_PREFIX}${filename}`,
        filename,
        mime: detected.mime,
        size: buffer.length,
    };
}

// Remove arquivo físico apenas se a URL pertencer ao diretório seguro /uploads/menu/
async function removeUploadedMenuImageIfLocal(url, { uploadDir = UPLOADS_MENU_DIR } = {}) {
    if (typeof url !== 'string' || !url.startsWith(UPLOAD_PUBLIC_PREFIX)) {
        return false;
    }
    const filename = url.slice(UPLOAD_PUBLIC_PREFIX.length);
    if (!SAFE_UPLOAD_FILENAME.test(filename)) {
        return false;
    }

    const resolvedDir = path.resolve(uploadDir);
    const targetPath = path.resolve(resolvedDir, filename);
    if (!targetPath.startsWith(`${resolvedDir}${path.sep}`)) {
        return false;
    }

    try {
        await fs.promises.unlink(targetPath);
        return true;
    } catch (_err) {
        return false;
    }
}

module.exports = {
    MAX_MENU_IMAGE_BYTES,
    UPLOADS_ROOT_DIR,
    UPLOADS_MENU_DIR,
    UPLOAD_PUBLIC_PREFIX,
    detectImageFormat,
    ensureUploadsMenuDir,
    saveUploadedMenuImage,
    removeUploadedMenuImageIfLocal,
};
