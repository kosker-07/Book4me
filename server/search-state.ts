// SEARCH-STATE (#796, Arama §8): machine-readable result state for POST /api/agency/searches.
// "no valid offer → no results" is no_offer; "a source did not answer" is partial.

export type SearchResultState = "ok" | "no_offer" | "partial";
export type SearchSourceStatus = { source: "own" | "supplier_test"; status: "ok" | "skipped" };

export type SearchStateInput = {
  ownCount: number;
  supplierAsked: boolean;
  supplier: { offers: number; skipped: boolean } | null;
};

export type SearchStateResult = { state: SearchResultState; sources: SearchSourceStatus[] };

export const searchState = ({ ownCount, supplierAsked, supplier }: SearchStateInput): SearchStateResult => {
  const supplierSkipped = supplierAsked && supplier?.skipped === true;
  const sources: SearchSourceStatus[] = [{ source: "own", status: "ok" }];
  if (supplierAsked) sources.push({ source: "supplier_test", status: supplierSkipped ? "skipped" : "ok" });
  const supplierOffers = supplier?.offers ?? 0;
  const state: SearchResultState = supplierSkipped
    ? "partial"
    : ownCount === 0 && supplierOffers === 0
      ? "no_offer"
      : "ok";
  return { state, sources };
};
