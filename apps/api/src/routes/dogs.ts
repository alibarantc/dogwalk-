import { CreateDogRequestSchema, type Dog } from "@pawwalk/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { forbidden, notFound, parse } from "../lib/errors.ts";

interface DogRow {
  id: string;
  owner_id: string;
  name: string;
  breed: string | null;
  birth_date: string | null;
  weight_kg: string | null;
  energy_level: Dog["energyLevel"] | null;
  walking_notes: string | null;
  care_notes: string | null;
  emergency_contact: string | null;
  created_at: Date;
}

const DOG_COLUMNS = `id, owner_id, name, breed, to_char(birth_date, 'YYYY-MM-DD') AS birth_date,
  weight_kg, energy_level, walking_notes, care_notes, emergency_contact, created_at`;

function toDog(r: DogRow): Dog {
  return {
    id: r.id,
    name: r.name,
    ...(r.breed ? { breed: r.breed } : {}),
    ...(r.birth_date ? { birthDate: r.birth_date } : {}),
    ...(r.weight_kg ? { weightKg: Number(r.weight_kg) } : {}),
    ...(r.energy_level ? { energyLevel: r.energy_level } : {}),
    ...(r.walking_notes ? { walkingNotes: r.walking_notes } : {}),
    ...(r.care_notes ? { careNotes: r.care_notes } : {}),
    ...(r.emergency_contact ? { emergencyContact: r.emergency_contact } : {}),
    createdAt: r.created_at.toISOString(),
  };
}

const IdParams = z.object({ id: z.uuid() });

export async function dogRoutes(app: FastifyInstance) {
  app.get("/", async (req) => {
    const user = await app.requireRole(req, "owner");
    const { rows } = await app.db.query<DogRow>(
      `SELECT ${DOG_COLUMNS} FROM dogs WHERE owner_id = $1 ORDER BY created_at`,
      [user.id],
    );
    return { dogs: rows.map(toDog) };
  });

  app.post("/", async (req, reply) => {
    const user = await app.requireRole(req, "owner");
    const b = parse(CreateDogRequestSchema, req.body);
    const { rows } = await app.db.query<DogRow>(
      `INSERT INTO dogs (owner_id, name, breed, birth_date, weight_kg, energy_level,
                         walking_notes, care_notes, emergency_contact)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${DOG_COLUMNS}`,
      [
        user.id,
        b.name,
        b.breed ?? null,
        b.birthDate ?? null,
        b.weightKg ?? null,
        b.energyLevel ?? null,
        b.walkingNotes ?? null,
        b.careNotes ?? null,
        b.emergencyContact ?? null,
      ],
    );
    return reply.status(201).send(toDog(rows[0] as DogRow));
  });

  app.get("/:id", async (req) => {
    const user = await app.requireRole(req, "owner");
    const { id } = parse(IdParams, req.params);
    const { rows } = await app.db.query<DogRow>(`SELECT ${DOG_COLUMNS} FROM dogs WHERE id = $1`, [id]);
    const dog = rows[0];
    if (!dog) throw notFound();
    // Kayıt ilişkisi de denetlenir: yalnız sahibi köpeğin bakım bilgilerini görür.
    if (dog.owner_id !== user.id) throw forbidden();
    return toDog(dog);
  });
}
