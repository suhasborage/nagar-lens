import { ALLOWED_IMAGE_MIME_TYPES } from '../shared/types.ts';
import type { AllowedImageMimeType } from '../shared/types.ts';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const TARGET_LONGEST_EDGE = 1600;

export interface PreparedImage {
  base64: string;
  dataUrl: string;
  mimeType: AllowedImageMimeType;
  fileName: string;
  originalBytes: number;
  processedBytes: number;
  width: number;
  height: number;
  wasCompressed: boolean;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function isAllowedMime(type: string): type is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(type);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image data.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(blob);
  });
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export async function prepareImageFile(file: File): Promise<PreparedImage> {
  if (!isAllowedMime(file.type)) {
    throw new Error('Unsupported image format. Please choose a JPEG, PNG, or WebP photo.');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(
      `Photo is ${formatBytes(file.size)}, which exceeds the 5 MB upload limit. Please select a smaller photo.`,
    );
  }

  const originalDataUrl = await readBlobAsDataUrl(file);
  const img = await loadImageElement(originalDataUrl);
  const origWidth = img.naturalWidth || img.width;
  const origHeight = img.naturalHeight || img.height;

  const longest = Math.max(origWidth, origHeight);
  const shouldResize = longest > TARGET_LONGEST_EDGE || file.size > 400_000;

  if (!shouldResize) {
    const base64 = originalDataUrl.split(',')[1] || '';
    return {
      base64,
      dataUrl: originalDataUrl,
      mimeType: file.type,
      fileName: file.name,
      originalBytes: file.size,
      processedBytes: estimateBase64Bytes(base64),
      width: origWidth,
      height: origHeight,
      wasCompressed: false,
    };
  }

  const scale = longest > TARGET_LONGEST_EDGE ? TARGET_LONGEST_EDGE / longest : 1;
  const targetWidth = Math.max(1, Math.round(origWidth * scale));
  const targetHeight = Math.max(1, Math.round(origHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const base64 = originalDataUrl.split(',')[1] || '';
    return {
      base64,
      dataUrl: originalDataUrl,
      mimeType: file.type,
      fileName: file.name,
      originalBytes: file.size,
      processedBytes: estimateBase64Bytes(base64),
      width: origWidth,
      height: origHeight,
      wasCompressed: false,
    };
  }

  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
  const outputMime: AllowedImageMimeType = file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const compressedDataUrl = canvas.toDataURL(outputMime, 0.8);
  const compressedBase64 = compressedDataUrl.split(',')[1] || '';
  const compressedBytes = estimateBase64Bytes(compressedBase64);

  // If compression unexpectedly produced a larger file and dimensions didn't shrink, keep original
  if (compressedBytes >= file.size && scale === 1) {
    const origBase64 = originalDataUrl.split(',')[1] || '';
    return {
      base64: origBase64,
      dataUrl: originalDataUrl,
      mimeType: file.type,
      fileName: file.name,
      originalBytes: file.size,
      processedBytes: estimateBase64Bytes(origBase64),
      width: origWidth,
      height: origHeight,
      wasCompressed: false,
    };
  }

  if (compressedBytes > MAX_IMAGE_BYTES) {
    throw new Error('Processed photo still exceeds 5 MB. Please upload a smaller image.');
  }

  return {
    base64: compressedBase64,
    dataUrl: compressedDataUrl,
    mimeType: outputMime,
    fileName: file.name,
    originalBytes: file.size,
    processedBytes: compressedBytes,
    width: targetWidth,
    height: targetHeight,
    wasCompressed: true,
  };
}

export async function prepareSampleImage(url: string, fileName: string): Promise<PreparedImage> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Unable to load the sample photo.');
  }
  const blob = await response.blob();
  const mime = isAllowedMime(blob.type) ? blob.type : 'image/jpeg';
  const file = new File([blob], fileName, { type: mime });
  return prepareImageFile(file);
}
