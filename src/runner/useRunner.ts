import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Drop, Reply, RunState } from './api';

export function useRunner(token: string, enabled: boolean, onReward: (drop: Drop) => void, onFinish: () => void) {
  const [state, setState] = useState<RunState>();
  const [lane, setLane] = useState(1);
  const [issue, setIssue] = useState('');
  const desiredLane = useRef(1);
  const ending = useRef(false);
  const latest = useRef<{ state: RunState; readAt: number } | undefined>(undefined);
  const notify = useRef(onReward);
  const finish = useRef(onFinish);
  notify.current = onReward;
  finish.current = onFinish;

  function turn(direction: number) {
    if (!latest.current || ending.current) return;
    desiredLane.current = Math.max(0, Math.min(2, desiredLane.current + direction));
    setLane(desiredLane.current);
  }
  function stop() { ending.current = true; }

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
    const apply = (reply: Reply) => {
      if (reply.error || !reply.state) {
        setIssue(reply.error || 'Koşu bağlantısı kurulamadı.');
        if (reply.error) socket.disconnect();
        if (ending.current) finish.current();
        return;
      }
      const info = reply.state;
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
        if (err) { setIssue('Koşu başlatılamadı. Bağlantı bekleniyor.'); socket.disconnect().connect(); return; }
        if (reply.state) {
          desiredLane.current = reply.state.lane;
          setLane(desiredLane.current);
        }
        apply(reply);
      });
    });
    socket.on('disconnect', () => { if (active) setIssue('Bağlantı kesildi. Yeniden bağlanıyor…'); });
    socket.on('connect_error', () => { if (active) setIssue('Koşu sunucusuna bağlanılamadı.'); });
    const interval = window.setInterval(() => {
      if (!active || !socket.connected || busy || !latest.current) return;
      const current = latest.current.state;
      const lastClaim = ending.current && current.eligible.length > 0;
      busy = true;
      socket.timeout(3500).emit('run.tick', {
        id: current.id, sequence: current.sequence + 1, lane: desiredLane.current,
        claim: current.eligible, finish: ending.current && !lastClaim,
      }, (err: Error | null, reply: Reply) => {
        busy = false;
        if (!active) return;
        if (err) {
          setIssue('Koşu verisi bekleniyor…');
          socket.disconnect().connect();
          return;
        }
        apply(reply);
      });
    }, 175);
    return () => {
      active = false;
      window.clearInterval(interval);
      socket.disconnect();
      latest.current = undefined;
    };
  }, [enabled, token]);
  return { state, lane, latest, issue, turn, stop };
}
