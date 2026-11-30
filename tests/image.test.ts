import { describe, expect, it } from "vitest";

import {
  base64ToBytes,
  bytesToBase64,
  sniffImage,
} from "@/lib/image";

// The well-known 1x1 transparent PNG.
const PNG_1X1_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function pngWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  bytes[16] = (width >>> 24) & 0xff;
  bytes[17] = (width >>> 16) & 0xff;
  bytes[18] = (width >>> 8) & 0xff;
  bytes[19] = width & 0xff;
  bytes[20] = (height >>> 24) & 0xff;
  bytes[21] = (height >>> 16) & 0xff;
  bytes[22] = (height >>> 8) & 0xff;
  bytes[23] = height & 0xff;
  return bytes;
}

function jpegWithSize(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x10, // APP0, length 16
    ...new Array<number>(14).fill(0),
    0xff, 0xc0, 0x00, 0x11, 0x08, // SOF0, length 17, precision 8
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
}

function webpVp8xWithSize(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return bytes;
}

describe("sniffImage (KYO-06, SEC-12)", () => {
  it("verifies a real PNG and reads its dimensions", () => {
    const bytes = base64ToBytes(PNG_1X1_BASE64);
    expect(bytes).not.toBeNull();
    expect(sniffImage(bytes as Uint8Array)).toEqual({
      mediaType: "image/png",
      width: 1,
      height: 1,
    });
    expect(sniffImage(pngWithSize(1920, 1080))).toEqual({
      mediaType: "image/png",
      width: 1920,
      height: 1080,
    });
  });

  it("verifies a JPEG by walking to its frame header", () => {
    expect(sniffImage(jpegWithSize(32, 16))).toEqual({
      mediaType: "image/jpeg",
      width: 32,
      height: 16,
    });
  });

  it("verifies a WebP (VP8X) header", () => {
    expect(sniffImage(webpVp8xWithSize(640, 480))).toEqual({
      mediaType: "image/webp",
      width: 640,
      height: 480,
    });
  });

  it("rejects non-images and truncated headers", () => {
    expect(sniffImage(new TextEncoder().encode("not an image"))).toBeNull();
    expect(sniffImage(new Uint8Array([0x89, 0x50]))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
    // A GIF is a real image but not an accepted format.
    expect(
      sniffImage(new TextEncoder().encode("GIF89a............")),
    ).toBeNull();
  });

  it("round-trips base64 without Buffer", () => {
    const bytes = pngWithSize(3, 2);
    const roundTripped = base64ToBytes(bytesToBase64(bytes));
    expect(roundTripped).toEqual(bytes);
    expect(base64ToBytes("!!!not-base64!!!")).toBeNull();
  });
});
