# Booster Lab – poznámky pro agenta

Fanouškovská PWA (Android i Windows přes „Instalovat aplikaci“), ve které si uživatel zdarma bere
a otevírá balíčky **skutečných** sad Pokémon TCG a sbírá karty do alba. Uživatel komunikuje česky,
komentáře v kódu jsou česky. UI je česky nebo anglicky podle jazyka zařízení (slovníky v `src/i18n/`). Návod pro uživatele je v `README.md`.

Repozitář `W3stik/Pokemon-cards` obsahuje jen tuto aplikaci (TypeScript, Vite, bez frameworku,
Vitest). Vznikl vyčleněním složky `pokemon-packs/` z `W3stik/claude-project` i s historií commitů.

## Příkazy

```bash
npm install
npm run dev        # vývojový server http://localhost:5173
npm test           # Vitest: data, šance, generátor, regál (pack.test.ts), stav a záloha (store.test.ts), ceny (prices.test.ts), sady přidané v prosinci 2026 proti číslům ze zdrojů (olderSets.test.ts), jazyk a překlad (i18n.test.ts), zvuk (sfx*.test.ts), barvy sad (theme.test.ts), pohyb karet (motion.test.ts), směna duplikátů (trade.test.ts), skutečné sady a pohyb cen (scan/realSets.test.ts), vitrína (showcase.test.ts), synchronizace (cloud.test.ts, sync.test.ts)
npm run build      # tsc --noEmit + vite build → dist/  (vždy před commitem)
npm run e2e        # Playwright průchod celou aplikací nad buildem, snímky v e2e-shots/ (běží i v CI před nasazením)
                   # (poprvé: npx playwright install chromium); obrázky a API podvrhuje
npm run data       # stáhne sady ér SERIES + EXTRA_SETS do public/data (pak i obrázky z TCGdex);
                   # npm run data -- me6 base1 stáhne jen tyto sady a ostatní soubory nechá být
npm run prices     # ceny z TCGdex → public/data/prices.json (gitignored, dělá to CI)
npm run images     # obrázky karet → WebP z TCGdex (součást npm run data)
```

Bez frameworku: DOM se staví helperem `h()` z `src/ui/dom.ts`. Routing je hash (`#/shop`,
`#/shop/:setId` (obchod s nabídkou té sady, když balíčky dojdou), `#/pick/:setId`, `#/open[/:setId]`, `#/album[/:setId]`, `#/trade/:cardId`, `#/showcase`,
`#/stats`, `#/replay/:at`, `#/more`) v `src/main.ts`. Každá obrazovka kromě obchodu má **vlastní soubor** (`lazy` v `main.ts`,
ostatní se stáhnou ve volné chvíli po startu); z obchodu a `main.ts` proto jiné obrazovky neimportuj staticky, zvětšily by start.
Styly jsou v `src/styles/` po oblastech; pořadí importů v `index.css` je pořadí kaskády.
**Vzhled má pravidla v `docs/design.md`** (barvy, písmo, společné díly z `src/ui/kit`, co je zakázané): přečti ho před každou změnou obrazovky.
Každá obrazovka se kreslí do nového kontejneru (pomalé načítání staré obrazovky nepřepíše novou).

## Mapa kódu

