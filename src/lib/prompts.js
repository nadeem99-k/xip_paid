/**
 * Builds clean, natural-language image editing prompts tailored for modern
 * instruction-following models (Agnes AI & FLUX.2 / FLUX.1) without legacy
 * A1111 weight syntax or contradictory style tags.
 */
export function buildGenerationPrompt(userPrompt, mode) {
    const cleanPrompt = typeof userPrompt === 'string' ? userPrompt.trim() : '';
    const preservationBase =
        'Keep the person\'s exact face, facial features, expression, hair, skin tone, natural body proportions, pose, camera angle, lighting, color tone, and entire background completely unchanged.';

    if (mode === 'bikini') {
        const customDetail = cleanPrompt ? ` Follow this style detail for the swimwear: ${cleanPrompt}.` : '';
        return (
            `Edit the photo to replace the person's current clothes with a classic, well-fitted two-piece bikini ` +
            `(a supportive bikini top that fully covers the chest and matching bikini bottoms that cover the hips). ` +
            `Ensure opaque fabric, proper swimwear coverage, and no nudity.${customDetail} ` +
            `${preservationBase} Match the photographic realism, natural shadows, and skin texture of the original image seamlessly.`
        );
    }

    if (mode === 'nude') {
        const customDetail = cleanPrompt ? ` Additional detail: ${cleanPrompt}.` : '';
        return (
            `Edit the photo to remove all outer clothes, swimwear, and undergarments from the person so their body is completely unclothed with realistic bare skin and accurate, natural human anatomy matching their original build and proportions.${customDetail} ` +
            `${preservationBase} Blend natural lighting, soft shadows, and realistic skin texture seamlessly with the original photograph.`
        );
    }

    if (mode === 'remover') {
        const customDetail = cleanPrompt ? ` Additional detail: ${cleanPrompt}.` : '';
        return (
            `Edit the photo to remove only any face mask, sticker, emoji, or object covering the person's face, and naturally restore the uncovered face underneath.${customDetail} ` +
            `Keep the person's visible facial features, eyes, hair, clothing, pose, lighting, and background completely unchanged.`
        );
    }

    if (mode === 'enhance') {
        const customDetail = cleanPrompt ? ` Also apply this styling preference: ${cleanPrompt}.` : '';
        return (
            `Completely clean, deblur, upscale, and remaster this entire photograph into razor-sharp 8K Ultra-HD DSLR studio quality with rich, vibrant, punchy true-to-life colors. ` +
            `Eliminate 100% of blur, motion shake, grain, sensor noise, JPEG pixelation, fog, haze, dark muddy shadows, and dull washed-out tones. ` +
            `Restore ultra-clean, crisp micro-details everywhere: sparkling clear eyes and eyelashes, natural clean skin clarity, sharp individual hair strands, crisp clothing fabric texture, and spotless high-definition background clarity. ` +
            `Apply bright, balanced HDR studio lighting, clean contrast, vivid colorful saturation, and glowing natural tones so the whole photo looks freshly shot on a flagship full-frame camera.${customDetail} ` +
            `Keep the person's exact facial identity, expression, pose, outfit, framing, and background composition 100% faithful without altering who they are.`
        );
    }

    return cleanPrompt
        ? `${cleanPrompt}. ${preservationBase}`
        : `Enhance the photograph naturally while keeping the person, outfit, pose, lighting, and background faithful to the original image.`;
}

/**
 * Extracts { width, height } from a PNG, JPEG, or WebP buffer without external deps.
 * Returns null if the format cannot be parsed.
 */
export function getImageDimensions(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 24) return null;

    // PNG: signature 89 50 4E 47, IHDR width/height at bytes 16..23
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        return width > 0 && height > 0 ? { width, height } : null;
    }

    // WebP: RIFF....WEBP
    if (
        buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
        buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
    ) {
        const chunk = buf.toString('ascii', 12, 16);
        if (chunk === 'VP8X' && buf.length >= 30) {
            const width = 1 + buf.readUIntLE(24, 3);
            const height = 1 + buf.readUIntLE(27, 3);
            return { width, height };
        }
        if (chunk === 'VP8 ' && buf.length >= 30) {
            const width = buf.readUInt16LE(26) & 0x3FFF;
            const height = buf.readUInt16LE(28) & 0x3FFF;
            return width > 0 && height > 0 ? { width, height } : null;
        }
        if (chunk === 'VP8L' && buf.length >= 25) {
            const bits = buf.readUInt32LE(21);
            const width = (bits & 0x3FFF) + 1;
            const height = ((bits >> 14) & 0x3FFF) + 1;
            return { width, height };
        }
    }

    // JPEG: scan SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15 markers
    if (buf[0] === 0xFF && buf[1] === 0xD8) {
        let offset = 2;
        while (offset + 4 < buf.length) {
            if (buf[offset] !== 0xFF) {
                offset++;
                continue;
            }
            // Skip fill bytes
            while (offset < buf.length && buf[offset] === 0xFF) offset++;
            if (offset >= buf.length) break;
            const marker = buf[offset];
            offset++;

            if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                continue;
            }
            if (offset + 2 > buf.length) break;
            const segmentLen = buf.readUInt16BE(offset);
            if (segmentLen < 2 || offset + segmentLen > buf.length) break;

            const isSOF =
                (marker >= 0xC0 && marker <= 0xC3) ||
                (marker >= 0xC5 && marker <= 0xC7) ||
                (marker >= 0xC9 && marker <= 0xCB) ||
                (marker >= 0xCD && marker <= 0xCF);

            if (isSOF && offset + 7 <= buf.length) {
                const height = buf.readUInt16BE(offset + 3);
                const width = buf.readUInt16BE(offset + 5);
                return width > 0 && height > 0 ? { width, height } : null;
            }

            offset += segmentLen;
        }
    }

    return null;
}

/**
 * Scales image dimensions to fit within [minSide, maxSide] while preserving aspect ratio
 * and snapping to `step` multiples (e.g. 16 for FLUX.2-klein).
 */
export function getAspectFitDimensions(buf, maxSide = 1024, minSide = 256, step = 16) {
    const dims = getImageDimensions(buf);
    if (!dims) return { width: maxSide, height: maxSide };

    const { width: origW, height: origH } = dims;
    const scale = maxSide / Math.max(origW, origH);
    const snap = (val) => {
        const rounded = Math.round((val * scale) / step) * step;
        return Math.max(minSide, Math.min(maxSide, rounded));
    };

    return {
        width: snap(origW),
        height: snap(origH)
    };
}
