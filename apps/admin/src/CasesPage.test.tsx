import type { AdminCase } from "@patiyol/contracts";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./api.ts";
import { CaseDetail } from "./CasesPage.tsx";

const base: AdminCase = {
  id: "22222222-2222-4222-8222-222222222222",
  number: 7,
  bookingId: "33333333-3333-4333-8333-333333333333",
  kind: "sos",
  status: "open",
  reporter: { displayName: "Deniz", role: "owner" },
  description: "Gezdiriciye ulaşamıyorum",
  location: { lat: 40.9817, lng: 29.0253 },
  locationRecordedAt: "2027-01-04T07:10:00.000Z",
  assignee: null,
  resolution: null,
  createdAt: "2027-01-04T07:10:05.000Z",
  acknowledgedAt: null,
  resolvedAt: null,
  booking: {
    status: "InProgress",
    mode: "instant",
    start: "2027-01-04T07:00:00.000Z",
    end: "2027-01-04T07:45:00.000Z",
    dogName: "Zeytin",
    ownerName: "Deniz",
    walkerName: "Ece",
    lastLocation: null,
    lastLocationAt: null,
  },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CaseDetail", () => {
  it("açık kaydı üstlenir, son konum yoksa bunu açıkça yazar", async () => {
    const spy = vi
      .spyOn(api, "caseAction")
      .mockResolvedValue({ ...base, status: "acknowledged", assignee: { displayName: "Yönetici" } });
    const onChanged = vi.fn();
    render(<CaseDetail item={base} onChanged={onChanged} onReload={async () => {}} />);
    expect(screen.getByText("Konum gelmedi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Üstlen" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(spy).toHaveBeenCalledWith(base.id, { action: "acknowledge" });
  });

  it("çözüm notu olmadan kapatılamaz, çözülmüş kayıtta işlem sunulmaz", () => {
    const { rerender } = render(<CaseDetail item={base} onChanged={() => {}} onReload={async () => {}} />);
    const close = screen.getByRole("button", { name: "Çözüldü olarak kapat" }) as HTMLButtonElement;
    expect(close.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Çözüm notu"), { target: { value: "Telefonla görüşüldü" } });
    expect(close.disabled).toBe(false);
    rerender(
      <CaseDetail
        item={{
          ...base,
          status: "resolved",
          resolution: "Telefonla görüşüldü",
          booking: { ...base.booking, status: "Completed" },
        }}
        onChanged={() => {}}
        onReload={async () => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: "Üstlen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Çözüldü olarak kapat" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sonlandır" })).toBeNull();
  });
});
