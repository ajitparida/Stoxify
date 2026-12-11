export const MAX_UPLOAD_PAYLOAD_BYTES = 3_900_000; // ~3.9 MB safe ceiling below 4.5 MB server/Vercel limit
export const MAX_PDF_FILE_BYTES = 3_000_000; // ~3 MB raw PDF (~4 MB base64)

export interface CompressedImageResult {
  mimeType: string;
  base64: string;
  previewUrl: string;
  originalBytes: number;
  compressedBytes: number;
}

function readRawDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode screenshot image.'));
    img.src = src;
  });
}

/**
 * Resizes and compresses broker screenshots in the browser before upload so
 * multi-image batches stay legible for Gemini Vision while fitting under the
 * 4.5 MB serverless payload limit.
 */
export async function compressImageForUpload(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImageResult> {
  const rawDataUrl = await readRawDataUrl(file);
  const rawBase64 = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;

  if (typeof document === 'undefined' || !file.type.startsWith('image/')) {
    return {
      mimeType: file.type || 'image/png',
      base64: rawBase64,
      previewUrl: rawDataUrl,
      originalBytes: file.size,
      compressedBytes: rawBase64.length,
    };
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const maxDim = options?.maxDimension ?? 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        mimeType: file.type || 'image/png',
        base64: rawBase64,
        previewUrl: rawDataUrl,
        originalBytes: file.size,
        compressedBytes: rawBase64.length,
      };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let quality = options?.quality ?? 0.82;
    let outDataUrl = canvas.toDataURL('image/jpeg', quality);
    let outBase64 = outDataUrl.includes(',') ? outDataUrl.split(',')[1] : outDataUrl;

    // Step down quality if a single image is still large (> 600 KB base64)
    if (outBase64.length > 600_000) {
      quality = 0.68;
      outDataUrl = canvas.toDataURL('image/jpeg', quality);
      outBase64 = outDataUrl.includes(',') ? outDataUrl.split(',')[1] : outDataUrl;
    }

    // Keep original if compression somehow made a tiny PNG larger
    if (outBase64.length >= rawBase64.length) {
      return {
        mimeType: file.type || 'image/png',
        base64: rawBase64,
        previewUrl: rawDataUrl,
        originalBytes: file.size,
        compressedBytes: rawBase64.length,
      };
    }

    return {
      mimeType: 'image/jpeg',
      base64: outBase64,
      previewUrl: outDataUrl,
      originalBytes: file.size,
      compressedBytes: outBase64.length,
    };
  } catch {
    return {
      mimeType: file.type || 'image/png',
      base64: rawBase64,
      previewUrl: rawDataUrl,
      originalBytes: file.size,
      compressedBytes: rawBase64.length,
    };
  }
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
