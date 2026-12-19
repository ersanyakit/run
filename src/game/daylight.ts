const RADIANS_PER_DEGREE = Math.PI / 180;
const DAY_MS = 86_400_000;
const SUNRISE_ZENITH = 90.833 * RADIANS_PER_DEGREE;

// NOAA solar position approximation: https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function isDaylightAt(latitude: number, longitude: number, now = new Date()): boolean {
  const year = now.getUTCFullYear();
  const yearStart = Date.UTC(year, 0, 1);
  const daysInYear = (Date.UTC(year + 1, 0, 1) - yearStart) / DAY_MS;
  const daysSinceYearStart = (now.getTime() - yearStart) / DAY_MS;
  const yearAngle = 2 * Math.PI * (daysSinceYearStart - 0.5) / daysInYear;
  const cosYear = Math.cos(yearAngle);
  const sinYear = Math.sin(yearAngle);
  const cosTwiceYear = Math.cos(2 * yearAngle);
  const sinTwiceYear = Math.sin(2 * yearAngle);

  const equationOfTime = 229.18 * (0.000075 + 0.001868 * cosYear - 0.032077 * sinYear
    - 0.014615 * cosTwiceYear - 0.040849 * sinTwiceYear);
  const declination = 0.006918 - 0.399912 * cosYear + 0.070257 * sinYear
    - 0.006758 * cosTwiceYear + 0.000907 * sinTwiceYear
    - 0.002697 * Math.cos(3 * yearAngle) + 0.00148 * Math.sin(3 * yearAngle);

  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
  const solarMinutes = utcMinutes + equationOfTime + 4 * longitude;
  const hourAngle = (solarMinutes / 4 - 180) * RADIANS_PER_DEGREE;
  const latitudeRad = latitude * RADIANS_PER_DEGREE;
  const cosZenith = Math.sin(latitudeRad) * Math.sin(declination)
    + Math.cos(latitudeRad) * Math.cos(declination) * Math.cos(hourAngle);

  return cosZenith >= Math.cos(SUNRISE_ZENITH);
}
