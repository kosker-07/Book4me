// UI-PERM-1 (#883, spec S1.2b): Management -> Users and permissions. API: /api/admin/operator/* (feature/ops-dept-1-permissions, system_admin only).
// Effective rule (same as the server's canOperator): member of the department AND not revoked AND (department template allows OR the user was granted).
// A revocation always wins; every cell says it in words, not only in colour. Non-admins see their own effective permissions, read-only, from /api/me.
import { t } from "./i18n.js";

export const OPERATOR_DEPARTMENT_IDS = ["product-contracts", "distribution-pricing", "reservations", "operations", "flight", "finance", "commercial", "hr", "integrations", "reports", "management"];
export const OPERATOR_ACTIONS = ["view", "create", "edit", "approve", "export"];
const MODULE_RE = /^[a-z][a-z0-9_]{0,39}$/;
const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const tr = (prefix, key, fallback) => { const k = prefix + key; const v = t(k); return v === k ? (fallback ?? key) : v; };
export const departmentLabel = (id) => tr("perm.dept.", id, id);
// #1133 review 4: a known module is named in the user's language; an id the admin added stays as typed (fallback)
export const moduleLabel = (id) => tr("perm.module.", id, id);
// #1133 review 1 (S1-321): the page opens for system_admin (edit) and for a back_office member of Management (read-only own view); everyone else gets
// the no-access state. A back_office session without a department list is treated like the menu does (all departments shown).
export const canOpenUsersPermissions = (user) => user?.role === "system_admin" ||
  (user?.role === "back_office" && (!Array.isArray(user.departments) || user.departments.includes("management")));
