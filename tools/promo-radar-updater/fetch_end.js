// 抓各平台详情页里“整个活动”的结束日（含决赛、结果公布），输出 end_dates.json
// 单独运行：node fetch_end.js          只补还没抓到的
//          node fetch_end.js --all    全部重抓
const fs = require('fs');
const path = require('path');
const P = f => path.join(__dirname, f);

// 来源数据里混进来的页面广告链接，不是活动本身
const AD = /utm_source=heikesong|dorahacks\.io\/hackathon\/(EVM|codegeex)\b/i;
const norm = t => String(t || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]/g, '');
const PLATFORM = /unstop\.com\/|dorahacks\.io\/hackathon\/|\.devpost\.com|hackertrip\.(space|cn)\/(en\/)?hackathon\//;

const UA = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36' };
const text = h => h.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const max = l => l.filter(Boolean).sort().pop() || '';

async function get(url, headers) {
  const res = await fetch(url, { headers: headers || UA, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
  return res.text();
}

// Unstop 直连返回 403，经阅读器取。页面时间带时区，统一换成北京时间的日期
function unstopDate(s) {
  const m = s.match(/(\d{1,2}) ([A-Z][a-z]{2}) (\d\d), (\d\d):(\d\d) ([AP])M ([A-Z]{3})/);
  if (!m) return '';
  const off = { PST: -8, PDT: -7, UTC: 0, GMT: 0, IST: 5.5, CST: 8 }[m[7]];
  if (off === undefined) return '';
  const h = (+m[4] % 12) + (m[6] === 'P' ? 12 : 0);
  const t = Date.UTC(2000 + +m[3], MON[m[2].toLowerCase()] - 1, +m[1], h, +m[5]) + (8 - off) * 3600000;
  return new Date(t - 60000).toISOString().slice(0, 10); // 减一分钟：00:00 截止算前一天
}
const UD = /\d{1,2} [A-Z][a-z]{2} \d\d, \d\d:\d\d [AP]M [A-Z]{3}/g;
function parseUnstop(md) {
  const i = md.indexOf('## Stages and Timelines');
  const sec = i < 0 ? '' : md.slice(i + 5).split(/\n## /)[0];
  const reg = (md.match(/\*\*Registration Deadline\*\*\s+([^\n]+)/) || [])[1] || '';
  return { end: max((sec.match(UD) || []).map(unstopDate)), reg: unstopDate(reg) };
}

function parseDora(html) {
  const m = [...html.matchAll(/"endDate"\s*:\s*"(20[^"]+)"/g)].map(x => new Date(Date.parse(x[1]) + 8 * 3600000 - 60000).toISOString().slice(0, 10));
  return { end: max(m) };
}

function parseDevpost(main, dates) {
  const m = main.match(/"endDate"\s*:\s*"(20\d\d-\d\d-\d\d)/);
  const base = m ? m[1] : '';
  if (!base) return { end: '' };
  // 日程页列出评审和公布时间，没写年份：比提交截止月份小很多的算下一年
  const t = text(dates);
  const i = t.indexOf('Schedule');
  const later = [...t.slice(i < 0 ? 0 : i, i + 900).matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}) at/g)]
    .map(x => {
      const mo = MON[x[1].slice(0, 3).toLowerCase()];
      const d = iso(+base.slice(0, 4) + (mo < +base.slice(5, 7) - 6 ? 1 : 0), mo, +x[2]);
      return d > base && Date.parse(d) - Date.parse(base) < 90 * 86400000 ? d : '';
    });
  return { end: max([base, ...later]) };
}

function parseHt(html) {
  const t = text(html);
  const i = t.indexOf('赛事安排');
  const m = i < 0 ? null : t.slice(i, i + 200).match(/活动时间 (20\d\d)年(\d{1,2})月(\d{1,2})日(?:\s*至\s*(?:(20\d\d)年)?(?:(\d{1,2})月)?(\d{1,2})日)?/);
  if (!m) return { end: '' };
  return { end: m[6] ? iso(m[4] || m[1], m[5] || m[2], m[6]) : iso(m[1], m[2], m[3]) };
}

async function one(url) {
  if (/unstop\.com/.test(url)) return parseUnstop(await get('https://r.jina.ai/' + url, {}));
  if (/dorahacks\.io/.test(url)) return parseDora(await get(url));
  if (/devpost\.com/.test(url)) {
    const u = new URL(url);
    const main = await get(url);
    const dates = await get(u.origin + '/details/dates').catch(() => '');
    return parseDevpost(main, dates);
  }
  return parseHt(await get(url));
}

// 每条活动对应的详情页：自带链接优先，没有就用黑客松.com 的官方链接
function pagesOf(a, hks) {
  const own = [a.u, a.vo, a.ru];
  const x = (a.titles || [a.t]).map(t => hks.get(norm(t))).find(Boolean);
  if (x) own.push(x.url);
  return [...new Set(own.filter(u => u && PLATFORM.test(u) && !AD.test(u)))];
}

async function fetchEnd(all) {
  const window = {};
  new Function('window', fs.readFileSync(P('ucloud_act.js'), 'utf8'))(window);
  const hks = new Map(JSON.parse(fs.readFileSync(P('hks_dates.json'), 'utf8')).list.map(x => [norm(x.t), x]));
  const old = fs.existsSync(P('end_dates.json')) ? JSON.parse(fs.readFileSync(P('end_dates.json'), 'utf8')).list : [];
  const by = new Map(old.map(x => [x.url, x]));
  const urls = [...new Set(window.ACT_U.flatMap(a => pagesOf(a, hks)))].filter(u => all || !(by.get(u) || {}).end);
  const save = () => fs.writeFileSync(P('end_dates.json'), JSON.stringify({ fetched: new Date().toISOString(), list: [...by.values()] }, null, 1));
  let ok = 0, fail = 0;
  const run = async (list, workers, gap) => {
    let n = 0;
    await Promise.all(Array.from({ length: workers }, async () => {
      while (n < list.length) {
        const url = list[n++];
        for (let k = 0; k < 3; k++) {
          try {
            const r = await one(url);
            if (r.end) { by.set(url, Object.assign({ url }, r)); ok++; } else fail++;
            break;
          } catch (e) {
            if (e.status === 429 && k < 2) { await sleep(30000); continue; }
            fail++; break;
          }
        }
        save();
        await sleep(gap);
      }
    }));
  };
  await Promise.all([
    run(urls.filter(u => /unstop/.test(u)), 1, 3200), // 阅读器有频率限制
    run(urls.filter(u => !/unstop/.test(u)), 4, 200),
  ]);
  save();
  console.log('详情页', urls.length, '取到结束日', ok, '没取到', fail, '累计', by.size);
}

module.exports = { fetchEnd, pagesOf, AD };
if (require.main === module) fetchEnd(process.argv.includes('--all')).catch(e => { console.error(e.message); process.exit(1); });