| Soubor | Co dělá |
|---|---|
| `scripts/fetch-data.mjs` | Stáhne sady a karty z GitHubu `PokemonTCG/pokemon-tcg-data` (stejná data jako Pokémon TCG API). Bere všechny booster sady ér `SERIES` (Mega Evolution, Scarlet & Violet) a vybrané starší `EXTRA_SETS` (osm sad Sword & Shield, Evolutions, Base Set), bez promo apod.; zahodí karty s nečíselným číslem. U éry Sword & Shield označí alt arty (`markAltArts`: druhá ze dvou po sobě jdoucích karet téhož Pokémona → „Alternate Art“ / „Alternate Art VMAX“; ve zdroji mají stejnou raritu jako full art / rainbow). **Podsady** (`SUBSETS`, nyní `me55c` Classic Collection) slučuje do hlavní sady s raritou „Classic Collection“, prefixem `CC` a přečíslováním 1–30. `MEGA_ATTACK_RARE` přejmenuje na „Mega Attack Rare“. `RARITY_FIXES` opravuje chyby zdroje (Victini BB 171 / WF 172 = Black White Rare, Archen WF 131 = Illustration Rare; ve zdroji Rare/Uncommon, takže by drahé karty padaly jako obyčejné). Test hlídá, že karty za hranicí sady nemají obyčejnou raritu. Náhledy z `images.pokemontcg.io` (PNG ~160 kB) nahrazuje stejnými ze Scrydexu (`images.scrydex.com/pokemon/{id}/small`, ~50 kB, ověřeno pro všech 907 karet). |
| `scripts/tcgdex.mjs` | Společné pro skripty nad TCGdex: `getJson`, `pool`, `pairSet` (naše karty ↔ TCGdex: hlavní sada podle čísla **a zároveň jména** – Black Bolt č. 80 má v TCGdex jinou kartu; reprinty podle jména, galerie TG/GG/SV podle čísla i jména). Galerie TCGdex vede bez obrázků, leží ale ve složce hlavní sady (`…/swsh/swsh11/TG03`); `pairSet` tu adresu doplní a `fetch-images.mjs` ji ověří. |
| `src/tcgdexSets.js` | Sdílené aplikací i skripty (čisté JS + `.d.ts`): `TCGDEX_IDS` (naše podsada nebo sada s jiným jménem → id v TCGdex), `printedNumber` („TG03“, „SV107“, „CC5“), `isGallery`, `normName` (★ ~ ☆, bez δ a LV.X). |
| `scripts/fetch-images.mjs` | Přepíše `img`/`imgLarge` na WebP z TCGdex (`{image}/low.webp` ~17 kB, `{image}/high.webp` ~70 kB místo PNG 50/550 kB); každý soubor ověří HEAD požadavkem, jinak nechá původní (Classic Collection TCGdex obrázky v seznamu nemá). |
| `public/data/*.json` | Commitnutá data: `sets.json` + jeden soubor na sadu (zmenšené karty: id, jméno, číslo, rarita, typy, obrázky). |
| `scripts/fetch-prices.mjs` | Ceny z TCGdex pro všechny karty → `public/data/prices.json` (`{updated, source, cards: {id: {eur, eurReverse, usd, usdReverse}}}`). Sady páruje podle jména, karty podle čísla; podsady (`TCGDEX_IDS`, Classic Collection = TCGdex `30th-c`, jiné číslování) podle normalizovaného jména. Karty bez ceny zkouší znovu na evropském serveru TCGdex (viz Nástrahy). Do `prices.json` zapisuje `stats` po sadách (oceněno, z evropského serveru, bez ceny, chyby) – logy CI bez admin práv nejdou číst, statistika na webu ano. Chybějící ceny doplní z posledního nasazení (`PRICES_FALLBACK_URL`). |
| `src/odds.ts` | **Rarity** (`RARITIES`: pořadí, barva, typ lesku, zda je to „hit“) a **profily balíčků** (`PACKS`): sloty, šance a zdroje pro každou sadu; volitelný `godPack` (Ascended Heroes: 1:500, 4× IR, 3× UR/MAR, 2× SIR, poslední SIR nebo 1:10 MHR – složení i šance jsou herní, komunitní odhad je 1:1500–1:4000). `DEFAULT_PACK` pro sadu bez profilu. Dál volitelně `weights` (váha konkrétních karet uvnitř rarity; reprinty v Celebrations nejsou stejně časté), `basis` (`estimate` / `traditional` = šance nestojí na měření, vypíše to obchod i měřák štěstí) a `box: false` (sada se neprodávala v boxech, tlačítko je jen „+36“). Éra Sword & Shield: `swshSlots`, obyčejná holo je zbytek do 40 % balíčků s bílým kódem. |
| `src/pack.ts` | `openPack(profile, pools, rng)` – v každém slotu losuje vzácné výsledky podle šance, jinak výchozí raritu; bez opakování karty+provedení v balíčku. `toSealed/fromSealed` (uložitelná podoba balíčku), `hintLevel` (síla tajného náznaku). God pack se losuje jako první hod (jen u sad s `godPack`); `isGodPack` = všechny karty jsou hit. |
| `src/store.ts` | Stav hry v `localStorage` pod klíčem `pokemon-packs:state:v1`: `packs` (počty neotevřených), `collection` (klíč `idKarty|provedení` → kusy), `firstSeen`, `opened`, `history`, `godPacks` (počet otevřených god packů, v historii `god: true`), `shelf` (regál 10 balíčků na sadu), `sealed` (vybrané balíčky s daným obsahem, jsou součástí `packs`), `hallOfFame` (jen god packy, limit 500). Otevření zapisuje `recordOpening`, „Otevřít vše“ `recordOpenings` jedním uložením (stav s plnou sbírkou má kolem 1 MB, uložení pro každý balíček zvlášť bylo znát). Každá změna jde přes `mutate()`, která nejdřív znovu načte uložený stav (dvě okna si nepřepisují karty); událost `storage` převezme změny z jiného okna. `sanitize()` kontroluje stav z úložiště i ze zálohy (`parseBackup`, `importState`). Když se text v úložišti od posledního uložení nezměnil, `mutate()` ho znovu nečte (kontrola velké sbírky škubala při roztržení). Když se uložení nepovede (plné úložiště, anonymní okno), hra běží ze stavu v paměti a `storageFailed()` to hlásí – `main.ts` ukáže varování s odkazem na zálohu (zmizí, až se uložení zase povede). |
| Nová pole stavu (`store.ts`) | `traded` (`{out, in}`: kusy odešlé a získané směnou), `stand` (karta na stojanu a její pozadí, `null` = prázdný) a `showcase` (vitrína, nejvýš 9 míst `{slot, from: "game"\|"real", id, variant}`; `mutate()` i `sanitize()` vyřadí kartu, kterou hráč už nemá). **Pole, která verze nezná, `sanitize()` nechává beze změny** (`unknownFields`, jen JSON, dohromady do 200 tisíc znaků), takže novější verze jinde o data nepřijde; při nahrazení stavu (`replaceState`) po předchozím hráči nezůstanou. Verze z doby před tím (do 23. 12. 2026) neznámá pole zahodí: ztratí se vitrína a kniha směn, karty nikdy. Synchronizace bere chybějící a prázdné pole jako totéž (`sameContent`). Do stavu nic nezapisuj samo při spuštění: označí se jako změněný a na dvou zařízeních vyskočí dotaz, kterou sbírku nechat. |
| `src/trade.ts` | **Směna duplikátů** za kartu, která chybí. Cena Cardmarket (EUR, `prices.json`), duplikáty za polovinu (`SPARE_RATE`), počítá se v celých centech tržní ceny. `CAP_BY_RANK` je strop uznané ceny podle pořadí rarity (Common Quaxly ze Surging Sparks má v datech 13 €), reverse trojnásobek. Poslední kus **každého provedení** zůstává, proto je kusů navíc míň než „Duplikátů“ v albu. `loadMarket` → `quoteTrade` / `pickOffer` (nejlevnější duplikáty, žádný zbytečný kus) → `makeTrade` (vše ověří znovu uvnitř jednoho `mutate()` v `recordTrade`, vrací kód chyby, texty `t.trade.errors`). |
| `src/luck.ts` | Výpočet měřáku štěstí bez obrazovky. Skutečné kusy bere z `pulledCounts()` (sbírka − získané + odešlé směnou), ne z `collection`; jinak by směna měnila štěstí. `deviation` měří rozdíl velikostí běžné náhody (poměr lhal: 0 karet proti čekaným 0,2 vypadalo jako smůla), `tooEarly` = málo dat (čekají se méně než 3 karty), `luckSummary` = nálada úvodní věty. |
| `src/showcase.ts` | Vitrína: `loadShowcase` dohledá karty k devíti místům, `showcaseChoices` nabídne karty k vystavení. Změny přes `setShowcase` / `moveShowcase` / `removeShowcase` ve `store.ts`. |
| `src/scan/realSets.ts` | Moje karty po sadách: `realSets`, `realSetCards`, `missingText`, hledání `searchCards` pro ruční přidání (přidává se přes `addReal`), `realIdOf` (id TCGdex z adresy obrázku herní karty) a `bundledPrices` (ceny sad, které jsou i ve hře, bez dotazů na TCGdex). Celkem = karty ze seznamu skeneru, tedy jen s obrázkem. |
| `src/scan/priceMove.ts` | Pohyb cen: trend proti průměru Cardmarketu za 30 dní (`parseTcgdexAverages`, mezipaměť `real-info`, nic do cloudu). Nepočítá ceny a průměry pod 1 € a skoky přes trojnásobek. |
| `src/storage.ts` | Trvalé úložiště (`navigator.storage.persist`, žádá se po prvních kartách v `main.ts`), datum poslední zálohy a připomínka zálohy. |
| `src/cloudConfig.ts`, `src/cloud.ts` | **Účty** přes Supabase REST přímo (`fetch`, bez supabase-js). V `cloudConfig.ts` adresa projektu a veřejný anon klíč (prázdné = účty skryté, `cloudEnabled()`); tajný `service_role` klíč nikdy do klienta. Hráč zadává jen jméno (`normalizeUsername`: 3–20 znaků `a-z0-9_.-`, malými) a heslo, Supabase dostane vymyšlený e-mail `jmeno@ACCOUNT_EMAIL_DOMAIN` – proto musí být v Supabase vypnuté „Confirm email“ (jinak registrace nevrátí token → chyba `confirm_email_enabled`) a zapomenuté heslo nejde obnovit. GoTrue: `signup`, `token?grant_type=password` / `refresh_token`, `PUT /user` (změna hesla; `changePassword` nejdřív ověří současné heslo přihlášením), `logout`. Přihlášení v localStorage `pokemon-packs:session`, token se obnoví 60 s před vypršením (selhané obnovení odhlásí, bez sítě ne). Sbírka v tabulce `collections` (jeden řádek na hráče: `state` jsonb = totéž co záloha, `updated_at`), `pushCollection(state, čas, base)` je podmíněný zápis: `PATCH …&updated_at=eq.<base>` (bez záznamu `POST`), vrátí false, když cloud mezitím změnilo jiné zařízení. **Nikdy ho neměň na bezpodmínečný upsert**, tiše by mazal karty z jiného zařízení. Přihlášení jiného hráče v druhém okně tohle okno načte znovu (`storage`, `accountReplaced`); smazání účtu RPC `delete_my_account`. Schéma a RLS v `supabase/schema.sql`. Chyby jako `CloudError(code)`, texty podle kódu v `views/account.ts`. |
| `src/sync.ts` | Synchronizace: sbírka zůstává v localStorage (offline), cloud je kopie. Meta `pokemon-packs:cloud-sync` = `{syncedAt, dirty, owner, sent}` (`sent` = časy odeslaných verzí bez odpovědi, podle nich pozná vlastní verzi po zavření uprostřed odesílání). V okně běží nejvýš jedna synchronizace (`run` → `exchange` → `send`), dokud hráč nevybere sbírku, nic se neodesílá. Změna během odesílání zůstává `dirty`, změnu z jiného okna odesílá to okno (`subscribe(external)`), při plném úložišti se meta nezapisuje. Vše hlídá `sync.test.ts` (víc oken a zařízení proti podvrženému cloudu). Po přihlášení `firstSyncAction` (v cloudu nic / prázdná → nahrát, prázdný prohlížeč → stáhnout, stejné → nic, jinak okno s volbou). Změny ve storu se odešlou 4 s po poslední a hned při skrytí aplikace; při startu a návratu do aplikace `syncNow` stáhne verzi z jiného zařízení (pozná se podle `updated_at` ≠ `syncedAt`), když se změnila i tady, hráč vybere. Převzetí z cloudu (`apply` → `importState`) se neposílá zpátky. Na obnovení tokenu (stejný `userId`) nereaguje. Sbírka v prohlížeči patří poslednímu přihlášenému (`meta.owner`); přihlášení jiného hráče ji hned vyprázdní a stáhne jeho (`switchUser`, cizí karty nesmí vidět ani odeslat do svého účtu), `owner` null = sbírka z doby před účty → `firstSyncAction`. Odhlášení meta nemaže (stejný hráč pak pokračuje přes `syncNow`); před odhlášením `flushSync` odešle změny, bez připojení se ptá. |
| `src/views/login.ts`, `src/views/account.ts` | **Povinné přihlášení**: když je Supabase nastavený a nikdo není přihlášený, `main.ts` (`locked()`) místo obrazovek kreslí `renderLogin` (záložky Přihlášení / Nový účet, nový účet s heslem znovu; stěna karet = konec seznamu nejnovější sady, bez sítě jen díry; `keepAboveKeyboard` drží tlačítko nad klávesnicí podle `visualViewport`) a `body.locked` schová navigaci; na změnu `userId` (`onSessionChange`) se překreslí, takže po přihlášení se ukáže obrazovka z adresy. `account.ts` = sekce Účet v nastavení jen pro přihlášeného (stav synchronizace, změna hesla, odhlášení; smazání účtu je zvlášť v `deleteAccountRow` u ostatního mazání); `accountError` převádí kódy `CloudError` na texty. E2e podvrhuje Supabase v paměti (`fakeSupabase` v `scripts/e2e-smoke.mjs`), založí účet, odhlásí se a přihlásí i na druhé „zařízení“ (anglický průchod). |
| `src/scan/` | **Rozpoznání skutečné karty ze snímku kamery**, bez knihoven a bez serveru. `fingerprint.ts`: hrubý otisk (96 bajtů: nízké frekvence DCT jasu 32×32 po vyrovnání kontrastu + barva). `verify.ts`: přiložení (`register`) šedého náhledu karty 32×44 na snímek – hledá posun, velikost, natočení a zkosení (afinní, po souřadnicích s půlením kroku) a počítá shodu po blocích 4×4, nejhorší 4 bloky zahodí (odlesk, prst). `match.ts` `identify(frame, guide, db)`: (1) otisk z 27 výřezů kolem rámečku → 30 kandidátů, (2) 6 nejlepších se přiloží ze tří natočení – karty sdílejí rozvržení, takže i cizí kandidát najde polohu karty, (3) otisk z narovnaného výřezu → doplnění kandidátů, (4) všichni se přiloží a seřadí. Samotný otisk trefil ~85 %, s přiložením ~97 % (zbytek dotisky se stejným obrázkem v jiné sadě – z obrázku nerozlišitelné, aplikace nabídne výběr). `db.ts`: načtení `public/data/scan/` (`index.json` = sady a karty v pořadí databáze, `fps.bin`, `refs-N.webp` = archy šedých náhledů 64×32 dlaždic, ztrátové WebP q0,85 – přesnost to nesnížilo); index sám používá i album. `cardInfo.ts`: cena a `variants.reverse` jedné karty živě z TCGdex, mezipaměť `pokemon-packs:real-info` na den, nejvýš 6 dotazů naráz. Id karet jsou z **TCGdex** (`sv08-057`), ne z pokemon-tcg-data jako ve hře. |
| `scripts/build-scan-db.mjs`, `scripts/scan-eval.mjs` | `npm run scan-db`: všechny anglické sady TCGdex kromě série `tcgp` (Pocket), jen karty s obrázkem (asi 20 110 ze 157 sad; ~1 300 obrázek nemá) → `public/data/scan/` (~12 MB, commitnuté). Obrázky `low.webp` do `.scan-cache` (~400 MB, mimo git), otisky se počítají v Chromiu přes Playwright stejným kódem jako v aplikaci (Vite dev server). Trvá desítky minut. **Nové sady přidávej** `npm run scan-db -- <id sad TCGdex>`: jdou na konec, pozice, id a otisky dosavadních karet se nemění (skript to porovná bajt po bajtu) a přepíše se jen poslední neplný arch. Podsady s obrázky ve složce hlavní sady jsou v `IMAGES_IN_PARENT`. Port vývojového serveru jde změnit proměnnou `PORT`. **Nepouštět dvakrát naráz** (oba běhy zapisují do stejné složky). `npm run scan-eval [počet]`: simulované focení (posun, natočení, zkosení, rozmazání, světlo, odlesk, šum) proti hotové databázi; vypíše úspěšnost a kolik by se přidalo samo při různých prazích. Naměřeno (300 snímků, 19 659 karet): lehké i běžné podmínky 97,7 % správně + 2,3 % dotisk, 0 špatných; těžké (natočení do 6°, silný odlesk) 85 %; s prahem a odstupem žádná špatně přidaná karta. Je to simulace z obrázků karet, ne skutečné fotky. |
| `src/views/scan.ts`, `src/views/cards.ts` | **Režim Moje karty** (`main.ts`: `mode` v localStorage `pokemon-packs:mode`, přepínač `#modes` v horní liště, záložky s `data-mode`, režim se řídí i adresou přes `MODE_OF`). `scan.ts` (`#/scan`, `body.scanning` schová lištu i záložky): `getUserMedia` zadní kamera, výřez kolem rámečku se kreslí do plátna 480×660 (rámeček 360×503) a každých ~120 ms jde do `identify`. O tom, jestli je v záběru karta, rozhoduje `judge()` v `match.ts` (pravidla `RULES`): „sure“ = shoda ≥ 0,8 a odstup ≥ 0,1 od nejlepší karty jiného jména; „none“ = shoda < 0,7, **nebo nalezené místo nemá tvar karty v rámečku** (velikost 0,85–1,2, poměr stran 0,9–1,12, zkosení ≤ 0,12, posun ≤ 0,15 šířky), **nebo je záběr rozmazaný** (`sharpness` < 0,5: průměrný gradient výřezu / kontrast); jinak „maybe“. Původní práh 0,62 bez kontroly tvaru a ostrosti „poznával“ karty na stole, ruce nebo kusu potisku (prázdné záběry mají shodu až 0,75, skutečné karty ≥ 0,87; rozmazaná karta se trefí do rozvržení cizí karty se shodou až 0,87, ale má ostrost ≤ 0,56). `scan-eval` měří i prázdné záběry (7 druhů scén) – žádná nesmí projít. Kartu přidá „sure“ ve dvou snímcích po sobě; kandidáti stejného jména do `TWIN` 0,06 od nejlepší = dotisky → výběr; po 8 snímcích „maybe“ výběr ze 4 nejlepších; třikrát „none“ = karta pryč. `handled` brání přidat kartu v záběru dvakrát (další kus tlačítkem +1). Přepínač Normal / Reverse (z fotky nejde poznat); kartu bez reverse provedení (`cardInfo().reverse === false`) přepíše na normální. Světlo telefonu přes `torch`, kde to prohlížeč umí. Prahy jsou ze simulace – na skutečných fotkách je může čekat ladění. Bez kamery, bez povolení nebo bez dat ukáže `fail()` vysvětlení, „Zkusit znovu“ a ruční přidání (texty `t.scan.<důvod>` + `Help`). Uloženo v `GameState.real` (klíč `idTCGdex|provedení`), takže jde do zálohy i synchronizace; starší verze aplikace pole `real` nezná a při uložení by ho zahodila. |
| `src/views/cards.ts` + `src/views/real/` | **Moje karty**: `#/cards` (hodnota, pohyb cen, hledání, řazení), `#/cards/sets` (sady), `#/cards/<id sady TCGdex>` (jedna sada s dírami, kopírování chybějících), `#/cards/add[:scan\|:<sada>]` (ruční přidání, za dvojtečkou odkud se přišlo). `tile.ts` = dlaždice se styly `cardTile`, ale bez vzácnosti (seznam skeneru ji nezná), `tileGrid` ceny doplňuje do hotových prvků; `loader.ts` počítá hotové a nepovedené dotazy na ceny (počet naráz a mezipaměť dál řeší `cardInfo.ts`); `movement.ts` = pohyb cen a jeho stavy (načítání, bez průměrů, bez připojení). Čísla karet se řadí `byNumber` (seznam skeneru má SM100 před SM11). |
| `src/prices.ts` | Ceny: `data/prices.json` z buildu (TCGdex, obnovuje CI denně) a `tcgdexPrice` živě pro jednu kartu v detailu. Záloha přes Pokémon TCG API je pryč (API je nespolehlivé a TCGdex má ceny všech sad); staré klíče `pokemon-packs:prices:*` se z localStorage mažou. Součty přes `addPrice`/`formatTotal` (měna bez cen se nezobrazí jako 0). |
| `src/tcgdexPricing.js` | Výklad cen TCGdex sdílený aplikací i `scripts/fetch-prices.mjs` (čisté JS + `.d.ts`, aby ho Node spustil bez překladu). |
| `src/i18n/` | Jazyk: `index.ts` určí jazyk při načtení (`detectLang`: první čeština/slovenština → `cs`, angličtina nebo nic → `en`; ruční volba `pokemon-packs:lang` v sekci Více, změna obnoví stránku), `locale` pro `Intl` (`cs-CZ` / `en-GB`, aby i anglické datum bylo den–měsíc–rok), `t` = slovník. `cs.ts` a `en.ts`: texty po oblastech (`t.shop.title`, `t.common.cards(n)` se skloňováním); `en` má typ `Messages = typeof cs`, chybějící text je chyba překladu TypeScriptu. U dat jsou texty v obou jazycích jako `Text` (`{ cs, en }`, např. `note` v `odds.ts`) a čtou se přes `tx()`. Test `i18n.test.ts` hlídá, že v kódu mimo `cs.ts` nezůstal český řetězec (písmena ěščřžůťďň). |
| `src/data.ts` | Načítání `sets.json` a karet sady (cache), `setIdOfCard`, `setOfCard` (sada karty včetně podsad, používá album i statistiky), `cardNumber`. |
| `src/ui/eras.ts` | Třídění podle éry: `groupBySeries`, rozbalovací `eraSection` (obsah se vytvoří až při otevření, stav v localStorage `pokemon-packs:eras:*`), `plural`. Používá obchod a přehled alba. |
| `src/views/shop.ts` | Obchod, první obrazovka z dílů `ui/kit`. `offer` = nabídka jedné sady (skóre, čára, „1 z regálu“ vede na regál, 10 a „Box 36“ přidají balíčky naslepo, u sad s `box: false` jen „36“, `openButton` otevře balíček z domova, obal vede na regál), `setRow` = řádek v seznamu podle ér (obal sady, ze které jsou doma balíčky, je v kapse a otevírá se klepnutím; volný obal vede na nabídku). Nahoře je `packRow` (`src/ui/packRow.ts`): řada balíčků všech sad, kterou se listuje prstem (scroll snap); nabídka pod ní, barvy stránky i `lastShown` se změní, až se řada zastaví. Obaly se doplňují jen kolem vybraného. „Vzít“ otevře nabídku na telefonu v okně, od 900 px ji vymění v levém sloupci a stránka převezme barvy sady. Okno „Šance a zdroje“ (`showOdds`). |
| `src/views/pick.ts` | Regál: 10 předem vylosovaných balíčků (uložené ve `state.shelf`, obnovení stránky je nepřelosuje). Vzatý balíček jde do `sealed` a jeho místo zaplní nový. Balíček se SIR a vzácnější kartou má **tajnou jiskřičku** (`shelfHint`, IR/UR schválně nic). Nápadnější znamení (skok, lesk, hvězdy) uživatel nechtěl, má to zůstat jemné. Balíčky jsou lehké náhledy (`packThumb` s jiskřičkou, pohupování `.shelf__sway`); vybraný se ukáže jako 3D model z `packModel.ts` – jeden pro celý regál, při výběru jiného se přesune a resetuje, dotyky nebere (jdou na tlačítko slotu), šířku `--model-w` dorovnává na výšku náhledu. Na regálu plátno modelu nepřesahuje balíček a `.shelf` má `overflow-x: clip` – jinak se u krajního sloupce dala stránka na mobilu posouvat do stran. Všech deset balíčků se vejde nad lištu s tlačítkem: jejich šířka (`--pack-w` v `shelf.css`) se počítá i z výšky displeje, při změně hlavičky uprav `--chrome`. |
| `src/views/open.ts` (+ `openPile.ts`, `openSummary.ts`, `openCssPack.ts`) | Otevírání (`open.ts`: výběr sady, `OpeningStage` s balíčkem, roztržením a „Otevřít vše“; `openPile.ts`: balík karet a odhalování; `openSummary.ts`: přehled; `openCssPack.ts`: záložní CSS balíček bez WebGL): obsah dalšího balíčku se losuje dopředu (`prepare`, do sbírky se zapíše až při roztržení v `draw`), aby se obrázky karet stáhly, než hráč balíček roztrhne; v přehledu se připravuje další. 3D balíček (tažení přes horní pruh = roztržení, jinde = otáčení, klepnutí = roztržení) → obal zůstane a karty z něj vyjedou (3D model se přesune do `.pile__pack` nad balík karet a zakrývá jeho spodek, balík se vysune `is-rising`, pak `drop()` obal odveze dolů) → horní karty se odhazují → přehled. Vybraný balíček z regálu se otevře s uloženým obsahem (`nextSealed`). **Odhazování karet** (`openPile.ts`): horní karta sleduje prst (natočení podle místa úchopu) a odletí švihem (> 0,5 px/ms, směrem švihu) nebo odtažená o ≥ 35 % (směrem tahu), méně se vrátí; klepnutí / Enter / mezerník ji odhodí doleva, šipky do strany (`throwAway`). Vzácné karty nejsou rubem nahoru (vytahování zezadu uživatel nechtěl): zpoza horní karty prosvítá aura v barvě rarity karty pod ní (`pile--tease`, při tahu `pile--pulling`), efekty (`revealHit` → `src/ui/reveal.ts`: úroveň `tierOf(rank)`; tlaková vlna, hvězdičky, paprsky, reflektor, nápis rarity, barevný záblesk, zlatý déšť a otřes) přijdou, když se karta dostane nahoru (`revealCurrent`). Karty leží rovně (z balíku nevykukují). **Energie dopředu** (`moveEnergy`, `energyFirst` v `pack.ts`): obyčejná základní energie vyjede z obalu vzadu, pak se zpoza balíku přeloží navrch a odhazuje se první; klepnutí animaci přeskočí. Do historie se ukládá původní pořadí. Base Set a Evolutions mají energie mezi svými kartami; desetikaretní balíčky od Sword & Shield mají jednu navíc (`src/energy.ts`, obrázky `mee` / `sve` ze Scrydexu), která se jen ukáže a nikam se nezapisuje (god pack ji nemá). **Světlo z balíčku** (`packLight`): hned při roztržení vyšlehne z trhliny vějíř paprsků (`.pile__light` v `.packgl` za plátnem, spodek zakryje obal), při vyjíždění karet se přesune za ně do balíku a zhasne, až obal odjede v barvě nejvzácnější karty (bez vzácné bílé), u vzácnějších silnější, od SIR blikající, od IR i zvuk napětí. **Hodnota** odhalených karet je v horním řádku obrazovky (`value` z `OpeningStage`, ne pod kartou – uživatel to tak chtěl), přičítá se, jak se karty dostávají nahoru; od 2 €/$ výraznější poskočení. **Podržení** horní karty (450 ms bez pohybu) ji otevře ve 3D přes celou obrazovku (`openCardViewer` z `cardModal.ts`). **God pack se předem neprozradí**: zlatá záře (`pile--god`) a nápis `godBanner` až po odhalení poslední karty (`announceGod`). „Otevřít vše“ seskupuje stejné karty a ukládá jedním zápisem. **Tma** (`.night`): světla jsou laděná na skoro černý podklad, proto ho otevírání má i nad barvou sady; v přehledu se rozplyne. **Telefon na šířku** (`opening.css`, displej do 520 px výšky): scéna vlevo, jméno, rada, počítadlo, nápis rarity a tlačítka vpravo. Model balíčku (`this.model`) je jeden pro celou obrazovku, „Otevřít další“ ho jen resetuje. **Klávesnice**: Enter/mezerník roztrhne balíček a odhazuje karty, šipky do strany, v přehledu Enter nejdřív dokončí rozehraný zápis, pak otevře další (posluchač na `document`, ignoruje tlačítka, pole a otevřená okna). **Přehrávání** (`renderReplay`, `#/replay/<at>`): god pack ze Síně slávy se otevře znovu se stejnými kartami (`replay`), nic se nezapisuje. |
| `src/views/album.ts` | Přehled sad po érách (řádek = nejvzácnější karta, skóre a čára; sady bez karet jen jménem; nahoře hodnota, statistiky a vitrína v malém) a album sady (skóre, mapa, hledání jména i čísla, „Chybí N“, okno filtrů). **Master set** (tlačítko v řádku s názvem, `prefs.master`): položkou seznamu je provedení karty (`ownedPrints`), ne karta; která provedení existují, říká `printsOf` v `odds.ts` podle profilu balíčku (tedy co ve hře může padnout, ne oficiální seznam tisků). Sada s jediným provedením všech karet tlačítko nemá. Chybějící provedení ukazuje jen vlastní cenu (`missingPrintPrice`). Mřížku skládá `place`: na telefonu má trojice s velkou kartou pevné sloupce (`at-1` až `at-3`), aby čísla šla po sobě. Lišta hledání při posunu dolů odjede (`yieldOnScroll`), na počítači stojí vlevo. |
| `src/views/trade.ts`, `src/views/showcase.ts` | **Směna** (`#/trade/:cardId`): místo po kartě se plní podle `progress`, kusy navíc po raritách, potvrzení se seznamem, příchod karty přes `reveal.ts`; `subscribe` srovná nabídku po změně v jiném okně. **Vitrína** (`#/showcase`, v obou režimech): nahoře stojan (`showcaseStand.ts`, stav `stand`) s jednou kartou na pozadí (číslo, barva, ilustrace, obal; obrázky jen ztlumené, ne rozmazané), pod ním stránka 3 × 3, úpravy klepnutím, tažením i klávesnicí (šipky, Enter, Delete). Karty se mezi překresleními nechávají (`faces`), jinak by problikly. |
| `src/views/stats.ts` | Statistiky (`#/stats`, odkaz z alba): úvodní věta o štěstí (karty od IR výš, filtr sady), **měřák štěstí** (`gauge`: tmavé místo = obvyklé rozmezí, karta = kam se hráč trefil; rarity s málo daty jsou stranou bez měření) a **Síň slávy** (`state.hallOfFame`: natrvalo jen god packy se všemi kartami, doplní se i z historie; každý je pruh v barvách sady s obalem v kapse, který vede na `#/replay/<at>`; řazení od dvou záznamů). Dřívější verze ukládala i balíčky s UR a vzácnějšími, `sanitize()` je při načtení vyřadí. |
| `src/views/cardModal.ts` | Detail karty: číslo, ceny a počty podle provedení, 3D karta, celoobrazovkový režim (vlastní Zpět, Esc a Tab nad detailem), sousední čísla sady (i chybějící, šipkami), u chybějící karty odkaz na směnu. |
| `src/ui/modal.ts`, `src/ui/history.ts` | Modální okno (`openModal`). `closeOnBack`: okno si přidá záznam do historie, takže **Zpět na Androidu zavře jen okno**; při zavření jinak se záznam odebere (`history.back()`, vlastní popstate se ignorují). Okna tvoří zásobník, Zpět zavře vrchní. `trapFocus` drží Tab uvnitř okna. |
| `src/ui/pack.ts` | `packThumb`: lehký náhled (fotka + naklánění, volitelně jiskřička `hint`) pro obchod, inventář a regál; `packRatio`; náhledy jsou všechny stejně vysoké jako balíček s poměrem `PACK_RATIO` = 0,547 (fotka 30th Celebration má 0,497 – při stejné šířce byla o 10 % vyšší než ostatní), užší balíček je užší; 3D model balíčku z CSS (`packEl`) už jen jako záloha bez WebGL, rub je vlastní potisk (`backDesign`: barvy sady, zatavené okraje, šev, logo), ID produktů TCGplayer (`PACK_PRODUCTS`) a URL fotek, jiskřička náznaku. Velký balíček začne s malou fotkou a velkou vymění po načtení; poměr stran fotek se pamatuje v localStorage (`pokemon-packs:pack-ratios`); `prefetchPackArt` na regálu a v zásobě. |
| `src/ui/packModel.ts` | **3D model balíčku ve WebGL** (bez knihovny) pro obrazovku otevírání: uzavřený „polštářek“ (tloušťka `thickness(u, v)`, nulová na krajích a v zatavených okrajích), horní pruh je samostatná síť se společnou hranou (`CUT_V`). Líc = fotka obalu (velká, malá jen když velká hned není; textura 1024×1024 s mipmapami, fotka má nejvýš 1000 bodů na výšku). Fotky připravuje `packPhoto` (dekóduje mimo hlavní vlákno, poslední 4 zůstávají), `preparePack(setId)` volej co nejdřív při vstupu na obrazovku; `ready` = na obalu je fotka, do té doby regál nechává náhled. `createImageBitmap` se zmenšením se neosvědčil (na pomalém procesoru o 0,4 s horší), fotky přednačítej s `crossOrigin`, jinak se stahují dvakrát. Rub se kreslí jednou, až je klid, rub = canvas v barvách profilu sady (`drawBack`: záře doplňkové barvy, šev, logo, drobný text, čárový kód; světlý obal → tmavý text). Shader: difuzní světlo, odlesk fólie, řez při tahu, jiskřička náznaku. Ovládání jako `card3d` (tažení, setrvačnost, vyhlazený gyroskop, houpání). **Trhání prstem**: směr určí první tah, horní pruh se za čelem trhliny odlupuje a přeloží zpět přes obal k prstu (ohyb ve vertex shaderu, `uBend*`; po puštění se trochu narovná, ale nezacelí se), trhlina má roztřepený okraj s bílými vlákny (fragment shader `jag()`, obě části přesahují řez o `JAG` a přebytek zahodí `discard`); postup hlásí `onCut` → `sfxRip` (šustění fólie, cvaknutí vibrace). Plátno přesahuje balíček o 25 % na každou stranu (odlétající pruh se neořízne), dotyky bere obdélník balíčku `el`. Roztržení `tear()` (trhlina se dotrhne, pruh odletí ve směru tahu, obal se natočí zepředu a zůstane – karty z něj vyjíždějí), `drop()` obal odveze dolů, `reset()` pro další balíček (bez nového kontextu WebGL a textur). Velikost se měří jen po změně (`ResizeObserver`) a během trhání se rozlišení nemění, jinak animace škubala. Mimo stránku (karty, přehled) se smyčka pozastaví; kontext se uvolní až po odchodu z obrazovky (`alive`). Bez WebGL `open.ts` použije CSS balíček (`cssPack`). |
| `src/ui/reveal.ts` | Efekty odhalení podle úrovně rarity (0–4), jen měkké světlo z přechodů barev (bez `filter: blur`). `CHARGE_MS` = délka nabití, `charge` (karta je lícem nahoru pod průsvitným závojem `veil`, okolí ztmavne; klepnutí ho zkrátí), `burst` (závoj se zvedne, halo, záře v barvách `palette`, od SIR `wash` a nápis rarity po písmenech místo počítadla, u zlaté padající třpyt `glitter`), `glint` = lesk přes běžnou lesklou kartu, `calmReveal` = klidná cesta pro `prefers-reduced-motion`, `clearReveal` uklízí. Uživatel ostré tvary (pruhované paprsky, čtyřcípé hvězdy, prstence, bílý záblesk) bral jako „old school“, i u méně vzácných karet. CSS v `src/styles/reveal.css` (i nápis GOD PACK). |
| `src/ui/scroll.ts` | Místo na stránce při návratu: Zpět i šipka zpět (`.back`, `.title-row__back`, odkaz s `data-back`) vrátí hráče tam, kde obrazovku opustil, nově otevřená obrazovka začíná nahoře. Navštívený záznam historie má značku `seen`; posouvá se, až je stránka dost vysoká. |
| `src/ui/motion.ts` | Fyzika pohybu karet: `EASE` (stejné křivky jako `--ease-*` v `base.css`), `throwPath` (odhození rychlostí prstu), `springBack` (návrat pružinou, jde chytit), `keyframes`. Naklánění je v `holo.ts`. |
| `src/ui/packLight.ts` | Světlo z roztržení: roste s řezem pod prstem a zůstává za kartami, než vyjedou. |
| `src/views/openFinale.ts` | Zápis karet do seznamu (asi 2 s): číslo nejlepší karty se protočí v pásu, karta dosedne vedle něj, nové karty dopadnou na svá čísla a s nimi doběhne skóre a mapa. `openSummary.ts` vykreslí konečný stav, tady se jen rozehraje (jen `transform` a `opacity`); klepnutí, Enter a mezerník ho dokončí. Místa karet se měří na dlaždicích, ne na kartách uvnitř `content-visibility` (každé čtení by stálo vlastní layout), a písmo přehledu si dopředu připraví `warmSummary`. Páruje karty podle `data-key` (klíč sbírky) na dlaždicích i na nejlepší kartě v `openSummary.ts`; přesouvá už dekódované obrázky, jinak by karty letěly prázdné. |
| `src/ui/theme.ts` | Celá paleta podle sady: `palette` ji v OKLCH spočítá ze dvou barev `PackProfile.colors` (`--ground`, `--hole`, `--raise`, `--ink`, `--soft`, `--gap`, `--key`, `--key-ink`), `OVERRIDES` = ruční výjimky. `setTheme(setId)` zabarví stránku (router pro `#/pick` a `#/open`, obchod, album sady a přehrání si ho volají samy), `setStyle(setId)` + třída `themed` jeden prvek. Test hlídá kontrast 4,5 : 1 u všech sad i náhodných barev. |
| `src/ui/kit/` | Společné díly vzhledu (číslo a místo karty, dlaždice, značky vzácnosti, mapa sady, filtry, lišta hlavní akce, balíček v kapse a tlačítko na otevření), CSS v `src/styles/kit/`. Popis v `docs/design.md`. Nová rarita potřebuje kresbu v `rarity.ts` (test). |
| `src/ui/icons.ts`, `src/ui/parts.ts` | Jednotná sada SVG ikon (`icon(name)`; do textů UI nepatří emoji ani symboly) a společné prvky: odkaz zpět, ukazatel postupu, hodnota, prázdný stav, řádek seznamu. |
| `src/ui/sfx.ts` + `src/ui/sfx/*` | Zvuky a vibrace; `sfx.ts` je jediná vstupní adresa. **Nic se nesyntetizuje** (uživatel to nechtěl, znělo to „jak z 90. let“): všechny zvuky jsou předem smíchané ze skutečných nahrávek CC0 (původ v `public/sfx/CREDITS.md`) ve dvou souborech AAC, `cards-N` a `music-N`. Dělá je `scripts/build-sfx.mjs <složka s nahrávkami>` a zapíše i `sprite.ts` (kde v souboru zvuk leží); originály v repozitáři nejsou. Po změně zvuků zvyš ve skriptu `VERSION` (mezipaměť podle názvu). Karty jsou ze skutečných hracích karet (otáčení stránek znělo jako papír). `player.ts` soubory ve volné chvíli po startu stáhne a dekóduje (offline kontext nepotřebuje klepnutí) a srovná zpoždění kodeku podle značky na začátku; dokud nejsou, zvuk počká nejvýš 0,4 s, pak mlčí. **Chromium z Playwrightu AAC neumí dekódovat**, zvuky zkoušej s `channel: "chrome"` nebo `msedge`. Hudba: hit0–4 = prostor z harfy a smyčců + klavír, s raritou bohatší; `swell1–4` = napětí, jehož konec je okamžik odhalení (kratší nabití hraje jen závěr). `voices.ts` omezuje souběžné hlasy, odhalení běžící napětí do 40 ms ztlumí. `unlockAudio()` volat v obsluze klepnutí. Po 12 s bez zvuku se kontext uspí. Nastavení `pokemon-packs:fx` kontroluje `sanitizeFxPrefs`. Na obrazovce otevírání tlačítko pro ztlumení není (uživatel ho nechtěl). |
| `src/ui/holo.ts` | 2D karta s holo vrstvami (`cardEl`; typ lesku `shine-*` podle `RARITIES.shine`: holo, ex, cosmos (Classic Collection), illus (třpytky), etched (rýhy), sir, gold, neon (Futuristic), dark (BWR); vrstvy `--glitter`, `--rainbow`, `--etch` jsou v `.pcard`), naklánění kurzorem/gyroskopem (`enableTilt`), rub karty (`cardBack`, oficiální obrázek + náhradní design), `preload`. |
| `src/ui/card3d.ts` | 3D model karty (líc, rub, hrany) a prohlížeč s tažením, setrvačností, otočením a gyroskopem. Líc a hranu kreslí `foil/`, bez WebGL zůstávají vrstvy z `holo.ts`. Houpání po 9 s dozní a smyčka usne, dokud se karty někdo nedotkne. |
| `src/ui/foil/*` | **Povrch velké karty ve WebGL2** (detail, celá obrazovka, odhalená vzácná karta v balíku a příchod karty ze směny přes `enableFoil`). `finish.ts` = data: která karta má jaký materiál, masku a reliéf (`finishOf`); `shader.ts` = fólie pod inkoustem, reliéf, lak, hrana (pro každou dvojici materiál a reliéf vlastní malý program); `analyse.ts` = maska postavy a textu odhadnutá z obrázku; `pattern.ts` = ražené vzory reverse holo; `renderer.ts` = WebGL; `stage.ts` = jediné plátno a kontext pro celou aplikaci (`drawFoil`), textury, kvalita podle změřeného času snímku, ztráta kontextu. Viz „Povrchy karet“. |
| `src/ui/gyro.ts` | Svolení k náklonu na iPhonu (`askForMotion`): ptá se jednou, z klepnutí na kartu v detailu, odmítnutí si pamatuje v `pokemon-packs:motion`. |
| `public/sw.js` | Service worker: app shell a soubory buildu (`app-<verze>`), data v mezipaměti `card-data` (stale-while-revalidate, nová verze aplikace je znovu nestahuje, jen doplní chybějící sady a obnoví `sets.json`), stránka ze sítě s limitem 3 s, obrázky cache-first přes CORS (opaque odpovědi se neukládají kvůli kvótě). Databáze skeneru má vlastní `card-scan`: adresa nese otisk obsahu (`?v=`, `__SCAN_VERSIONS__` z `vite.config.ts`), stahuje se znovu jen změněný soubor (Pages dá po každém nasazení nový ETag, dřív se denně stahovalo 12,7 MB). Malé obrázky v `card-images` (limit 2000), velké (`_hires`, `/large`, `_in_1000x1000`) v `card-images-large` (limit 150). Řádek `const BUILD = …` při buildu přepíše plugin ve `vite.config.ts` (verze = hash sw.js + názvů souborů), takže se verze mění sama a stará mezipaměť se smaže. `main.ts` pak nabídne „Nová verze – Obnovit“. Rub karty (bez CORS) se jako jediný ukládá i neprůhledný. |

