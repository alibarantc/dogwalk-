import type { z } from "zod";

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new HttpError(422, "validation_failed", message, fields);
export const unauthorized = (message = "Oturum gerekli") => new HttpError(401, "unauthorized", message);
export const forbidden = (message = "Bu işlem için yetkiniz yok") => new HttpError(403, "forbidden", message);
export const notFound = (message = "Kayıt bulunamadı") => new HttpError(404, "not_found", message);
export const conflict = (message: string) => new HttpError(409, "conflict", message);

/** Zod şemasıyla doğrular, hatalı alanları 422 olarak döndürür. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw badRequest("Geçersiz veya eksik alan", fields);
}
