// MAP3 (S4-016): pure customer-side mapping check for outbound API customers.
//
// The customer maps our product hotels to its own codes. The check names the products that have no
// customer code, the codes that point at a hotel outside the customer's products, and the mappings
// that are wrong (one code on several hotels, several codes on one hotel). No I/O, no supplier names.
export interface ProductHotel { id: string; name: string }
export interface CustomerMapping { hotelId: string; customerHotelCode: string }

export interface MappingCheckReport {
  summary: { assigned: number; mapped: number; unmapped: number; unknown: number; duplicate: number; conflict: number; ok: boolean };
  unmapped: { hotelId: string; name: string }[];
  unknown: { hotelId: string; customerHotelCode: string }[];
  duplicates: { customerHotelCode: string; hotelIds: string[] }[];
  conflicts: { hotelId: string; codes: string[] }[];
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Report the gaps and mistakes of a customer mapping list against the products opened to it. */
export function checkCustomerMappings(products: ProductHotel[], mappings: CustomerMapping[]): MappingCheckReport {
  const productsById = new Map(products.map(product => [product.id, product]));
  const codesByHotel = new Map<string, Set<string>>();
  const hotelsByCode = new Map<string, Set<string>>();
  for (const mapping of mappings) {
    if (!codesByHotel.has(mapping.hotelId)) codesByHotel.set(mapping.hotelId, new Set());
    codesByHotel.get(mapping.hotelId)!.add(mapping.customerHotelCode);
    if (!hotelsByCode.has(mapping.customerHotelCode)) hotelsByCode.set(mapping.customerHotelCode, new Set());
    hotelsByCode.get(mapping.customerHotelCode)!.add(mapping.hotelId);
  }

  const unmapped = products
    .filter(product => !codesByHotel.has(product.id))
    .map(product => ({ hotelId: product.id, name: product.name }))
    .sort((a, b) => byText(a.hotelId, b.hotelId));

  const unknown: MappingCheckReport["unknown"] = [];
  const seenUnknown = new Set<string>();
  for (const mapping of mappings) {
    if (productsById.has(mapping.hotelId)) continue;
    const dedupeKey = mapping.hotelId + "\u0000" + mapping.customerHotelCode;
    if (seenUnknown.has(dedupeKey)) continue;
    seenUnknown.add(dedupeKey);
    unknown.push({ hotelId: mapping.hotelId, customerHotelCode: mapping.customerHotelCode });
  }

  const duplicates = [...hotelsByCode.entries()]
    .filter(([, hotelIds]) => hotelIds.size > 1)
    .map(([customerHotelCode, hotelIds]) => ({ customerHotelCode, hotelIds: [...hotelIds].sort(byText) }))
    .sort((a, b) => byText(a.customerHotelCode, b.customerHotelCode));

  const conflicts = [...codesByHotel.entries()]
    .filter(([, codes]) => codes.size > 1)
    .map(([hotelId, codes]) => ({ hotelId, codes: [...codes].sort(byText) }))
    .sort((a, b) => byText(a.hotelId, b.hotelId));

  const mapped = products.filter(product => codesByHotel.has(product.id)).length;
  return {
    summary: {
      assigned: products.length,
      mapped,
      unmapped: unmapped.length,
      unknown: unknown.length,
      duplicate: duplicates.length,
      conflict: conflicts.length,
      ok: unmapped.length === 0 && unknown.length === 0 && duplicates.length === 0 && conflicts.length === 0
    },
    unmapped,
    unknown,
    duplicates,
    conflicts
  };
}
