import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Drop, Fix, Reply, RunState } from './api';

export function useRunner(token: string, enabled: boolean, onReward: (drop: Drop) => void, onFinish: () => void) {
  const [state, setState] = useState<RunState>();
  const [lane, setLane] = useState(1);
  const [issue, setIssue] = useState('');
  const [gpsIssue, setGpsIssue] = useState('');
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

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let watch: number | undefined;
    let poll: number | undefined;
    let native = false;
    location.current = undefined;
    setGpsIssue('Waiting for GPS…');
    const save = (lat: number, lng: number, accuracy: number, timestamp: number) => {
      if (!active || document.hidden) return;
      location.current = { lat, lng, accuracy, timestamp };
      setGpsIssue(accuracy > 32 ? 'Waiting for a more accurate GPS fix…' : '');
    };
    const tryNative = () => {
      if (!active || native) return;
      const manager = window.Telegram?.WebApp.LocationManager;
      if (!manager) { setGpsIssue('Allow location access to start recording distance.'); return; }
      native = true;
      manager.init(() => {
        if (!active) return;
        if (!manager.isLocationAvailable) { setGpsIssue('Location is unavailable on this device.'); return; }
        const next = () => {
          if (!active) return;
          if (document.hidden) { poll = window.setTimeout(next, 2200); return; }
          manager.getLocation(fix => {
            if (!active) return;
            if (!fix) { setGpsIssue('Allow location access in Telegram settings.'); return; }
            save(fix.latitude, fix.longitude, fix.horizontal_accuracy ?? 99, Date.now());
            poll = window.setTimeout(next, 1700);
          });
        };
        next();
      });
    };
    if (navigator.geolocation) {
      watch = navigator.geolocation.watchPosition(({ coords, timestamp }) => {
        if (!native) save(coords.latitude, coords.longitude, coords.accuracy, timestamp);
      }, tryNative, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    } else tryNative();
    return () => {
      active = false;
      if (watch !== undefined) navigator.geolocation.clearWatch(watch);
      if (poll !== undefined) window.clearTimeout(poll);
      location.current = undefined;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    setIssue('');
    setState(undefined);
    latest.current = undefined;
    desiredLane.current = 1;
    ending.current = false;
    const socket = io({
      path: '/socket.io/',
      transports: ['websocket'],
      auth: { token },
      timeout: 4000,
    });
    let active = true;
    let busy = false;
    let sentFix = 0;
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
        if (err) { setIssue('Starting again when the connection returns…'); socket.disconnect().connect(); return; }
        if (reply.state) {
          desiredLane.current = reply.state.lane;
          setLane(desiredLane.current);
        }
        apply(reply);
      });
    });
    socket.on('disconnect', () => { if (active) setIssue('Disconnected. Reconnecting…'); });
    socket.on('connect_error', () => { if (active) setIssue('Unable to reach the running server.'); });
    const interval = window.setInterval(() => {
      if (!active || !socket.connected || busy || !latest.current) return;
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
          setIssue('Waiting for the running server…');
          socket.disconnect().connect();
          return;
        }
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
  }, [enabled, token]);
  return { state, lane, latest, location, issue, gpsIssue, turn, stop };
}
