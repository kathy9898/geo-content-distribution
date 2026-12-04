// 抓黑客松.com 列表页，提取每场活动的状态、日期、官方链接 → hks_dates.json
const fs = require('fs');
const path = require('path');
const URL_ = 'https://xn--ubtw9y6z8b.com/';
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const iso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');

function parse(html) {
  const out = [];
  for (const art of html.split('<article ').slice(1)) {
    const body = art.split('</article>')[0];
    const attr = k => (body.match(new RegExp('data-' + k + '="([^"]*)"')) || [])[1] || '';
    const title = (body.match(/<h3>([\s\S]*?)<\/h3>/) || [])[1];
    if (!title) continue;
    const answer = decode((body.match(/class="answer-line">([\s\S]*?)<\/p>/) || [])[1] || '');
    let s = '', e = '';
    let m = answer.match(/(20\d\d-\d\d-\d\d)\s*至\s*(20\d\d-\d\d-\d\d)/);
    if (m) { s = m[1]; e = m[2]; }
    else if ((m = answer.match(/(20\d\d-\d\d-\d\d)\s*起(?:，至\s*(20\d\d-\d\d-\d\d))?/))) { s = m[1]; e = m[2] || ''; }
    else if ((m = answer.match(/(20\d\d)年(\d{1,2})月(\d{1,2})日\s*(?:至|-|—|~)\s*(?:(\d{1,2})月)?(\d{1,2})日/))) { s = iso(m[1], m[2], m[3]); e = iso(m[1], m[4] || m[2], m[5]); }
    out.push({ t: decode(title).trim(), status: attr('status'), due: attr('due'), city: attr('city'), s, e, url: decode((body.match(/data-official-link href="([^"]+)"/) || [])[1] || ''), answer });
  }
  return out;
}

async function fetchHks() {
  const res = await fetch(URL_, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('黑客松.com HTTP ' + res.status);
  const list = parse(await res.text());
  if (list.length < 100) throw new Error('黑客松.com 解析结果过少(' + list.length + ')，页面结构可能变了');
  fs.writeFileSync(path.join(__dirname, 'hks_dates.json'), JSON.stringify({ fetched: new Date().toISOString(), list }, null, 1));
  return list;
}
module.exports = { fetchHks, parse };
if (require.main === module) fetchHks().then(l => {
  const c = {}; l.forEach(x => { c[x.status] = (c[x.status] || 0) + 1; });
  console.log('条数', l.length, JSON.stringify(c), '有开始日', l.filter(x => x.s).length, '有结束日', l.filter(x => x.e).length, '有报名截止', l.filter(x => x.due).length);
  console.log([...new Set(l.map(x => x.due).filter(Boolean))].slice(0, 8));
});
