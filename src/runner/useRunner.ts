import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Character, Checkpoint, Drop, Reply, RunPose, RunState } from './api';
import type { Challenge } from './DuelChallenge';
import type { Course } from './course';
import { playRunSound, runHaptic } from './sound';
import { hydraTrail, sceneAt, type Scene } from './scenes';
import { jumpDuration, defaultSlideDuration, bufferDelay, motion } from './motion';

const tickInterval = 120;
const inputInterval = 70;
const tickReplyTimeout = 2000;
const startReplyTimeout = 5000;
const reconnectNoticeDelay = 1200;

export interface RunUpdate {
  state: RunState;
  hydra: boolean;
  sampledAt: number;
  receivedAt: number;
  live: boolean;
}

export function useRunner(token: string, course: Course | undefined, character: Character, onReward: (drop: Drop) => void, onFinish: (state: RunState) => void, opening?: Scene) {
  const [state, setState] = useState<RunState>();
  const [issue, setIssue] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [ended, setEnded] = useState(false);
  const desiredLane = useRef(1);
  const ending = useRef(false);
  const jumpAt = useRef(-Infinity);
  const slideAt = useRef(-Infinity);
  const actionQueued = useRef<'jump' | 'slide' | undefined>(undefined);
  const buffered = useRef<number | undefined>(undefined);
  const clearBuffer = useCallback(() => {
    window.clearTimeout(buffered.current);
    buffered.current = undefined;
  }, []);
  const turnQueued = useRef(false);
  const turnAt = useRef(-Infinity);
  const latest = useRef<RunUpdate | undefined>(undefined);
  const checkpoint = useRef<Checkpoint | undefined>(undefined);
  const pose = useRef<RunPose | undefined>(undefined);
  const wake = useRef<() => void>(() => {});
  const restart = useRef<() => void>(() => {});
  const notify = useRef(onReward);
  const finish = useRef(onFinish);
  notify.current = onReward;
  finish.current = onFinish;

  const steer = useCallback((target: number) => {
    if (ending.current || !latest.current?.live) return false;
    const chosen = Math.max(0, Math.min(2, target));
    if (chosen === desiredLane.current) return true;
    desiredLane.current = chosen;
    wake.current();
    runHaptic('lane');
    return true;
  }, []);

  const turn = useCallback((direction: number) => steer(desiredLane.current + direction), [steer]);
  const act = useCallback((action: 'jump' | 'slide') => {
    const now = performance.now();
    const current = latest.current;
    if (ending.current || !current?.live || (actionQueued.current && !(action === 'jump' && actionQueued.current === 'slide')) || buffered.current !== undefined) return;
    const delay = bufferDelay(now, jumpAt.current, slideAt.current, current.state.slideDuration || defaultSlideDuration, action);
    if (delay === undefined) return;
    const begin = () => {
      buffered.current = undefined;
      const at = performance.now();
      if (document.hidden || ending.current || !latest.current?.live || at-now > delay+motion.bufferMS) return;
      if (action === 'jump') {
        slideAt.current = -Infinity;
        jumpAt.current = at;
      } else slideAt.current = at;
      actionQueued.current = action;
      wake.current();
      runHaptic(action === 'jump' ? 'jump' : 'lane');
    };
    if (delay > 0) buffered.current = window.setTimeout(begin, Math.ceil(delay));
    else begin();
  }, []);
  const jump = useCallback(() => act('jump'), [act]);
  const slide = useCallback(() => act('slide'), [act]);
  const turnBack = useCallback(() => {
    const current = latest.current;
    const now = performance.now();
    if (!current?.live || current.state.duel || ending.current || current.state.speedMM === 0 || now - turnAt.current < 420) return;
    turnAt.current = now;
    turnQueued.current = true;
    wake.current();
  }, []);
  function stop() {
    ending.current = true;
    clearBuffer();
    actionQueued.current = undefined;
    turnQueued.current = false;
    if (latest.current) latest.current.live = false;
    wake.current();
  }

  const socket = useMemo(() => io({
      path: '/socket.io/', transports: ['websocket', 'polling'], tryAllTransports: true,
      auth: { token, fireHunters: true }, autoConnect: false, reconnectionDelay: 600, reconnectionDelayMax: 4500, timeout: 5000,
  }), [token]);
  const [online, setOnline] = useState<{ count: number; revision: number }>();
  const [challenge, setChallenge] = useState<Challenge>();
  const handledChallenge = useRef('');
  const dismissChallenge = () => {
    if (challenge) handledChallenge.current = challenge.code;
    setChallenge(undefined);
  };
  const authenticated = useRef(false);

  // One connection spans the menus, lobby and run. A run attaches its own
  // listeners when the map is ready and detaches them on finish.
  useEffect(() => {
    if (!token) return;
    let revision = 0;
    socket.on('runner.ready', () => { authenticated.current = true; revision = 0; });
    socket.on('players.online', (update: { revision: number; count: number }) => {
      if (update.revision <= revision) return;
      revision = update.revision;
      setOnline(update);
    });
    socket.on('duel.challenge', (next: Challenge) => {
      if (next.code !== handledChallenge.current) setChallenge(next);
    });
    socket.on('disconnect', () => { authenticated.current = false; setOnline(undefined); });
    const visibility = () => {
      if (document.hidden || !navigator.onLine) socket.disconnect();
      else if (!socket.connected && !socket.active) socket.connect();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', visibility);
    window.addEventListener('offline', visibility);
    visibility();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', visibility);
      window.removeEventListener('offline', visibility);
      socket.disconnect();
      socket.off();
      authenticated.current = false;
    };
  }, [socket, token]);

  useEffect(() => {
    if (!course) {
      setState(undefined);
      setIssue('');
      setSyncing(false);
      setEnded(false);
      return;
    }
    setIssue(navigator.onLine ? 'Connecting…' : 'You are offline. Your run is paused.');
    setSyncing(false);
    setEnded(false);
    setState(undefined);
    latest.current = undefined;
    pose.current = undefined;
    desiredLane.current = 1;
    ending.current = false;
    jumpAt.current = slideAt.current = -Infinity;
    turnAt.current = -Infinity;
    actionQueued.current = undefined;
    turnQueued.current = false;

    const clientKey = crypto.randomUUID();
    let active = true;
    let ready = false;
    let waiting = false;
    let generation = 0;
    let sentAt = -Infinity;
    let nextCallMM: number | undefined;
    let timer: number | undefined;
    let notice: number | undefined;

    const clearNotice = () => {
      window.clearTimeout(notice);
      notice = undefined;
    };
    const showReconnectNotice = () => {
      if (notice !== undefined || document.hidden) return;
      notice = window.setTimeout(() => {
        notice = undefined;
        if (active && !ready && !document.hidden) {
          setIssue(navigator.onLine ? 'Reconnecting…' : 'You are offline. Your run is paused.');
        }
      }, reconnectNoticeDelay);
    };

    const pause = () => {
      clearBuffer();
      generation++;
      ready = waiting = false;
      window.clearTimeout(timer);
      actionQueued.current = undefined;
      turnQueued.current = false;
      jumpAt.current = slideAt.current = -Infinity;
      if (latest.current) latest.current.live = false;
    };
    const reconnect = () => {
      if (!active || document.hidden) return;
      pause();
      setSyncing(false);
      setEnded(false);
      showReconnectNotice();
      if (!navigator.onLine) return;
      if (socket.connected) socket.disconnect();
      if (!socket.active) socket.connect();
    };
    restart.current = reconnect;

    function requestRun(event: 'run.start' | 'run.tick', payload: object, timeout: number, onReply: (reply?: Reply) => void) {
      const request = generation;
      waiting = true;
      const send = (retried: boolean) => {
        sentAt = performance.now();
        socket.timeout(timeout).emit(event, payload, (err: Error | null, reply: Reply) => {
          if (!active || request !== generation) return;
          if (err) {
            // A missing acknowledgement does not mean that the transport
            // is down. Retry the same sequence so a committed tick is safe.
            if (!retried && socket.connected && navigator.onLine && !document.hidden) {
              setSyncing(true);
              send(true);
            } else {
              waiting = false;
              reconnect();
            }
            return;
          }
          waiting = false;
          setSyncing(false);
          onReply(reply);
        });
      };
      send(false);
    }

    const apply = (reply: Reply | undefined, resuming: boolean) => {
      clearNotice();
      const info = reply?.state;
      if (!info) {
        setIssue(reply?.error || 'Unable to connect the run.');
        setEnded(true);
        pause();
        return false;
      }
      const previous = latest.current?.state;
      if (resuming || previous?.reverse !== info.reverse) desiredLane.current = info.lane;
      const receivedAt = performance.now();
      const sampledAt = receivedAt - Math.min(100, (receivedAt - sentAt) / 2);
      const sceneMM = info.mm - (course.resume?.mm ?? 0);
      const wasHydra = latest.current?.hydra;
      const hydra = !!info.hunter && !info.duel && sceneAt(sceneMM,!!course.room,opening)==='inferno' &&
        (info.caughtMS && previous?.hits===info.hits ? !!wasHydra : hydraTrail(sceneMM)>=.5);
      latest.current = { state: info, hydra, sampledAt, receivedAt, live: !ending.current && !info.closed && (!info.duel || info.duel.phase === 'racing') };
      if (!actionQueued.current) {
        // Preserve immediate local takeoff while the server acknowledges it.
        const sync = (start: number, left: number, duration: number) => {
          // Keep the takeoff timestamp through the landing spring.
          if (!left) return !resuming && receivedAt-start >= duration-50 ? start : -Infinity;
          const estimated = sampledAt - duration + left;
          // A delayed acknowledgement must not restart the same animation.
          return !resuming && Number.isFinite(start) && receivedAt-start < duration+motion.bufferMS ? start : estimated;
        };
        jumpAt.current = sync(jumpAt.current, info.jumpRemainingMS, jumpDuration);
        slideAt.current = sync(slideAt.current, info.slideMS, info.slideDuration);
      }
      // Process collisions on acknowledged ticks, including when the renderer skips a frame.
      if (latest.current.live && !resuming) {
        if (previous && info.hits > previous.hits) {
          runHaptic(info.caughtMS ? 'catch' : 'hit');
          playRunSound(info.caughtMS ? 'catch' : 'hit',hydra ? 'hydra' : info.hunter);
          nextCallMM=info.mm+155000;
        } else if (info.hunter && !info.duel) {
          nextCallMM ??= info.mm+6500;
          if ((hydra && !wasHydra && !info.caughtMS) || info.mm>=nextCallMM) {
            playRunSound('pursuit',hydra ? 'hydra' : info.hunter);
            nextCallMM=info.mm+190000;
          }
        }
      }
      setState(info);
      setIssue('');
      if (!previous || info.sequence > previous.sequence) info.claimed.forEach(notify.current);
      if (info.closed) {
        pause();
        finish.current(info);
        return false;
      }
      return true;
    };
    const schedule = () => {
      if (!active || !socket.connected || !ready || waiting || !latest.current) return;
      window.clearTimeout(timer);
      const current = latest.current.state;
      const pending = ending.current || actionQueued.current || turnQueued.current || current.eligible.length > 0 ||
        (desiredLane.current !== current.lane && current.speedMM > 0);
      const wait = (pending ? inputInterval : tickInterval) - (performance.now() - sentAt);
      if (wait > 0) { timer = window.setTimeout(schedule, wait); return; }

      const action = actionQueued.current;
      const sendingTurn = turnQueued.current && current.speedMM > 0;
      actionQueued.current = undefined;
      turnQueued.current = false;
      requestRun('run.tick', {
        id: current.id, sequence: current.sequence + 1,
        lane: current.lane + Math.sign(desiredLane.current - current.lane),
        jump: action === 'jump', slide: action === 'slide', turn: sendingTurn, claim: current.eligible, autoCollect: true,
        pose: pose.current, checkpoint: course.room ? undefined : checkpoint.current,
        finish: ending.current && !current.eligible.length,
      }, tickReplyTimeout, reply => {
        const ack = reply?.state;
        // The previous action may have reached the server a tick later than
        // its local animation. Retry only until the predicted buffer expires.
        if (ack && action && !actionQueued.current && !ending.current && !ack.closed) {
          const remaining = action === 'jump' ? ack.jumpRemainingMS : ack.slideMS;
          const initiated = action === 'jump' ? jumpAt.current : slideAt.current;
          if (remaining <= motion.bufferMS && performance.now()-initiated < motion.bufferMS) {
            actionQueued.current = action;
          }
        }
        if (ack?.sequence === current.sequence && !ending.current) {
          actionQueued.current ??= action;
          turnQueued.current ||= sendingTurn;
        }
        if (apply(reply, false)) schedule();
      });
    };
    wake.current = schedule;
    const start = () => {
      if (ready || waiting) return;
      const previous = latest.current?.state;
      requestRun('run.start', {
        course: 'streets:' + course.key, limitMM: course.lengthMM, clientKey, character, room: course.room,
        resume: !previous && !!(course.resume?.id || course.room), id: previous?.id ?? course.resume?.id, sequence: previous?.sequence ?? 0,
      }, startReplyTimeout, reply => {
        ready = apply(reply, !!previous);
        if (ready) schedule();
      });
    };
    const disconnected = (reason: string) => {
      if (!active) return;
      pause();
      setSyncing(false);
      if (document.hidden) return;
      if (reason === 'io server disconnect') {
        clearNotice();
        setIssue('Run disconnected. Tap Reconnect.');
      } else showReconnectNotice();
    };
    const failed = () => { if (active) showReconnectNotice(); };
    socket.on('runner.ready', start);
    socket.on('disconnect', disconnected);
    socket.on('connect_error', failed);
    if (authenticated.current && socket.connected) start();
    else if (!document.hidden && navigator.onLine && !socket.active) socket.connect();

    return () => {
      active = false;
      clearNotice();
      socket.off('runner.ready', start);
      socket.off('disconnect', disconnected);
      socket.off('connect_error', failed);
      pause();
      wake.current = restart.current = () => {};
      latest.current = undefined;
    };
  }, [course, socket, character, clearBuffer, opening]);

  return { online, challenge, dismissChallenge, state, latest, pose, checkpoint, issue, syncing, ended, jumpAt, slideAt, desiredLane, turn, steer, turnBack, jump, slide, stop, reconnect: () => restart.current() };
}
