/**
 * PawWalk API sözleşmesi: istek ve yanıt şemaları.
 * Sunucu bu şemalarla doğrular, istemciler aynı tipleri kullanır.
 */
import { z } from "zod";

// ---------- Ortak ----------

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const PointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Point = z.infer<typeof PointSchema>;

/** IANA saat dilimi, örneğin Europe/Istanbul. */
export const TimeZoneSchema = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { message: "Geçersiz saat dilimi" },
);

// ---------- Kimlik ----------

export const RoleSchema = z.enum(["owner", "admin"]);
export type Role = z.infer<typeof RoleSchema>;

export const RegisterRequestSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(10).max(200),
  displayName: z.string().trim().min(2).max(80),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.email(),
  password: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshRequestSchema = z.object({
  refreshToken: z.string().min(20),
});
export type RefreshRequest = z.infer<typeof RefreshRequestSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  roles: z.array(RoleSchema),
});
export type User = z.infer<typeof UserSchema>;

export const AuthResponseSchema = z.object({
  user: UserSchema,
  accessToken: z.string(),
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string(),
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

// ---------- Köpekler ----------

export const EnergyLevelSchema = z.enum(["low", "medium", "high"]);

export const CreateDogRequestSchema = z.object({
  name: z.string().trim().min(1).max(60),
  breed: z.string().trim().max(80).optional(),
  birthDate: z.iso.date().optional(),
  weightKg: z.number().positive().max(120).optional(),
  energyLevel: EnergyLevelSchema.optional(),
  walkingNotes: z.string().max(2000).optional(),
  careNotes: z.string().max(2000).optional(),
  emergencyContact: z.string().max(200).optional(),
});
export type CreateDogRequest = z.infer<typeof CreateDogRequestSchema>;

export const DogSchema = CreateDogRequestSchema.extend({
  id: z.string(),
  createdAt: z.string(),
});
export type Dog = z.infer<typeof DogSchema>;

// ---------- Gezdirici ----------

export const WalkerStatusSchema = z.enum(["pending", "approved", "rejected", "suspended"]);
export type WalkerStatus = z.infer<typeof WalkerStatusSchema>;

export const WalkerApplicationRequestSchema = z.object({
  bio: z.string().trim().min(20).max(2000),
  experience: z.string().trim().max(2000).optional(),
  hourlyRateMinor: z.number().int().min(5_000).max(1_000_000),
  serviceCenter: PointSchema,
  serviceRadiusKm: z.number().min(0.5).max(25),
  timezone: TimeZoneSchema.default("Europe/Istanbul"),
});
export type WalkerApplicationRequest = z.input<typeof WalkerApplicationRequestSchema>;

const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "SS:DD biçiminde olmalı");

export const AvailabilitySlotSchema = z.object({
  /** ISO hafta günü: 1 = Pazartesi, 7 = Pazar */
  weekday: z.number().int().min(1).max(7),
  start: TimeOfDaySchema,
  end: TimeOfDaySchema,
});
export type AvailabilitySlot = z.infer<typeof AvailabilitySlotSchema>;

export const PutAvailabilityRequestSchema = z.object({
  slots: z.array(AvailabilitySlotSchema).max(50),
});
export type PutAvailabilityRequest = z.infer<typeof PutAvailabilityRequestSchema>;

export const WalkerProfileSchema = z.object({
  id: z.string(),
  status: WalkerStatusSchema,
  bio: z.string(),
  experience: z.string().nullable(),
  hourlyRateMinor: z.number().int(),
  currency: z.literal("TRY"),
  serviceCenter: PointSchema,
  serviceRadiusKm: z.number(),
  timezone: z.string(),
  availability: z.array(AvailabilitySlotSchema),
  lastDecisionReason: z.string().nullable(),
  submittedAt: z.string(),
});
export type WalkerProfile = z.infer<typeof WalkerProfileSchema>;

export const NearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  start: z.iso.datetime({ offset: true }),
  durationMinutes: z.coerce.number().int().min(15).max(240),
});
export type NearbyQuery = z.infer<typeof NearbyQuerySchema>;

/** Arama sonucunda gezdiricinin merkezi ve iletişim bilgisi yer almaz. */
export const NearbyWalkerSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  bio: z.string(),
  hourlyRateMinor: z.number().int(),
  currency: z.literal("TRY"),
  approxDistanceKm: z.number(),
});
export type NearbyWalker = z.infer<typeof NearbyWalkerSchema>;

export const NearbyResponseSchema = z.object({
  walkers: z.array(NearbyWalkerSchema),
});
export type NearbyResponse = z.infer<typeof NearbyResponseSchema>;

// ---------- Yönetim ----------

export const ApplicationDecisionSchema = z.enum(["approve", "reject", "suspend"]);
export type ApplicationDecision = z.infer<typeof ApplicationDecisionSchema>;

export const ApplicationDecisionRequestSchema = z.object({
  decision: ApplicationDecisionSchema,
  reason: z.string().trim().min(3).max(1000),
});
export type ApplicationDecisionRequest = z.infer<typeof ApplicationDecisionRequestSchema>;

export const AdminApplicationSchema = WalkerProfileSchema.extend({
  applicant: z.object({
    id: z.string(),
    email: z.string(),
    displayName: z.string(),
  }),
  decisions: z.array(
    z.object({
      fromStatus: WalkerStatusSchema.nullable(),
      toStatus: WalkerStatusSchema,
      reason: z.string(),
      decidedBy: z.string().nullable(),
      decidedAt: z.string(),
    }),
  ),
});
export type AdminApplication = z.infer<typeof AdminApplicationSchema>;

export const AdminApplicationListSchema = z.object({
  applications: z.array(AdminApplicationSchema),
});
export type AdminApplicationList = z.infer<typeof AdminApplicationListSchema>;
