// S4-001 (docs/BED4BOOK_Sartname_Ek_S4_Entegrasyon.md): the supplier integration contract.
// Every supplier — Hotelbeds or a test/mock supplier — must complete the same flow:
// search -> price check -> book -> cancel. The narrow booking-only view in booking-state.ts stays the
// type submitSupplierBooking/recovery consume; the full contract extends it.
import type { SupplierAdapter } from "./booking-state";

export interface GuestCounts {
  adults: number;
  children: number;
}

export interface SearchQuery {
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: GuestCounts;
  currency: string;
}

export interface Offer {
  offerRef: string;
  priceMinor: number;
  currency: string;
}

export interface SearchResult {
  supplierCode: string;
  offers: Offer[];
}

export interface PriceCheckInput {
  offerRef: string;
  expectedPriceMinor: number;
  currency: string;
}

export interface PriceCheckResult {
  status: "UNCHANGED" | "CHANGED";
  offer: Offer;
  /** Set when the supplier moved its price after search. */
  previousPriceMinor?: number;
}

/** The offer/guest fields are optional so a full adapter is assignable to the narrow
 *  booking-only `SupplierAdapter` used by submitSupplierBooking and recovery. */
export interface BookInput {
  clientReference: string;
  bookingId?: string;
  offerRef?: string;
  guests?: GuestCounts;
}

export interface BookResult {
  supplierRef: string;
}

export interface CancelInput {
  clientReference: string;
  supplierRef: string;
}

export interface CancelResult {
  status: "CANCELLED";
  supplierRef: string;
}

export type SupplierAdapterErrorCode = "TIMEOUT" | "UNKNOWN_OUTCOME" | "BOOKING_NOT_FOUND";

/** A supplier failure the caller must see. An unknown outcome is never reported as a booking. */
export class SupplierAdapterError extends Error {
  readonly code: SupplierAdapterErrorCode;

  constructor(code: SupplierAdapterErrorCode, message?: string) {
    super(message ?? code);
    this.name = "SupplierAdapterError";
    this.code = code;
  }
}

export interface SupplierAdapterContract extends SupplierAdapter {
  readonly supplierCode: string;
  search(query: SearchQuery): Promise<SearchResult>;
  checkPrice(input: PriceCheckInput): Promise<PriceCheckResult>;
  book(input: BookInput): Promise<BookResult>;
  cancel(input: CancelInput): Promise<CancelResult>;
}

/** Test hooks a conformance factory may expose; a real adapter can omit them. */
export interface SupplierAdapterHarness {
  changePrice?(offerRef: string, deltaMinor: number): void;
  bookAttempts?(clientReference: string): number;
  failNextBook?(mode: "TIMEOUT" | "UNKNOWN_OUTCOME"): void;
}

export interface SupplierAdapterFactoryResult {
  adapter: SupplierAdapterContract;
  harness?: SupplierAdapterHarness;
  reset?(): void;
}

/** One conformance suite runs any adapter through a factory, so a new integration is verified by the
 *  same S4-001 cases as the mock reference implementation. */
export type SupplierAdapterContractFactory = () => SupplierAdapterFactoryResult;
