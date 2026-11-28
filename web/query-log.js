import { exportControl } from "./export-control.js";
import { getLanguage, t } from "./i18n.js";

const PAGE_SIZE = 50;
const ACTORS = ["api_customer", "sub_agency", "dmc", "operator"];
const COLUMNS = [
  "created", "actor", "agency", "checkIn", "checkOut", "rooms", "adults",
  "children", "nationalities", "results", "price", "duration", "error", "booking",
];
const label = (key) => t("queryLog." + key);

export async function renderQueryLog({ root, el, node, btn, api, download }) {
  const dateLabel = (name) => el("label", {}, [
    node("span", label(name)),
    el("input", { name, type: "date" }),
  ]);
  const actor = el("select", { name: "actorKind" }, [
    el("option", { value: "", text: label("all") }),
    ...ACTORS.map((value) => el("option", { value, text: label(value) })),
  ]);
  const apply = el("button", { type: "submit", cls: "primary", text: label("apply") });
  const form = el("form", { cls: "card" }, [
    el("div", { cls: "fields" }, [
      dateLabel("from"),
      dateLabel("to"),
      el("label", {}, [node("span", label("actor")), actor]),
    ]),
    el("div", { cls: "row" }, [
      el("label", { cls: "query-log-checkbox" }, [
        el("input", { name: "zeroResult", type: "checkbox", value: "true" }),
        node("span", label("zeroOnly")),
      ]),
      apply,
    ]),
  ]);
  const output = node("div");
  output.setAttribute("aria-live", "polite");
  const previous = btn(label("previous"), () => load(offset - PAGE_SIZE));
  const next = btn(label("next"), () => load(offset + PAGE_SIZE));
  const count = node("span", "", "small muted");
  const pagination = el("div", { cls: "actions row hidden" }, [previous, count, next]);
  // UI-EXPORT-1 (#889): Download of every row the applied filters match (the server answers 413 over its row cap)
  const exportNote = node("p", "", "muted small"); exportNote.setAttribute("role", "status");
  const exporter = download ? exportControl({ path: "/api/admin/query-log", params: () => Object.fromEntries(filters), name: "bed4book-query-log", formats: ["xlsx", "csv", "pdf"], download, message: (m) => { exportNote.textContent = m; }, testid: "query-log-export" }) : null;
  root.append(form, ...(exporter ? [exporter, exportNote] : []), output, pagination);

  const number = new Intl.NumberFormat(getLanguage());
  const dateTime = new Intl.DateTimeFormat(getLanguage(), {
    dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
  });
  let filters = new URLSearchParams();
  let offset = 0;

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    filters = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (value) filters.set(name, value);
    }
    void load(0);
  });

  function renderRows(items) {
    const header = el("thead", {}, [
      el("tr", {}, COLUMNS.map((key) => el("th", { scope: "col", text: label(key) }))),
    ]);
    const table = el("table", { cls: "list query-log-table" }, [
      header,
      el("tbody", {}, items.map(renderRow)),
    ]);
    const scroll = el("div", { cls: "scroll", tabIndex: 0 }, [table]);
    scroll.setAttribute("aria-label", t("nav.query-log"));
    output.replaceChildren(scroll);
  }

  function renderRow(row) {
    const price = [row.min_sell_price, row.max_sell_price]
      .filter((value) => value != null)
      .map((value) => number.format(value))
      .join(" – ");
    const range = price ? [price, row.sell_currency].filter(Boolean).join(" ") : null;
    const values = [
      dateTime.format(new Date(row.created_at)),
      ACTORS.includes(row.actor_kind) ? label(row.actor_kind) : row.actor_kind,
      row.agency_id, row.check_in, row.check_out, number.format(row.rooms),
      number.format(row.adults), number.format(row.children), row.nationalities?.join(", "),
      number.format(row.result_count), range,
      row.duration_ms == null ? null : number.format(row.duration_ms), row.error_code,
    ];
    const cells = values.map((value) => node("td", value === "" ? "—" : value ?? "—"));
    if (row.zero_result) cells[9].append(" ", node("span", label("zero"), "chip"));
    const booking = node("td", row.booked_booking_id ? "" : "—");
    if (row.booked_booking_id) {
      const params = new URLSearchParams({ page: "booking-detail", id: row.booked_booking_id });
      booking.append(el("a", { href: "?" + params, text: label("booked") }));
    }
    return el("tr", {}, [...cells, booking]);
  }

  async function load(requestedOffset) {
    const query = new URLSearchParams(filters);
    query.set("limit", String(PAGE_SIZE));
    query.set("offset", String(requestedOffset));
    apply.disabled = previous.disabled = next.disabled = true;
    output.replaceChildren(node("p", label("loading"), "empty"));
    try {
      const { items, total } = await api("/api/admin/query-log?" + query);
      offset = requestedOffset;
      if (items.length) renderRows(items);
      else output.replaceChildren(node("p", label("empty"), "empty"));
      pagination.classList.toggle("hidden", total === 0);
      count.textContent = items.length
        ? number.format(offset + 1) + "–" + number.format(offset + items.length) + " / " + number.format(total)
        : number.format(total);
      previous.disabled = offset === 0;
      next.disabled = offset + PAGE_SIZE >= total;
    } catch (error) {
      const alert = node("p", label(error.status === 400 ? "invalid" : "failed"), "danger");
      alert.setAttribute("role", "alert");
      output.replaceChildren(alert);
      pagination.classList.add("hidden");
    } finally {
      apply.disabled = false;
    }
  }

  await load(0);
}
