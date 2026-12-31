# Booster Lab – simulátor otevírání balíčků Pokémon TCG

Webová aplikace (PWA), která jde nainstalovat na Android i Windows. Obsahuje skutečné sady
a karty Pokémon TCG, šance na tah podle reálných měření a tržní ceny karet.

## Co umí

- **Obchod**: 34 sad – celá éra Mega Evolution (včetně Delta Reign) a Scarlet & Violet, ze Sword & Shield Crown Zenith,
  Silver Tempest, Lost Origin, Brilliant Stars, Fusion Strike, Celebrations, Evolving Skies a Shining Fates, k tomu Evolutions (XY)
  a Base Set z roku 1999. Jsou roztříděné podle éry (stejně jako balíčky v inventáři a sady v albu), vše zdarma. Jednotlivý balíček si vybíráš z **regálu s 10 balíčky**
  (obsah každého je určený předem a regál se uloží, takže obnovení stránky nic nepřelosuje; za vzatý balíček
  přijde na regál nový). Po deseti nebo jako booster box (36) se balíčky berou naslepo.
  U každé sady je tabulka **šancí na tah** se složením balíčku a odkazy na zdroje; kde šance nejsou změřené
  (Delta Reign, Base Set), je to u nich napsané. Balíčky mají skutečné složení: Base Set 11 karet bez reverse holo,
  Celebrations 4 karty. Karty Trainer Gallery, Galarian Gallery a Shiny Vault padají ve svých sadách místo reverse holo.
  Ascended Heroes má navíc **god pack** (1 : 500): balíček, ve kterém je všech 10 karet vzácných
  (Illustration Rare, full arty, Special Illustration Rare, výjimečně Mega Hyper Rare).
  <details><summary>Spoiler: tajný náznak</summary>
  Balíček na regálu, ve kterém je Special Illustration Rare nebo vzácnější karta, jednou za čas
  nenápadně problikne jiskřičkou. Zlatá = SIR, duhová a častější = zlatá karta,
  Black White Rare apod. (<code>shelfHint</code> v <code>src/views/pick.ts</code>).
  </details>
- **Skutečné obaly a rub karet**: fotky booster packů každé sady (katalog TCGplayer) a oficiální rub
  karty Pokémon TCG. Když se obrázek nenačte, použije se náhradní potisk.
- **Otevírání ve 3D**: balíček má přední a zadní stranu i boky, pohupuje se a naklání podle prstu, myši
  nebo náklonu telefonu; tažením ho jde otočit. Roztrhneš ho tažením přes horní okraj (nebo klepnutím),
  horní pruh odletí a karty vyjedou z obalu, který pak sjede dolů. Horní kartu chytíš prstem (drží se
  tam, kde jsi ji chytil) a švihem nebo tahem ji odhodíš, klepnutí ji odhodí do strany. Když je pod ní
  vzácná karta, prosvítá zpoza balíku barva její rarity; když se dostane nahoru, vybuchnou efekty, které
  sílí s raritou (tlaková vlna, hvězdičky, paprsky, u SIR ztmavení a nápis, u zlatých karet zlatý déšť
  a otřes). Už při vyjíždění karet z obalu vyšlehne z balíčku světlo v barvě nejvzácnější karty, nahoře
  se sčítá hodnota odhalených karet a podržením horní karty si ji prohlédneš ve 3D. Jde i otevřít bez
  animace nebo všechny balíčky naráz. Na počítači jde všechno i klávesnicí (Enter / mezerník).
- **Holo efekty**: lesk podle rarity (holo, duhový, zlatý, Black White) a reverse holo včetně vzorů
  Poké Ball / Master Ball. Reaguje na myš, prst i náklon telefonu.
  Velká karta má povrch podle skutečné fólie své sady a rarity, v klidu vypadá jako čistý tisk.
- **Album**: přehled všech sad se skóre a mapkou, která ukazuje, co máš. V albu sady má každá karta své místo,
  chybějící je díra s jejím číslem. Filtry (mám / chybí / duplikáty, rarita), hledání podle jména i čísla a řazení.
  Tlačítko **Master set** dá místo každému provedení karty, které může z balíčku padnout (reverse holo, Poké Ball, Master Ball).
- **Směna duplikátů**: chybějící kartu dostaneš za přebytečné kusy. Duplikáty se počítají za polovinu tržní
  ceny a poslední kus ti vždycky zůstane.
