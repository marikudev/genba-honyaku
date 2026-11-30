// Image verification for slide uploads (PRD sections 9 and
// 11, SEC-12). A slide image is accepted only when its CONTENT
// is a JPEG, PNG, or WebP — the file name, extension, and
// declared type are never trusted — and its pixel dimensions
// are read from the file's own headers, so the dimension cap
// is enforced on the real image, not on a claim. The same
// module runs on the client (before upload) and on the server
// (the authoritative check).

export type SlideImageMediaType = "image/jpeg" | "image/png" | "image/webp";

export interface SniffedImage {
  mediaType: SlideImageMediaType;
  width: number;
  height: number;
}

export const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;

function u16be(b: Uint8Array, o: number): number {
  return (b[o] << 8) | b[o + 1];
}
function u16le(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}
function u24le(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
}
function u32be(b: Uint8Array, o: number): number {
  return b[o] * 2 ** 24 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
}
function u32le(b: Uint8Array, o: number): number {
  return (
    b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + b[o + 3] * 2 ** 24
  );
}

function sniffPng(b: Uint8Array): SniffedImage | null {
  // Signature, then the IHDR chunk whose first fields are the
  // pixel width and height.
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || !signature.every((v, i) => b[i] === v)) {
    return null;
  }
  if (b[12] !== 0x49 || b[13] !== 0x48 || b[14] !== 0x44 || b[15] !== 0x52) {
    return null; // "IHDR"
  }
  const width = u32be(b, 16);
  const height = u32be(b, 20);
  return width > 0 && height > 0
    ? { mediaType: "image/png", width, height }
    : null;
}

function sniffJpeg(b: Uint8Array): SniffedImage | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) {
    return null;
  }
  // Walk the marker segments until a Start-Of-Frame marker
  // (C0–CF except C4, C8, CC) turns up; its payload opens with
  // precision, height, width.
  let offset = 2;
  while (offset + 4 <= b.length) {
    if (b[offset] !== 0xff) {
      return null;
    }
    const marker = b[offset + 1];
    if (marker === 0xd9 || marker === 0xda) {
      return null; // EOI / SOS reached without a frame header.
    }
    const segmentLength = u16be(b, offset + 2);
    if (segmentLength < 2) {
      return null;
    }
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isSof) {
      if (offset + 9 > b.length) {
        return null;
      }
      const height = u16be(b, offset + 5);
      const width = u16be(b, offset + 7);
      return width > 0 && height > 0
        ? { mediaType: "image/jpeg", width, height }
        : null;
    }
    offset += 2 + segmentLength;
  }
  return null;
}

function sniffWebp(b: Uint8Array): SniffedImage | null {
  if (b.length < 30) {
    return null;
  }
  const riff = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
  const webp = [0x57, 0x45, 0x42, 0x50]; // "WEBP"
  if (
    !riff.every((v, i) => b[i] === v) ||
    !webp.every((v, i) => b[8 + i] === v)
  ) {
    return null;
  }
  const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
  if (chunk === "VP8 ") {
    // Lossy: frame tag (3), start code (3), scaling (2), then
    // 14-bit width and height.
    if (b.length < 30 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) {
      return null;
    }
    const width = u16le(b, 26) & 0x3fff;
    const height = u16le(b, 28) & 0x3fff;
    return width > 0 && height > 0
      ? { mediaType: "image/webp", width, height }
      : null;
  }
  if (chunk === "VP8L") {
    // Lossless: signature byte, then 14-bit (width-1) and
    // 14-bit (height-1) packed little-endian.
    if (b.length < 25 || b[20] !== 0x2f) {
      return null;
    }
    const bits = u32le(b, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { mediaType: "image/webp", width, height };
  }
  if (chunk === "VP8X") {
    // Extended: flags (1) + reserved (3), then 24-bit
    // (width-1) and (height-1).
    if (b.length < 30) {
      return null;
    }
    const width = u24le(b, 24) + 1;
    const height = u24le(b, 27) + 1;
    return { mediaType: "image/webp", width, height };
  }
  return null;
}

// Verify an image from its bytes. Returns null for anything
// that is not a well-formed JPEG/PNG/WebP header.
export function sniffImage(bytes: Uint8Array): SniffedImage | null {
  return sniffPng(bytes) ?? sniffJpeg(bytes) ?? sniffWebp(bytes);
}

// Decode a base64 string to bytes without Node's Buffer, so
// the same code runs in the browser, in tests, and in the
// Workers runtime.
export function base64ToBytes(data: string): Uint8Array | null {
  try {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
