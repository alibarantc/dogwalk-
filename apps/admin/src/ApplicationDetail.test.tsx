import type { AdminApplication } from "@patiyol/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApplicationDetail } from "./ApplicationDetail.tsx";

const base: AdminApplication = {
  id: "11111111-1111-4111-8111-111111111111",
  status: "pending",
  bio: "Beş yıldır köpek gezdiriyorum.",
  experience: null,
  hourlyRateMinor: 40_000,
  currency: "TRY",
  serviceCenter: { lat: 40.9817, lng: 29.0253 },
  serviceRadiusKm: 2,
  timezone: "Europe/Istanbul",
  availability: [{ weekday: 1, start: "09:00", end: "12:00" }],
  lastDecisionReason: null,
  submittedAt: "2027-01-01T10:00:00.000Z",
  onlineUntil: null,
  applicant: { id: "u1", email: "ece@example.com", displayName: "Ece" },
  decisions: [],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ApplicationDetail", () => {
  it("bekleyen başvuruda onay ve ret, onaylıda yalnız askı sunar", () => {
    const { rerender } = render(<ApplicationDetail application={base} onDecided={() => {}} />);
    expect(screen.getByRole("button", { name: "Onayla" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reddet" })).toBeTruthy();
    rerender(<ApplicationDetail application={{ ...base, status: "approved" }} onDecided={() => {}} />);
    expect(screen.queryByRole("button", { name: "Onayla" })).toBeNull();
    expect(screen.getByRole("button", { name: "Askıya al" })).toBeTruthy();
  });

  it("gerekçe yazılmadan karar düğmeleri devre dışıdır", () => {
    render(<ApplicationDetail application={base} onDecided={() => {}} />);
    const approve = screen.getByRole("button", { name: "Onayla" }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Belgeler tamam" } });
    expect(approve.disabled).toBe(false);
  });

  it("kararı gerekçesiyle gönderir ve güncel başvuruyu bildirir", async () => {
    const updated = { ...base, status: "approved" as const };
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(updated), { status: 200 }));
    const onDecided = vi.fn();
    render(<ApplicationDetail application={base} onDecided={onDecided} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Belgeler tamam" } });
    fireEvent.click(screen.getByRole("button", { name: "Onayla" }));
    await screen.findByText(/Karar kaydedildi/);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain(`/api/v1/admin/applications/${base.id}`);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({ decision: "approve", reason: "Belgeler tamam" });
    expect(onDecided).toHaveBeenCalledWith(updated);
  });

  it("takvimi olmayan başvuru için uyarı gösterir", () => {
    render(<ApplicationDetail application={{ ...base, availability: [] }} onDecided={() => {}} />);
    expect(screen.getByText(/aramada görünmez/)).toBeTruthy();
  });
});