## Data a externí zdroje (co je ověřené)

Ověřováno 12. 10. 2026 z GitHub Actions (sandbox, kde aplikace vznikla, měl na tyto hosty zakázaný přístup):

| Zdroj | Stav |
|---|---|
| `raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data` | funguje, data až po 30th Celebration (září 2026) |
| Obrázky karet `images.pokemontcg.io`, `images.scrydex.com` | 200, CORS `*` |
| Fotky obalů `tcgplayer-cdn.tcgplayer.com/product/{id}_in_1000x1000.jpg` / `_400w.jpg` | 200, CORS `*`; fotky jsou těsně oříznuté (bez bílého okraje), poměr ~0,5–0,55 |
| Rub karty `tcg.pokemon.com/assets/img/global/tcg-card-back-2x.jpg` | 200, **bez CORS** → zobrazí se, ale service worker ho offline neuloží |
| `api.pokemontcg.io/v2/cards` | **nespolehlivé** – střídavě 200 a 500 (projekt přechází na placený Scrydex); aplikace ho od 13. 10. 2026 nepoužívá |
| TCGdex `api.tcgdex.net/v2/en` | funguje, CORS `*`; ceny má pro všech 24 sad z října (všech 4 818 karet; Black Bolt č. 80 po opravě čísla), u 30th Celebration a Classic Collection jen Cardmarket (EUR), TCGplayer zatím chybí |
| `tcgcsv.com` (export katalogu TCGplayer) | funguje, vyžaduje vlastní `User-Agent`; odtud jsou ID produktů v `PACK_PRODUCTS` |

