# Vzhled: sběratelský seznam

Kostrou aplikace je seznam karet sady, jaký si sběratelé odškrtávají. Každá karta má číslo a své
místo; co chybí, je vidět jako díra. Přehled všech dílů vykreslíš z `src/ui/kit`, hotová obrazovka je
obchod (`src/views/shop.ts`).

## Zásady

1. **Číslo je hlavní hlas.** Velké, těžké, z jedné rodiny písma; šířka podle počtu číslic. Číslo vždy něco
   znamená (číslo karty, skóre, cena). Pořadová čísla na ozdobu nepoužívej. Číslo chybějící karty je jen
   popiska uprostřed díry: vedle karet, které hráč má, ustoupí.
2. **Karty a balíčky jsou věci, zbytek je podklad.** Zaoblení karty a stín mají jen ony. Text a ovládání
   leží přímo na podkladu, ne v rámečcích a panelech.
3. **Jedna výrazná barva na obrazovku.** `--key` je pro hlavní akci, kapsu s balíčkem, aktivní záložku a to, co
   je nové. Nic jiného žluté být nemá.
4. **Otevírá se samotný balíček.** Obal s kapsou a nápisem pod sebou je doma a klepnutí kamkoli na něj ho otevře;
   volně ležící obal se teprve bere. Nic jiného kapsu nemá.
5. **Barva nikdy nenese význam sama.** Vzácnost je tvar, „nová“ a „chybí“ je i slovo nebo díra.
6. **Světlo patří otevírání a odhalení.** Ostatní obrazovky nezáří.

## Barvy

Paletu počítá `src/ui/theme.ts` ze dvou barev obalu (`PackProfile.colors`). Nová sada nepotřebuje nic
navíc; když barvy obalu nesedí, přidej ji do `OVERRIDES`. Test hlídá kontrast 4,5 : 1 u všech sad.

| Proměnná | Na co |
|---|---|
| `--ground` | podklad obrazovky a oken |
| `--hole` | díra po kartě, pole k psaní, drážka přepínače, lišty dole |
| `--raise` | tlačítka |
| `--ink`, `--soft` | hlavní a vedlejší text |
| `--gap` | číslo a obrys toho, co chybí (jen na `--ground` a `--hole`) |
| `--key`, `--key-ink` | výrazná barva a text na ní |
| `--good`, `--danger` | cena nahoru, chyba a mazání |

`setTheme(setId)` zabarví stránku, bez id je neutrální. Prvek s vlastní sadou má třídu `themed` a
`style: setStyle(setId)`. Velikosti písma jsou `--fs-*`.

## Písmo a tvar

Archivo (šířka 62–125 %, tloušťka 400–900) ze souborů aplikace, nikdy z cizí adresy. Role: `h1`/`.t-hero`,
`h2`/`.t-head`, `h3`/`.t-name`, `.t-fig` (částka), běžný text, `.t-note`. Nic pod 12 px, pole k psaní 16 px.
Zaoblení: `--r-card` (jen karta a její místo), `--r-ctl` (ovládání), `--r-sheet` (okno). Jediný stín: `--lie`.

## Rozvržení

Telefon od 360 px, okraj `--gutter`. Od 900 px je navigace vlevo a obsah má využít šířku: dva sloupce, víc
karet v řadě, ne jen roztažený telefon. Výšky lišt ber z `--topbar-h` a `--tabbar-h` (na počítači 0).
Hlášky (`toast`) leží v horní liště vedle přepínače režimu a okna začínají až pod ní, proto nic nezakryjí.
Dotyková plocha je aspoň 44 px. Každý pohyb musí obstát i s omezením pohybu v systému.

## Díly (`import { … } from "../ui/kit"`)

