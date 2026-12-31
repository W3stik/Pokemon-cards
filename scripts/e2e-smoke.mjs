// Kouřový test celé aplikace v Chromiu (Playwright): přihlášení → obchod (éry) → regál → otevření
// balíčku (3D model ve WebGL) → album → 3D detail karty (Esc, Zpět) → směna → vitrína → statistiky →
// přehrání god packu ze Síně slávy (klávesnicí). Obrázky a API se
// podvrhují, takže test běží i bez internetu a nezávisí na cizích serverech.
// Spouští se i v CI před každým nasazením (.github/workflows/pages.yml).
//
//   npm run build && npm run e2e            (snímky obrazovky uloží do e2e-shots/)
//
// Při prvním použití je potřeba prohlížeč: npx playwright install chromium
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = join(ROOT, "e2e-shots");
await mkdir(SHOTS, { recursive: true });

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`;
const CARD = svg(245, 342, '<rect width="245" height="342" rx="10" fill="#f2d54b"/><rect x="10" y="10" width="225" height="322" rx="6" fill="#6aa8e8"/>');
const PACK = svg(547, 1000, '<rect width="547" height="1000" fill="#3b1d6e"/><circle cx="273" cy="480" r="170" fill="#ffd54f"/><rect width="547" height="70" fill="#ccc"/><rect y="950" width="547" height="50" fill="#ccc"/>');
const BACK = svg(660, 921, '<rect width="660" height="921" rx="30" fill="#2a5aa8"/><circle cx="330" cy="460" r="150" fill="#d33"/>');

const server = await preview({ root: ROOT, preview: { port: 4173, strictPort: false }, logLevel: "warn" });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const failures = [];
// V GitHub Actions se chyby vypíšou i jako anotace: ty jsou vidět bez přihlášení (logy ne).
const annotate = (message) => {
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=e2e::${message.split(/\s*\n\s*/).join(" ")}`);
};
const check = (ok, message) => {
  console.log(`${ok ? "✓" : "✗"} ${message}`);
  if (!ok) {
    failures.push(message);
    annotate(message);
  }
};

/**
 * Podvržený Supabase (účty a sbírky v paměti): GoTrue /auth/v1 a PostgREST /rest/v1
 * v rozsahu, který aplikace používá. Token je „tok-<userId>“.
 */
const fakeUsers = new Map(); // e-mail → { id, password }
const fakeRows = new Map(); // userId → { state, updated_at }
/** Jako sloupec jsonb: klíče objektů si databáze seřadí po svém (podle délky, pak podle abecedy). */
const asJsonb = (value) =>
  Array.isArray(value)
    ? value.map(asJsonb)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort((a, b) => a.length - b.length || (a < b ? -1 : 1))
            .map((key) => [key, asJsonb(value[key])]),
        )
      : value;
const fakePushes = [];
async function fakeSupabase(route) {
  const req = route.request();
  const { pathname, searchParams } = new URL(req.url());
  const body = req.postDataJSON?.() ?? null;
  const user = (req.headers().authorization ?? "").replace("Bearer tok-", "");
  const json = (status, data) => route.fulfill({ status, json: data, headers: { "Access-Control-Allow-Origin": "*" } });
  const token = (id) => ({ access_token: "tok-" + id, refresh_token: "ref-" + id, expires_in: 3600, user: { id } });
  if (req.method() === "OPTIONS") {
    return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
  }
  if (pathname.endsWith("/auth/v1/signup")) {
    if (fakeUsers.has(body.email)) return json(422, { error_code: "user_already_exists", msg: "User already registered" });
    const id = "user-" + (fakeUsers.size + 1);
    fakeUsers.set(body.email, { id, password: body.password });
    return json(200, token(id));
  }
  if (pathname.endsWith("/auth/v1/token")) {
    if (searchParams.get("grant_type") === "refresh_token") return json(200, token(body.refresh_token.slice(4)));
    const u = fakeUsers.get(body.email);
    if (!u || u.password !== body.password) return json(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
    return json(200, token(u.id));
  }
  if (pathname.endsWith("/auth/v1/logout")) return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  if (pathname.endsWith("/rest/v1/collections")) {
    if (req.method() === "GET") return json(200, fakeRows.has(user) ? [fakeRows.get(user)] : []);
    const row = fakeRows.get(user);
    if (req.method() === "POST" && row) return json(409, { code: "23505", message: "duplicate key value violates unique constraint" });
    // podmíněný zápis: jen když je v „databázi“ pořád verze z filtru
    if (req.method() === "PATCH" && (!row || Date.parse(row.updated_at) !== Date.parse(searchParams.get("updated_at").slice(3)))) return json(200, []);
    fakeRows.set(user, { state: asJsonb(body.state), updated_at: body.updated_at.replace("Z", "+00:00") });
    fakePushes.push(user);
    if (req.method() === "PATCH") return json(200, [{ updated_at: body.updated_at }]);
    return route.fulfill({ status: 201, body: "", headers: { "Access-Control-Allow-Origin": "*" } });
  }
  return json(404, { message: "not faked: " + pathname });
}

/** Přihlásí se na přihlašovací obrazovce (účet už musí existovat). */
async function signIn(page, name, password) {
  await page.waitForSelector(".login");
  await page.fill('.login input[name="username"]', name);
  await page.fill('.login input[name="password"]', password);
  await page.locator(".login__submit").click();
  await page.locator(".login").waitFor({ state: "detached", timeout: 5000 });
}

// CORS hlavička: 3D model balíčku načítá fotku obalu s crossOrigin (textura WebGL).
const image = (body) => (r) => r.fulfill({ contentType: "image/svg+xml", body, headers: { "Access-Control-Allow-Origin": "*" } });

/**
 * Stránka v prohlížeči s daným jazykem (aplikace se podle něj přepne; bez něj by Playwright
 * převzal jazyk systému). Obrázky a API jsou podvržené.
 */
async function openPage(locale) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale });
  const page = await ctx.newPage();
  await page.route(/images\.(scrydex|pokemontcg)|assets\.tcgdex\.net/, image(CARD));
  await page.route(/tcgplayer-cdn/, image(PACK));
  await page.route(/tcg\.pokemon\.com/, image(BACK));
  await page.route(/api\.(pokemontcg\.io|tcgdex\.net)/, (r) => r.abort());
  await page.route(/supabase\.co\//, fakeSupabase);
  return page;
}

/** Je v detailu plátno a je na něm karta (střed neprůhledný, víc barev)? */
const foilDrawn = (page) =>
  page.evaluate(async () => {
    const canvas = document.querySelector(".modal .card3d.is-foil .foil");
    if (!canvas) return false;
    // obsah plátna WebGL jde přečíst jen ve snímku, kdy se kreslilo; karta se na začátku pohupuje
    for (let i = 0; i < 120; i++) {
      await new Promise(requestAnimationFrame);
      const copy = document.createElement("canvas");
      copy.width = copy.height = 24;
      const ctx = copy.getContext("2d");
      ctx.drawImage(canvas, canvas.width * 0.3, canvas.height * 0.3, canvas.width * 0.4, canvas.height * 0.4, 0, 0, 24, 24);
      const { data } = ctx.getImageData(0, 0, 24, 24);
      if (data[3] === 255 && data[(12 * 24 + 12) * 4 + 3] === 255 && data[0] + data[1] + data[2] > 60) return true;
    }
    return false;
  });

