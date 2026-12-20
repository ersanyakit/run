const kilometres = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
const metres = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat('en', { notation:'compact', maximumFractionDigits:0 });

export function hudCount(count:number) {
  return count<100_000 ? metres.format(count) : compact.format(count);
}

export function hudDistance(mm:number) {
  return mm<100_000_000 ? formatDistance(mm) : hudCount(Math.floor(mm/1_000_000))+' km';
}

export function formatDistance(mm: number) {
  return metres.format(mm / 1000) + ' m';
}

// Keep millimetres in the database. Only truncate once, after summing runs.
export function totalDistance(mm: number) {
  const wholeMetres = Math.floor(mm / 1000);
  return wholeMetres < 1000 ? wholeMetres + ' m' : kilometres.format(wholeMetres / 1000) + ' km';
}
