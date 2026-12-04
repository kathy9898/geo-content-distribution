// 抓 HackerTrip 详情页的参赛报名截止日，输出 ht_dates.json
// 单独运行：node fetch_ht.js（也会被 update.js --fetch 调用）
const fs = require('fs');
const path = require('path');
const P = f => path.join(__dirname, f);

const htSlug = u => { const m = String(u || '').match(/hackertrip\.(?:space|cn)\/(?:en\/)?hackathon\/([\w-]+)/); return m ? m[1] : ''; };
const text = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const shift = (d, n) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);

// 页面写的是北京时间。“25 日 00:00 截止”实际最后可报的是 24 日
function parseDue(page) {
  const i = page.indexOf('赛事安排');
  if (i < 0) return null;
  const m = page.slice(i, i + 200).match(/报名截止 (\d{4}-\d\d-\d\d)(?: (\d\d:\d\d))?/);
  if (!m) return null;
  return { due: m[2] === '00:00' ? shift(m[1], -1) : m[1], raw: m[1] + (m[2] ? ' ' + m[2] : '') };
}

async function fetchHt() {
  const window = {};
  new Function('window', fs.readFileSync(P('dashboard_data.js'), 'utf8'))(window);
  const all = window.ACT.concat(JSON.parse(fs.readFileSync(P('extra_activities.json'), 'utf8')));
  const slugs = [...new Set(all.flatMap(a => [a.u, a.vo, a.ru].map(htSlug)).filter(Boolean))];
  const old = fs.existsSync(P('ht_dates.json')) ? JSON.parse(fs.readFileSync(P('ht_dates.json'), 'utf8')).list : [];
  const by = new Map(old.map(x => [x.slug, x]));
  let ok = 0, fail = 0;
  for (const slug of slugs) {
    const url = 'https://hackertrip.space/hackathon/' + slug;
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const d = parseDue(text(await res.text()));
      ok++;
      if (d) by.set(slug, Object.assign({ slug, url }, d));
    } catch (e) { fail++; }
  }
  if (!ok) throw new Error('HackerTrip 一页都没抓到');
  fs.writeFileSync(P('ht_dates.json'), JSON.stringify({ fetched: new Date().toISOString(), list: [...by.values()] }, null, 1));
  console.log('HackerTrip 页面', slugs.length, '成功', ok, '失败', fail, '有报名截止', by.size);
}

module.exports = { fetchHt, htSlug };
if (require.main === module) fetchHt().catch(e => { console.error(e.message); process.exit(1); });