/** Master set v albu sady se čtyřmi provedeními (Black Bolt), na vlastní stránce s vlastním hráčem. */
async function masterSet() {
  const page = await openPage("cs-CZ");
  active = page;
  page.on("pageerror", (e) => failures.push(String(e)));
  // sbírka je v prohlížeči dřív, než se aplikace poprvé spustí (žádné obnovení uprostřed ukládání)
  await page.addInitScript(() => {
    if (localStorage.getItem("pokemon-packs:session")) return;
    localStorage.setItem("pokemon-packs:session", JSON.stringify({ accessToken: "tok-master", refreshToken: "ref-master", userId: "master", username: "master", expiresAt: Date.now() / 1000 + 9e6 }));
    localStorage.setItem("pokemon-packs:cloud-sync", JSON.stringify({ syncedAt: null, dirty: true, owner: "master" }));
    localStorage.setItem("pokemon-packs:state:v1", JSON.stringify({ version: 1, packs: {}, collection: { "zsv10pt5-1|normal": 1, "zsv10pt5-1|pokeball": 3 } }));
  });
  await page.goto(url + "#/album/base1");
  await page.locator(".set-album__grid .tile").first().waitFor();
  check((await page.locator(".set-album__master").count()) === 0, "sada s jediným provedením karet tlačítko Master set nemá");
  await page.goto(url + "#/album/zsv10pt5");
  const tiles = page.locator(".set-album__grid .tile");
  const toggle = page.getByRole("button", { name: "Master set", exact: true });
  await toggle.waitFor();
  const cards = await tiles.count();
  check((await tiles.first().boundingBox()).y < 844 / 3 + 5, "album s tlačítkem Master set začíná kartami v horní třetině obrazovky");
  check((await toggle.boundingBox()).y + (await toggle.boundingBox()).height <= (await page.locator(".set-album__facts").boundingBox()).y, "tlačítko Master set nezakrývá hodnotu sbírky");
  await page.screenshot({ path: join(SHOTS, "5c-album-cards.png") });
  await toggle.click();
  const labels = await tiles.evaluateAll((els) => els.slice(0, 4).map((el) => el.getAttribute("aria-label")));
  check(
    (await tiles.count()) > cards && labels[1].includes("Reverse holo, chybí") && labels[2].includes("Poké Ball holo, 3 ks") && labels[3].includes("Master Ball holo, chybí"),
    "master set má místo za každé provedení karty",
  );
  check((await page.locator(".set-album .score .num").textContent()) === "2", "skóre master setu počítá provedení");
  check((await page.locator(".set-album__prints li").count()) === 4, "master set vypíše každé provedení zvlášť");
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "master set nepřetéká do šířky");
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, "5d-master-set.png") });
  await tiles.first().click();
  await page.waitForSelector(".modal .detail__prices");
  check((await page.locator(".detail__prices tbody tr").count()) === 4, "detail karty vypíše i chybějící provedení");
  await page.keyboard.press("Escape");
  await page.locator(".modal").waitFor({ state: "detached" });
  await page.locator(".find .btn", { hasText: "Filtry" }).click();
  await page.locator(".modal").getByRole("button", { name: "Master Ball holo", exact: true }).click();
  await page.screenshot({ path: join(SHOTS, "5e-master-filters.png") });
  await page.locator(".modal .btn--primary").click();
  await page.locator(".modal").waitFor({ state: "detached" });
  check((await tiles.evaluateAll((els) => els.every((el) => el.getAttribute("aria-label").includes("Master Ball holo")))) && (await tiles.count()) > 0, "filtr ukáže jen jedno provedení");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "5f-master-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.click();
  check((await tiles.count()) === cards, "přepnutí zpět ukáže zase každou kartu jednou");
  await page.context().close();
}

/** Návrat na místo v seznamu, nabídka stejné sady po otevření a otevírání na malém telefonu. */
async function navigation() {
  const page = await openPage("cs-CZ");
  active = page;
  page.on("pageerror", (e) => failures.push(String(e)));
  await page.addInitScript(() => {
    if (localStorage.getItem("pokemon-packs:session")) return;
    localStorage.setItem("pokemon-packs:session", JSON.stringify({ accessToken: "tok-nav", refreshToken: "ref-nav", userId: "nav", username: "nav", expiresAt: Date.now() / 1000 + 9e6 }));
    localStorage.setItem("pokemon-packs:cloud-sync", JSON.stringify({ syncedAt: null, dirty: true, owner: "nav" }));
    localStorage.setItem("pokemon-packs:state:v1", JSON.stringify({ version: 1, packs: { sv8: 2 }, collection: { "sv8-1|normal": 5 } }));
  });
  // bez ceny karta na směnu nejde
  const prices = Object.fromEntries(Array.from({ length: 252 }, (_, i) => [`sv8-${i + 1}`, { eur: 1 }]));
  await page.route(/data\/prices\.json/, (r) => r.fulfill({ json: { updated: new Date().toISOString(), source: "TCGdex", cards: prices } }));
  const y = () => page.evaluate(() => Math.round(scrollY));
  const scrolledTo = (top) => page.waitForFunction((t) => Math.abs(scrollY - t) < 30, top, { timeout: 5000 }).then(() => true, () => false);
  /** Vrátí místo, ze kterého se odcházelo: Playwright si seznam před klepnutím může kousek posunout. */
  const openTrade = async () => {
    await page.locator(".set-album__grid .tile").nth(90).click();
    await page.waitForSelector(".detail__trade");
    const top = await y();
    await page.locator(".detail__trade").click();
    await page.waitForSelector(".trade__side");
    return top;
  };
  await page.goto(url + "#/album/sv8");
  await page.locator(".set-album__grid .tile").first().waitFor();
  await page.locator(".set-album__grid .tile").nth(90).scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  let place = await openTrade();
  check(place > 1000 && (await y()) === 0, "směna z alba začíná nahoře");
  await page.evaluate(() => history.back());
  await page.waitForSelector(".set-album__grid .tile");
  check(await scrolledTo(place), "Zpět ze směny vrátí album na stejné místo");
  place = await openTrade();
  await page.locator(".title-row__back").click();
  await page.waitForSelector(".set-album__grid .tile");
  check(await scrolledTo(place), "šipka zpět ze směny vrátí album na stejné místo");
  await page.locator('.tabbar a[data-route="shop"]').click();
  await page.waitForSelector(".offer");
  await page.waitForTimeout(300);
  check((await y()) === 0, "záložka otevře obrazovku nahoře");

  // malý telefon: tlačítka pod balíčkem i pod kartami jsou nad dolní lištou
  await page.setViewportSize({ width: 360, height: 640 });
  const fits = () => page.evaluate(() => document.querySelector(".stage__controls").getBoundingClientRect().bottom <= document.querySelector(".tabbar").getBoundingClientRect().top);
  await page.goto(url + "#/open/sv8");
  await page.waitForSelector(".packgl canvas, .pack3d--big");
  await page.waitForTimeout(500);
  check(await fits(), "360 × 640: tlačítka pod balíčkem nezasahují do dolní lišty");
  // Enter by jinak stiskl záložku, na kterou test klepl
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Enter");
  await page.waitForSelector(".pile__item", { timeout: 15000 });
  const spoken = await page.waitForFunction(() => document.querySelector('.stage [role="status"]')?.textContent, null, { timeout: 15000 }).then((h) => h.jsonValue(), () => "");
  check(spoken.includes(", "), `čtečka ohlásí kartu, která přišla nahoru (${spoken})`);
  check(await fits(), "360 × 640: tlačítka pod kartami nezasahují do dolní lišty");
  await page.screenshot({ path: join(SHOTS, "4c-small-phone.png") });

  // telefon na šířku: balíček, karta i tlačítka se vejdou bez posouvání
  await page.setViewportSize({ width: 740, height: 360 });
  const visible = (...selectors) =>
    page.evaluate((list) => {
      const bar = document.querySelector(".tabbar").getBoundingClientRect().top;
      return list.every((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return r.height > 0 && r.top >= 50 && r.bottom <= bar;
      });
    }, selectors);
  check(await visible(".pile", ".stage__counter", ".stage__controls .btn"), "na šířku se karta i tlačítka vejdou nad dolní lištu");
  await page.screenshot({ path: join(SHOTS, "4d-landscape.png") });
  await page.reload();
  await page.waitForSelector(".packgl canvas, .pack3d--big");
  await page.waitForTimeout(500);
  check(await visible(".packgl, .pack3d--big", ".stage__hint", ".stage__controls .btn"), "na šířku se balíček i tlačítka vejdou nad dolní lištu");

  // balíčky došly: obchod ukáže stejnou sadu a nejnovější zůstane v seznamu
  // (sbírka je pevná: z náhodného balíčku mohla padnout sv8-2, kterou má níž chtít směna)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const key = "pokemon-packs:state:v1";
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), packs: {}, sealed: {}, collection: { "sv8-1|normal": 5 } }));
  });
  await page.reload();
  await page.getByRole("link", { name: "Vzít další v obchodě" }).click();
  await page.waitForSelector(".offer");
  check((await page.locator(".offer h2").textContent()) === "Surging Sparks", "„Vzít další“ ukáže v obchodě stejnou sadu");
  check(await page.locator(".set-row--newest").isVisible(), "nejnovější sada je pak v seznamu");
  await page.screenshot({ path: join(SHOTS, "1c-shop-same-set.png") });

  // lišta směny na užším počítači: tlačítka na jeden řádek
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto(url + "#/trade/sv8-2");
  await page.waitForSelector(".trade__actions .btn");
  check((await page.locator(".trade__actions .btn").evaluateAll((els) => els.every((el) => el.offsetHeight < 50 && el.offsetWidth > 140))), "lišta směny má na 1024 px dost široká tlačítka");
  await page.context().close();
}

