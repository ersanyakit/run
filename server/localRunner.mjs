// Isolated Telegram-free development mode. This file never enters a web build.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const root = '/tmp/codex/chilirun-local';
const db = root + '/postgres';
const host = '127.0.0.1';
const origin = 'http://127.0.0.1:3001';
const target = 'http://127.0.0.1:18087';
const secret = randomBytes(32).toString('hex');
const env = { ...process.env, TMPDIR: root, GOCACHE: '/tmp/codex/chilirun-go-cache' };
const execute = (program, args, cwd = root) => execFileSync(program, args, { cwd, env, stdio:'inherit' });

function testSession(id) {
  const fields = {
    auth_date: String(Math.floor(Date.now() / 1000)),
    query_id: randomUUID(),
    user: JSON.stringify({ id, first_name: id === 1 ? 'Ada' : 'Bora' }),
  };
  const key = createHmac('sha256', 'WebAppData').update(secret).digest();
  const check = Object.entries(fields).map(([k,v]) => k + '=' + v).join('\n');
  const hash = createHmac('sha256', key).update(check).digest('hex');
  return new URLSearchParams({ ...fields, hash }).toString();
}

const preview = {
  name: 'local-runner',
  transformIndexHtml(html, ctx) {
    const player = new URL(ctx.originalUrl || '/', origin).searchParams.get('player') === '2' ? 2 : 1;
    const initData = testSession(player);
    const script = `
      window.Telegram = { WebApp: {
        initData: ${JSON.stringify(initData)}, ready(){}, expand(){}, isVersionAtLeast(){return false},
        openTelegramLink(link) {
          const invite = new URL(new URL(link).searchParams.get('url')).searchParams.get('start')
          const params = new URLSearchParams({player:'${3-player}',invite})
          const peer = window.open('/?' + params, '_blank','popup,width=460,height=800')
          if (!peer) window.prompt('Open in another window', location.origin + '/?' + params)
        }
      }}
    `;
    return [{ tag: 'script', injectTo:'head-prepend', children:script }];
  },
};

mkdirSync(root, { recursive:true, mode:0o700 });
let pgStarted = false, server, backend, closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await server?.close();
  if (backend && backend.exitCode === null && !backend.signalCode) backend.kill('SIGINT');
  if (pgStarted) execute('pg_ctl', ['-D',db,'-m','fast','stop']);
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
try {
  server = await createServer({
    configFile:false, cacheDir:root + '/vite', envFile:false,
    plugins:[react(),tailwindcss(),preview],
    server:{ host, port:3001, strictPort:true, proxy:{
      '/api':target, '/socket.io':{ target, ws:true },
    }},
  });
  execute('go',['build','-o',root + '/chilirun','.'], 'backend');
  if (!existsSync(db + '/PG_VERSION')) execute('initdb',['-D',db,'-A','trust','-U','runner','--locale=C','-E','UTF8']);
  execute('pg_ctl',['-D',db,'-l',root + '/postgres.log','-o',"-h '' -k " + root + " -p 58144",'start']);
  pgStarted = true;
  backend = spawn(root + '/chilirun',[], { stdio:'inherit', env:{
    ...env, PUBLIC_ORIGIN:origin, LISTEN_ADDR:'127.0.0.1:18087',
    DATABASE_URL:'host=' + root + ' port=58144 user=runner dbname=postgres sslmode=disable',
    TELEGRAM_BOT_USERNAME:'local_chilirun_bot', TELEGRAM_BOT_TOKEN:secret,
    TELEGRAM_WEBHOOK_SECRET:'', TELEGRAM_APP_SHORT_NAME:'', STATIC_DIR:'',
  }});
  backend.once('exit', () => { if (!closing) { process.exitCode=1; void close(); } });
  await server.listen();
  console.log('Ada  ' + origin + '/?player=1\nBora ' + origin + '/?player=2');
} catch (error) {
  await close();
  throw error;
}