- **Vitrína**: stránka s devíti místy pro oblíbené karty z balíčků i skutečné.
- **3D prohlížeč karty** (z alba i z přehledu otevřeného balíčku): karta s lícem, oficiálním rubem a hranou,
  kterou otáčíš tažením do všech stran, švihem ji roztočíš, dvojklikem / „Otočit“ obrátíš na rub; lesk
  se mění podle natočení a na telefonu karta reaguje i na náklon. Jde zobrazit přes celou obrazovku.
  Dlaždice v albu se naklánějí pod kurzorem.
- **Detail karty**: 3D náhled s holo efektem, počty podle provedení a duplikáty, datum prvního získání
  a ceny z Cardmarket (EUR) a TCGplayer (USD) s odkazy.
- **Statistiky a Síň slávy**: měřák štěstí (kolik vzácných karet ti padlo proti očekávání) a natrvalo
  uložené god packy, které jde kdykoli znovu „otevřít“ – celé roztržení i odhalení, jen bez nových karet.
- **Hodnota sbírky** podle aktuálních cen, **záloha** sbírky do souboru a obnovení na jiném zařízení.
- **Moje karty** (druhý režim, přepínač nahoře): skener skutečných karet a jejich album s cenami.
  Skener ukáže kameru přes celou obrazovku, kartu zarovnáš do rámečku a aplikace ji sama pozná a přidá
  (zná asi 20 100 anglických karet ze 157 sad; data skeneru, zhruba 12 MB, se stáhnou při prvním otevření).
  Vše běží v telefonu, fotky se nikam neposílají. Karty se stejným obrázkem ve více sadách a nejisté
  karty nabídne k výběru. Normální / reverse holo z fotky poznat nejde, proto je na obrazovce přepínač.
  Album ukazuje ceny z Cardmarketu a TCGplayeru, celkovou hodnotu a pohyb cen proti průměru za 30 dní; ukládá
  se k účtu jako zbytek sbírky. Kartu jde přidat i ručně podle jména nebo čísla. Přepínač Sady ukáže, co ti
  ve které sadě chybí, a seznam chybějících zkopíruje.
- **Účet jménem a heslem**: aplikace začíná přihlašovací obrazovkou (přihlášení / nový účet), bez účtu
  se dál nejde. Sbírka se ukládá k účtu a sama se synchronizuje mezi zařízeními (v prohlížeči zůstává
  kopie, takže hra jede i offline). V sekci Více jde změnit heslo, odhlásit se i smazat účet. Když se na
  stejném zařízení přihlásí jiný hráč, uvidí jen svou sbírku. Zapomenuté heslo obnovit nejde (účty nemají e-mail).
- Funguje **offline**: data sad jsou součástí aplikace, obrázky karet se po prvním zobrazení ukládají.
- **Čeština a angličtina** podle jazyka zařízení (slovenština dostane češtinu), v sekci Více jde jazyk zvolit ručně.

## Spuštění

Potřebuješ Node.js 20+.

```bash
npm install
npm run dev        # vývojový server na http://localhost:5173
npm test           # testy (generátor balíčků, šance, sbírka, ceny)
npm run build      # produkční build do dist/
npm run preview    # náhled buildu (včetně service workeru)
npm run e2e        # automatický průchod aplikací v Chromiu (po buildu; poprvé npx playwright install chromium)
npm run data -- me6 base1       # stáhne jen vyjmenované sady (bez argumentů všechny)
npm run scan-db -- me06         # přidá do databáze skeneru nové sady (id podle TCGdex)
npm run scan-db                 # vyrobí databázi skeneru celou znovu (stáhne asi 400 MB obrázků do .scan-cache)
npm run scan-eval  # změří úspěšnost skeneru na simulovaných fotkách
```

### Účty (Supabase, volitelné)

Bez nastavení se účty v aplikaci vůbec neukazují a hraje se bez přihlášení jen v prohlížeči. Zapnutí:

