/**
 * Patiyol API sözleşmesi: istek ve yanıt şemaları.
 * Sunucu bu şemalarla doğrular, istemciler aynı tipleri kullanır.
 */
import { z } from "zod";

export { BRAND } from "./brand.ts";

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
  /** Hemen Gezdir davetleri için çevrimiçi olma süresinin sonu. Geçmişte veya null ise çevrimdışı. */
  onlineUntil: z.string().nullable(),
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

export const PresenceRequestSchema = z.object({ online: z.boolean() });
export type PresenceRequest = z.infer<typeof PresenceRequestSchema>;

export const PresenceResponseSchema = z.object({
  online: z.boolean(),
  onlineUntil: z.string().nullable(),
});
export type PresenceResponse = z.infer<typeof PresenceResponseSchema>;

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

// ---------- Teklif ve rezervasyon (Aşama 2) ----------

export const BookingStatusSchema = z.enum([
  "Pending",
  "Accepted",
  "Rejected",
  "Expired",
  "Cancelled",
  "NoShow",
  "InProgress",
  "Completed",
  "Interrupted",
]);
export type BookingStatus = z.infer<typeof BookingStatusSchema>;

export const PriceSchema = z.object({
  amountMinor: z.number().int(),
  currency: z.literal("TRY"),
});
export type Price = z.infer<typeof PriceSchema>;

const MeetingFields = {
  dogId: z.uuid(),
  durationMinutes: z.number().int().min(15).max(240),
  meetingPoint: PointSchema,
  /** Kesin adres yalnız kabulden sonra atanan gezdiriciye gösterilir. */
  meetingAddress: z.string().trim().min(5).max(300),
};

export const CreateScheduledQuoteRequestSchema = z.object({
  mode: z.literal("scheduled"),
  walkerId: z.uuid(),
  start: z.iso.datetime({ offset: true }),
  ...MeetingFields,
});

/** Hemen Gezdir: başlangıç sunucuda belirlenir, gezdirici ilk geçerli kabulle atanır. */
export const CreateInstantQuoteRequestSchema = z.object({
  mode: z.literal("instant"),
  ...MeetingFields,
});

export const CreateQuoteRequestSchema = z.discriminatedUnion("mode", [
  CreateScheduledQuoteRequestSchema,
  CreateInstantQuoteRequestSchema,
]);
export type CreateQuoteRequest = z.infer<typeof CreateQuoteRequestSchema>;

export const QuoteSchema = z.object({
  id: z.string(),
  mode: z.enum(["scheduled", "instant"]),
  dogId: z.string(),
  /** Anlık teklifte null. */
  walkerId: z.string().nullable(),
  start: z.string(),
  end: z.string(),
  durationMinutes: z.number().int(),
  /** Planlıda gezdiricinin ücreti, anlıkta sahibin onaylayacağı ortak saatlik ücret. */
  hourlyRateMinor: z.number().int(),
  price: PriceSchema,
  commissionBps: z.number().int(),
  walkerAmountMinor: z.number().int(),
  /** Anlık teklifte davet gidecek aday sayısı (teklif anındaki). */
  candidateCount: z.number().int().nullable(),
  expiresAt: z.string(),
});
export type Quote = z.infer<typeof QuoteSchema>;

/**
 * Aşama 5'e kadar ödeme simüle edilir. Test yöntemleri:
 * pm_test_ok (provizyon başarılı), pm_test_declined (kart reddi → 402).
 */
export const CreateBookingRequestSchema = z.object({
  mode: z.enum(["scheduled", "instant"]),
  dogId: z.uuid(),
  quoteId: z.uuid(),
  paymentMethodId: z.string().min(3).max(100),
});
export type CreateBookingRequest = z.infer<typeof CreateBookingRequestSchema>;

export const BookingViewerRoleSchema = z.enum(["owner", "walker", "candidate"]);

