export interface ParsedPrice {
  eur?: number;
  eurReverse?: number;
  usd?: number;
  usdReverse?: number;
}

export function parseTcgdexPricing(pricing: unknown): ParsedPrice;

export interface PriceAverages {
  eur7?: number;
  eur30?: number;
  eurReverse7?: number;
  eurReverse30?: number;
}

export function parseTcgdexAverages(pricing: unknown): PriceAverages;
