import { randomUUID } from "node:crypto";

export type AuthorizeResult =
  { ok: true; providerRef: string } | { ok: false; code: "declined" | "unknown_method"; providerRef: string };

/**
 * Ödeme sağlayıcısı sınırı. Aşama 5'te iyzico Pazaryeri uygulaması bu arayüzü karşılayacak.
 * Ağ çağrıları veritabanı işlemi dışında yapılır.
 */
export interface PaymentProvider {
  readonly name: string;
  authorize(input: {
    amountMinor: number;
    currency: "TRY";
    paymentMethodId: string;
    /** Sağlayıcı tarafında tekrar denemede aynı işlemi bulmak için kullanılacak referans. */
    reference: string;
  }): Promise<AuthorizeResult>;
  /** Provizyonu kaldırır. Hata fırlatırsa ödeme `void_failed` olarak işaretlenir. */
  void(providerRef: string): Promise<void>;
}

/** Geliştirme ve testler için simüle sağlayıcı. Gerçek kart verisi işlemez. */
export class SimulatedPaymentProvider implements PaymentProvider {
  readonly name = "simulated";
  readonly voided: string[] = [];

  async authorize(input: { paymentMethodId: string }): Promise<AuthorizeResult> {
    const providerRef = `sim_${randomUUID()}`;
    if (input.paymentMethodId === "pm_test_ok") return { ok: true, providerRef };
    if (input.paymentMethodId === "pm_test_declined") return { ok: false, code: "declined", providerRef };
    return { ok: false, code: "unknown_method", providerRef };
  }

  async void(providerRef: string): Promise<void> {
    this.voided.push(providerRef);
  }
}