| Díl | Funkce | Poznámka |
|---|---|---|
| Číslo, místo karty | `num(3)`, `numberSlot(3, "Pikachu")` | místo je díra ve tvaru karty; volné místo ve vitríně má místo čísla plus |
| Dlaždice | `cardTile(card, { count, variant, fresh, price, large, onclick })` | do `.card-grid`; `count: 0` = chybí; `isLarge(card)` = vzácná |
| Vzácnost | `rarityMark(rarity, owned)` | velikost podle písma; nová rarita potřebuje kresbu v `rarity.ts` |
| Skóre | `score(159, 295)` | velikost dává `font-size` |
| Stojan | `standView(…)` z `views/showcaseStand` | jen ve vitríně: jediné místo, kde smí být za kartou obrázek (krytí 34 %) nebo velké číslo |
| Postup | `progress(159, 295)` | klidná čára pod skóre v seznamech sad a v nabídce obchodu |
| Mapa sady | `setMap(set, { owned, fresh })` → `{ el, update }` | rozteč dává `--pitch`; pořadí karet z `ownedPositions(setId)` nebo `positions(setId, has)`; jen tam, kde jde o jednu sadu (album sady, přehled po otevření, směna), v seznamu by víc map pod sebou dělalo šum |
| Ceny | `pricePair()` → `{ el, show }` | hodnoty doplň do hotového prvku, nepřekresluj |
| Přepínač | `segment(label, options, value, onchange)` | 2–4 volby |
| Spojená tlačítka | `buttonGroup(label, …)` | spřízněné akce |
| Filtry | `filterButton({ groups, active, result, reset })` → `{ el, update }` | jedno tlačítko, volby v okně |
| Hlavní akce | `actionBar(…)` | poslední prvek obrazovky, přímo v `root` |
| Balíček v kapse | `packPocket({ pack, label, onopen, caption })` → `{ el, update }` | obal i popis jsou jedno tlačítko; výšku kapsy a mezeru nad ní dává `--lip` a `--drop`, obal kapsa nikdy nezakrývá; bez nápisu leží obal volně |
| Řada balíčků | `packRow(sets, start, { href, onpick })` z `ui/packRow` | jen nahoře v obchodě: vybraný balíček uprostřed, sousední vykukují; stránka převezme jeho barvy |
| Otevřít balíček | `openButton({ label, note, onopen })` → `{ el, update }` | velké hlavní tlačítko do nabídky a do `actionBar` |
| Nadpis podstránky | `titleRow(href, "Zpět na…", nadpis, …konec)` z `ui/parts` | jeden řádek se šipkou zpět |
| Prázdno | `emptyState("album" \| "cards" \| "packs", text, akce)` z `ui/parts` | díry na karty nebo na balíček |

```ts
const price = h("span"); // doplní se, až se ceny načtou
const map = setMap(set);
void ownedPositions(set.id).then((owned) => map.update({ owned }));

root.append(
  h("h1", null, set.name),
  score(owned, set.total),
  map.el,
  h("div", { class: "card-grid" }, cardTile(card, { count: 2, price, large: isLarge(card), onclick: open })),
  actionBar(
    openButton({ label: t.kit.openNext, note: t.kit.left(left), onopen: next }).el,
    h("a", { class: "btn", href: `#/album/${set.id}` }, t.common.toAlbum),
  ),
);
```

Mapa sady je obrázek: žádná plocha, rámeček ani odkaz kolem ní. Klepnout jde na jméno nebo tlačítko vedle.

## Zakázané

- záře a rozmazané skvrny na pozadí, přechody v textu, `backdrop-filter`, velké rozmazání
- panely a karty s obsahem v rámečku, tenké linky mezi vším, barevný proužek na kraji
- pilulky a kulatá tlačítka, štítky přes obrázek karty
- nápisy verzálkami s proloženými písmeny, údaje spojené tečkou uprostřed řádku, šipky za odkazy, emoji
- písmo a znaky, které napodobují logo Pokémon, symboly energií nebo etikety gradingových firem
- barvy zapsané přímo v CSS obrazovky, další stín nebo další zaoblení
