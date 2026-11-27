// TEST supplier — S4-001 reference implementation of the adapter contract.
// Deterministic and in memory: the same query always returns the same offers, and no network or DB is
// touched. This is never registered for real selling; it exists so the conformance suite (and future
// adapters, through the same factory shape) can exercise search -> price check -> book -> cancel.
import {
  SupplierAdapterError,
  type BookInput,
  type BookResult,
  type CancelInput,
  type CancelResult,
  type Offer,
  type PriceCheckInput,
  type PriceCheckResult,
  type SearchQuery,
  type SearchResult,
  type SupplierAdapterContract,
  type SupplierAdapterFactoryResult
} from "../adapter";

const SUPPLIER_CODE = "mock";
const OFFERS_PER_SEARCH = 3;

interface StoredOffer {
  offerRef: string;
  priceMinor: number;
  currency: string;
}

interface PriceEntry {
  current: number;
  previous?: number;
}

interface StoredBooking {
  supplierRef: string;
  clientReference: string;
  offerRef?: string;
  status: "CONFIRMED" | "CANCELLED";
}

export function createMockSupplierAdapter(): SupplierAdapterFactoryResult {
  const offers = new Map<string, StoredOffer>();
  const prices = new Map<string, PriceEntry>();
  const bookings = new Map<string, StoredBooking>();
  const attempts = new Map<string, number>();
  const seededQueries = new Set<string>();
  let nextBooking = 1;
  let failure: "TIMEOUT" | "UNKNOWN_OUTCOME" | null = null;

  /** Offers belong to the query that produced them, so two different searches never share a ref. */
  function seed(query: SearchQuery): void {
    const signature = [
      query.destination, query.checkIn, query.checkOut,
      query.guests.adults, query.guests.children, query.currency
    ].join("|");
    if (seededQueries.has(signature)) return;
    seededQueries.add(signature);
    for (let index = 0; index < OFFERS_PER_SEARCH; index += 1) {
      const offerRef = `MOCK-${query.destination}-${query.checkIn}-${query.checkOut}-A${query.guests.adults}C${query.guests.children}-${query.currency}-${index + 1}`;
      const priceMinor = 10_000 + index * 2_500 + query.guests.adults * 1_000 + query.guests.children * 500;
      offers.set(offerRef, { offerRef, priceMinor, currency: query.currency });
      prices.set(offerRef, { current: priceMinor });
    }
  }

  function currentOffer(offerRef: string): Offer {
    const offer = offers.get(offerRef);
    const price = prices.get(offerRef);
    if (!offer || !price) throw new SupplierAdapterError("BOOKING_NOT_FOUND", `mock supplier: unknown offer ${offerRef}`);
    return { offerRef: offer.offerRef, priceMinor: price.current, currency: offer.currency };
  }

  const adapter: SupplierAdapterContract = {
    supplierCode: SUPPLIER_CODE,

    async search(query: SearchQuery): Promise<SearchResult> {
      seed(query);
      return {
        supplierCode: SUPPLIER_CODE,
        offers: [...offers.values()].map(offer => currentOffer(offer.offerRef))
      };
    },

    async checkPrice(input: PriceCheckInput): Promise<PriceCheckResult> {
      const offer = currentOffer(input.offerRef);
      const price = prices.get(input.offerRef);
      if (offer.priceMinor !== input.expectedPriceMinor) {
        return {
          status: "CHANGED",
          offer,
          ...(price?.previous === undefined ? {} : { previousPriceMinor: price.previous })
        };
      }
      return { status: "UNCHANGED", offer };
    },

    async book(input: BookInput): Promise<BookResult> {
      if (failure) {
        const mode = failure;
        failure = null;
        throw new SupplierAdapterError(mode, `mock supplier: book ${mode}`);
      }
      const existing = bookings.get(input.clientReference);
      if (existing) return { supplierRef: existing.supplierRef };

      attempts.set(input.clientReference, (attempts.get(input.clientReference) ?? 0) + 1);
      const supplierRef = `MOCK-BK-${String(nextBooking).padStart(4, "0")}`;
      nextBooking += 1;
      bookings.set(input.clientReference, {
        supplierRef,
        clientReference: input.clientReference,
        ...(input.offerRef === undefined ? {} : { offerRef: input.offerRef }),
        status: "CONFIRMED"
      });
      return { supplierRef };
    },

    async cancel(input: CancelInput): Promise<CancelResult> {
      const existing = bookings.get(input.clientReference);
      if (!existing) {
        throw new SupplierAdapterError("BOOKING_NOT_FOUND", `mock supplier: no booking for ${input.clientReference}`);
      }
      // Idempotent: a second cancel of a booking we already cancelled succeeds.
      existing.status = "CANCELLED";
      return { status: "CANCELLED", supplierRef: existing.supplierRef };
    },

    async findByClientReference(clientReference: string): Promise<{ supplierRef: string } | null> {
      const existing = bookings.get(clientReference);
      return existing ? { supplierRef: existing.supplierRef } : null;
    }
  };

  return {
    adapter,
    harness: {
      changePrice(offerRef: string, deltaMinor: number): void {
        const price = prices.get(offerRef);
        if (!price) throw new SupplierAdapterError("BOOKING_NOT_FOUND", `mock supplier: unknown offer ${offerRef}`);
        price.previous = price.current;
        price.current += deltaMinor;
      },
      bookAttempts(clientReference: string): number {
        return attempts.get(clientReference) ?? 0;
      },
      failNextBook(mode: "TIMEOUT" | "UNKNOWN_OUTCOME"): void {
        failure = mode;
      }
    },
    reset(): void {
      offers.clear();
      prices.clear();
      bookings.clear();
      attempts.clear();
      seededQueries.clear();
      nextBooking = 1;
      failure = null;
    }
  };
}