Ověřeno 23. 12. 2026 pro deset nových sad (1 823 karet):

- Všechny karty jdou spárovat s TCGdex a mají cenu v EUR. USD chybí u galerií (TG, GG, SV) a skoro u celé
  Classic Collection z Celebrations.
- Obrázky z TCGdex mají všechny karty kromě zlaté Mew `cel25-25` a 25 reprintů `cel25c-*`; ty zůstaly na Scrydexu.
  Base Set má v TCGdex skeny 1. edice, cena je za tisk, který TCGplayer vede jako běžný (Unlimited).
- pokemon-tcg-data má některé rarity nepoužitelné přímo a `fetch-data.mjs` je opravuje: V/VMAX/… v galeriích mají stejnou
  raritu jako v hlavní sadě (→ „Trainer Gallery VMAX“), pět alt artů Fusion Strike nejde poznat pravidlem (`RARITY_FIXES`),
  zlatá Mew je vedená jako „Rare Holo“, energie Base Set raritu nemají (→ „Basic Energy“) a „Rare Holo“ v Base Set a Evolutions
  se ukládá jako „Holo Rare“ (hit, úroveň efektu 1), aby „Rare Holo“ ze Sword & Shield zůstala obyčejná.
- Machamp z Base Set byl ve skutečnosti jen ve startovním balíčku; ve hře padá, aby šla sada dokončit.