/** Rezervasyon özeti. Alanlar görüntüleyenin rolüne ve duruma göre filtrelenir. */
export const BookingSchema = z.object({
  id: z.string(),
  mode: z.enum(["scheduled", "instant"]),
  status: BookingStatusSchema,
  viewerRole: BookingViewerRoleSchema,
  start: z.string(),
  end: z.string(),
  durationMinutes: z.number().int(),
  dog: z.object({
    id: z.string(),
    name: z.string(),
    breed: z.string().nullable(),
    energyLevel: EnergyLevelSchema.nullable(),
    walkingNotes: z.string().nullable(),
  }),
  owner: z.object({ displayName: z.string() }),
  walker: z.object({ id: z.string(), displayName: z.string() }).nullable(),
  /** Adaya yalnız yaklaşık bölge (yaklaşık 1 km hassasiyet) gösterilir. */
  approxArea: PointSchema,
  /** Kesin buluşma noktası: sahip ve kabul etmiş gezdirici görür. */
  meetingPoint: PointSchema.nullable(),
  meetingAddress: z.string().nullable(),
  price: PriceSchema,
  /** Gezdiricinin tahmini kazancı. Sahip ve gezdirici görür. */
  walkerAmountMinor: z.number().int(),
  invitationExpiresAt: z.string().nullable(),
  payment: z.object({ status: z.string() }).nullable(),
  cancelReason: z.string().nullable(),
  /** Teslim alma ve geri teslim zamanları (Aşama 4). */
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  /** `NoShow` veya `Interrupted` gerekçesi. */
  endedReason: z.string().nullable(),
  createdAt: z.string(),
});
export type Booking = z.infer<typeof BookingSchema>;

export const BookingListSchema = z.object({ bookings: z.array(BookingSchema) });
export type BookingList = z.infer<typeof BookingListSchema>;

export const BookingActionReasonSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type BookingActionReason = z.infer<typeof BookingActionReasonSchema>;

export const RejectBookingRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type RejectBookingRequest = z.infer<typeof RejectBookingRequestSchema>;

// ---------- Yürüyüş (Aşama 4) ----------

export const InterruptReasonSchema = z.enum(["dog_escaped", "dog_injured", "walker_emergency", "other"]);
export type InterruptReason = z.infer<typeof InterruptReasonSchema>;

export const InterruptBookingRequestSchema = z.object({
  reason: InterruptReasonSchema,
  note: z.string().trim().min(3).max(500),
});
export type InterruptBookingRequest = z.infer<typeof InterruptBookingRequestSchema>;

/** İstemcinin ürettiği tekil kimlik. Tekrar gönderimde aynı kimlik kullanılır. */
const ClientId = z.string().min(8).max(100);

export const WalkActivityTypeSchema = z.enum(["water", "toilet", "play", "note"]);
export const WalkEventTypeSchema = z.enum(["location", "water", "toilet", "play", "note", "photo"]);
export type WalkEventType = z.infer<typeof WalkEventTypeSchema>;

export const LocationEventInputSchema = z.object({
  clientEventId: ClientId,
  type: z.literal("location"),
  recordedAt: z.iso.datetime({ offset: true }),
  location: PointSchema,
  accuracyM: z.number().min(0).max(10_000).optional(),
});

export const ActivityEventInputSchema = z.object({
  clientEventId: ClientId,
  type: WalkActivityTypeSchema,
  recordedAt: z.iso.datetime({ offset: true }),
  location: PointSchema.optional(),
  note: z.string().trim().max(500).optional(),
});

export const WalkEventInputSchema = z.discriminatedUnion("type", [
  LocationEventInputSchema,
  ActivityEventInputSchema.extend({ type: z.literal("water") }),
  ActivityEventInputSchema.extend({ type: z.literal("toilet") }),
  ActivityEventInputSchema.extend({ type: z.literal("play") }),
  ActivityEventInputSchema.extend({ type: z.literal("note"), note: z.string().trim().min(1).max(500) }),
]);
export type WalkEventInput = z.infer<typeof WalkEventInputSchema>;

/** Çevrimdışı biriken olaylar toplu gönderilir. */
export const PostWalkEventsRequestSchema = z.object({
  events: z.array(WalkEventInputSchema).min(1).max(100),
});
export type PostWalkEventsRequest = z.infer<typeof PostWalkEventsRequestSchema>;

export const WalkEventSchema = z.object({
  seq: z.number().int(),
  clientEventId: z.string(),
  type: WalkEventTypeSchema,
  recordedAt: z.string(),
  location: PointSchema.nullable(),
  accuracyM: z.number().nullable(),
  note: z.string().nullable(),
  /** Fotoğraf için süreli imzalı bağlantı. */
  photo: z.object({ url: z.string(), expiresAt: z.string() }).nullable(),
});
export type WalkEvent = z.infer<typeof WalkEventSchema>;

export const WalkEventListSchema = z.object({
  events: z.array(WalkEventSchema),
  /** Okunan son sıra numarası. Sonraki istekte `after` olarak gönderilir. */
  lastSeq: z.number().int(),
});
export type WalkEventList = z.infer<typeof WalkEventListSchema>;

export const SendMessageRequestSchema = z.object({
  clientMessageId: ClientId,
  body: z.string().trim().min(1).max(2000),
});
export type SendMessageRequest = z.infer<typeof SendMessageRequestSchema>;

