import { createHash } from "node:crypto";
import type { Db } from "../db.ts";
import { badRequest, conflict, HttpError } from "./errors.ts";

export interface StoredResponse {
  status: number;
  body: unknown;
}

/**
 * Idempotency-Key ile korunan bir işlemi çalıştırır.
 * Aynı anahtar ve içerikle gelen tekrar önceki yanıtı alır. Farklı içerikle aynı anahtar reddedilir.
 * İşlem iş kuralı hatasıyla bittiyse (4xx) yanıt saklanır, beklenmeyen hatada anahtar serbest bırakılır.
 */
export async function withIdempotency(
  db: Db,
  userId: string,
  key: string | undefined,
  payload: unknown,
  run: () => Promise<StoredResponse>,
): Promise<StoredResponse> {
  if (!key || key.length < 8 || key.length > 200) {
    throw badRequest("Idempotency-Key başlığı gerekli (8–200 karakter)", { "Idempotency-Key": "Gerekli" });
  }
  const hash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const inserted = await db.query(
    `INSERT INTO idempotency_keys (user_id, key, request_hash) VALUES ($1, $2, $3)
     ON CONFLICT DO NOTHING RETURNING key`,
    [userId, key, hash],
  );
  if (!inserted.rowCount) {
    const { rows } = await db.query<{
      request_hash: string;
      response_status: number | null;
      response_body: unknown;
    }>(
      "SELECT request_hash, response_status, response_body FROM idempotency_keys WHERE user_id = $1 AND key = $2",
      [userId, key],
    );
    const prev = rows[0];
    if (!prev) throw conflict("İstek işleniyor, birazdan tekrar deneyin");
    if (prev.request_hash !== hash) {
      throw new HttpError(422, "idempotency_key_reused", "Bu anahtar farklı bir istekle kullanılmış");
    }
    if (prev.response_status === null) throw conflict("Aynı istek hâlâ işleniyor");
    return { status: prev.response_status, body: prev.response_body };
  }

  let result: StoredResponse;
  try {
    result = await run();
  } catch (err) {
    if (err instanceof HttpError && err.statusCode < 500) {
      result = {
        status: err.statusCode,
        body: {
          error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
        },
      };
    } else {
      await db.query("DELETE FROM idempotency_keys WHERE user_id = $1 AND key = $2", [userId, key]);
      throw err;
    }
  }
  await db.query(
    "UPDATE idempotency_keys SET response_status = $3, response_body = $4 WHERE user_id = $1 AND key = $2",
    [userId, key, result.status, JSON.stringify(result.body)],
  );
  return result;
}