ID sad TCGdex: sv10, sv10.5b, sv10.5w, me01, me02, me02.5, me03, me04, me05, 30th.

**Šance na tah** nejsou oficiální. Jsou to měření TCGplayer a komunitní statistiky, zdroje a poznámky
jsou přímo u každého profilu v `src/odds.ts` a zobrazují se v aplikaci. Odhady: Chaos Rising (SIR, MHR),
Black White Rare (1:1789), část 30th Celebration, celá Delta Reign (průměr éry) a Base Set (holo 1:3 je tradiční údaj,
složení 5 C + 3 U + 2 energie + 1 rare podle jednoho zdroje). Sword & Shield, Celebrations a Evolutions jsou ze souhrnu
Pack Simulator wiki; `olderSets.test.ts` drží čísla ze zdroje zvlášť, při opravě šance změň obojí.

### Přidání nové sady

1. Novou éru přidej do `SERIES`, jednotlivou starší sadu do `EXTRA_SETS` ve `scripts/fetch-data.mjs`
   a spusť `npm run data -- <id sady>` (stáhne i WebP obrázky z TCGdex; bez id by se stáhly všechny sady znovu). Když sada má podsadu prodávanou ve stejných
   balíčcích, přidej ji do `SUBSETS` (galerie s vlastními raritami přes `gallery()`) a do `TCGDEX_IDS` v `src/tcgdexSets.js` kvůli cenám a obrázkům.
