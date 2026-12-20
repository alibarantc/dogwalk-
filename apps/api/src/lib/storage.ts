import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/** Özel dosya deposu. Pilot öncesinde yurt içi bir nesne deposu sağlayıcısıyla değiştirilecek. */
export interface FileStorage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
}

/** Yerel disk deposu. Geliştirme ve test için. */
export class LocalDiskStorage implements FileStorage {
  constructor(private readonly root: string) {}

  private resolve(key: string) {
    // Anahtarları sunucu üretir. Yine de klasör dışına çıkan yol kabul edilmez.
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Geçersiz dosya anahtarı");
    return full;
  }

  async put(key: string, data: Buffer) {
    const full = this.resolve(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data, { flag: "wx" });
  }

  async get(key: string) {
    try {
      return await readFile(this.resolve(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }
}

export const newStorageKey = (bookingId: string, ext: string) =>
  `bookings/${bookingId}/${randomUUID()}.${ext}`;

const IMAGE_SIGNATURES: Array<{ type: string; ext: string; test: (b: Buffer) => boolean }> = [
  { type: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: "image/png",
    ext: "png",
    test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    type: "image/webp",
    ext: "webp",
    test: (b) =>
      b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
];

/** Başlıktaki türe güvenmeden dosyanın ilk baytlarından görsel türünü bulur. */
export function sniffImage(data: Buffer): { type: string; ext: string } | null {
  const hit = IMAGE_SIGNATURES.find((s) => data.length > 12 && s.test(data));
  return hit ? { type: hit.type, ext: hit.ext } : null;
}

/** Süreli imzalı dosya bağlantıları. İmza dosya kimliğini ve son geçerlilik zamanını bağlar. */
export class FileUrlSigner {
  private readonly key: Buffer;

  constructor(
    secret: string,
    private readonly ttlSeconds = 15 * 60,
  ) {
    this.key = createHmac("sha256", secret).update("patiyol-files-v1").digest();
  }

  private sig(fileId: string, exp: number) {
    return createHmac("sha256", this.key).update(`${fileId}.${exp}`).digest("base64url");
  }

  sign(fileId: string, now = Date.now()) {
    const exp = Math.floor(now / 1000) + this.ttlSeconds;
    return {
      url: `/api/v1/files/${fileId}?exp=${exp}&sig=${this.sig(fileId, exp)}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verify(fileId: string, exp: number, sig: string, now = Date.now()) {
    if (!Number.isInteger(exp) || exp * 1000 < now) return false;
    const expected = Buffer.from(this.sig(fileId, exp));
    const given = Buffer.from(sig);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}
