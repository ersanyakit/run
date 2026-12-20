// Tempo and lead degrees for each bar of gamelan-loop.mp3. The bronze
// instruments play interlocking sixteenths with slightly delayed offbeats.
const bars = [
  [156, '2243234212432132'],
  [157, '3454324324313210'],
  [159, '2342324345654354'],
  [160, '343212312321012-'],
  [161, '2243234212432132'],
  [162, '3454324324313210'],
  [164, '4543465423543542'],
  [165, '34321231232101--'],
  [164, '4543465423543542'],
  [165, '1232134324454321'],
  [167, '4576567545642432'],
  [168, '235424313231012-'],
  [166, '4543465423543542'],
  [168, '1232134324454321'],
  [170, '2456545246765432'],
  [171, '23542431323101--'],
  [153, '01210-2134543243'],
  [154, '1243123102102321'],
  [156, '01210-2134543243'],
  [159, '3543234213210-1-'],
  [161, '2243234212432132'],
  [165, '3454324324313210'],
  [168, '2456545246765432'],
  [158, '34321231232101--'],
] as const;
const cents = [0, 158, 467, 699, 873];
let duration = 0;
const strikes = bars.flatMap(([tempo, line]) => {
  const beat = 60 / tempo;
  const start = duration;
  duration += beat * 4;
  return [...line].map((note, i) => {
    const degree = Number(note);
    return {
      at: start + beat * (i / 4 + (i % 2 ? .026 : 0)),
      hz: note === '-' ? 0 : 588 * 2 ** (Math.floor(degree / 5) + cents[degree % 5] / 1200),
    };
  });
});

export function pickupStrike(elapsed: number, loopLength: number) {
  // Use the decoded buffer as the clock, including on resume and loop wrap.
  const lead = .012;
  const position = (elapsed + lead) % loopLength;
  const next = strikes.find(hit => hit.at / duration * loopLength >= position);
  const at = next ? next.at / duration * loopLength : loopLength;
  return { delay: lead + at - position, hz: (next ?? strikes[0]).hz };
}