export const ChatMessageSchema = z.object({
  seq: z.number().int(),
  clientMessageId: z.string(),
  senderRole: z.enum(["owner", "walker"]),
  senderName: z.string(),
  mine: z.boolean(),
  body: z.string(),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const SendMessageResponseSchema = z.object({
  message: ChatMessageSchema,
  /** Mesajda telefon numarası veya IBAN olabilir. Uygulama kullanıcıyı uyarır. */
  contactInfoWarning: z.boolean(),
});

export const ChatMessageListSchema = z.object({
  messages: z.array(ChatMessageSchema),
  lastSeq: z.number().int(),
});
export type ChatMessageList = z.infer<typeof ChatMessageListSchema>;

export const CaseKindSchema = z.enum(["sos", "incident"]);
export const CaseStatusSchema = z.enum(["open", "acknowledged", "resolved"]);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const CreateSosRequestSchema = z.object({
  description: z.string().trim().max(1000).optional(),
  /** Son bilinen konum. Konum izni yoksa boş bırakılır veya elle seçilen bölge gönderilir. */
  location: PointSchema.optional(),
  locationRecordedAt: z.iso.datetime({ offset: true }).optional(),
});
export type CreateSosRequest = z.infer<typeof CreateSosRequestSchema>;

export const CaseSchema = z.object({
  id: z.string(),
  number: z.number().int(),
  bookingId: z.string(),
  kind: CaseKindSchema,
  status: CaseStatusSchema,
  reporter: z.object({ displayName: z.string(), role: z.enum(["owner", "walker", "admin", "system"]) }),
  description: z.string().nullable(),
  location: PointSchema.nullable(),
  locationRecordedAt: z.string().nullable(),
  assignee: z.object({ displayName: z.string() }).nullable(),
  resolution: z.string().nullable(),
  createdAt: z.string(),
  acknowledgedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
});
export type Case = z.infer<typeof CaseSchema>;

export const CaseListSchema = z.object({ cases: z.array(CaseSchema) });
export type CaseList = z.infer<typeof CaseListSchema>;

/** Yönetim paneli için olay kaydı ve ilgili rezervasyon özeti. */
export const AdminCaseSchema = CaseSchema.extend({
  booking: z.object({
    status: BookingStatusSchema,
    mode: z.enum(["scheduled", "instant"]),
    start: z.string(),
    end: z.string(),
    dogName: z.string(),
    ownerName: z.string(),
    walkerName: z.string().nullable(),
    lastLocation: PointSchema.nullable(),
    lastLocationAt: z.string().nullable(),
  }),
});
export type AdminCase = z.infer<typeof AdminCaseSchema>;

export const AdminCaseListSchema = z.object({ cases: z.array(AdminCaseSchema) });
export type AdminCaseList = z.infer<typeof AdminCaseListSchema>;

export const CaseActionRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("acknowledge"), note: z.string().trim().max(2000).optional() }),
  z.object({ action: z.literal("resolve"), note: z.string().trim().min(3).max(2000) }),
]);
export type CaseActionRequest = z.infer<typeof CaseActionRequestSchema>;

export const RegisterPushTokenRequestSchema = z.object({
  token: z.string().min(10).max(300),
  platform: z.enum(["ios", "android", "web"]),
});
export type RegisterPushTokenRequest = z.infer<typeof RegisterPushTokenRequestSchema>;

/**
 * WebSocket iletileri (`/ws`). İlk ileti `auth` olmalıdır.
 * Sunucu her iletide oturumu, rezervasyon üyeliğini ve durumu yeniden denetler.
 */
export const WsClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("auth"), token: z.string().min(10) }),
  z.object({ type: z.literal("booking.subscribe"), bookingId: z.uuid() }),
  z.object({ type: z.literal("booking.unsubscribe"), bookingId: z.uuid() }),
  LocationEventInputSchema.omit({ type: true }).extend({
    type: z.literal("walk.location"),
    bookingId: z.uuid(),
  }),
  SendMessageRequestSchema.extend({ type: z.literal("chat.message"), bookingId: z.uuid() }),
]);
export type WsClientMessage = z.infer<typeof WsClientMessageSchema>;

export type WsServerMessage =
  | { type: "ready"; userId: string }
  | { type: "booking.subscribed"; bookingId: string }
  | { type: "booking.updated"; bookingId: string; status: BookingStatus }
  | { type: "walk.location" | "walk.activity"; bookingId: string; event: WalkEvent }
  | { type: "chat.message"; bookingId: string; message: Omit<ChatMessage, "mine"> & { senderId: string } }
  | { type: "error"; code: string; message: string; ref?: string };
