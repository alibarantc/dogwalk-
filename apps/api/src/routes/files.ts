import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { forbidden, notFound, parse } from "../lib/errors.ts";

const Params = z.object({ id: z.uuid() });
const Query = z.object({ exp: z.coerce.number().int(), sig: z.string().min(10).max(100) });

/**
 * Özel dosyalar süreli imzalı bağlantıyla okunur. Bağlantıyı yalnız rezervasyonun tarafları
 * olay listesinde alır. Süresi dolan bağlantı için olaylar yeniden istenir.
 */
export async function fileRoutes(app: FastifyInstance) {
  app.get("/:id", async (req, reply) => {
    const { id } = parse(Params, req.params);
    const { exp, sig } = parse(Query, req.query);
    if (!app.signer.verify(id, exp, sig)) throw forbidden("Bağlantının süresi dolmuş veya geçersiz");
    const { rows } = await app.db.query<{ storage_key: string; content_type: string }>(
      "SELECT storage_key, content_type FROM files WHERE id = $1",
      [id],
    );
    const f = rows[0];
    if (!f) throw notFound();
    const data = await app.storage.get(f.storage_key);
    if (!data) throw notFound();
    return reply
      .header("content-type", f.content_type)
      .header("cache-control", "private, max-age=600")
      .header("x-content-type-options", "nosniff")
      .send(data);
  });
}
