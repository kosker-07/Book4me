// S1.32 (SEARCH-HOTEL-1): group the flat winner list into one card per hotel group, room options inside.
// Pure: no I/O and no pricing; the caller passes already priced/serialized options.
import { formatMinor } from "./pricing";

export interface HotelSummary {
  id: string; name: string; location: string; category: string | null;
  star: number | null; starLabel: string | null; propertyType: string | null; brand: string | null;
}

export interface HotelOptionInput<T> {
  /** Same hotel from several DMCs shares hotels.group_key; suppliers use their own namespace. */
  groupKey: string;
  hotel: HotelSummary;
  image: string | null;
  roomName: string;
  board: string;
  boardCode: string | null;
  totalMinor: number;
  digits: number;
  currency: string;
  /** EUR-normalized comparison value, already used to pick the winners (null only for supplier-less). */
  eurCents: number | null;
  /** Deterministic tie-break inside a hotel group and between equal-priced hotels. */
  offerId: string;
  option: T;
}

export interface HotelCard<T> {
  groupKey: string;
  hotel: HotelSummary;
  image: string | null;
  /** Lowest matching option of the hotel: whole stay, all rooms and guests (S1.32 §2). */
  total: string;
  currency: string;
  roomType: string;
  board: string;
  boardCode: string | null;
  optionCount: number;
  /** All matching winners of the hotel, cheapest first. */
  options: T[];
}

const priceOf = (o: HotelOptionInput<unknown>) => o.eurCents === null ? Number.POSITIVE_INFINITY : o.eurCents;

/** One card per group_key. Hotels ascend by their cheapest option; options inside ascend by the same order. */
export function groupHotels<T>(inputs: HotelOptionInput<T>[]): HotelCard<T>[] {
  const sorted = [...inputs].sort((a, b) =>
    priceOf(a) - priceOf(b) || (a.offerId < b.offerId ? -1 : a.offerId > b.offerId ? 1 : 0)
    || (a.groupKey < b.groupKey ? -1 : a.groupKey > b.groupKey ? 1 : 0));
  const cards = new Map<string, HotelCard<T>>();
  for (const input of sorted) {
    const existing = cards.get(input.groupKey);
    if (existing) {
      existing.options.push(input.option);
      existing.optionCount++;
      existing.image ??= input.image;
      continue;
    }
    cards.set(input.groupKey, {
      groupKey: input.groupKey, hotel: input.hotel, image: input.image,
      total: formatMinor(input.totalMinor, input.digits), currency: input.currency,
      roomType: input.roomName, board: input.board, boardCode: input.boardCode,
      optionCount: 1, options: [input.option]
    });
  }
  return [...cards.values()];
}

/** First usable image URL from hotels.images / supplier_hotels.images; null when the list has none (S1.33). */
export function firstImage(images: unknown): string | null {
  if (!Array.isArray(images)) return null;
  for (const entry of images) {
    if (typeof entry === "string" && entry.trim()) return entry.trim();
    if (entry && typeof entry === "object") {
      const url = (entry as Record<string, unknown>).url ?? (entry as Record<string, unknown>).imageUrl
        ?? (entry as Record<string, unknown>).image_url;
      if (typeof url === "string" && url.trim()) return url.trim();
    }
  }
  return null;
}
