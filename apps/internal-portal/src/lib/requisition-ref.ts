/**
 * REQ-XXXXXX for a requisition with no Workday ID — the first 6 hex of md5(id),
 * matching the API (apps/api/src/lib/requisition-ref.ts). Browser-safe md5.
 */
export function fallbackRequisitionRef(id: string): string {
  return `REQ-${md5(id).slice(0, 6).toUpperCase()}`;
}

// Minimal md5 (RFC 1321) for short ASCII strings — no Node crypto in the browser.
function md5(str: string): string {
  const k: number[] = [];
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const r = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const bytes = Array.from(new TextEncoder().encode(str));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(i < 4 ? (bitLen >>> (8 * i)) & 0xff : 0);
  let a0 = 0x67452301,
    b0 = 0xefcdab89,
    c0 = 0x98badcfe,
    d0 = 0x10325476;
  for (let off = 0; off < bytes.length; off += 64) {
    const m: number[] = [];
    for (let i = 0; i < 16; i++)
      m[i] =
        (bytes[off + i * 4]! |
          (bytes[off + i * 4 + 1]! << 8) |
          (bytes[off + i * 4 + 2]! << 16) |
          (bytes[off + i * 4 + 3]! << 24)) >>>
        0;
    let a = a0,
      b = b0,
      c = c0,
      d = d0;
    for (let i = 0; i < 64; i++) {
      let f: number, g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const tmp = d;
      d = c;
      c = b;
      const sum = (a + f + k[i]! + m[g]!) >>> 0;
      const s = r[(i >> 4) * 4 + (i % 4)]!;
      b = (b + ((sum << s) | (sum >>> (32 - s)))) >>> 0;
      a = tmp;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0]
    .map((w) =>
      [0, 1, 2, 3].map((j) => ((w >>> (8 * j)) & 0xff).toString(16).padStart(2, "0")).join(""),
    )
    .join("");
}
