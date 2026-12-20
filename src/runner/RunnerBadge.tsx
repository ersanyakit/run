import { getFruitBadge } from '../game/cropArt';
import { PepperVariety, PEPPERS } from '../game/peppers';

export function RunnerBadge({kind, pepper=PepperVariety.Chili}: {
  kind:'distance'|'peppers'|'score'; pepper?:PepperVariety;
}) {
  return <span className={'run-medal medal-'+kind} aria-hidden="true">
    {kind==='peppers' ? <img src={getFruitBadge(pepper)} alt={PEPPERS[pepper].name} /> :
      kind==='distance' ? <svg viewBox="0 0 48 48" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <g transform="rotate(-14 24 24)" stroke="#142239" strokeWidth="2.6">
          <path fill="#fff8de" d="M4 30q9 0 15-10l8 1q10 3 17 5v7q-5 6-20 4L5 36Z"/>
          <path fill="#0a9dd9" d="M5 30 10 12q5-2 7 4l6-1 3-4 9 12q10 0 9 8-16 4-39-1Z"/>
          <path fill="#ffbf24" d="M8 20 1 13l13 4 4 9-12-2-4-5Z"/>
          <path stroke="#f1ffff" d="m23 20 5-3m-2 7 5-3m-1 6 5-3"/>
          <path fill="#fff" stroke="none" d="m13 29 11-7-1 4 8 3Z"/>
        </g>
      </svg> : <svg viewBox="0 0 48 48" strokeLinejoin="round">
        <path fill="#ffb512" stroke="#712811" strokeWidth="3" d="M24 2 31 16 46 18 35 29 38 45 24 37 10 45 13 29 2 18 17 16Z"/>
        <path fill="#fff8a9" d="m24 5 5 13 14 1-19 6-19-6 14-1Z"/>
        <path fill="#ed6418" d="M24 25 36 42 24 35 12 42Zm0 0 19-6-10 10Z"/>
        <path fill="#ffe339" d="M24 5v20l-6-7Zm0 20 9 4 3 13Z"/>
      </svg>}
  </span>;
}
