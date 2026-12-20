const accounts = [
  'alex_dreyfus', 'Chiliz_Turkiye', 'Chiliz', 'ChilizMx', 'Chiliz_Japan',
  'Siyi_Chen1', 'PepperChain', 'KayenFinance', 'FanTokens', 'altugx',
];

// Telegram clients can treat form-encoded spaces (+) as literal plus signs.
export function telegramShareURL(link: string, text: string) {
  return 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
}

export function shareMentions(random = Math.random) {
  const pool = [...accounts];
  const tags: string[] = [];
  while (tags.length < 3) {
    const index = Math.floor(random() * pool.length);
    tags.push('@' + pool.splice(index, 1)[0]);
  }
  return '@kewlswap ' + tags.join(' ');
}

// Keep the short card URL in the text so X cannot append it after the mentions.
export function scoreIntent(caption: string, url: string) {
  const text = [caption.trimEnd(), url, '', shareMentions()].join('\n');
  return 'https://x.com/intent/tweet?' + new URLSearchParams({text});
}
