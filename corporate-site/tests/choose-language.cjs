async function chooseLanguage(page, code) {
  await page.getByTestId('site-lang').click();
  await page.locator('[data-site-language="' + code + '"]').click();
}
module.exports = { chooseLanguage };
