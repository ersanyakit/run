import assert from 'node:assert/strict';
import test from 'node:test';
import { shareMentions, scoreIntent, telegramShareURL } from './shareMentions';

test('Telegram can decode the duel invite without form-style plus handling', () => {
  const link='https://t.me/game?start=duel_123';
  for (const message of ['Race me on Osmangazi Köprüsü for 2,000 Bell Pepper!', 'A+B & 🌶️']) {
    const raw=telegramShareURL(link,message);
    assert.ok(!raw.includes('+'));
    assert.equal(decodeURIComponent(raw.split('&text=')[1]),message);
    assert.equal(new URL(raw).searchParams.get('url'),link);
  }
});

test('a share samples three distinct handles without changing the pool', () => {
  const accounts = ['alex_dreyfus','Chiliz_Turkiye','Chiliz','ChilizMx','Chiliz_Japan',
    'Siyi_Chen1','PepperChain','KayenFinance','FanTokens','altugx'];
  for (let i=0; i<10; i++) {
    const tags = shareMentions(() => (i+.5)/10).split(' ');
    assert.equal(tags.shift(),'@kewlswap');
    assert.equal(tags.length,3);
    assert.equal(new Set(tags).size,3);
    assert.equal(tags[0],'@'+accounts[i]);
    for (const tag of tags) assert.ok(tag.startsWith('@') && accounts.includes(tag.slice(1)));
  }
});

test('X gets one short preview link, a blank line and the mentions', () => {
  const link='https://run.kewlswap.com/s/abc123';
  const intent=new URL(scoreIntent('Score & distance 🌶️ ',link));
  assert.equal(intent.origin+intent.pathname,'https://x.com/intent/tweet');
  assert.deepEqual([...intent.searchParams.keys()],['text']);
  const lines=intent.searchParams.get('text')!.split('\n');
  assert.deepEqual(lines.slice(0,3),['Score & distance 🌶️',link,'']);
  assert.equal(lines.length,4);
  assert.match(lines[3],/^@kewlswap( @\w+){3}$/);
});