2. Zkontroluj rarity proti TCGdex (viz audit v historii: Victini, Archen) a u starších ér skryté rarity
   (alt arty Sword & Shield).
3. Do `PACKS` v `src/odds.ts` přidej profil (sloty, šance, barvy obalu, poznámka, zdroje). Nové rarity přidej do
   `RARITIES` (rank, barva, typ lesku). Standardní sady SV: `standardSlots(svRates({ … aceSpec }))`.
4. Do `PACK_PRODUCTS` v `src/ui/pack.ts` přidej productId „{Sada} Booster Pack“ z
   `https://tcgcsv.com/tcgplayer/3/groups` → `/{groupId}/products` (hlavička `User-Agent`).
5. `npm test` ověří, že každá sada má profil i fotku, každá rarita z profilu v datech existuje a obráceně,
   součty šancí < 1 a tajné karty nemají obyčejnou raritu.

## Nasazení

Workflow `.github/workflows/pages.yml`: test → `npm run prices` (smí selhat) → build → **`npm run e2e`** (Playwright; když selže, nenasadí se a snímky jsou v artefaktu `e2e-shots`) →
artefakt → **deploy na GitHub Pages jen z výchozí větve `main`** (push, denní cron 5:17 UTC kvůli cenám,
ruční spuštění). Předpoklad: *Settings → Pages → Source: GitHub Actions*. Adresa:
https://w3stik.github.io/Pokemon-cards/. Vite má `base: "./"`, takže build funguje v podsložce Pages.