const PAGE_SIZE = 25;
const csvCell = (v) => { const x = String(v ?? ""); return /[",\r\n;]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
const code = (e) => e?.code || e?.message || "ERROR";

export async function usersPermissions({ view, api, session, message, go }) {
  const page = make("section", undefined, "perm-page"); page.dataset.testid = "users-permissions";
  view().append(page);
  const say = (e) => message(tr("perm.error.", code(e), t("perm.error.generic")));
  if (!canOpenUsersPermissions(session.user)) {
    const box = make("section", undefined, "card empty-state"); box.dataset.testid = "no-access";
    box.append(make("h2", t("perm.noAccessTitle")), make("p", t("perm.noAccess"), "crm-note"));
    page.append(box); return;
  }
  if (session.user?.role !== "system_admin") { readOnly(page, session); return; }

  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "perm-body");
  // UI-S130-1 (#1541): creating users and agencies lives on its own screen, which left the menu (S1.30 §2); this is its one way in
  const create = make("button", t("perm.createUsers"), "ghost"); create.type = "button"; create.dataset.testid = "perm-open-create-users";
  create.addEventListener("click", () => go("agencies"));
  page.append(create, tabs, body);
  const parts = [["users", usersTab], ["templates", templatesTab]];
  async function render(id) {
    for (const b of tabs.children) b.setAttribute("aria-selected", b.dataset.tab === id ? "true" : "false");
    body.replaceChildren(); message("");
    await parts.find(([k]) => k === id)[1](body);
  }
  for (const [id] of parts) {
    const b = make("button", t("perm.tab." + id)); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.tab = id; b.dataset.testid = "perm-tab-" + id;
    b.addEventListener("click", () => render(id)); tabs.append(b);
  }

  // ---- shared: the effective cell ----
  const effective = ({ member, template, override }) => {
    if (!member) return "none";
    if (override === "revoke") return "revoked";
    return template || override === "grant" ? "allowed" : "none";
  };

  // ---- Users ----
  async function usersTab(root) {
    let users = [];
    try { users = ((await api("/api/admin/users")).items ?? []).filter((u) => u.role === "back_office"); }
    catch { root.append(make("p", t("perm.notConnected"), "crm-note")); return; }
    const head = make("div", undefined, "perm-head");
    const create = make("button", t("perm.createUser"), "ghost sm"); create.type = "button"; create.dataset.testid = "perm-create-user";
    create.addEventListener("click", () => go("agencies"));
    head.append(make("p", t("perm.usersLead"), "crm-note"), create);
    const list = make("div"); list.dataset.testid = "perm-users";
    const panel = make("div"); panel.dataset.testid = "perm-user-panel";
    root.append(head, list, panel);
    if (!users.length) { list.append(make("p", t("perm.noUsers"), "crm-note")); return; }
    // #1133 review 2 (S1-323 / S1-115): the user list carries each user's departments, a search, paging and Download (the file = the rows on screen)
    const depsOf = new Map();
    await Promise.all(users.map(async (u) => { try { depsOf.set(u.id, (await api("/api/admin/operator/users/" + encodeURIComponent(u.id))).departments ?? []); } catch { depsOf.set(u.id, null); } }));
    const depText = (u) => { const d = depsOf.get(u.id); return d === null ? "—" : d.length ? d.map(departmentLabel).join(", ") : t("perm.noneAssignedShort"); };
    const tools = make("div", undefined, "perm-tools");
    const q = make("input"); q.type = "search"; q.dataset.testid = "perm-users-search"; q.setAttribute("aria-label", t("perm.search")); q.placeholder = t("perm.search"); q.autocomplete = "off";
    const count = make("span", undefined, "muted"); count.dataset.testid = "perm-users-count"; count.setAttribute("aria-live", "polite");
    const dl = make("button", t("perm.download"), "ghost sm"); dl.type = "button"; dl.dataset.testid = "perm-users-download";
    tools.append(q, count, dl);
    const pager = make("div", undefined, "perm-pager"); pager.dataset.testid = "perm-users-pager";
    const prev = make("button", t("perm.prev"), "ghost sm"); prev.type = "button"; prev.dataset.testid = "perm-users-prev";
    const next = make("button", t("perm.next"), "ghost sm"); next.type = "button"; next.dataset.testid = "perm-users-next";
    const where = make("span", undefined, "muted"); where.dataset.testid = "perm-users-page";
    pager.append(prev, where, next);
    const table = make("table", undefined, "list");
    const scroll = make("div", undefined, "scroll"); scroll.append(table);
    list.append(tools, scroll, pager);
    let pageNo = 0, onScreen = [];
    const matches = () => { const s = q.value.trim().toLocaleLowerCase(); return s ? users.filter((u) => (u.email + " " + depText(u)).toLocaleLowerCase().includes(s)) : users; };
    const drawList = () => {
      const all = matches(); const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE)); pageNo = Math.min(pageNo, pages - 1);
      onScreen = all.slice(pageNo * PAGE_SIZE, (pageNo + 1) * PAGE_SIZE);
      const hr = make("tr"); for (const c of ["email", "departments", "status", ""]) hr.append(make("th", c ? t("perm.col." + c) : ""));
      table.replaceChildren(hr);
      for (const u of onScreen) {
        const tr_ = make("tr"); tr_.dataset.testid = "perm-user-row";
        const open = make("button", t("perm.manage"), "ghost sm"); open.type = "button"; open.dataset.testid = "perm-manage-" + u.id;
        open.addEventListener("click", () => manage(u));
        const c = make("td"); c.append(open);
        const dc = make("td", depText(u)); dc.dataset.testid = "perm-user-departments";
        tr_.append(make("td", u.email), dc, make("td", t(u.active ? "perm.active" : "perm.inactive")), c); table.append(tr_);
      }
      count.textContent = t("perm.count").replace("{n}", all.length).replace("{total}", users.length);
      where.textContent = t("perm.page").replace("{n}", pageNo + 1).replace("{total}", pages);
      prev.disabled = pageNo === 0; next.disabled = pageNo >= pages - 1; pager.hidden = pages < 2;
    };
    q.addEventListener("input", () => { pageNo = 0; drawList(); });
    prev.addEventListener("click", () => { pageNo--; drawList(); });
    next.addEventListener("click", () => { pageNo++; drawList(); });
    dl.addEventListener("click", () => {
      const lines = [[t("perm.col.email"), t("perm.col.departments"), t("perm.col.status")], ...onScreen.map((u) => [u.email, depText(u), t(u.active ? "perm.active" : "perm.inactive")])];
      const blob = new Blob(["\ufeff" + lines.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "operator-users.csv"; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    drawList();

    async function manage(user) {
      panel.replaceChildren(make("h2", user.email));
      let detail, templates;
      try {
        detail = await api("/api/admin/operator/users/" + encodeURIComponent(user.id));
        templates = await api("/api/admin/operator/departments");
      } catch (e) { panel.append(make("p", t("perm.notConnected"), "crm-note")); return; }
      const member = new Set(detail.departments ?? []);
      // 1. departments
      const dep = make("fieldset", undefined, "perm-departments"); dep.dataset.testid = "perm-departments";
      dep.append(make("legend", t("perm.departments")));
      const boxes = new Map();
      for (const id of OPERATOR_DEPARTMENT_IDS) {
        const box = make("input"); box.type = "checkbox"; box.checked = member.has(id); box.dataset.testid = "perm-dept-" + id; boxes.set(id, box);
        const l = make("label", undefined, "perm-check"); l.append(box, make("span", departmentLabel(id))); dep.append(l);
      }
      const none = make("p", t("perm.noneAssigned"), "crm-note"); none.dataset.testid = "perm-none-assigned"; none.hidden = member.size > 0;
      const saveDep = make("button", t("perm.saveDepartments"), "primary"); saveDep.type = "button"; saveDep.dataset.testid = "perm-save-departments";
      saveDep.addEventListener("click", async () => {
        try { await api("/api/admin/operator/users/" + encodeURIComponent(user.id) + "/departments", { method: "PUT", body: { departments: OPERATOR_DEPARTMENT_IDS.filter((id) => boxes.get(id).checked) } }); await manage(user); }
        catch (e) { say(e); }
      });
      dep.append(none, saveDep);
      panel.append(dep);
      // 2. effective permissions with per-user overrides (revoke wins)
      const grid = make("section"); grid.dataset.testid = "perm-effective";
      grid.append(make("h3", t("perm.effective")), make("p", t("perm.revokeWins"), "crm-note"));
      const tpl = new Set((templates.items ?? []).filter((x) => x.allowed).map((x) => [x.department, x.module, x.action].join("\u0000")));
      const modulesOf = (d) => [...new Set([...(templates.items ?? []).filter((x) => x.department === d).map((x) => x.module), ...(detail.items ?? []).filter((x) => x.department === d).map((x) => x.module)])].sort();
      const overrideOf = new Map((detail.items ?? []).map((x) => [[x.department, x.module, x.action].join("\u0000"), x.allowed ? "grant" : "revoke"]));
      const selects = new Map();
      if (!member.size) grid.append(make("p", t("perm.noneAssigned"), "crm-note"));
      for (const d of OPERATOR_DEPARTMENT_IDS.filter((id) => member.has(id))) {
        const sec = make("div", undefined, "perm-dept-grid"); sec.dataset.testid = "perm-grid-" + d; sec.append(make("h4", departmentLabel(d)));
        const mods = modulesOf(d);
        if (!mods.length) { sec.append(make("p", t("perm.noModules"), "crm-note")); grid.append(sec); continue; }
        const table = make("table", undefined, "list"); const h = make("tr"); h.append(make("th", t("perm.col.module")));
        for (const a of OPERATOR_ACTIONS) h.append(make("th", t("perm.action." + a)));
        table.append(h);
        for (const m of mods) {
          const row = make("tr"); row.append(make("td", moduleLabel(m)));
          for (const a of OPERATOR_ACTIONS) {
            const k = [d, m, a].join("\u0000");
            const cell = make("td", undefined, "perm-cell"); cell.dataset.testid = `perm-cell-${d}-${m}-${a}`;
            const state = make("span", undefined, "perm-state");
            const sel = make("select"); sel.setAttribute("aria-label", `${moduleLabel(m)} ${t("perm.action." + a)}: ${t("perm.override")}`);
            for (const [v, label] of [["", t("perm.ov.default")], ["grant", t("perm.ov.grant")], ["revoke", t("perm.ov.revoke")]]) { const o = make("option", label); o.value = v; sel.append(o); }
            sel.value = overrideOf.get(k) ?? ""; selects.set(k, { sel, d, m, a });
            const draw = () => { const e = effective({ member: true, template: tpl.has(k), override: sel.value }); state.textContent = t("perm.state." + e); cell.dataset.state = e; };
            sel.addEventListener("change", draw); draw();
            cell.append(state, sel); row.append(cell);
          }
          table.append(row);
        }
        const scroll = make("div", undefined, "scroll"); scroll.append(table); sec.append(scroll); grid.append(sec);
      }
      const saveOv = make("button", t("perm.saveOverrides"), "primary"); saveOv.type = "button"; saveOv.dataset.testid = "perm-save-overrides";
      saveOv.addEventListener("click", async () => {
        const overrides = [...selects.values()].filter((x) => x.sel.value).map((x) => ({ department: x.d, module: x.m, action: x.a, allowed: x.sel.value === "grant" }));
        // #1133 review 3: the server PUT replaces ALL of the user's overrides; one in a department the user is not a member of right now has no select
        // on screen, so it is carried over unchanged instead of being dropped
        for (const x of detail.items ?? []) if (!member.has(x.department)) overrides.push({ department: x.department, module: x.module, action: x.action, allowed: !!x.allowed });
        try { await api("/api/admin/operator/users/" + encodeURIComponent(user.id) + "/overrides", { method: "PUT", body: { overrides } }); await manage(user); }
        catch (e) { say(e); }
      });
      const history = make("button", t("perm.history"), "ghost"); history.type = "button"; history.dataset.testid = "perm-history";
      history.addEventListener("click", () => go("audit-log"));
      grid.append(saveOv, history);
      panel.append(grid);
    }
  }

  // ---- Department templates (modules x actions) ----
  async function templatesTab(root) {
    let items;
    try { items = (await api("/api/admin/operator/departments")).items ?? []; }
    catch { root.append(make("p", t("perm.notConnected"), "crm-note")); return; }
    const pick = make("select"); pick.dataset.testid = "perm-template-department";
    for (const id of OPERATOR_DEPARTMENT_IDS) { const o = make("option", departmentLabel(id)); o.value = id; pick.append(o); }
    const holder = make("div"); holder.dataset.testid = "perm-template";
    root.append(make("p", t("perm.templateLead"), "crm-note"), field(t("perm.department"), pick), holder);
    function draw() {
      holder.replaceChildren();
      const dep = pick.value;
      const mods = new Set(items.filter((x) => x.department === dep).map((x) => x.module));
      const state = new Map(items.filter((x) => x.department === dep).map((x) => [x.module + "\u0000" + x.action, x.allowed]));
      const table = make("table", undefined, "list"); const h = make("tr"); h.append(make("th", t("perm.col.module")));
      for (const a of OPERATOR_ACTIONS) h.append(make("th", t("perm.action." + a)));
      table.append(h);
      const boxes = new Map();
      const addRow = (m) => {
        const row = make("tr"); row.append(make("td", moduleLabel(m)));
        for (const a of OPERATOR_ACTIONS) { const c = make("td"); const box = make("input"); box.type = "checkbox"; box.checked = state.get(m + "\u0000" + a) === true; box.dataset.testid = `perm-tpl-${m}-${a}`; box.setAttribute("aria-label", `${moduleLabel(m)} ${t("perm.action." + a)}`); boxes.set(m + "\u0000" + a, box); c.append(box); row.append(c); }
        table.append(row);
      };
      [...mods].sort().forEach(addRow);
      const scroll = make("div", undefined, "scroll"); scroll.append(table); holder.append(scroll);
      if (!mods.size) holder.append(make("p", t("perm.noModules"), "crm-note"));
      const newMod = make("input"); newMod.type = "text"; newMod.dataset.testid = "perm-new-module"; newMod.placeholder = "module_name";
      const add = make("button", t("perm.addModule"), "ghost sm"); add.type = "button"; add.dataset.testid = "perm-add-module";
      add.addEventListener("click", () => { const m = newMod.value.trim(); if (!MODULE_RE.test(m)) { message(t("perm.error.INVALID_PERMISSION")); return; } if (boxes.has(m + "\u0000view")) return; mods.add(m); addRow(m); newMod.value = ""; });
      const save = make("button", t("perm.saveTemplate"), "primary"); save.type = "button"; save.dataset.testid = "perm-save-template";
      save.addEventListener("click", async () => {
        const permissions = [...boxes].map(([k, box]) => { const [module, action] = k.split("\u0000"); return { module, action, allowed: box.checked }; });
        if (!permissions.length) { message(t("perm.error.PERMISSIONS_REQUIRED")); return; }
        try { const r = await api("/api/admin/operator/departments/" + encodeURIComponent(dep), { method: "PUT", body: { permissions } });
          items = [...items.filter((x) => x.department !== dep), ...(r.items ?? []).map((x) => ({ department: dep, ...x }))]; message(""); draw(); const ok = make("p", t("perm.saved"), "crm-note"); ok.dataset.testid = "perm-saved"; holder.append(ok); }
        catch (e) { say(e); }
      });
      holder.append(field(t("perm.addModule"), newMod), add, save);
    }
    pick.addEventListener("change", draw); draw();
  }

  await render("users");
}

// Non-admin: own effective permissions, read-only (departments and modules come from /api/me)
function readOnly(page, session) {
  page.append(make("p", t("perm.readonlyLead"), "crm-note"));
  page.append(ownAccessCard(session));
}
// UI-PROFILE-1 (#1544): the user's own departments and effective modules, read-only; one component for Users and permissions and for the profile
// UI-DENSITY-1 step 5 (#1577, S1-350): the profile shows the user's REAL scope. system_admin: everything (never "no department assigned");
// back_office: its departments and, per department, the modules it may use; a company role: its own company's screens. Module ids are named.
const moduleName = (id) => tr("perm.module.", id, id);
export function ownAccessCard(session) {
  const user = session.user ?? {};
  const role = user.role;
  const box = make("section", undefined, "card"); box.dataset.testid = "perm-own";
  box.append(make("h2", t("perm.yourDepartments")));
  const scope = make("p", "", "crm-note"); scope.dataset.testid = "perm-scope";
  if (role === "system_admin") {
    scope.textContent = t("perm.scope.admin"); box.append(scope);
    const ul = make("ul", undefined, "perm-own-list"); for (const d of OPERATOR_DEPARTMENT_IDS) ul.append(make("li", departmentLabel(d))); box.append(ul);
    box.append(make("h3", t("perm.yourModules")), make("p", t("perm.scope.allModules"), "crm-note"));
    return box;
  }
  if (role !== "back_office") { scope.textContent = t(role === "master_agency" ? "perm.scope.dmc" : "perm.scope.agency"); box.append(scope); return box; }
  const deps = Array.isArray(user.departments) ? user.departments : [];
  if (!deps.length) box.append(make("p", t("perm.noneAssigned"), "crm-note"));
  else { const ul = make("ul", undefined, "perm-own-list"); for (const d of deps) ul.append(make("li", departmentLabel(d))); box.append(ul); }
  const mods = Array.isArray(user.modules) ? user.modules : [];
  box.append(make("h3", t("perm.yourModules")));
  if (!mods.length) box.append(make("p", t("perm.noModules"), "crm-note"));
  else { const ul = make("ul", undefined, "perm-own-list"); ul.dataset.testid = "perm-own-modules"; for (const m of mods) ul.append(make("li", moduleName(typeof m === "string" ? m : m?.module ?? ""))); box.append(ul); }
  return box;
}
