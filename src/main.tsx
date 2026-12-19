import {lazy, Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import {featureFlags} from './featureFlags';
import './index.css';

const Experience = featureFlags.telegramRunner
  ? lazy(() => import('./runner/TelegramRunner'))
  : lazy(() => import('./App'));

createRoot(document.getElementById('root')!).render(
  <Suspense fallback={null}><Experience /></Suspense>,
);
