import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Drop, Reply, RunState } from './api';
import type { Course } from './course';

export const jumpDuration = 720;

export function useRunner(token: string, course: Course | undefined, onReward: (drop: Drop) => void, onFinish: () => void) {
  const [state, setState] = useState<RunState>();
  const [lane, setLane] = useState(1);
  const [issue, setIssue] = useState('');
  const [connectionAttempt, setConnectionAttempt] = useState(0);
  const desiredLane = useRef(1);
  const ending = useRef(false);
  const jumpAt = useRef(-Infinity);
  const jumpQueued = useRef(false);
  const turnBackQueued = useRef(false);
  const latest = useRef<{ state: RunState; readAt: number } | undefined>(undefined);
  const notify = useRef(onReward);
  const finish = useRef(onFinish);
  notify.current = onReward;
  finish.current = onFinish;

  const steer = useCallback((target: number) => {
    if (ending.current) return;
    const chosen = Math.max(0, Math.min(2, target));
    if (chosen === desiredLane.current) return;
    desiredLane.current = chosen;
    setLane(chosen);
    try {
      const haptic = window.Telegram?.WebApp.HapticFeedback;
      if (haptic?.selectionChanged) haptic.selectionChanged();
      else if (haptic) haptic.impactOccurred('light');
      else navigator.vibrate?.(12);
    } catch { /* Hardware feedback is optional. */ }
  }, []);

  const turn = useCallback((direction: number) => steer(desiredLane.current + direction), [steer]);

  const jump = useCallback(() => {
    const now = performance.now();
    if (ending.current || !latest.current || now - jumpAt.current < jumpDuration) return;
    jumpAt.current = now;
    jumpQueued.current = true;
    try { window.Telegram?.WebApp.HapticFeedback?.impactOccurred('light'); } catch { /* Optional. */ }
  }, []);
  const turnBack = useCallback(() => {
    if (latest.current && !ending.current) turnBackQueued.current = true;
  }, []);
  function stop() { ending.current = true; }
  function reconnect() { setConnectionAttempt(value => value + 1); }

  useEffect(() => {
    if (!course) return;
    setIssue('Connecting…');
    setState(undefined);
    latest.current = undefined;
    desiredLane.current = 1;
    setLane(1);
    ending.current = false;
    jumpAt.current = -Infinity;
    jumpQueued.current = false;
    turnBackQueued.current = false;
    const socket = io({
      path: '/socket.io/', transports: ['websocket', 'polling'], tryAllTransports: true,
      auth: { token }, reconnectionDelay: 600, reconnectionDelayMax: 4500, timeout: 5000,
    });
    let active = true;
    let busy = false;
    let timeouts = 0;
    const apply = (reply: Reply) => {
      if (!reply.state) {
        setIssue(reply.error || 'Unable to connect the run.');
        if (reply.error) socket.disconnect();
        if (ending.current) finish.current();
        return;
      }
      const info = reply.state;
      if (latest.current && latest.current.state.reverse !== info.reverse) {
        desiredLane.current = info.lane;
        setLane(info.lane);
      }
      latest.current = { state: info, readAt: performance.now() };
      setState(info);
      setIssue('');
      info.claimed.forEach(notify.current);
      if (info.closed) finish.current();
    };
    socket.on('runner.ready', () => {
      busy = true;
      socket.timeout(5000).emit('run.start', { course: course.key, limitMM: course.lengthMM }, (err: Error | null, reply: Reply) => {
        busy = false;
        if (!active) return;
        if (err) { setIssue('Reconnecting…'); socket.disconnect().connect(); return; }
        if (reply.state && latest.current) {
          desiredLane.current = reply.state.lane;
          setLane(reply.state.lane);
        }
        apply(reply);
      });
    });
    socket.on('disconnect', reason => {
      if (active) setIssue(reason === 'io server disconnect' ? 'Run disconnected. Tap Reconnect.' : 'Reconnecting…');
    });
    socket.on('connect_error', () => { if (active) setIssue('Connection interrupted. Retrying…'); });
    const timer = window.setInterval(() => {
      if (!active || !socket.connected || busy || !latest.current) return;
      const current = latest.current.state;
      const lastClaim = current.eligible.length > 0;
      const endingNow = ending.current;
      const sendingJump = jumpQueued.current;
      const sendingTurn = turnBackQueued.current;
      const requestedLane = current.lane + Math.sign(desiredLane.current - current.lane);
      busy = true;
      socket.timeout(3000).emit('run.tick', {
        id: current.id, sequence: current.sequence + 1, lane: requestedLane,
        jump: sendingJump, turn: sendingTurn, claim: current.eligible, finish: endingNow && !lastClaim,
      }, (err: Error | null, reply: Reply) => {
        busy = false;
        if (!active) return;
        if (err) {
          timeouts++;
          if (timeouts >= 2) setIssue('Waiting for the connection…');
          if (timeouts >= 3) { timeouts = 0; socket.disconnect().connect(); }
          return;
        }
        timeouts = 0;
        if (sendingJump && reply.state && reply.state.sequence > current.sequence) jumpQueued.current = false;
        if (sendingTurn && reply.state && reply.state.sequence > current.sequence) turnBackQueued.current = false;
        apply(reply);
      });
    }, 155);
    return () => {
      active = false;
      window.clearInterval(timer);
      socket.disconnect();
      latest.current = undefined;
    };
  }, [course, token, connectionAttempt]);
  return { state, lane, latest, issue, jumpAt, turn, steer, turnBack, jump, stop, reconnect };
}
