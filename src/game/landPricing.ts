export const CHZ_DECIMAL_PLACES = 6;
export const CHZ_UNITS_PER_TOKEN = 10 ** CHZ_DECIMAL_PLACES;
export const DEFAULT_LAND_PRICE_PER_M2_UNITS = 10; // 0.00001 CHZ/m²
const WORLD_LAND_AREA_M2 = 148_940_000_000_000;
const WORLD_LAND_PRICE_CHZ = 1_000_000;

export interface LandPricing {
  readonly pricePerM2Units: number;
  readonly regionM2PerChz?: number;
}

const defaultPricing: LandPricing = {
  pricePerM2Units: DEFAULT_LAND_PRICE_PER_M2_UNITS,
  regionM2PerChz: WORLD_LAND_AREA_M2 / WORLD_LAND_PRICE_CHZ,
};

export function getLandPricing(): LandPricing {
  return defaultPricing;
}

function regionQuoteUnits(areaM2: bigint, divisor: bigint) {
  return (areaM2 * BigInt(CHZ_UNITS_PER_TOKEN) + divisor - 1n) / divisor;
}

export function getLandPriceUnits(areaM2: number, pricing = getLandPricing(), regionId?: string): number {
  if (!Number.isSafeInteger(areaM2) || areaM2 < 0) return NaN;
  const regionM2PerChz = pricing.regionM2PerChz;
  if (regionId && regionM2PerChz !== undefined) {
    if (!Number.isSafeInteger(regionM2PerChz) || regionM2PerChz <= 0) return NaN;
    // Round up only to the smallest CHZ unit used for purchases.
    const units = Number(regionQuoteUnits(BigInt(areaM2), BigInt(regionM2PerChz)));
    return Number.isSafeInteger(units) ? units : NaN;
  }
  const rate = pricing.pricePerM2Units;
  if (!Number.isSafeInteger(rate) || rate <= 0) return NaN;
  return areaM2 * rate;
}

export function getLandPriceChz(areaM2: number, pricing = getLandPricing(), regionId?: string): number {
  return getLandPriceUnits(areaM2, pricing, regionId) / CHZ_UNITS_PER_TOKEN;
}

export function formatChz(amount: number, locale: string): string {
  return amount.toLocaleString(locale, { maximumFractionDigits: CHZ_DECIMAL_PLACES + 1 });
}


// Match LandSaleCore._price exactly. Round each region once before adding quotes.
export function regionPriceWei(areaM2: bigint): bigint {
  if (areaM2 < 0n || areaM2 >= (1n << 64n)) throw new RangeError('Geçersiz bölge alanı');
  const divisor = BigInt(WORLD_LAND_AREA_M2 / WORLD_LAND_PRICE_CHZ);
  return regionQuoteUnits(areaM2, divisor) * (10n ** 18n / BigInt(CHZ_UNITS_PER_TOKEN));
}