1. Založ projekt na [supabase.com](https://supabase.com) (zdarma).
2. *Authentication → Sign In / Providers → Email*: nech zapnuté, **vypni „Confirm email“**
   (hráči zadávají jen jméno, aplikace z něj vyrobí adresu `jmeno@w3stik.github.io`, na kterou nic nechodí).
3. *SQL Editor*: spusť celý soubor [`supabase/schema.sql`](supabase/schema.sql) (tabulka sbírek a pravidla,
   že každý vidí jen svou).
4. *Project Settings → API*: zkopíruj **Project URL** a **anon / publishable** klíč do `src/cloudConfig.ts`.
   Ten klíč je veřejný a smí být v kódu; tajný `service_role` klíč tam nikdy nedávej.

### Instalace jako aplikace

Aplikace musí běžet přes HTTPS (nebo na `localhost`). Nejjednodušší je GitHub Pages:
v repozitáři zapni **Settings → Pages → Source: GitHub Actions**. Workflow
`.github/workflows/pages.yml` ji pak nasadí po každém pushi do větve `main` a každé ráno
s čerstvými cenami, případně ji spustíš ručně (Actions → pages → Run workflow).
Adresa bude https://w3stik.github.io/Pokemon-cards/.

- **Android (Chrome)**: otevři adresu → menu ⋮ → *Přidat na plochu / Instalovat aplikaci*.
- **Windows (Edge / Chrome)**: ikona instalace v adresním řádku → *Instalovat*.

## Data

| Co | Odkud | Kdy se aktualizuje |
|---|---|---|
| Sady a karty | [PokemonTCG/pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data) (stejná data jako Pokémon TCG API) | při spuštění `npm run data` |
| Obrázky karet | CDN Pokémon TCG API / Scrydex | načítají se za běhu |
| Fotky obalů | CDN TCGplayer (ID produktů „Booster Pack“ v `src/ui/pack.ts`, z exportu katalogu na [tcgcsv.com](https://tcgcsv.com)) | načítají se za běhu |
| Rub karty | tcg.pokemon.com | načítá se za běhu |
| Ceny | [TCGdex](https://tcgdex.dev) (Cardmarket + TCGplayer) přibalené při buildu (`npm run prices`, CI denně); v detailu karty živě z TCGdex | build + detail karty |
| Šance na tah | TCGplayer Authentication Center a komunitní statistiky, viz `src/odds.ts` | ručně |

`npm run data` stáhne všechny booster sady ér v `SERIES` a vybrané starší sady z `EXTRA_SETS` (`scripts/fetch-data.mjs`). Podsady
(*Classic Collection* z 30th Celebration a Celebrations, Trainer Gallery, Galarian Gallery, Shiny Vault) jsou sloučené do své
hlavní sady, protože padají ve stejných balíčcích.
Pro novou sadu je potřeba doplnit profil balíčku do `src/odds.ts`, jinak se použijí průměrné šance
éry Mega Evolution. Test `npm test` ověří, že každá rarita v profilu v datech sady existuje.

### Jak se losuje balíček

Každý slot balíčku (`src/odds.ts`) má výchozí raritu a seznam vzácných výsledků se šancí na balíček.
Například standardní balíček Scarlet & Violet / Mega Evolution: 4× Common, 3× Uncommon, reverse holo,
druhý reverse holo slot (může být Illustration Rare, SIR nebo zlatá karta) a Rare slot (Rare, Double Rare,
Ultra Rare). Konkrétní karta se pak vybírá rovnoměrně ze všech karet dané rarity (jen reprinty v Celebrations mají různou
váhu, protože tak byly naměřené).
Pokémon šance oficiálně nezveřejňuje, jde o naměřené průměry. U novějších sad a vzácností
s malým vzorkem (Black White Rare, Chaos Rising, Delta Reign) jsou to odhady, u Base Set tradičně uváděná hodnota; poznámka u sady to uvádí.

## Struktura

```
.
├── public/data/        karty a sady (JSON, generuje scripts/fetch-data.mjs)
├── public/sw.js        service worker (offline, cache obrázků)
├── src/odds.ts         rarity, složení balíčků, šance a zdroje
├── src/pack.ts         generátor balíčků (+ pack.test.ts)
├── src/store.ts        sbírka a neotevřené balíčky v localStorage
├── src/storage.ts      trvalé úložiště a připomínka zálohy
├── src/scan/           rozpoznání karty ze snímku (otisk, přiložení, databáze)
├── src/cloud.ts        účty a sbírka v Supabase (src/cloudConfig.ts, supabase/schema.sql)
├── src/sync.ts         synchronizace sbírky s účtem
├── src/prices.ts       ceny z TCGdex
└── src/views/          obchod, regál, otevírání, album, detail karty, nastavení
```

## Upozornění

Neoficiální fanouškovský projekt pro soukromé použití, bez reklam a bez prodeje. Pokémon,
názvy karet a ilustrace patří společnostem Nintendo, Creatures, GAME FREAK a The Pokémon Company.
Aplikaci proto nepublikuj do obchodů s aplikacemi a nezpeněžuj ji.

Zvuky jsou smíchané z volně licencovaných nahrávek (CC0): karty od Kenneyho (Kenney.nl), fólie od Josepha
Sardina (BigSoundBank.com), klavír, harfa a smyčce z VSCO 2 Community Edition. Podrobnosti jsou v
`public/sfx/CREDITS.md`.
