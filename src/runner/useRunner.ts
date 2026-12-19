import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { makePracticeState, practiceLength, practicePeppers } from './practice';
import type { Drop, Fix, Reply, RunState } from './api';

export function useRunner(token: string, mode: false | 'gps' | 'practice', onReward: (drop: Drop) => void, onFinish: () => void) {
  const [state, setState] = useState<RunState>();
  const [lane, setLane] = useState(1);
  const [issue, setIssue] = useState('');
  const [gpsIssue, setGpsIssue] = useState('');
  const [gpsAttempt, setGpsAttempt] = useState(0);
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const [gpsReady, setGpsReady] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const location = useRef<Fix | undefined>(undefined);
  const desiredLane = useRef(1);
  const ending = useRef(false);
  const latest = useRef<{ state: RunState; readAt: number } | undefined>(undefined);
  const notify = useRef(onReward);
  const finish = useRef(onFinish);
  notify.current = onReward;
  finish.current = onFinish;

  const turn = useCallback((direction: number) => {
    if (!latest.current || ending.current) return;
    const chosen = Math.max(0, Math.min(2, desiredLane.current + direction));
    if (chosen !== desiredLane.current) {
      desiredLane.current = chosen;
      setLane(chosen);
      const haptic = window.Telegram?.WebApp.HapticFeedback;
      if (haptic?.selectionChanged) haptic.selectionChanged();
      else if (haptic) haptic.impactOccurred('light');
      else navigator.vibrate?.(12);
    }
  }, []);
  function stop() { ending.current = true; }

  function retryGPS() {
    setGpsAttempt(value => value + 1);
  }
  function locationSettings() {
    const app = window.Telegram?.WebApp;
    if (app?.isVersionAtLeast?.('8.0')) app.LocationManager?.openSettings?.();
  }
  function reconnect() { setConnectionAttempt(value => value + 1); }

  useEffect(() => {
    if (mode !== 'gps') return;
    let active = true;
    let watch: number | undefined;
    let poll: number | undefined;
    let fallback: number | undefined;
    let nativeStarted = false;
    let nativeDenied = false;
    let browserDenied = false;
    location.current = undefined;
    setGpsReady(false);
    setPermissionDenied(false);
    setGpsIssue('Finding your location…');
    const app = window.Telegram?.WebApp;
    const manager = app?.isVersionAtLeast?.('8.0') ? app.LocationManager : undefined;
    const reportDenied = () => {
      if (!active || location.current) return;
      if ((nativeDenied || !manager) && (browserDenied || !navigator.geolocation)) {
        setPermissionDenied(true);
        setGpsIssue('Location access is off. Enable it and try again.');
      }
    };
    const save = (lat: number, lng: number, accuracy: number, timestamp: number) => {
      if (!active || document.hidden || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const previous = location.current;
      if (previous && Date.now() - previous.timestamp < 4500 && previous.accuracy <= 32 && accuracy > 32) return;
      if (previous && previous.timestamp > timestamp) return;
      location.current = { lat, lng, accuracy, timestamp };
      setGpsReady(accuracy > 0 && accuracy <= 32);
      setPermissionDenied(false);
      setGpsIssue(accuracy > 32 ? 'GPS is weak. Go outside to start recording.' : '');
    };
    const startBrowser = () => {
      if (!active || watch !== undefined) return;
      if (!navigator.geolocation) { browserDenied = true; reportDenied(); return; }
      watch = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
        save(coords.latitude, coords.longitude, coords.accuracy, timestamp);
      }, error => {
        browserDenied = error.code === error.PERMISSION_DENIED;
        reportDenied();
        if (!browserDenied && !location.current) setGpsIssue('Still looking for GPS. Try an open area.');
      }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 });
    };
    if (manager) {
      const pollNative = () => {
        if (!active) return;
        if (document.hidden) { poll = window.setTimeout(pollNative, 1800); return; }
        manager.getLocation(fix => {
          if (!active) return;
          if (!fix) { nativeDenied = true; startBrowser(); reportDenied(); return; }
          const accuracy = fix.horizontal_accuracy;
          if (accuracy !== null && accuracy > 0) save(fix.latitude, fix.longitude, accuracy, Date.now());
          if (accuracy === null || accuracy <= 0 || accuracy > 32) startBrowser();
          poll = window.setTimeout(pollNative, 1600);
        });
      };
      manager.init(() => {
        if (!active || nativeStarted) return;
        nativeStarted = true;
        if (manager.isLocationAvailable) pollNative();
        else { nativeDenied = true; startBrowser(); reportDenied(); }
      });
      fallback = window.setTimeout(() => {
        if (!location.current) startBrowser();
      }, 5500);
    } else startBrowser();
    return () => {
      active = false;
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      if (poll !== undefined) window.clearTimeout(poll);
      if (fallback !== undefined) window.clearTimeout(fallback);
      location.current = undefined;
    };
  }, [mode, gpsAttempt]);

  useEffect(() => {
    if (mode !== 'practice') return;
    setIssue('');
    setGpsIssue('');
    setGpsReady(false);
    setPermissionDenied(false);
    setLane(1);
    desiredLane.current = 1;
    ending.current = false;
    const drops = practicePeppers();
    let current = makePracticeState(0, 1, drops, 0);
    latest.current = { state: current, readAt: performance.now() };
    setState(current);
    let previous = performance.now();
    let next = 0;
    const timer = window.setInterval(() => {
      if (ending.current || current.mm >= practiceLength) {
        window.clearInterval(timer);
        finish.current();
        return;
      }
      const now = performance.now();
      const elapsed = document.hidden ? 0 : Math.min(120, now - previous);
      previous = now;
      const distance = Math.min(practiceLength, current.mm + elapsed * 8);
      let count = current.collected;
      while (next < drops.length && drops[next].number * 11000 + 5000 <= distance) {
        const pepper = drops[next++];
        if (pepper.lane === desiredLane.current) { count++; notify.current(pepper.drop); }
      }
      current = makePracticeState(distance, desiredLane.current, drops.slice(next), count);
      latest.current = { state: current, readAt: now };
      setState(current);
    }, 75);
    return () => {
      window.clearInterval(timer);
      latest.current = undefined;
    };
  }, [mode]);

  useEffect(() => {
    if (mode !== 'gps') return;
    setIssue('Connecting to the running server…');
    setState(undefined);
    latest.current = undefined;
    desiredLane.current = 1;
    ending.current = false;
    const socket = io({
      path: '/socket.io/',
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      auth: { token },
      reconnectionDelay: 600,
      reconnectionDelayMax: 4500,
      timeout: 4000,
    });
    let active = true;
    let busy = false;
    let sentFix = 0;
    let timeouts = 0;
    const apply = (reply: Reply) => {
      if (reply.error || !reply.state) {
        setIssue(reply.error || 'Unable to connect the run.');
        if (reply.error) socket.disconnect();
        if (ending.current) finish.current();
        return;
      }
      const info = reply.state;
      const previous = latest.current?.state;
      if (!info.drops && previous?.id === info.id && !info.gpsStatus
        && previous.position?.timestamp === info.position?.timestamp) {
        const retired = new Set([...info.eligible, ...info.claimed.map(drop => drop.number)]);
        info.drops = previous.drops?.filter(drop => !retired.has(drop.number));
      }
      latest.current = { state: info, readAt: performance.now() };
      setState(info);
      setIssue('');
      info.claimed.forEach(drop => notify.current(drop));
      if (info.closed) finish.current();
    };
    socket.on('runner.ready', () => {
      busy = true;
      socket.timeout(5000).emit('run.start', {}, (err: Error | null, reply: Reply) => {
        busy = false;
        if (!active) return;
        if (err) {
          setIssue('Starting again when the connection returns…');
          socket.disconnect().connect();
          return;
        }
        timeouts = 0;
        if (reply.state) {
          desiredLane.current = reply.state.lane;
          setLane(desiredLane.current);
        }
        apply(reply);
      });
    });
    socket.on('disconnect', reason => {
      if (!active) return;
      setIssue(reason === 'io server disconnect' ? 'Session ended. Reconnect to continue.' : 'Reconnecting…');
    });
    socket.on('connect_error', () => { if (active) setIssue('Connection interrupted. Retrying…'); });
    const interval = window.setInterval(() => {
      if (!active || !socket.connected || busy || !latest.current || (document.hidden && !ending.current)) return;
      const current = latest.current.state;
      const lastClaim = ending.current && current.eligible.length > 0;
      const fix = !document.hidden && location.current && location.current.timestamp !== sentFix
        ? location.current : undefined;
      busy = true;
      socket.timeout(3500).emit('run.tick', {
        id: current.id, sequence: current.sequence + 1, lane: desiredLane.current,
        fix, claim: current.eligible, finish: ending.current && !lastClaim,
      }, (err: Error | null, reply: Reply) => {
        busy = false;
        if (!active) return;
        if (err) {
          timeouts++;
          if (timeouts >= 2) setIssue('Waiting for the connection…');
          if (timeouts >= 3) {
            timeouts = 0;
            socket.disconnect().connect();
          }
          return;
        }
        timeouts = 0;
        if (fix && reply.state) sentFix = fix.timestamp;
        apply(reply);
      });
    }, 400);
    return () => {
      active = false;
      window.clearInterval(interval);
      socket.disconnect();
      latest.current = undefined;
    };
  }, [mode, token, connectionAttempt]);
  return { state, lane, latest, location, issue, gpsIssue, gpsReady, permissionDenied, retryGPS, locationSettings, reconnect, turn, stop };
}
