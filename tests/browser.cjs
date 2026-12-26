// Run against npm run preview on loopback with Playwright available via NODE_PATH.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const url = 'http://127.0.0.1:4173/';

async function verify(browser) {
  for (const mode of ['ios', 'tauri', 'standalone']) {
    const ios = await browser.newPage({ hasTouch: true, userAgent: 'iPhone AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1' });
    await ios.addInitScript(mode => {
      if (mode === 'tauri') window.isTauri = true;
      if (mode === 'standalone') Object.defineProperty(navigator, 'standalone', { value: true });
    }, mode);
    await ios.route('https://tile.openstreetmap.org/**', route => route.abort());
    await ios.goto(url);
    await ios.waitForSelector('.vehicle-card');
    if (mode === 'ios') {
      await ios.getByRole('button', { name: 'Installeren' }).click();
      await ios.getByText(/Zet op beginscherm/).waitFor();
      await ios.getByText('Begrepen').click();
      await ios.getByLabel('Installatiemelding sluiten').click();
      await ios.reload();
      await ios.waitForSelector('.vehicle-card');
    } else {
      await ios.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt')));
    }
    assert.equal(await ios.locator('.install-banner').count(), 0);
    await ios.close();
  }
  const page = await browser.newPage({ colorScheme: 'light', viewport: { width: 390, height: 844 } });
  await page.clock.setFixedTime(new Date('2026-06-01T10:00:00Z'));
  page.setDefaultTimeout(5000);
  await page.route('https://tile.openstreetmap.org/**', route => route.abort());
  await page.addInitScript(() => {
    window.calls = 0;
    window.confirm = () => true;
    navigator.geolocation.getCurrentPosition = (success, error) => {
      window.calls++;
      window.locate = (code, accuracy = 5) => code ? error({ code }) :
        success({ coords: { latitude: 52, longitude: 5, accuracy } });
    };
    window.offer = outcome => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      event.prompt = () => { window.prompted = true; };
      event.userChoice = Promise.resolve({ outcome });
      window.dispatchEvent(event);
    };
  });
  const button = name => page.getByRole('button', { name, exact: true });
  const pickup = page.locator('#pickup-address');
  const locate = button('Gebruik mijn huidige locatie');
  const install = button('Installeren');
  await page.goto(url);
  await pickup.waitFor();
  assert.equal(await page.evaluate(() => window.calls), 0);
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  await page.evaluate(() => window.offer('dismissed'));
  await install.waitFor();
  assert.equal(await page.evaluate(() => window.prompted), undefined);
  await install.click();
  await page.reload();
  await pickup.waitFor();
  await page.evaluate(() => window.offer('accepted'));
  assert.equal(await install.count(), 0);
  await page.evaluate(() => localStorage.removeItem('taxi-prijs:install:v1'));
  await page.reload();
  await pickup.waitFor();
  await page.evaluate(() => window.offer('accepted'));
  await install.click();
  assert.equal(await page.evaluate(() => window.prompted), true);
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await install.waitFor({ state: 'hidden' });

  await page.route('https://api.pdok.nl/**', route => route.fulfill({
    json: { response: { docs: [{ type: 'adres', id: 'mock', weergavenaam: 'Teststraat 1', centroide_ll: 'POINT(5 52)' }] } },
  }));
  for (const [code, accuracy, message] of [[1, 0, /geweigerd/], [2, 0, /niet beschikbaar/],
    [3, 0, /te lang/], [0, 500, /onvoldoende nauwkeurig/]]) {
    await locate.click();
    assert(await locate.isDisabled());
    await page.evaluate(([code, accuracy]) => window.locate(code, accuracy), [code, accuracy]);
    await page.getByText(message).first().waitFor();
  }
  await locate.click();
  await pickup.fill('Handmatig');
  await page.evaluate(() => window.locate(0));
  assert.equal(await pickup.inputValue(), 'Handmatig');
  await locate.click();
  await page.evaluate(() => window.locate(0));
  await page.getByText(/bij benadering/).waitFor();
  assert.equal(await pickup.inputValue(), 'Teststraat 1');

  await button('Licht thema inschakelen').click();
  await button('Instellingen').click();
  await page.locator('input[type=radio]').last().check();
  await page.locator('[name=carstartCents]').fill('99999,99');
  await button('Instellingen opslaan').click();
  assert.equal(await pickup.inputValue(), 'Teststraat 1');
  await button('Nieuwe rit').click();
  await page.reload();
  await pickup.waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
  assert.match(await page.locator('.vehicle-card').first().innerText(), /99\.999,99/);
  for (const width of [320,369,370,371,375,390,402,429,430,431,440,519,520,521,619,620,621,719,720,721,768,959,960,961,1024,1280,1440,1920,3440]) {
    await page.setViewportSize({ width, height: 844 });
    assert(await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.vehicle-card')];
      return document.documentElement.scrollWidth <= visualViewport.width + 1 &&
        cards.every(card => card.scrollWidth <= card.clientWidth && card.scrollHeight <= card.clientHeight) &&
        (innerWidth <= 370 || cards[0].offsetHeight === cards[1].offsetHeight);
    }), `Overflow at ${width}px`);
  }
  await button('Instellingen').click();
  await button('Herstel standaardtarieven').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('taxi-prijs:rates:v1')), null);
  await button('Over Taxi Prijs').click();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert(await button('Over Taxi Prijs').evaluate(el => el === document.activeElement));
  await page.setViewportSize({ width: 375, height: 844 });
  await locate.click();
  await page.evaluate(() => window.locate(0));
  await page.getByText(/bij benadering/).waitFor();
  await page.route('https://api.pdok.nl/**/suggest?*', route => route.fulfill({
    json: { response: { docs: [{ type: 'adres', id: 'dest', weergavenaam: 'Testplein 2', centroide_ll: 'POINT(5.01 52)' }] } },
  }));
  await page.fill('#destination-address', 'Testplein');
  await page.locator('.suggestion-item').first().click();
  let requests = 0;
  await page.route('https://brouter.de/**', route => {
    requests++;
    return route.fulfill({ json: { features: [{
      properties: { 'track-length': 1000, 'total-time': 60 },
      geometry: { coordinates: [[5, 52], [5.01, 52]] },
    }] } });
  });
  await button('Bereken ritprijs').click();
  await button('Maak afspraak').waitFor();
  const actions = await page.locator('.make-booking-cta').boundingBox();
  assert(actions.y + actions.height <= (await page.locator('.map-shell').boundingBox()).y);
  await button('Maak afspraak').click();
  await page.fill('#customer-phone', '06 00000000');
  await page.fill('#agreed-price-input', '45,00');
  await button('Retour').click();
  await page.locator('.return-metrics').waitFor();
  for (const width of [960, 1280, 3440]) {
    await page.setViewportSize({ width, height: 1440 });
    const map = await page.locator('.map-shell').boundingBox();
    const panel = await page.locator('.booking-panel').boundingBox();
    assert.equal(panel.x, map.x);
    assert.equal(panel.width, map.width);
    assert.equal(panel.y - map.y - map.height, 20);
    const phone = await page.locator('#customer-phone').boundingBox();
    const grid = await page.locator('.two-col-grid:has(.customer-phone)').boundingBox();
    assert.equal(phone.width, grid.width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const before = requests;
  await button('Instellingen').click();
  await page.locator('input[type=radio]').last().check();
  await page.locator('[name=carstartCents]').fill('50,00');
  await button('Instellingen opslaan').click();
  await page.locator('.return-metrics').getByText('€ 53,69').waitFor();
  assert.equal(await page.inputValue('#agreed-price-input'), '45,00');
  assert.equal(await page.inputValue('#customer-phone'), '06 00000000');
  assert.equal(requests, before);
  await page.fill('#return-date', '2028-01-01');
  await page.getByText('Geen gepubliceerd maximumtarief voor deze datum.').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('taxi-prijs:draft:v1')), null);
  await button('Nieuwe rit').click();
  await button('Concept wissen & nieuwe rit').click();
  assert.equal(await pickup.inputValue(), '');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  assert(await page.evaluate(async () => {
    await fetch('./icon.svg?test=uncached');
    return !(await caches.match('./icon.svg?test=uncached'));
  }));
  await page.context().setOffline(true);
  await page.reload();
  await pickup.waitFor();
  await locate.click();
  await page.getByText('Geen internetverbinding.').first().waitFor();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try { await verify(browser); } finally { await browser.close(); }
})();
