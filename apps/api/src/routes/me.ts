import { RegisterPushTokenRequestSchema } from "@patiyol/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { parse } from "../lib/errors.ts";

export async function meRoutes(app: FastifyInstance) {
  // Cihazın bildirim anahtarını kaydeder. Aynı cihaz başka hesapla açılırsa anahtar o hesaba taşınır.
  app.put("/push-tokens", async (req, reply) => {
    const user = await app.authenticate(req);
    const body = parse(RegisterPushTokenRequestSchema, req.body);
    await app.db.query(
      `INSERT INTO push_tokens (token, user_id, platform) VALUES ($1, $2, $3)
       ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform,
                                         last_seen_at = now()`,
      [body.token, user.id, body.platform],
    );
    return reply.status(204).send();
  });

  // Oturum kapatılırken cihaz anahtarı silinir.
  app.delete("/push-tokens", async (req, reply) => {
    const user = await app.authenticate(req);
    const { token } = parse(z.object({ token: z.string().min(10).max(300) }), req.body);
    await app.db.query("DELETE FROM push_tokens WHERE token = $1 AND user_id = $2", [token, user.id]);
    return reply.status(204).send();
  });
}