/** Základní energie leží v balíčku vzadu, po vyjetí karet se přeloží dopředu. */
async function energy() {
  const page = await openPage("cs-CZ");
  active = page;
  page.on("pageerror", (e) => failures.push(String(e)));
  await page.addInitScript(() => {
    const pack = { cards: ["base1-50", "base1-51", "base1-97", "base1-98", "base1-4"].map((id) => ({ id, variant: "normal" })) };
    localStorage.setItem("pokemon-packs:session", JSON.stringify({ accessToken: "tok-energy", refreshToken: "ref-energy", userId: "energy", username: "energy", expiresAt: Date.now() / 1000 + 9e6 }));
    localStorage.setItem("pokemon-packs:cloud-sync", JSON.stringify({ syncedAt: null, dirty: true, owner: "energy" }));
    localStorage.setItem("pokemon-packs:state:v1", JSON.stringify({ version: 1, packs: { base1: 1, sv8: 1 }, collection: {}, sealed: { base1: [pack] } }));
    // která karta byla nahoře, v pořadí za sebou
    window.tops = [];
    new MutationObserver(() => {
      const items = [...document.querySelectorAll(".pile__item")];
      const top = items.findIndex((el) => el.classList.contains("is-current"));
      if (top >= 0 && window.tops.at(-1) !== top) window.tops.push(top);
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  for (const [set, behind] of [["base1", 2], ["sv8", 1]]) {
    await page.goto(url + `#/open/${set}`);
    await page.evaluate(() => (window.tops.length = 0));
    await page.waitForSelector(".packgl canvas, .pack3d--big");
    await page.keyboard.press("Enter");
    const moved = await page.waitForFunction(() => window.tops.at(-1) === 0, null, { timeout: 15000 }).then(() => true, () => false);
    check(moved && (await page.evaluate(() => window.tops[0])) === behind, `${set}: energie se po otevření přeloží zezadu dopředu`);
    await page.waitForFunction(() => /Energy/.test(document.querySelector(".stage [role=status]")?.textContent ?? ""), null, { timeout: 5000 }).catch(() => {});
    check(/Energy/.test((await page.locator(".stage [role=status]").first().textContent()) ?? ""), `${set}: první karta na řadě je energie`);
  }
  await page.screenshot({ path: join(SHOTS, "4e-energy.png") });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pokemon-packs:state:v1")));
  check(saved.opened.sv8 === 1 && !JSON.stringify(saved).match(/"(sve|mee)-/), "energie navíc se do sbírky ani historie nezapíše");
  await page.context().close();
}

/** Obrazovky ve vlastních souborech a databáze skeneru s otiskem obsahu v adrese. */
async function loading() {
  const page = await openPage("cs-CZ");
  active = page;
  await page.addInitScript(() => {
    localStorage.setItem("pokemon-packs:session", JSON.stringify({ accessToken: "tok-load", refreshToken: "ref-load", userId: "load", username: "load", expiresAt: Date.now() / 1000 + 9e6 }));
  });
  const scanFiles = [];
  page.on("request", (r) => r.url().includes("/data/scan/") && scanFiles.push(r.url()));
  await page.route(/assets\/album-/, (r) => r.abort());
  await page.goto(url + "#/album");
  const retry = page.getByRole("button", { name: "Zkusit znovu" });
  await retry.waitFor();
  check(true, "chybějící soubor obrazovky ukáže tlačítko, stránka se neobnovuje dokola");
  await page.unroute(/assets\/album-/);
  await retry.click();
  await page.waitForSelector(".album-home__sets");
  check(true, "„Zkusit znovu“ obrazovku načte");
  await page.goto(url + "#/cards/add");
  await page.waitForSelector("h1");
  await page.waitForTimeout(500);
  check(scanFiles.length > 0 && scanFiles.every((u) => /\?v=[0-9a-f]{10}$/.test(u)), "soubory skeneru mají v adrese otisk obsahu");
  await page.context().close();
}

/** Stránka, se kterou test právě pracuje (při pádu se z ní uloží snímek a adresa). */
let active = null;

try {
  // Hlavní průchod v češtině
  const page = await openPage("cs-CZ");
  active = page;
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  const noHorizontalScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  // Přihlašovací obrazovka: bez účtu se do aplikace nejde
  await page.goto(url + "#/album");
  await page.waitForSelector(".login");
  check(await page.locator(".tabbar").isHidden(), "bez přihlášení je vidět jen přihlašovací obrazovka");
  check((await page.locator(".login__wall .slot").count()) === 16, "přihlášení ukazuje konec seznamu nejnovější sady");
  await page.screenshot({ path: join(SHOTS, "0-login.png") });
  await page.getByRole("tab", { name: "Nový účet" }).click();
  await page.fill('.login input[name="username"]', "Tester");
  await page.fill('.login input[name="password"]', "tajne123");
  await page.fill('.login input[name="password2"]', "jine123");
  await page.locator(".login__submit").click();
  check((await page.locator(".account__error").textContent()) === "Nová hesla se neshodují", "nový účet hlídá shodu hesel");
  // klávesnice telefonu zakryje spodek stránky: formulář i tlačítko musí zůstat nad ní
  await page.locator('.login input[name="password2"]').focus();
  const keyboard = (height) =>
    page.evaluate((h) => {
      Object.defineProperty(visualViewport, "height", { value: h, configurable: true });
      visualViewport.dispatchEvent(new Event("resize"));
    }, height);
  await keyboard(420);
  const [fieldBox, submitBox] = [await page.locator('.login input[name="password2"]').boundingBox(), await page.locator(".login__submit").boundingBox()];
  check(fieldBox.y >= 0 && submitBox.y + submitBox.height <= 420, "klávesnice telefonu nezakryje tlačítko přihlášení");
  await keyboard(844);
  await page.fill('.login input[name="password2"]', "tajne123");
  await page.locator(".login__submit").click();
  await page.locator(".login").waitFor({ state: "detached", timeout: 5000 });
  check(page.url().endsWith("#/album") && (await page.locator(".tabbar").isVisible()), "po založení účtu se ukáže požadovaná obrazovka");
  await page.goto(url + "#/shop");

  // Obchod: sady podle éry, zavřená éra se vykreslí až po rozbalení
  await page.waitForSelector(".offer");
  const eras = await page.locator(".era").count();
  check(eras >= 2, `obchod má sady rozdělené do ${eras} ér`);
  check((await page.locator(".era").first().locator(".set-row").count()) > 0, "nejnovější éra je otevřená");
  // pořadí první zavřené éry (lokátor „:not([open])“ by po rozbalení ukazoval jinam)
  const closedIndex = await page.locator(".era").evaluateAll((els) => els.findIndex((e) => !e.open));
  const closed = page.locator(".era").nth(closedIndex);
  check((await closed.locator(".set-row").count()) === 0, "zavřená éra se nevykresluje");
  await closed.locator("summary").click();
  // obsah se vytvoří v události toggle, ta přichází až po kliknutí
  await closed.locator(".set-row").first().waitFor({ timeout: 5000 }).catch(() => undefined);
  check((await closed.locator(".set-row").count()) > 0, "po rozbalení éry se ukážou její sady");
  check(await noHorizontalScroll(), "obchod nepřetéká do šířky");
  check(await page.evaluate(() => document.fonts.check("16px Archivo", "ař")), "písmo aplikace je načtené i s háčky");
  // Tlačítko na otevření: bez balíčku není, po vzetí deseti ukáže jejich počet
  const openPack = page.locator(".offer .btn--open");
  check(await openPack.isHidden(), "bez balíčku není co otevřít");
  await page.locator(".offer").getByRole("button", { name: "10 balíčků" }).click();
  check((await openPack.textContent()).includes("10"), "tlačítko na otevření ukazuje vzaté balíčky");
  // hláška leží v horní liště vedle přepínače režimu, ne přes obsah
  {
    const [toast, topbar, modes] = await Promise.all([".toast", ".topbar", "#modes"].map((s) => page.locator(s).last().boundingBox()));
    check(toast.y + toast.height <= topbar.y + topbar.height && toast.x + toast.width <= modes.x, "hláška nezakrývá obsah ani přepínač režimu");
  }
  check((await page.locator(".set-row .progress").count()) === 0, "sady bez karet nemají v seznamu čáru");
  // listování řadou balíčků: nabídka i barvy stránky přejdou na sadu uprostřed
  const offered = () => page.evaluate(() => `${document.querySelector(".offer h2").textContent} ${document.documentElement.style.getPropertyValue("--ground")}`);
  const firstOffer = await offered();
  const swipe = (by) => page.evaluate((n) => { const row = document.querySelector(".pack-row"); row.scrollBy({ left: n * (row.children[1].offsetLeft - row.children[0].offsetLeft), behavior: "smooth" }); }, by);
  await swipe(1);
  await page.waitForFunction((old) => document.querySelector(".offer h2").textContent !== old, firstOffer.split(" #")[0], { timeout: 5000 }).catch(() => undefined);
  check((await offered()).startsWith("30th Celebration") && (await offered()).split(" ").at(-1) !== firstOffer.split(" ").at(-1), "listování balíčky změní nabídku i barvy");
  await swipe(-1);
  await page.waitForFunction(() => document.querySelector(".offer h2").textContent === "Delta Reign", null, { timeout: 5000 }).catch(() => undefined);
  check((await offered()) === firstOffer, "listování zpět vrátí nejnovější sadu");
  await page.screenshot({ path: join(SHOTS, "1-shop.png") });
  await openPack.click();
  check(page.url().includes("#/open/"), "tlačítko vede k otevření balíčku");
  await page.goto(url + "#/shop");
  await page.waitForSelector(".offer");

  // Regál: výběr balíčku, regál se po obnovení nezmění
  await page.locator(".offer").getByRole("link", { name: "1 z regálu" }).click();
  await page.waitForSelector(".shelf__slot");
  check((await page.locator(".shelf__slot").count()) === 10, "regál má 10 balíčků");
  const shelfOf = () =>
    page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("pokemon-packs:state:v1"));
      return Object.values(s.shelf)[0].map((p) => p.cards.map((c) => c.id).join(","));
    });
  const shelf = await shelfOf();
  await page.reload();
  await page.waitForSelector(".shelf__slot");
  check(JSON.stringify(await shelfOf()) === JSON.stringify(shelf), "regál po obnovení stránky zůstal stejný");
  check((await page.locator(".shelf__slot .packthumb").count()) === 10, "balíčky na regálu jsou lehké náhledy");
  // Jiskřička: na podstrčeném regálu ji má jen balíček se SIR (136) a zlatou kartou (141), Illustration Rare (104) ne
  const putShelf = async (packs) => {
    const before = await page.evaluate((next) => {
      const key = "pokemon-packs:state:v1";
      const s = JSON.parse(localStorage.getItem(key));
      const [setId, old] = Object.entries(s.shelf)[0];
      const cards = { 2: 141, 5: 104, 7: 136 };
      s.shelf[setId] = next ?? old.map((_, i) => ({ cards: [{ id: `${setId}-${cards[i] ?? i + 1}`, variant: "normal" }] }));
      localStorage.setItem(key, JSON.stringify(s));
      return old;
    }, packs);
    await page.reload();
    await page.waitForSelector(".shelf__slot");
    return before;
  };
  const realShelf = await putShelf(null);
  const sparks = await page.locator(".shelf__slot").evaluateAll((els) => els.flatMap((el, i) => (el.querySelector(".pack3d__twinkle") ? [i] : [])));
  check(sparks.join() === "2,7", "jiskřičku na regálu má jen balíček se SIR nebo vzácnější kartou");
  await putShelf(realShelf);
  await page.locator(".shelf__slot").nth(2).click();
  check((await page.locator(".shelf__slot.has-model .packgl canvas").count()) === 1, "vybraný balíček na regálu je 3D model");
  check(await noHorizontalScroll(), "regál s vybraným krajním balíčkem nepřetéká do šířky");
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, "2-shelf.png") });
  /** Nejnižší bod prvků (px od horního okraje okna). */
  const bottomOf = (selector) => page.locator(selector).evaluateAll((els) => Math.max(...els.map((e) => e.getBoundingClientRect().bottom)));
  const topOf = (selector) => page.locator(selector).evaluate((e) => e.getBoundingClientRect().top);
  for (const size of [{ width: 360, height: 780 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    check((await bottomOf(".shelf__slot:not(.is-selected)")) <= (await topOf(".shelf__actions .btn--open")), `lišta na regálu nezakrývá balíčky (${size.width} × ${size.height})`);
  }
  await page.locator(".shelf__actions .btn--open", { hasText: "Vzít a otevřít" }).click();

  // Otevření: 3D model (WebGL), roztržení klepnutím, karty jdou odhodit
  await page.waitForSelector(".packgl canvas, .pack3d--big");
  check((await page.locator(".packgl canvas").count()) === 1, "balíček je 3D model ve WebGL");
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, "3a-pack.png") });
  await page.setViewportSize({ width: 360, height: 780 });
  check((await bottomOf(".stage__controls .btn")) <= (await topOf(".tabbar")), "tlačítka pod balíčkem nejsou pod dolní lištou (360 × 780)");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  // Roztržení tahem přes horní pruh (jako prstem): pruh se odlupuje, dotažením se balíček otevře.
  const box = await page.locator(".packgl").boundingBox();
  const tearY = box.y + box.height * 0.14;
  await page.mouse.move(box.x + box.width * 0.2, tearY);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.06), tearY);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, "3a2-tearing.png") });
  check((await page.locator(".pile").count()) === 0, "napůl roztržený balíček se ještě neotevře");
  // Karty vyjedou z obalu a obal hned odjede (asi 1 s): čeká se na to už během tahu, na pomalém
  // počítači by zbytek tahu trval déle než celé vyjetí a kontrola by přišla pozdě.
  const rising = page
    .waitForFunction(() => document.querySelectorAll(".pile__pack .packgl canvas").length === 1, null, { timeout: 8000 })
    .then(() => true, () => false);
  for (let i = 7; i <= 14; i++) await page.mouse.move(box.x + box.width * (0.2 + i * 0.06), tearY);
  await page.mouse.up();
  await page.waitForSelector(".pile");
  check(true, "dotažený tah přes horní pruh balíček otevře");
  check(await rising, "karty vyjíždějí z 3D obalu");
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(SHOTS, "3b-rising.png") });
  // obal sjede dolů a zmizí
  await page.locator(".pile__pack").waitFor({ state: "detached", timeout: 5000 }).catch(() => undefined);
  check((await page.locator(".pile__pack").count()) === 0, "obal po vytažení karet zmizí");
  check((await page.locator(".pile-value").textContent()).startsWith("Hodnota"), "nahoře je hodnota odhalených karet");
  check(await noHorizontalScroll(), "otevírání nepřetéká do šířky");
  // energie se nejdřív přeloží zezadu dopředu, do té doby se s kartami nedá hýbat
  await page.waitForFunction(() => /Energy/.test(document.querySelector(".stage [role=status]")?.textContent ?? ""), null, { timeout: 5000 });
  // podržení horní karty ji otevře ve 3D, Esc vrátí
  {
    const b = await page.locator(".pile").boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(700);
    await page.mouse.up();
    check((await page.locator(".viewer .card3d").count()) === 1, "podržení karty ji otevře ve 3D");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
  }
  const pile = await page.locator(".pile__item img.pcard__img").evaluateAll((els) =>
    els.map((e) => e.getAttribute("alt")),
  );
  check(pile.length > 0, `balíček obsahuje ${pile.length} karet`);
  await page.screenshot({ path: join(SHOTS, "3c-pile.png") });
  // Horní karta jde odtáhnout prstem do strany (pomalý tah přes polovinu šířky ji odhodí).
  const pileBox = await page.locator(".pile").boundingBox();
  const cx = pileBox.x + pileBox.width / 2;
  const cy = pileBox.y + pileBox.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(cx + (pileBox.width * 0.5 * i) / 10, cy);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(700);
  check((await page.locator(".stage__counter").textContent()).startsWith("2 "), "horní kartu jde odhodit tahem");
  // zbytek klepnutím (každé odhodí horní kartu), po poslední se ukáže přehled
  for (let i = 0; i < 40 && !(await page.locator(".summary").count()); i++) {
    // po poslední kartě balík mezi kontrolou a klepnutím zmizí (přehled): klepnutí to snese
    await page.locator(".pile").click({ force: true, timeout: 2000 }).catch(() => undefined);
    await page.waitForTimeout(800);
  }
  check((await page.locator(".summary").count()) === 1, "po odhození všech karet se ukáže přehled");
  await page.waitForFunction(() => !document.querySelector(".summary.is-playing"), null, { timeout: 5000 });
  // podle uloženého obsahu, ne podle jmen: v balíčku můžou být dvě různé karty stejného jména
  const shown = await page.evaluate(() => ({
    pack: JSON.parse(localStorage.getItem("pokemon-packs:state:v1")).history[0].cards.map((c) => `${c.id}|${c.variant}`),
    summary: [...document.querySelectorAll(".summary [data-key]")].map((e) => e.dataset.key),
  }));
  check(shown.pack.length === pile.length - 1 && [...new Set(shown.pack)].sort().join() === shown.summary.sort().join(), "přehled ukazuje všechny karty balíčku");
  /** Skóre přehledu a kolik různých karet je opravdu ve sbírce (hráč zatím otevřel jen tuhle sadu). */
  const written = () =>
    page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("pokemon-packs:state:v1"));
      const have = new Set(Object.keys(s.collection).map((key) => key.split("|")[0])).size;
      return { score: Number(document.querySelector(".summary .score .num").textContent), have, map: document.querySelector(".summary .set-map").getAttribute("aria-label") };
    });
  const first = await written();
  check(first.score === first.have && first.map.includes(`Máš ${first.have} `), `skóre a mapa přehledu sedí se sbírkou (${first.have})`);
  check((await page.locator(".summary .reel__hit.is-new").count()) === 1, "číslo nejlepší karty je označené jako nové");
  await page.screenshot({ path: join(SHOTS, "4-summary.png"), fullPage: true });

  // Další balíček bez animace: klepnutí zápis přeskočí do konečného stavu a detail karty neotevře
  await page.locator(".action-bar .btn--open").click();
  await page.getByRole("button", { name: "Otevřít bez animace" }).click();
  await page.waitForSelector(".summary.is-playing");
  await page.waitForTimeout(450);
  await page.locator(".summary__best-card").click({ force: true });
  check((await page.locator(".summary.is-playing").count()) === 0 && (await page.locator(".modal").count()) === 0, "klepnutí zápis karet přeskočí a detail neotevře");
  const second = await written();
  check(second.score === second.have, "po přeskočení je skóre konečné");
  await page.locator(".summary__best-card").click();
  check((await page.locator(".modal").count()) === 1, "další klepnutí otevře detail karty");
  await page.keyboard.press("Escape");
  // Zbytek naráz, s omezením pohybu: přehled je hned hotový
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".action-bar .btn--open").click();
  await page.getByRole("button", { name: /^Otevřít vše/ }).click();
  await page.waitForSelector(".summary");
  check((await page.locator(".summary.is-playing").count()) === 0, "s omezením pohybu se zápis nepřehrává");
  const all = await written();
  check(all.score === all.have, "přehled více balíčků sedí se sbírkou");
  check(await noHorizontalScroll(), "přehled nepřetéká do šířky");
  await page.screenshot({ path: join(SHOTS, "4b-summary-all.png") });
  check((await page.getByRole("link", { name: "Vzít další balíčky" }).count()) === 1, "bez dalšího balíčku vede přehled do obchodu");
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // Neotevřené balíčky: prázdno, pak hromádka s počtem v kapse
  await page.goto(`${url}#/open`);
  await page.waitForSelector(".empty__pack");
  await page.evaluate(() => {
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.packs = { base1: 3 };
    localStorage.setItem(key, JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector(".own");
  check((await page.locator(".own .num").textContent()) === "3" && (await page.locator(".own .packthumb, .own__under").count()) === 3, "zásoba ukazuje počet balíčků sady");
  const covered = await page.locator(".own .pocket").evaluate((el) => {
    const bottoms = [...el.querySelectorAll(".pocket__pack *")].map((part) => part.getBoundingClientRect().bottom);
    return Math.max(...bottoms) > el.querySelector(".pocket__lip").getBoundingClientRect().top;
  });
  check(!covered, "kapsa s nápisem nezakrývá obal");
  await page.locator(".own .pocket").click();
  await page.waitForSelector(".packgl canvas, .pack3d--big");
  check(page.url().endsWith("#/open/base1"), "klepnutí na hromádku v zásobě otevře balíček sady");

  // Album a 3D detail karty
  await page.goto(`${url}#/album`);
  await page.waitForSelector(".album-set");
  await page.locator(".album-set").first().click();
  const tiles = page.locator(".set-album__grid .tile");
  await tiles.first().waitFor();
  const allTiles = await tiles.count();
  // první karty jsou v horní třetině obrazovky
  check((await tiles.first().boundingBox()).y < 844 / 3 + 5, "album sady začíná kartami v horní třetině obrazovky");
  await page.locator(".find__missing").click();
  const missingTiles = await tiles.count();
  check(missingTiles > 0 && missingTiles < allTiles && (await page.locator(".set-album__grid .tile:not(.tile--missing)").count()) === 0, "tlačítko Chybí ukáže jen chybějící čísla");
  await page.locator(".find__missing").click();
  await page.locator(".find__input").fill("7");
  await page.waitForFunction(() => document.querySelectorAll(".set-album__grid .tile").length === 1).catch(() => undefined);
  check((await tiles.count()) === 1, "hledání čísla ukáže právě tu kartu");
  await page.locator(".find__input").fill("");
  await page.waitForFunction((n) => document.querySelectorAll(".set-album__grid .tile").length === n, allTiles);
  await page.locator(".find .btn", { hasText: "Filtry" }).click();
  await page.locator(".modal").getByRole("button", { name: "Mám", exact: true }).click();
  await page.locator(".modal .btn--primary").click();
  await page.locator(".modal").waitFor({ state: "detached" });
  check((await tiles.count()) === allTiles - missingTiles && (await tiles.count()) > 0, "album ukazuje získané karty");
  check(await noHorizontalScroll(), "album sady nepřetéká do šířky");
  await page.screenshot({ path: join(SHOTS, "5a-album.png") });
  await tiles.first().click();
  await page.waitForSelector(".modal .card3d");
  await page.waitForSelector(".modal .card3d.is-foil", { timeout: 20000 }).catch(() => undefined);
  check(await foilDrawn(page), "detail kreslí kartu přes WebGL");
  check(
    await page.evaluate(() => document.querySelector(".modal .card3d").getBoundingClientRect().right <= document.querySelector(".modal__close").getBoundingClientRect().left),
    "zavírací tlačítko neleží na kartě",
  );
  await page.getByRole("button", { name: "Otočit" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, "5-card3d.png") });
  await page.getByRole("button", { name: "Celá obrazovka" }).click();
  check((await page.locator(".viewer .card3d").count()) === 1, "3D prohlížeč jde otevřít přes celou obrazovku");
  await page.keyboard.press("Escape");
  check((await page.locator(".viewer").count()) === 0 && (await page.locator(".modal").count()) === 1, "Esc zavře jen celou obrazovku");
  // Zpět (Android) zavře jen okno, obrazovka zůstane
  const albumHash = await page.evaluate(() => location.hash);
  await page.getByRole("button", { name: "Celá obrazovka" }).click();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(400);
  check((await page.locator(".viewer").count()) === 0 && (await page.locator(".modal").count()) === 1, "Zpět zavře celou obrazovku, detail karty zůstane");
  await page.evaluate(() => history.back());
  await page.waitForTimeout(400);
  check(
    (await page.locator(".modal").count()) === 0 && (await page.evaluate(() => location.hash)) === albumHash,
    "Zpět zavře detail karty a album zůstane otevřené",
  );
  await tiles.first().click();
  await page.waitForSelector(".modal .card3d");
  let outside = 0;
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (!(await page.evaluate(() => !!document.activeElement?.closest(".modal")))) outside++;
  }
  check(outside === 0, "Tab zůstává uvnitř okna");
  // sousední čísla jdou projít bez zavření detailu, i když chybí
  const nameBefore = await page.locator(".detail__who").textContent();
  await page.locator(".near__card--next").click();
  await page.waitForSelector(".modal .card3d");
  check((await page.locator(".modal").count()) === 1 && (await page.locator(".detail__who").textContent()) !== nameBefore, "detail přejde na další číslo sady");
  await page.keyboard.press("ArrowLeft");
  check((await page.locator(".detail__who").textContent()) === nameBefore, "šipka vlevo vrátí předchozí číslo");

  // Statistiky: měřák štěstí a Síň slávy (detail karty se při přechodu sám zavře)
  await page.goto(`${url}#/stats`);
  await page.waitForSelector(".luck__verdict");
  await page.waitForTimeout(300);
  check((await page.locator(".modal").count()) === 0, "detail karty se při přechodu na jinou obrazovku zavře");
  check((await page.locator("h2", { hasText: "Měřák štěstí" }).count()) === 1, "statistiky ukazují měřák štěstí");
  check((await page.locator(".luck__verdict").textContent()).startsWith("O štěstí je zatím brzy mluvit."), "po jednom balíčku měřák nic netvrdí");
  check(
    (await page.locator(".luck__rows--early .luck__row").count()) > 0 && (await page.locator(".luck__rows--early .gauge").count()) === 0,
    "rarity s málo daty jsou stranou a bez měření",
  );
  check((await page.locator("h2", { hasText: "Síň slávy" }).count()) === 1, "statistiky ukazují Síň slávy");
  check(await noHorizontalScroll(), "statistiky nepřetékají do šířky");
  await page.screenshot({ path: join(SHOTS, "6-stats.png"), fullPage: true });

  // Síň slávy: god pack jde znovu „otevřít“, karty ani statistiky se nemění.
  // (God pack padá 1:500, proto se do Síně slávy vloží otevřený balíček označený jako god.)
  const progress = () =>
    page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem("pokemon-packs:state:v1"));
      return JSON.stringify([s.collection, s.opened, s.packs, s.history.length]);
    });
  await page.evaluate(async () => {
    // 30th Celebration s kartou podsady Classic Collection (id me55c-…, soubor me55c.json
    // neexistuje): přehrávání ji dřív nenačetlo a padalo, když náhodou padla.
    const cards = await (await fetch("./data/me55.json")).json();
    const refs = [...cards.slice(0, 4).map((c) => c.id), "me55c-58"].map((id) => ({ id, variant: "normal" }));
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    const record = { ...s.history[0], setId: "me55", cards: refs, god: true };
    s.hallOfFame.unshift(record);
    localStorage.setItem(key, JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector(".hall__replay");
  check((await page.locator(".hall__pack").count()) === 1, "Síň slávy ukazuje god pack");
  // Seznam se po načtení cen překreslí: posun přímo na stránce, ať prvek neodpadne pod rukama.
  await page.evaluate(() => document.querySelector(".hall__pack")?.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: join(SHOTS, "6b-hall.png") });
  const before = await progress();
  await page.locator(".hall__replay").first().click();
  await page.waitForSelector(".packgl canvas, .pack3d--big");
  check((await page.getByText("Přehrávání").count()) > 0, "přehrávání god packu se otevře");
  // značka na plátně: po „Přehrát znovu“ má zůstat stejný model (žádný nový kontext WebGL)
  await page.locator(".packgl canvas").evaluate((c) => (c.dataset.e2e = "first"));
  await page.waitForTimeout(500);
  // klávesnice: Enter roztrhne balíček, Enter otáčí a odhazuje karty
  await page.keyboard.press("Enter");
  await page.waitForSelector(".pile");
  await page.waitForTimeout(900);
  for (let i = 0; i < 40 && !(await page.locator(".summary").count()); i++) {
    await page.keyboard.press("Enter");
    await page.waitForTimeout(700);
  }
  check((await page.locator(".summary").count()) === 1, "přehrávání jde projít klávesnicí až do přehledu");
  check((await page.getByRole("button", { name: "Přehrát znovu" }).count()) === 1, "přehled přehrávání nabízí Přehrát znovu");
  check((await progress()) === before, "přehrávání nepřidalo karty ani neubralo balíčky");
  check((await page.locator(".summary .is-new, .summary .tile--new, .summary__facts em").count()) === 0, "přehrávání neoznačuje karty jako nové");
  await page.screenshot({ path: join(SHOTS, "7-replay.png"), fullPage: true });
  await page.getByRole("button", { name: "Přehrát znovu" }).click();
  await page.waitForSelector(".packgl canvas");
  check((await page.locator('.packgl canvas[data-e2e="first"]').count()) === 1, "další balíček použije stejný 3D model");

  // Moje karty: druhý režim s vlastními záložkami, album naskenovaných karet a skener
  await page.goto(url + "#/shop");
  await page.waitForSelector(".offer");
  await page.locator('#modes button[data-mode="real"]').click();
  await page.waitForSelector("text=Zatím tu nic není");
  check(page.url().endsWith("#/cards"), "přepnutí režimu otevře Moje karty");
  check((await page.locator('.tabbar a[data-route="scan"]').isVisible()) && (await page.locator('.tabbar a[data-route="shop"]').isHidden()), "režim Moje karty má vlastní záložky");
  const realCard = await page.evaluate(async () => {
    const index = await (await fetch("./data/scan/index.json")).json();
    const set = index.sets[index.sets.length - 1];
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.real = { [`${set.id}-${set.cards[0][0]}|normal`]: 2 };
    localStorage.setItem(key, JSON.stringify(s));
    return { name: set.cards[0][1], count: index.count, set: set.name, known: set.cards.length };
  });
  check(realCard.count > 15000, `databáze skeneru zná ${realCard.count} karet`);
  await page.reload();
  await page.waitForSelector(".real-grid .tile");
  const realLabel = () => page.locator(".real-grid .tile").first().getAttribute("aria-label");
  check((await page.locator(".real-grid .tile").count()) === 1 && (await page.locator(".real-grid .tile").innerText()).includes("2 ks"), "album Moje karty ukazuje naskenovanou kartu a počet kusů");
  check((await realLabel()).includes(realCard.name) && (await page.locator(".real-grid .tile img").getAttribute("alt")) === realCard.name, "karta v albu má jméno ze seznamu skeneru");
  check(await noHorizontalScroll(), "Moje karty nepřetékají do šířky");
  // ceny jsou v testu nedostupné: obrazovka to řekne, nabídne opakování a po načtení ukáže pohyb
  await page.locator(".movement .link").waitFor();
  check((await page.locator(".movement__total").textContent()) === "Ceny se nepodařilo načíst", "bez cen to pohyb cen řekne");
  await page.route(/api\.tcgdex\.net\/v2\/en\/cards\//, (r) =>
    r.fulfill({ json: { variants: { reverse: false }, pricing: { cardmarket: { trend: 10.8, avg7: 10.5, avg30: 10 } } }, headers: { "Access-Control-Allow-Origin": "*" } }),
  );
  await page.locator(".movement .link").click();
  await page.locator(".mover b").waitFor();
  const moved = (await page.locator(".movement__total").textContent()).replace(/\s/g, " ");
  check(moved === "+1,60 € proti průměru za 30 dní" && (await page.locator(".tile__move").textContent()).startsWith("+8"), `pohyb cen proti průměru za 30 dní (${moved})`);
  check((await page.locator(".real-total").textContent()).startsWith("21,60"), "hodnota sbírky na jednom řádku");
  await page.screenshot({ path: join(SHOTS, "10-my-cards.png") });
  await page.locator(".real-grid .tile").click();
  await page.waitForSelector(".real-print");
  await page.locator('.real-print button[aria-label="Přidat kus, Normální"]').click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector(".real-grid .tile")?.innerText.includes("3 ks"));
  check(true, "v detailu jde přidat kus karty");

  // Sady: skóre z karet, které aplikace zná, místa na chybějící a jejich seznam jako text
  await page.getByRole("button", { name: "Sady", exact: true }).click();
  await page.waitForSelector(".real-set");
  check(new RegExp(`^1\\s+ze? ${realCard.known}$`).test((await page.locator(".real-set .score").innerText()).trim()), "přehled sad počítá karty, které aplikace zná");
  await page.screenshot({ path: join(SHOTS, "10b-my-sets.png") });
  await page.locator(".real-set h3 a").click();
  await page.waitForSelector(".real-grid .tile--missing");
  check((await page.locator(".real-grid .tile").count()) === realCard.known && (await page.locator(".real-grid .tile--missing").count()) === realCard.known - 1, "sada ukazuje i místa na chybějící karty");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Zkopírovat chybějící" }).click();
  await page.waitForSelector(".toast");
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/);
  check(copied.length === realCard.known && copied[0].startsWith(realCard.set), "chybějící karty jdou zkopírovat jako text");
  check(await noHorizontalScroll(), "sada skutečných karet nepřetéká do šířky");

  // Ruční přidání: hledání podle jména a čísla, víc karet po sobě, reverse, který nevyšel, a vrácení
  await page.locator(".real-actions a").click();
  await page.waitForSelector(".add-row");
  await page.fill(".add-bar input", "pikachu 58");
  const base = page.locator(".add-row", { hasText: "Base Set, 1999" });
  await base.waitFor();
  await base.getByRole("button").click();
  await page.waitForFunction(() => document.querySelector(".add-status")?.innerText.includes("Přidáno: Pikachu"));
  await page.getByRole("button", { name: "Reverse holo" }).click();
  await base.getByRole("button").click();
  await page.waitForFunction(() => document.querySelector(".add-status")?.innerText.includes("Vrátit (2)"));
  const realNow = () => page.evaluate(() => JSON.parse(localStorage.getItem("pokemon-packs:state:v1")).real);
  check((await realNow())["base1-58|normal"] === 2 && !(await realNow())["base1-58|reverse"], "ručně jde přidat víc karet po sobě, nevydaný reverse jako normální");
  await page.screenshot({ path: join(SHOTS, "10c-add-by-hand.png") });
  await page.getByRole("button", { name: "Vrátit (2)" }).click();
  await page.getByRole("button", { name: "Vrátit", exact: true }).click();
  check(!(await realNow())["base1-58|normal"], "ruční přidání jde vrátit");
  // skener: v testu není kamera, obrazovka to musí ohlásit a jít zavřít
  await page.locator('.tabbar a[data-route="scan"]').click();
  await page.waitForSelector(".scan");
  await page.waitForSelector(".scan__help h1", { timeout: 5000 }).catch(() => undefined);
  check((await page.locator(".scan__help h1").textContent()) === "Kamera není k dispozici", "skener bez kamery to ohlásí");
  check((await page.locator(".scan__actions a").getAttribute("href")) === "#/cards/add:scan", "skener bez kamery nabídne ruční přidání");
  check(await page.locator(".tabbar").isHidden(), "skener je přes celou obrazovku");
  await page.screenshot({ path: join(SHOTS, "11-scan-no-camera.png") });
  await page.locator('.scan__top a[aria-label="Zavřít"]').click();
  await page.waitForSelector(".real-grid .tile");
  await page.locator('#modes button[data-mode="packs"]').click();
  await page.waitForSelector(".offer");
  check(await page.locator('.tabbar a[data-route="shop"]').isVisible(), "přepnutí zpět vrátí hru s balíčky");

  // Účet: sbírka se odeslala do (podvrženého) cloudu, odhlášení vrátí přihlašovací obrazovku
  await page.goto(url + "#/more");
  await page.waitForSelector("text=Přihlášen jako tester");
  check((await page.locator(".sample option").count()) === 7, "ukázky zvuků jsou v jednom výběru");
  check(await noHorizontalScroll(), "nastavení nepřetéká do šířky");
  await page.screenshot({ path: join(SHOTS, "12-settings.png"), fullPage: true });
  await page.getByRole("button", { name: "Synchronizovat teď" }).click();
  await page.waitForTimeout(500);
  const cloudCards = Object.keys(fakeRows.get("user-1")?.state?.collection ?? {}).length;
  check(cloudCards > 0, `sbírka je uložená v účtu (${cloudCards} karet)`);
  await page.getByRole("button", { name: "Odhlásit" }).click();
  await page.waitForSelector(".login");
  check(await page.locator(".tabbar").isHidden(), "odhlášení vrátí přihlašovací obrazovku");
  await page.fill('.login input[name="username"]', "tester");
  await page.fill('.login input[name="password"]', "spatne");
  await page.locator(".login__submit").click();
  await page.waitForFunction(() => document.querySelector(".account__error")?.textContent);
  check((await page.locator(".account__error").textContent()) === "Špatné jméno nebo heslo", "špatné heslo se ohlásí");
  await signIn(page, "tester", "tajne123");
  check(Object.keys(JSON.parse(await progress())[0]).length > 0, "po novém přihlášení je sbírka zpátky");

  await masterSet();
  await navigation();
  await energy();
  await loading();

  // Směna duplikátů a vitrína: vlastní hráč s danou sbírkou a cenami, aby byly výsledky pevné
  const tradePage = await openPage("cs-CZ");
  active = tradePage;
  tradePage.on("pageerror", (e) => errors.push(String(e)));
  // tahle stránka běží bez WebGL: karty zůstanou na CSS vrstvách
  await tradePage.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return String(type).startsWith("webgl") ? null : original.call(this, type, ...rest);
    };
  });
  const priced = { "me55-1": 0.1, "me55-2": 1, "me55-3": 0.2, "me55-5": 500 };
  await tradePage.context().route(/data\/prices\.json/, (r) =>
    r.fulfill({ json: { updated: new Date().toISOString(), source: "tcgdex", cards: Object.fromEntries(Object.entries(priced).map(([id, eur]) => [id, { eur }])) } }),
  );
  await tradePage.context().route(/supabase\.co\//, fakeSupabase);
  await tradePage.goto(url);
  await tradePage.waitForSelector(".login");
  await tradePage.evaluate(() => {
    localStorage.setItem("pokemon-packs:session", JSON.stringify({ accessToken: "tok-trader", refreshToken: "ref-trader", userId: "trader", username: "trader", expiresAt: Date.now() / 1000 + 9e6 }));
    localStorage.setItem("pokemon-packs:cloud-sync", JSON.stringify({ syncedAt: null, dirty: true, owner: "trader" }));
    localStorage.setItem("pokemon-packs:state:v1", JSON.stringify({ version: 1, packs: {}, collection: { "me55-1|normal": 31, "me55-3|normal": 2 }, opened: { me55: 3 }, real: { "base1-4|normal": 1 } }));
  });
  await tradePage.reload();
  const saved = () => tradePage.evaluate(() => JSON.parse(localStorage.getItem("pokemon-packs:state:v1")));
  await tradePage.goto(url + "#/album/me55");
  await tradePage.locator(".set-album__grid .tile").first().click();
  const plainCard = tradePage.locator(".modal .card3d");
  await plainCard.locator("img.pcard__img").first().waitFor();
  await tradePage.waitForTimeout(600);
  check(
    (await plainCard.locator(".foil").count()) === 0 && (await plainCard.locator(".card3d__face--front").evaluate((el) => getComputedStyle(el).visibility)) === "visible",
    "bez WebGL detail ukáže kartu s CSS leskem",
  );
  await tradePage.screenshot({ path: join(SHOTS, "5b-card-without-webgl.png") });
  await tradePage.keyboard.press("Escape");
  await tradePage.locator(".modal").waitFor({ state: "detached" });
  await tradePage.locator(".set-album__grid .tile").nth(1).click();
  await tradePage.getByRole("link", { name: "Vyměnit za duplikáty" }).click();
  await tradePage.waitForSelector(".trade__group");
  const swap = tradePage.locator(".trade__actions .btn").nth(1);
  check(tradePage.url().endsWith("#/trade/me55-2") && (await swap.isDisabled()), "chybějící karta vede na směnu, prázdná nabídka nejde vyměnit");
  await tradePage.getByRole("button", { name: /^Přidat kus/ }).first().click();
  check((await tradePage.locator(".trade__sum").textContent()).includes("Ještě chybí") && (await swap.isDisabled()), "malá nabídka ukáže, kolik ještě chybí");
  await tradePage.getByRole("button", { name: "Vybrat za mě" }).click();
  check(await swap.isEnabled(), "Vybrat za mě sestaví nabídku, která stačí");
  await tradePage.waitForTimeout(600);
  await tradePage.screenshot({ path: join(SHOTS, "12-trade.png") });
  check(await tradePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "směna nepřetéká do šířky");
  // druhé okno mezitím duplikáty utratí: nabídka se srovná a nic neodejde
  const other = await tradePage.context().newPage();
  await other.goto(url + "#/more");
  await swap.click();
  await tradePage.waitForSelector(".trade-ask");
  await other.evaluate(() => {
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.collection["me55-1|normal"] = 3;
    localStorage.setItem(key, JSON.stringify(s));
  });
  await tradePage.waitForTimeout(200);
  await tradePage.locator(".trade-ask .btn--primary").click();
  check((await tradePage.locator(".trade__sum .is-error").textContent()) === "Tolik kusů navíc už nemáš. Vyber znovu.", "směna pozná, že kusy mezitím odešly v jiném okně");
  check((await saved()).collection["me55-1|normal"] === 3 && !(await saved()).collection["me55-2|normal"], "neúspěšná směna nic nevzala ani nepřidala");
  check((await tradePage.getByText("Všechny tvoje duplikáty dají").count()) === 1, "když duplikáty nestačí, směna řekne kolik chybí");
  await other.evaluate(() => {
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.collection["me55-1|normal"] = 31;
    localStorage.setItem(key, JSON.stringify(s));
  });
  await other.close();
  await tradePage.getByRole("button", { name: "Vybrat za mě" }).click();
  await swap.click();
  const leaving = await tradePage.locator(".trade-ask li b").evaluateAll((els) => els.reduce((n, e) => n + parseInt(e.textContent, 10), 0));
  await tradePage.locator(".trade-ask .btn--primary").click();
  await tradePage.waitForSelector(".arrival h1");
  const traded = (await saved()).collection;
  check(traded["me55-2|normal"] === 1 && traded["me55-1|normal"] + traded["me55-3|normal"] === 33 - leaving, `směna vzala přesně ${leaving} potvrzených kusů a přidala kartu`);
  await tradePage.waitForTimeout(2500);
  check((await tradePage.locator(".arrival .pcard").count()) === 1 && (await tradePage.locator(".arrival h1").textContent()).startsWith("Máš novou kartu"), "vyměněná karta se odhalí");
  await tradePage.screenshot({ path: join(SHOTS, "13-arrival.png") });
  for (const [id, text] of [["me55-4", "Karta nemá cenu, vyměnit ji nejde."], ["nic-1", "Tuhle kartu aplikace nezná."], ["me55-2", "Tuhle kartu už máš."]]) {
    await tradePage.goto(`${url}#/trade/${id}`);
    check(await tradePage.locator("#view").getByText(text).last().waitFor({ timeout: 5000 }).then(() => true, () => false), `směna ohlásí: ${text}`);
  }

  // Vitrína: přidání ze hry i ze skutečných karet, přesun klávesnicí i tažením, odebrání
  await tradePage.goto(url + "#/showcase");
  const slots = tradePage.locator(".vitrine__slot");
  await slots.first().waitFor();
  check((await slots.count()) === 9 && (await tradePage.locator(".vitrine__slot .pcard").count()) === 0, "prázdná vitrína má devět míst");
  await slots.nth(0).click();
  await tradePage.locator(".picker__grid button").first().click();
  await tradePage.waitForSelector(".vitrine__slot .pcard");
  await slots.nth(1).click();
  await tradePage.locator(".picker").getByRole("button", { name: "Skutečné" }).click();
  await tradePage.locator('.picker__grid button[aria-label*="Charizard"]').click();
  await tradePage.waitForFunction(() => document.querySelectorAll(".vitrine__slot .pcard").length === 2);
  const layout = async () => (await saved()).showcase.map((c) => `${c.slot}:${c.from}`).join();
  check((await layout()) === "0:game,1:real", "do vitríny jde dát karta z balíčků i skutečná");
  await tradePage.reload();
  await tradePage.waitForSelector(".vitrine__slot .pcard");
  check(Object.keys((await saved()).collection).length > 0 && (await tradePage.locator(".vitrine__slot .pcard").count()) === 2, "vitrína i sbírka po obnovení stránky zůstanou");
  await tradePage.getByRole("button", { name: "Upravit" }).click();
  await slots.nth(0).focus();
  await tradePage.keyboard.press("Enter");
  await tradePage.getByRole("button", { name: "Přesunout" }).press("Enter");
  await tradePage.keyboard.press("ArrowDown");
  await tradePage.keyboard.press("Enter");
  await tradePage.waitForTimeout(300);
  check((await layout()) === "1:real,3:game", "kartu ve vitríně jde přesunout klávesnicí");
  const from = await slots.nth(1).boundingBox();
  const onto = await slots.nth(5).boundingBox();
  await tradePage.mouse.move(from.x + 40, from.y + 60);
  await tradePage.mouse.down();
  await tradePage.mouse.move(onto.x + 40, onto.y + 60, { steps: 6 });
  await tradePage.mouse.up();
  await tradePage.waitForTimeout(300);
  check((await layout()) === "3:game,5:real" && (await tradePage.locator(".picker, .is-selected").count()) === 0, "kartu ve vitríně jde přetáhnout na jiné místo");
  await tradePage.screenshot({ path: join(SHOTS, "14-showcase.png") });
  // stojan: výběr karty, pozadí, uložení a sundání
  await tradePage.locator(".stand__card").click();
  await tradePage.locator(".picker").getByRole("button", { name: "Skutečné" }).click();
  await tradePage.locator('.picker__grid button[aria-label*="Charizard"]').click();
  await tradePage.waitForSelector(".stand__card .pcard");
  check((await tradePage.locator(".stand__tools .segment button").count()) === 3, "skutečná karta na stojanu nenabízí obal ze hry");
  await tradePage.locator(".stand__tools").getByRole("button", { name: "Ilustrace" }).click();
  await tradePage.waitForSelector(".stand__pic--art");
  await tradePage.screenshot({ path: join(SHOTS, "14b-stand.png") });
  await tradePage.reload();
  await tradePage.waitForSelector(".stand__card .pcard");
  check((await saved()).stand?.backdrop === "art" && (await tradePage.locator(".stand__pic--art").count()) === 1, "karta na stojanu i pozadí zůstanou po obnovení");
  await tradePage.locator(".stand__card").click();
  await tradePage.waitForSelector(".vitrine-real");
  await tradePage.keyboard.press("Escape");
  await tradePage.locator(".modal").waitFor({ state: "detached" });
  await tradePage.getByRole("button", { name: "Upravit" }).click();
  await tradePage.getByRole("button", { name: "Sundat" }).click();
  await tradePage.waitForSelector(".stand__card .slot");
  check((await saved()).stand === null && (await layout()) === "3:game,5:real", "sundání ze stojanu nechá kartu na stránce");
  await slots.nth(5).click();
  await tradePage.getByRole("button", { name: "Odebrat" }).click();
  await tradePage.waitForTimeout(300);
  await slots.nth(3).focus();
  await tradePage.keyboard.press("Delete");
  await tradePage.waitForTimeout(300);
  check((await layout()) === "" && (await saved()).real["base1-4|normal"] === 1, "odebrání z vitríny kartu ve sbírce nechá");
  check(await tradePage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "vitrína nepřetéká do šířky");
  await tradePage.context().close();
  active = page;

  check(errors.length === 0, `bez chyb JavaScriptu${errors.length ? `: ${errors.join(" | ")}` : ""}`);

  // Angličtina: prohlížeč v angličtině dostane celou aplikaci anglicky (bez českých znaků),
  // ruční volba v sekci More přepne na češtinu.
  const enPage = await openPage("en-US");
  active = enPage;
  const enErrors = [];
  enPage.on("pageerror", (e) => enErrors.push(String(e)));
  const czechLeft = () =>
    enPage.evaluate(() =>
      // „Čeština“ ve výběru jazyka je název jazyka v jeho vlastním jazyce
      (document.body.innerText.match(/\S*[ěščřžůťďňĚŠČŘŽŮŤĎŇ]\S*/g) ?? []).filter((w) => w !== "Čeština").join(", "),
    );
  await enPage.goto(url);
  await enPage.waitForSelector(".login");
  const loginLeft = await czechLeft();
  check(loginLeft === "", "anglicky bez českých textů: přihlášení" + (loginLeft ? " (" + loginLeft + ")" : ""));
  // stejný hráč na jiném zařízení: stáhne se jeho sbírka z účtu
  await signIn(enPage, "tester", "tajne123");
  await enPage.waitForSelector(".offer");
  await enPage.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("pokemon-packs:state:v1") ?? "{}").collection ?? {}).length > 0, null, { timeout: 5000 }).catch(() => undefined);
  check(
    await enPage.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("pokemon-packs:state:v1") ?? "{}").collection ?? {}).length > 0),
    "na jiném zařízení se po přihlášení stáhne sbírka z účtu",
  );
  check((await enPage.locator("h1").first().textContent()) === "Shop", "anglický prohlížeč: obchod je anglicky");
  check((await enPage.evaluate(() => document.documentElement.lang)) === "en", "anglický prohlížeč: jazyk stránky en");
  for (const route of ["#/shop", "#/open", "#/album", "#/album/me55", "#/showcase", "#/trade/me55-2", "#/stats", "#/more", "#/cards", "#/cards/sets", "#/cards/sv08", "#/cards/add"]) {
    await enPage.goto(url + route);
    await enPage.waitForTimeout(600);
    const left = await czechLeft();
    check(left === "", "anglicky bez českých textů: " + route + (left ? " (" + left + ")" : ""));
  }
  await enPage.goto(url + "#/shop");
  await enPage.waitForSelector(".offer");
  await enPage.screenshot({ path: join(SHOTS, "8-english-shop.png") });
  await enPage.getByRole("button", { name: "Odds & sources" }).first().click();
  await enPage.waitForSelector(".modal .odds");
  const oddsLeft = await czechLeft();
  check(oddsLeft === "", "anglicky bez českých textů: okno šancí" + (oddsLeft ? " (" + oddsLeft + ")" : ""));
  await enPage.waitForTimeout(400);
  await enPage.screenshot({ path: join(SHOTS, "9-english-odds.png") });
  await enPage.keyboard.press("Escape");
  await enPage.goto(url + "#/more");
  await enPage.waitForSelector('select[aria-label="Language"]');
  await Promise.all([enPage.waitForEvent("load"), enPage.selectOption('select[aria-label="Language"]', "cs")]);
  await enPage.waitForSelector("h1");
  check((await enPage.locator("h1").first().textContent()) === "Více", "ruční volba jazyka přepne na češtinu");
  check(enErrors.length === 0, "anglicky bez chyb JavaScriptu" + (enErrors.length ? ": " + enErrors.join(" | ") : ""));

  // Výpadek sítě při otevírání: karty nezůstanou tmavé, ukážou číslo a jméno a obrázky se doplní
  const netPage = await openPage("cs-CZ");
  active = netPage;
  await netPage.goto(url);
  await signIn(netPage, "tester", "tajne123");
  await netPage.waitForSelector(".offer");
  let online = false;
  await netPage.route(/assets\.tcgdex\.net/, (r) => (online ? image(CARD)(r) : r.abort()));
  await netPage.evaluate(() => {
    const key = "pokemon-packs:state:v1";
    const s = JSON.parse(localStorage.getItem(key));
    s.packs = { me6: 1 };
    s.sealed = { me6: [{ cards: [1, 2, 3, 4, 5].map((n) => ({ id: `me6-${n}`, variant: "normal" })) }] };
    localStorage.setItem(key, JSON.stringify(s));
    location.hash = "#/open/me6";
  });
  await netPage.reload();
  await netPage.waitForSelector(".packgl canvas, .pack3d--big");
  await netPage.keyboard.press("Enter");
  await netPage.waitForSelector(".pile__item", { timeout: 15000 });
  const waiting = netPage.locator(".pile__item .pcard__inner.is-waiting");
  check((await waiting.count()) === 5 && (await waiting.first().getAttribute("data-name")) === "Heracross", "bez signálu je na kartách číslo a jméno");
  online = true;
  await netPage.evaluate(() => window.dispatchEvent(new Event("online")));
  const recovered = await netPage.waitForFunction(() => !document.querySelector(".pile__item .is-waiting"), null, { timeout: 5000 }).then(() => true, () => false);
  check(recovered, "po obnovení signálu se obrázky karet doplní samy");
} catch (err) {
  // nečekaná chyba (např. prvek se nedočkal): zapíše se jako selhání, ne jen do logu
  // první řádky chyby Playwrightu: co se dělo a na jaký prvek se čekalo; k tomu adresa
  // a začátek textu stránky (snímek je v e2e-shots/x-pad.png)
  let state = "";
  if (active) {
    await active.screenshot({ path: join(SHOTS, "x-pad.png") }).catch(() => undefined);
    const text = await active.evaluate(() => document.body.innerText.slice(0, 160)).catch(() => "");
    state = ` | adresa ${active.url()} | stránka: ${text.replace(/\s+/g, " ")}`;
  }
  const message = `test spadl: ${err instanceof Error ? err.message.split("\n").slice(0, 3).join(" ") : err}${state}`;
  console.log(`✗ ${message}`);
  failures.push(message);
  annotate(message);
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}

console.log(failures.length ? `\n${failures.length} kontrol selhalo` : `\nVše v pořádku, snímky v ${SHOTS}`);
process.exit(failures.length ? 1 : 0);
