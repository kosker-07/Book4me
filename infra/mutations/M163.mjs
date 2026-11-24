// Mutation M163 — RR9 (#637): the DMC panel § S1.13 reopens the closed USD 10 threshold as USD 20,
// so the RR-S1-10 decision-register parity test must turn red. Data only; see infra/scripts/mutation-check.mjs.
export default {
  "id": "M163",
  "what": "RR-S1-10 decision register: DMC panel § S1.13 reopens the closed USD 10 threshold as USD 20",
  "expect": [
    "RR-S1-10"
  ],
  "tests": [
    "tests/server/rr9-decision-register.test.ts"
  ],
  "edits": [
    [
      "docs/BED4BOOK_Sartname_Ek_DMC_Panel_Departmanlar.md",
      "en az 10 USD veya kur eşdeğeri",
      "en az 20 USD veya kur eşdeğeri"
    ]
  ]
};