Všechny projektové stránky účtu sdílejí origin `https://w3stik.github.io`, tedy i localStorage,
mezipaměti service workeru a trvalé úložiště. Klíče mají prefix `pokemon-packs:`; nenasazuj druhou
kopii aplikace pod stejný účet, service worker by mazal mezipaměť té druhé (`app-*`).

## Nástrahy (naučené na vlastní kůži)

- **Obrázek karty se nemusí stáhnout** (pomalý signál, výpadek): `cardEl` ho zkouší znovu (`keepLoading`,
  i po události `online`) a mezitím je na kartě číslo a jméno (`.is-waiting`). Dřív zůstala tmavá plocha
  napořád. Karty vyjedou z obalu, až jsou připravené aspoň první tři (`FIRST_IMAGES_LIMIT` v `open.ts`),
  obrázky balíčku z regálu se stahují už při vybrání a `sw.js` zaseknuté spojení utne, když ze serveru 8 s nic nepřijde (`fetchImage`). Pevný limit na
  jeden obrázek na pomalé síti utínal i rozjeté obrázky a stahovaly se dvakrát.
- **`loading="lazy"` musí být nastavené před `src`** (obrázek se stahuje hned po nastavení src). Helper
  `h()` proto nastavuje `loading`/`decoding` jako první. Do 13. 10. 2026 to bylo obráceně a album
  stahovalo všechny obrázky naráz (Ascended Heroes 244 požadavků, viditelné karty čekaly ve frontě).

- Ve skrytém panelu prohlížeče (Claude Browser, headless) CSS animace neběží a snímek zachytí jejich začátek. Pro snímky efektů animace zastav: `document.getAnimations().forEach(a => { a.pause(); a.currentTime = 450 })`.
- **Grafická paměť telefonu**: karta (`.pcard`) nesmí být v klidu 3D vrstva (`will-change`, 3D
  transform) – stovky vrstev v albu vyčerpaly paměť a obrázky se po chvíli kreslily se zpožděním.
  3D natočení a odlesk jen s třídou `is-tilting` (přepíná `enableTilt`); dlaždice alba a přehledu
  mají `content-visibility: auto` (v albu celé dlaždice; výška v `album.css` se počítá ze šířky, při změně řádků pod kartou
  uprav `--rows`, jinak stránka při posouvání poskočí). Service worker promazává mezipaměť obrázků jen jednou za čas.

- **Service worker a nasazení na Pages**: GitHub Pages při nasazení smaže staré soubory buildu a
  index.html drží v HTTP mezipaměti prohlížeče až 10 min. Proto: precache s `cache: "reload"`,
  stránka se ověřuje u serveru (`cache: "no-cache"`), předchozí `app-*` mezipaměť se nemaže
  (otevřená stará stránka najde své soubory) a index.html se při nenačteném skriptu jednou sám
  obnoví. Režim navigace je `request.mode === "navigate"` (12. 10. 2026 tu byla chyba
  `"navigation"` a aplikace po nasazení zůstala na telefonu prázdná).
  Data sad (`card-data`) přežívají nové verze: změněný soubor existující sady se k uživateli dostane
  až při dalším načtení (stale-while-revalidate). Při zásadní změně dat (jiná id karet) mezipaměť
  přejmenuj (`DATA_CACHE`), aby se stáhla znovu, a starou smaž v `activate`.

- `navigation()` v `sw.js` staženou stránku **neukládá**: patřila by k verzi, jejíž soubory se ještě nestáhly, a po přerušené
  aktualizaci by aplikace bez připojení zůstala prázdná. Ukládá ji jen `install`, proto je index.html v hashi verze (`vite.config.ts`).

- **TCGdex má GeoDNS**: z Evropy `api.tcgdex.net` vede na 51.255.35.48, z USA (runnery GitHub Actions)
  na 142.44.242.175 a servery nemají stejná data – 12. 10. 2026 americký neměl ceny 30th Celebration.
  `fetch-prices.mjs` proto karty bez ceny zkouší na adrese, kterou DNS-over-HTTPS vrátí pro evropskou
  podsíť. Dotaz na konkrétní IP potřebuje vlastní `https.Agent`, jinak keep-alive použije staré spojení.

- **3D v CSS**: přidané roviny uvnitř `preserve-3d` (např. „jádro“ karty mezi lícem a rubem) se
  v balíčku karet protínaly s ostatními kartami a vykukovaly jako světlé obdélníky. Proto karty
  v balíčku při otevírání **nemají hranu**; hrany má jen samostatná karta v prohlížeči (`card3d.ts`).
- Boky balíčku berou barvu z okraje fotky (`background: var(--art) … / 4000% 100%`), ne z barev sady –
  jinak při pohupování svítí barevné pruhy. Boky se k zataveným okrajům zaoblují (`clip-path: inset(… round 999px)`).
- Odtrhávací pruh a zbytek obalu jsou dvě kopie stejné fotky s `clip-path`; pruh má malý přesah,
  jinak je mezi díly vlasová spára. Pruh leží o 0,5 px před zbytkem: ve stejné rovině překryv
  při otáčení přeblikával (z-fighting).
- Barvy rubu balíčku z fotky obalu nejdou: převládá žluté logo Pokémon a barvy postav (zkoušeno
  průměrem, histogramem odstínů i okraji fotky). Proto se berou z profilu sady (`colors` v `odds.ts`).
- CDN TCGplayeru posílá `Vary: Origin` jen na požadavky s Origin: kopie z HTTP mezipaměti bez CORS
  pak rozbije načtení s `crossOrigin` (WebGL textura). Service worker při selhání CORS zkusí `cache: "reload"`.
- (CSS balíček, dnes jen záloha bez WebGL a malé balíčky v obchodě/regálu) Točení balíčku: při tažení (`is-dragging`) jen `rotateY(var(--spin))`, bez náklonu podle prstu;
  náklon z gyroskopu je vyhlazený (`holo.ts`) a přechod bez pružného dokmitu – jinak se balíček
  klepal. Boky má i trhací pruh, jinak se z boku „roztrojil“ (oddělené hrany přední a zadní strany).
- Na 3D prvky balíčku nedávej `filter` (ztmavení boků je vrstva gradientu) – Chrome je pak při otáčení
  překresluje a problikávají.
- `calc(var(--x) / 1deg)` (dělení jednotkou) starší prohlížeče neumí – nepoužívat.
- `filter`/`box-shadow` na ploše s `clip-path` se ořízne; zvýraznění dávej na nadřazený prvek.
- Zvýraznění řezu (`.pack3d__cut`) má `box-shadow` – při nulové délce musí mít `opacity: 0`, jinak svítí tečka.
- Animace s `animation-delay` měněnou za běhu nejdou spolehlivě „zmrazit“ pro snímek; v testech
  raději animaci vypni (`animation: none`) a nastav stav natvrdo.
- **Otáčení karty v balíku** (`flip-reveal`, `charge` v `reveal.css`): `translate` musí být před `rotateY` – po
  otočení o 180° míří `translateZ` dozadu a karta se zabořila do karet pod sebou (v god packu jich je devět).
  Při otáčení míří okraj karty dozadu až o půl šířky (~150 px), proto se karta zvedá o 165 px × sin úhlu;
  snímky jsou spočítané předem, časování lineární (pružný přeskok by ji na konci zatlačil pod balík).
- **Ladění zvuků**: zvuk nejde ověřit poslechem v CI ani skrytém prohlížeči. `createEngine` funguje nad
  `OfflineAudioContext` (bez třetího argumentu hraje jen syntézu, bez nahrávek): vykreslit `SOUNDS.*` a měřit špičku
  a krátkodobou hlasitost (RMS v oknech 300 ms). Stav 22. 12. 2026: odhození −37 dB, roztržení −25, nabití
  −25 až −22 (úrovně 2–4), odhalení −29 (běžná) až −16 (zlatá), god pack −16, špička nejvýš −4 dB. Reproduktory telefonu
  nehrají pod ~200 Hz, hloubky proto potřebují alikvoty.
