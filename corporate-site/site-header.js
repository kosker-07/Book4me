const header = document.querySelector(".site-header");
const languagePicker = header.querySelector(".site-language");
const label = languagePicker.querySelector("[data-current-language]");
const select = header.querySelector("#siteLang");
const languageOptions = Array.from(languagePicker.querySelectorAll("[data-site-language]"));
const menus = Array.from(header.querySelectorAll("details"));

function syncLanguage() {
  const language = document.documentElement.lang;
  label.textContent = language.toUpperCase();
  for (const option of languageOptions) {
    option.setAttribute("aria-pressed", String(option.dataset.siteLanguage === language));
  }
  for (const link of header.querySelectorAll('a[href^="./"]')) {
    const url = new URL(link.href);
    url.searchParams.set("lang", language);
    link.href = "./" + url.pathname.split("/").pop() + url.search + url.hash;
  }
}

for (const option of languageOptions) {
  option.addEventListener("click", () => {
    select.value = option.dataset.siteLanguage;
    select.dispatchEvent(new Event("change"));
    languagePicker.open = false;
    languagePicker.querySelector("summary").focus();
  });
}

for (const menu of menus) {
  menu.addEventListener("toggle", () => {
    if (menu.open) for (const sibling of menus) if (sibling !== menu) sibling.open = false;
  });
  menu.addEventListener("click", (event) => {
    if (event.target.closest("a")) menu.open = false;
  });
  menu.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.open) return;
    event.stopPropagation();
    menu.open = false;
    menu.querySelector("summary").focus();
  });
}

document.addEventListener("click", (event) => {
  for (const menu of menus) if (!menu.contains(event.target)) menu.open = false;
});

new MutationObserver(syncLanguage).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
syncLanguage();
