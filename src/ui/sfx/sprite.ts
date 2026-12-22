// Vygenerováno skriptem scripts/build-sfx.mjs, neupravovat ručně.

/** Kde v souboru leží značka pro srovnání zpoždění kodeku (s). */
export const MARK = 0.1;

/** Soubory v public/sfx a v nich zvuky: [začátek, délka] ve vteřinách. */
export const SPRITES: readonly { file: string; at: Record<string, readonly [number, number]> }[] = [
  {
    file: "cards-1.aac",
    at: {
      swipe0: [0.35, 0.32],
      swipe1: [0.79, 0.32],
      swipe2: [1.23, 0.32],
      swipe3: [1.67, 0.32],
      swipe4: [2.11, 0.32],
      swipe5: [2.55, 0.32],
      swipe6: [2.99, 0.32],
      swipe7: [3.43, 0.32],
      deal: [3.87, 1],
      flip: [4.99, 0.55],
      tear0: [5.66, 1.15],
      tear1: [6.93, 1.15],
      tear2: [8.2, 1.15],
      rip0: [9.47, 0.2],
      rip1: [9.79, 0.2],
      rip2: [10.11, 0.2],
      rip3: [10.43, 0.2],
      rip4: [10.75, 0.2],
      rip5: [11.07, 0.2],
      rip6: [11.39, 0.2],
      rip7: [11.71, 0.2],
      rip8: [12.03, 0.2],
      rip9: [12.35, 0.2],
      pick: [12.67, 0.45],
      added: [13.24, 1.7],
    },
  },
  {
    file: "music-1.aac",
    at: {
      hit0: [0.35, 1.6],
      hit1: [2.07, 2.6],
      hit2: [4.79, 3.6],
      hit3: [8.51, 4.8],
      hit4: [13.43, 6.2],
      god: [19.75, 8.8],
      swell1: [28.67, 1.2],
      swell2: [29.99, 1.2],
      swell3: [31.31, 1.2],
      swell4: [32.63, 1.2],
    },
  },
];