- Uzel `GainNode` začíná na hodnotě 1: před obálkou nastav `gain.value = 0`, jinak zvuk náhodně lupne.
- **Halo kolem karty**: zvětšený `box-shadow` ukáže tvrdý obrys, pokud rozšíření není aspoň tak velké jako rozmazání
  a prvek není o stejný kus menší.
- Vodorovné ořezání odletujících karet dělá `#view:has(.stage)`, ne `.stage`.
- Pozadí stránky (`--ground`) patří jen na `html`. Písmo Archivo je v `public/fonts` a musí být i v seznamu v `public/sw.js`, build ho tam sám nepřidá. `archivo-cs` má jen česká a slovenská písmena (a ō); když data přinesou jiné, ohlásí to `styles/fonts.test.ts`.
- Otočený nebo posunutý prvek přes celou šířku natáhne stránku, i když ho `clip-path` ořízne (proto je odtržený kus pruhu jen tak široký, jak daleko je trhlina).
- Playwright `page.route` vypíná mezipaměť prohlížeče: obrázky na snímcích problikávají prázdné, ve skutečnosti ne.
- **Model balíčku (WebGL)**: uniformy sdílené vertex a fragment shaderem musí mít stejnou přesnost; fragment shader bez
  highp by se nesestavil, proto má ohyb pruhu vlastní uniformy `uBend*` (fragment používá `uCut`, `uDir`). V zatavených
  okrajích a v horním pruhu leží přední a zadní stěna na sobě (tloušťka 0): o pořadí rozhodovalo vykreslení a zezadu
  (i u přeloženého pruhu) vyhrával šedý vnitřek místo potisku. Fragment shader proto rub stěny (`!gl_FrontFacing`)
  zahodí, kde je tloušťka ~0 (`vThick`); stříbrný vnitřek se kreslí jen tam, kde má obal tloušťku. Ve skrytém panelu prohlížeče neběží requestAnimationFrame: snímek animace roztržení
  jde udělat jen s podvrženým časem (`performance.now` a `requestAnimationFrame` vrací pevnou hodnotu) a s prodlouženou
  pojistkou `sleep(2600)` v `open.ts`.
- `setIdOfCard` vrací předponu id karty: u podsad je to `me55c`, ale karty podsady jsou v souboru hlavní sady
  (`me55.json`, `me55c.json` neexistuje a server místo něj vrátí index.html → „Unexpected token '<'“). Karty načítej
  podle sady balíčku (`record.setId`) nebo `setOfCard`; ceny (`prices.json`) jsou naopak po předponách, tam `setIdOfCard` sedí.
- Seznamy, které po načtení cen překreslují celé prvky, dělaly e2e nestabilní (klepnutí trefilo odkaz, který mezitím
  zmizel). Album a Síň slávy proto ceny doplňují do hotových prvků; celé překreslení jen při řazení podle ceny.
- E2e v CI: neúspěšné kontroly a pády vypisuje jako anotace GitHubu (`::error`), ty jdou přečíst bez přihlášení
  přes API (`/repos/W3stik/Pokemon-cards/check-runs/{job}/annotations`); logy vyžadují přihlášení. Při pádu je
  v `e2e-shots/x-pad.png` snímek a v hlášce adresa a začátek textu stránky.
- Esc a Tab v celoobrazovkovém prohlížeči se zachytávají ve fázi capture, aby nezavřely detail pod ním
  (Tab by jinak focus trap detailu přesunul zpět do detailu).
- Okno zavřené jinak než Zpět volá `history.back()`; ten je asynchronní a jeho popstate se nesmí
  brát jako Zpět dalšího okna (`ownBacks` v `history.ts`). Id záznamu obsahuje `performance.timeOrigin`,
  po obnovení stránky s otevřeným oknem by se jinak id opakovala.

## Povrchy karet

Povrch vybírá `finishOf(card, variant)` podle éry sady, rarity a druhu karty; nová rarita potřebuje řádek v `BY_RARITY`
(hlídá test přes všechny karty všech sad). V klidu má karta vypadat jako čistý tisk, fólie ožívá až s náklonem (`uLive`);
nic se nehýbe podle hodin. Tmavý inkoust fólii zakrývá, bílá místa ji pouštějí nejvíc.
Skládání je dvojí: `film` (jemné pruhy se k potisku přičtou) a kov (ostatní; světlo inkoustem násobí). Kov nikdy nesčítej
s ztmaveným potiskem: průměr mnoha odlesků je šedý a přes kartu vznikne závoj. Mimo odlesk má barva být sytější, ne šedší.

Vzor z vloček, hvězd nebo čárek sám nestačí: v každé poloze svítí jen pár zrnek a fólie vypadá jako obyčejný tisk. Kovová
fólie proto potřebuje i široký odlesk, který s náklonem putuje po kartě a vzor v sobě rozsvítí (`sweep()` v `shader.ts`,
používá ho `starburst`, `confetti`, `stardust` a `fireworks`; ostatní mají vlastní pás). Příznak `golden` barví dozlatova jen
zlatý potisk (`M_GOLD`, `M_STARDUST`), jinak by zežloutla i ilustrace.

Co je odhad, ne ověřený údaj:
- Tera a Mega ex se poznají podle `subtypes`, éra podle sady. Maska postavy a textu se počítá z obrázku, skutečné masky nemáme.
- Reliéf Futuristic Rare, velikost kosočtverců ACE SPEC, hvězdy Retro Secret Rare, reverse holo Ascended Heroes (symbol energie),
  Classic Collection `me55c` (doložená je jen Lugia).
- Reprinty (`cel25c`, `me55c`) mají okno obrázku jen přibližně, výjimky jsou ve `finish.ts` (`OLD_TRAINERS`, `FULL_REPRINTS`).

Nástrahy:
- Rub karty nemá CORS hlavičku, texturou být nemůže. Zůstává prvkem v DOM a jeho perspektiva musí sedět s WebGL
  (`--eye`, `--depth` ve `viewer.css` a oko 330 mm v shaderu).
- Prvek s kreslenou fólií má třídu `is-foil`, ta schová vrstvy CSS. Při ztrátě kontextu třída zmizí a karta zůstane vidět.
- Příprava karty (`analysis`, vzor) trvá na telefonu desítky ms, proto běží po krocích; najednou by listování škubalo.
- Shader se překládá stovky ms, vždy jen asynchronně, do té doby je vidět verze z CSS.

## Konvence

- Commit zprávy anglicky (rozkazovací věta v předmětu, tělo vysvětluje proč). Před commitem
  `npm test && npm run build`. Neměň víc, než úkol vyžaduje; nepřidávej závislosti bez důvodu.

- Komentáře česky. Texty UI a hlášky jen přes slovníky `src/i18n/cs.ts` + `en.ts` (nový text do obou); názvy rarit, sad a karet anglicky (oficiální). E2e běží s jazykem prohlížeče `cs-CZ` a krátce i `en-US` (bez nastaveného jazyka by Playwright převzal jazyk systému a v CI by byla aplikace anglicky).
- Stav hry měň jen přes funkce ze `store.ts` (ukládají a volají posluchače). Při nekompatibilní
  změně schématu zvyš verzi klíče a doplň migraci (`load()` dnes doplňuje chybějící pole z `empty()`).
- Žádné reklamy ani zpoplatnění: obrázky a jména patří Nintendo / The Pokémon Company; projekt je
  soukromý fanouškovský (upozornění v `README.md` a v sekci Více).

## Nápady na další práci (neudělané)

Seřazeno podle přínosu:

1. Statistiky nejlepších tahů a historie hodnoty sbírky; skóre master setu i v přehledu sad.
2. Skener: vyzkoušet a doladit na skutečných fotkách (prahy v `scan.ts`), japonské karty (TCGdex k nim skoro nemá obrázky – je potřeba jiný zdroj), rozpoznání v Web Workeru (teď blokuje hlavní vlákno ~0,2 s na snímek na počítači), záloha přes AI pro nejisté karty (potřebuje server a placený klíč).
3. Účty: obnova hesla (dnes nejde, účty nemají e-mail); Supabase je zapnutý (projekt `jgrbyjjcuqgmazlruxak`, URL a publishable klíč v `src/cloudConfig.ts`).
4. Další starší sady (Hidden Fates, Astral Radiance s Trainer Gallery, Jungle, Fossil, Neo…; u nejstarších nejsou změřené šance) / automatická kontrola nových sad v CI (nová sada bez profilu v `PACKS` použije `DEFAULT_PACK`).
5. Regál (`#/pick`) na telefonu na šířku: balíčky jsou zčásti pod lištou, musí se posouvat (otevírání už se vejde celé).
