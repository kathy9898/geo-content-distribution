// 一键更新：node update.js          （用本地数据重新合并、去重、评分）
//          node update.js --fetch  （先刷新黑客松.com 日期和 HackerTrip 报名截止日，并尝试拉原站最新数据；任一失败则沿用本地文件）
// 输入：dashboard_data.js（原站）+ extra_activities.json（人工补充）+ date_patches.json（人工核实的日期）
// 输出：ucloud_act.js + ucloud_opc.js（页面读取）+ changes.md（本次变化）+ dup_review.md（疑似重复，待人工确认）
const fs = require('fs');
const path = require('path');
const { fetchHks } = require('./fetch_hks');
const { fetchHt, htSlug } = require('./fetch_ht');
const { fetchEnd, pagesOf, AD } = require('./fetch_end');
const actStatus = require('./status');
const { scoreOpc } = require('./opc');
const dir = __dirname;
const P = f => path.join(dir, f);
const SOURCE = 'https://astraflow-channel-radar.app.workbuddy.host/dashboard_data.js';

const now = new Date();
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const today = ymd(now);

const loadWindow = code => { const window = {}; new Function('window', code)(window); return window; };

async function fetchSource() {
  const res = await fetch(SOURCE, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error('拉取失败 HTTP ' + res.status);
  const code = await res.text();
  const w = loadWindow(code);
  if (!Array.isArray(w.ACT) || w.ACT.length < 100 || !Array.isArray(w.OPC)) throw new Error('拉到的数据结构不对，已放弃覆盖');
  const old = fs.readFileSync(P('dashboard_data.js'), 'utf8');
  if (old === code) { console.log('原站数据没有变化'); return; }
  fs.mkdirSync(P('backup'), { recursive: true });
  fs.writeFileSync(P('backup/dashboard_data.' + today + '.' + Date.now() + '.js'), old);
  fs.writeFileSync(P('dashboard_data.js'), code);
  console.log('原站数据已更新，活动', w.ACT.length, '园区', w.OPC.length);
}

/* ---------- 去重 ---------- */
// 同一场活动在不同来源写法不同，这里逐组登记；只登记确认过是同一场的
const ALIAS = [
  ['payathon', /PAYATHON/i],
  ['hackflows-s1', /HackFlows/i],
  ['spatialjoy', /Spatial Joy.*Rokid/i],
  ['zhihu-gba', /知乎黑客松.*湾区共创季/],
  ['globalnext', /Global NEXT/i],
  ['modelscope-devcon', /魔搭开发者大会/],
  ['qualcomm-robot', /高通具身智能与机器人开发者大会/],
  ['xlab', /X-Lab 年度大会/i],
  ['v2fun', /房间异想.*V2Fun/i],
  ['qoder-campus', /Qoder 高校创造力大赛/i],
  ['jinyi', /锦衣黑客松/],
  ['yungu-camp', /中国云谷.*高校训练营/],
  ['wakeathon', /雾客松|WAKEATHON/i],
];
// 看着像重复、核实过是两场的，不再提示
const NOT_DUP = [
  [/DDC2026地瓜机器人开发者大会/, /DDC 2026 地瓜机器人黑客松/], // 大会与其子赛事，报名通道分开
  [/MetaEarth Hackathon 2026: HARBOR/, /Meta Earth Hackathon 2026: BEACON/], // 全球赛区与中国台湾赛区
];
const notDup = (a, b) => NOT_DUP.some(([x, y]) => (x.test(a) && y.test(b)) || (x.test(b) && y.test(a)));
const norm = t => String(t || '').toLowerCase().replace(/[^\u4e00-\u9fa5a-z0-9]/g, '').replace(/20\d\d/g, '').replace(/第[一二三四五六七八九十\d]+届/g, '');
const keyOf = a => { const hit = ALIAS.find(x => x[1].test(a.t)); return hit ? hit[0] : norm(a.t) + '|' + (a.c || '').replace(/市$/, ''); };
const RANK = { '人工核实': 10, '观猹': 5, 'AI Builder Lab': 4, 'WaytoAGI Events': 4, '魔搭社区': 4, '趣探索': 3, 'HackerTrip': 3, '黑客松.com': 2, 'lu.ma': 2, 'Devfolio': 1, 'Devpost': 1 };

function pickDate(list, field) {
  const manual = list.find(a => a.src === '人工核实' && a[field]);
  if (manual) return { v: manual[field], all: [manual[field]] };
  const count = {};
  list.forEach(a => { if (a[field]) count[a[field]] = (count[a[field]] || 0) + 1; });
  const all = Object.keys(count);
  // 多数优先；票数相同取较晚的，避免把仍在进行的活动误判为过期
  all.sort((x, y) => count[y] - count[x] || (x < y ? 1 : -1));
  return { v: all[0] || '', all };
}

function merge(list) {
  list.sort((x, y) => (RANK[y.src] || 0) - (RANK[x.src] || 0));
  const m = Object.assign({}, list[0]);
  for (const a of list.slice(1)) for (const f of ['c', 'm', 'o', 'vo', 'ru', 'g', 'u', 'contact', 'due']) if (!m[f] && a[f]) m[f] = a[f];
  const e = pickDate(list, 'e'), s = pickDate(list, 's');
  m.e = e.v; m.s = s.v;
  m.conflict = e.all.length > 1 ? '各来源结束日期不一致：' + e.all.sort().join(' / ') : '';
  const base = list.find(a => a.src !== '人工核实');
  m.sc0 = base ? base.sc : null;
  const manual = list.find(a => a.src === '人工核实');
  if (manual) { m.manual = true; if (manual.buzz) m.buzzManual = manual.buzz; if (base) m.d = base.d; }
  m.srcs = [...new Set(list.map(a => a.src))];
  m.dup = list.length;
  m.titles = [...new Set(list.map(a => a.t))];
  m.slugs = [...new Set(list.flatMap(a => [a.u, a.vo, a.ru].map(htSlug)).filter(Boolean))];
  return m;
}

/* ---------- 评分 ---------- */
const tier = (txt, rules, base) => rules.reduce((best, [re, v]) => (re.test(txt) && v > best ? v : best), base);
const AI = /(?<![A-Za-z])AI(?![a-z])|人工智能|云计算|云服务|云原生|云主机|上云/;
const PRODUCT = [
  [/GPU|算力|超算|智算|显卡|卡时|AI ?Infra|模型训练|微调|推理|Kernel|编译器/i, 5],
  [/大模型|LLM|模型调用|(?<![A-Za-z])token(?![a-z])|词元|模型 ?API|训练(?!营)/i, 4],
  [/Agent|智能体|AIGC|多模态|AI ?应用|Skills|vibe/i, 3],
  [AI, 2],
];
// 客群优先级（市场侧确定）：OPC / FDE 优选 > 小 B 次选 > B 端企业、高校最后
// 泛开发者活动没有指明身份，暂放在小 B 与企业/高校之间
const AUD = [
  ['OPC / FDE', 5, /OPC|一人公司|超级个体|独立开发|FDE|前线部署|AI ?入企/i],
  ['小B', 4, /中小企业|小微|个体工商户|初创|创业|创客|小团队|商家|主理人|startup/i],
  ['开发者', 3, /开发者|黑客松|hackathon|developer|builder|创造者|程序员|工程师/i],
  ['企业/高校', 2, /企业|伙伴|渠道|数字化|AI ?转型|学生|高校|大学|校园/i],
];
const CAMPUS = /高校|大学|校园|学生/;
// 标题点明的人群给满分；只在摘要里提到的减 0.5，避免大会里一个分论坛就和专场同分
function audience(a) {
  const inTitle = AUD.find(x => x[2].test(a.t));
  const campus = CAMPUS.test(a.t) && !(inTitle && inTitle[1] === 5);
  if (campus) return { seg: '企业/高校', v: 2 };
  const any = AUD.find(x => x[2].test([a.t, a.g].join(' ')));
  if (!any) return { seg: '未识别', v: 1 };
  return { seg: any[0], v: any[2].test(a.t) || any[1] < 4 ? any[1] : any[1] - 0.5 };
}
const FORM = [[/黑客松|hackathon|大会|大赛|峰会|OPC|社区|年会|创新周|会议/i, 4]];
const HACK = /黑客松|hackathon|开发大赛|开发者大赛|创造力大赛/i;
const CREDIT = /算力补贴|算力支持|算力券|算力费|算力资源|卡时|词元|Tokens? ?额度|模型额度|调用额度|API ?额度|赠金|云资源|测试算力/i;
const OVERSEAS = /迪拜|新加坡|Berkeley|Kolkata|Delhi|Indore|Cambridge|海外|美国|印度/;
const days = d => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
const status = a => actStatus(a, today);
const RIVAL = /华为云|昇腾|阿里云|魔搭|腾讯云|火山引擎|百度智能云|天翼云|移动云|超算互联网|京东云/;

function score(a) {
  const txt = [a.t, a.g, a.c].join(' ');
  let prod = tier(txt, PRODUCT, 1);
  // 黑客松/开发赛的参赛者现场要烧模型和算力，比同题材会议更需要额度支持
  if (HACK.test(a.t) && prod >= 3) prod = Math.min(5, prod + 1);
  const { seg, v: aud } = audience(a);
  let form = tier(a.t, FORM, 2);
  if (/线下/.test(a.m || '')) form = Math.min(5, form + 1);
  const buzz = a.buzzManual || Math.max(1, Math.min(5, a.d ? (a.d[1] + a.d[3]) / 2 : 3));
  // 时点窗口看还剩多少天可以筹备：未开始看开始日，进行中看结束日
  const st = status(a);
  const lead = a.s && a.s > today ? days(a.s) : a.e ? days(a.e) : a.due ? days(a.due) : null;
  const win = st === 'expired' ? 1 : lead === null ? 2 : lead >= 21 ? 5 : lead >= 10 ? 4 : lead >= 4 ? 2 : 1;
  let sc = (aud * 45 + prod * 25 + form * 15 + buzz * 10 + win * 5) / 5;
  const overseas = !a.manual && a.src !== '魔搭社区' && (OVERSEAS.test([a.c, a.t].join(' ')) || !/[\u4e00-\u9fa5]/.test(a.t + (a.c || '')));
  if (overseas) sc *= 0.6;
  if (st === 'endsToday') sc *= 0.7;
  return {
    sc: Math.round(sc * 10) / 10, pm: [aud, prod, form, buzz, win], seg, overseas, status: st,
    credit: CREDIT.test(txt),
    rival: RIVAL.test([a.t, a.o].join(' ')),
    tight: st === 'live' && !!a.s && a.s > today && days(a.s) < 7,
  };
}

/* ---------- 用黑客松.com 页面补日期和官方链接 ---------- */
function enrich(m, hks) {
  const x = m.titles.map(t => hks.get(norm(t))).find(Boolean);
  if (!x) return;
  if (!m.s && x.s) m.s = x.s;
  if (!m.e && x.e) m.e = x.e;
  if (!m.c && x.city) m.c = x.city;
  if (!m.vo && !m.ru && /^https?:\/\/[^（\s]+$/.test(x.url)) m.ru = x.url;
  if (m.manual) return;
  if (x.due) m.due = x.due;
  m.byDue = !m.e && !m.s && !!m.due;
  if (x.status === 'closed') m.regClosed = true;
  if (!m.e && x.status === 'ended') m.ended = true;
}

// 原站把黑客松.com 的报名截止日填进了开始日，这里挪回 due
function fixDeadline(a, hks) {
  if (a.src !== '黑客松.com') return a;
  const x = hks.get(norm(a.t));
  if (!x || !x.due || x.s || a.s !== x.due) return a;
  return Object.assign({}, a, { s: '', due: x.due });
}

// HackerTrip 的参赛报名截止日。和已有日期打架时取较晚的，宁可多看一眼也不错过
function enrichHt(m, ht) {
  const x = m.slugs.map(s => ht.get(s)).find(Boolean);
  delete m.slugs;
  if (!x) return;
  if (m.due && m.due !== x.due) {
    m.conflict = [m.conflict, '各来源报名截止不一致：' + [m.due, x.due].sort().join(' / ')].filter(Boolean).join('；');
    if (x.due > m.due) m.due = x.due;
  } else m.due = x.due;
  m.byDue = !m.e && !m.s;
}

// 平台详情页里整个活动的结束日（含决赛、结果公布）。比已有结束日晚才覆盖
function enrichEnd(m, hks, ends) {
  const hit = pagesOf(m, hks).map(u => ends.get(u)).filter(Boolean)
    // 结束日比开始日还早，或比报名截止早两个月以上，多半是链接指到了往届
    .filter(x => (!m.s || x.end >= m.s) && (!m.due || Date.parse(m.due) - Date.parse(x.end) < 60 * 86400000))
    .sort((a, b) => a.end < b.end ? 1 : -1)[0];
  if (!hit) return;
  if (hit.reg && hit.reg > (m.due || '')) { m.due = hit.reg; delete m.regClosed; }
  if (!m.e || hit.end > m.e) { m.e = hit.end; m.endRef = hit.url; }
  m.ended = false;
  m.byDue = false;
}

// 来源里混进的广告链接不能当官网展示
function dropAdLinks(m) {
  for (const f of ['u', 'vo', 'ru']) if (m[f] && AD.test(m[f])) { m[f] = ''; if (f === 'vo') { m.vk = ''; m.vg = 'suspect'; } }
}

// 部分来源的摘要带 Markdown 记号，且换行已被压掉
function cleanText(s) {
  return String(s || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/!\[[^\]]*$/, '…')
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\s*(#{1,6}\s+\S+\s+)?\|[^|]*\|.*?\|\s*:?-{2,}.*$/, '…') // 压成一行的表格读不了，直接截掉
    .replace(/^\s*#{1,6}\s+(活动简介|项目简介)?\s*/, '')
    .replace(/\s*#{1,6}\s+(\S+)\s*/g, (x, h) => '｜' + h + (h.length <= 8 ? '：' : ' '))
    .replace(/\s*#{1,6}\s*(?=…|$)/, '')
    .replace(/…{2,}/g, '…').trim();
}

/* ---------- 人工核实的日期补丁（date_patches.json），优先级高于任何来源 ---------- */
function applyPatch(m, p) {
  for (const f of ['s', 'e', 'due', 'vo', 'c', 'm', 'g', 'ongoing', 'regClosed']) if (p[f]) m[f] = p[f];
  if (p.title) m.t = p.title; // 原数据标题残缺时改名；m.titles 保留原名用于匹配
  if (p.e) { m.ended = false; m.conflict = ''; }
  if (p.note) m.conflict = p.note;
  m.byDue = !m.e && !m.s && !!m.due;
  m.dateChecked = p.checked;
  if (p.ref) m.ref = p.ref;
}

/* ---------- 主流程 ---------- */
(async () => {
  let sourceOk = null; // null = 本次没尝试拉原站
  if (process.argv.includes('--fetch')) {
    for (const [name, fn] of [['黑客松.com', fetchHks], ['原站', fetchSource], ['HackerTrip', fetchHt], ['活动结束日', fetchEnd]]) {
      try { await fn(); console.log(name, '刷新完成'); if (name === '原站') sourceOk = true; }
      catch (e) { console.log(name, '刷新失败，沿用本地数据：', e.message); if (name === '原站') sourceOk = false; }
    }
  }
  // 原站要求带完整分享链接，脚本拿不到；状态写入 source_state.json，页面据此显示“原站数据 未知”
  const srcStateFile = P('source_state.json');
  const srcState = fs.existsSync(srcStateFile)
    ? JSON.parse(fs.readFileSync(srcStateFile, 'utf8'))
    : { ok: null, checked: null, fetchedAt: null };
  if (sourceOk !== null) {
    srcState.ok = sourceOk;
    srcState.checked = today;
    if (sourceOk) srcState.fetchedAt = today;
    fs.writeFileSync(srcStateFile, JSON.stringify(srcState, null, 2) + '\n');
  }
  const hksFile = fs.existsSync(P('hks_dates.json')) ? JSON.parse(fs.readFileSync(P('hks_dates.json'), 'utf8')) : { fetched: '', list: [] };
  const hks = new Map(hksFile.list.map(x => [norm(x.t), x]));
  const htFile = fs.existsSync(P('ht_dates.json')) ? JSON.parse(fs.readFileSync(P('ht_dates.json'), 'utf8')) : { list: [] };
  const ht = new Map(htFile.list.map(x => [x.slug, x]));
  const endFile = fs.existsSync(P('end_dates.json')) ? JSON.parse(fs.readFileSync(P('end_dates.json'), 'utf8')) : { list: [] };
  const ends = new Map(endFile.list.map(x => [x.url, x]));
  const base = loadWindow(fs.readFileSync(P('dashboard_data.js'), 'utf8')).ACT;
  const extra = JSON.parse(fs.readFileSync(P('extra_activities.json'), 'utf8')).map(x => Object.assign({
    src: '人工核实', cf: 'high', vg: 'ok', vk: 'site', ru: '', vn: '人工打开来源页核实于 ' + x.checked + '；声量分为人工估计', sc: null,
  }, x));
  const alive = base.filter(a => ['ok', 'suspect'].includes(a.vg)).map(a => fixDeadline(a, hks)).concat(extra);
  const groups = new Map();
  alive.forEach(a => { const k = keyOf(a); (groups.get(k) || groups.set(k, []).get(k)).push(a); });

  const patches = fs.existsSync(P('date_patches.json')) ? JSON.parse(fs.readFileSync(P('date_patches.json'), 'utf8')) : [];
  const used = new Set();
  const out = [...groups.entries()].map(([key, list]) => {
    const m = merge(list);
    dropAdLinks(m);
    enrich(m, hks);
    dropAdLinks(m);
    enrichHt(m, ht);
    enrichEnd(m, hks, ends);
    // 带 u 的补丁按链接匹配（标题残缺到无法区分时用），否则按标题
    const p = patches.find(x => x.u ? [m.u, m.vo].includes(x.u) : m.titles.some(t => norm(t) === norm(x.t)));
    if (p) { used.add(p); if (p.drop) return null; applyPatch(m, p); }
    m.g = cleanText(m.g);
    Object.assign(m, score(m), { key });
    delete m.buzzManual;
    return m;
  }).filter(Boolean).sort((a, b) => b.sc - a.sc);
  console.log('日期补丁', patches.length, '条，命中', used.size);
  patches.filter(p => !used.has(p)).forEach(p => console.log('  未命中（标题可能已变）：', p.t));

  // 园区重打分
  const parks = scoreOpc(loadWindow(fs.readFileSync(P('dashboard_data.js'), 'utf8')).OPC);
  fs.writeFileSync(P('ucloud_opc.js'), '// 由 update.js 生成，请勿手改\nwindow.OPC_U_META = ' + JSON.stringify(parks.meta) + ';\nwindow.OPC_U = ' + JSON.stringify(parks.list) + ';\n');
  console.log('园区', parks.list.length, JSON.stringify(parks.meta.plays), '点名且有电话', parks.meta.namedPhone);
  console.log(parks.list.filter(o => o.pl === '主攻园区').slice(0, 8).map(o => o.sc + ' ' + o.d.join('') + ' ' + o.n + ' ' + o.c).join('\n'));

  // 变化摘要：和上一版对比
  let prev = [];
  if (fs.existsSync(P('ucloud_act.js'))) prev = loadWindow(fs.readFileSync(P('ucloud_act.js'), 'utf8')).ACT_U || [];
  const prevBy = new Map(); prev.forEach(a => (a.titles || [a.t]).forEach(t => prevBy.set(norm(t), a)));
  const find = a => a.titles.map(t => prevBy.get(norm(t))).find(Boolean);
  const added = out.filter(a => !find(a));
  const expired = out.filter(a => a.status === 'expired' && find(a) && find(a).status !== 'expired');
  const moved = out.filter(a => { const p = find(a); return p && (p.e !== a.e || p.due !== a.due); });
  const line = a => `- ${a.sc.toFixed(0)} 分｜${a.t}｜${a.c || '城市未知'}｜${a.byDue ? '报名截止 ' + a.due : (a.s || '?') + ' → ' + (a.e || '结束日待确认')}`;
  const sec = (h, l, f = line) => `## ${h}（${l.length}）\n${l.length ? l.map(f).join('\n') : '无'}\n`;
  fs.writeFileSync(P('changes.md'), `# 本次更新变化 ${today}\n\n` + [
    sec('新增', added), sec('新过期', expired),
    sec('结束日 / 报名截止有变化', moved, a => `- ${a.t}：结束 ${find(a).e || '空'} → ${a.e || '空'}，报名截止 ${find(a).due || '空'} → ${a.due || '空'}`),
  ].join('\n'));

  // 疑似重复：只提示，不自动合并
  const bg = t => { const s = norm(t).replace(/黑客松|hackathon|大赛|大会|全球|开发者/g, ''); const r = new Set(); for (let i = 0; i < s.length - 1; i++) r.add(s.slice(i, i + 2)); return r; };
  const cn = out.filter(a => !a.overseas && a.status !== 'expired').map(a => [a, bg(a.t)]);
  const sus = [];
  for (let i = 0; i < cn.length; i++) for (let j = i + 1; j < cn.length; j++) {
    const [a, x] = cn[i], [b, y] = cn[j];
    if (x.size < 3 || y.size < 3) continue;
    let k = 0; x.forEach(v => y.has(v) && k++);
    const s = k / (x.size + y.size - k);
    if (s >= 0.4 && !notDup(a.t, b.t)) sus.push(`- ${s.toFixed(2)}｜${a.t}（${a.e || '?'}）⇄ ${b.t}（${b.e || '?'}）`);
  }
  fs.writeFileSync(P('dup_review.md'), `# 疑似重复（${sus.length}）\n\n确认是同一场的，加到 update.js 的 ALIAS 表。\n\n${sus.join('\n') || '无'}\n`);

  const cnt = {}; out.forEach(r => { cnt[r.status] = (cnt[r.status] || 0) + 1; });
  const meta = { built: today, total: out.length, status: cnt, hksFetched: hksFile.fetched.slice(0, 10),
    source: { ok: srcState.ok === true, checked: srcState.checked || null, fetchedAt: srcState.fetchedAt || null } };
  fs.writeFileSync(P('ucloud_act.js'), '// 由 update.js 生成，请勿手改\nwindow.ACT_U_META = ' + JSON.stringify(meta) + ';\nwindow.ACT_U = ' + JSON.stringify(out) + ';\n');

  console.log('输入', alive.length, '→ 去重后', out.length, JSON.stringify(cnt), '合并组', out.filter(a => a.dup > 1).length, '日期冲突', out.filter(a => a.conflict).length);
  console.log('新增', added.length, '疑似重复', sus.length);
  console.log('--- 进行中 国内 TOP25');
  out.filter(a => a.status === 'live' && !a.overseas).slice(0, 25).forEach(a => console.log(a.sc, a.pm.join(''), a.t, a.c, a.e || (a.byDue ? a.due : '开始' + a.s), a.byDue ? '[报名截止]' : '', a.credit ? '[算力权益]' : '', a.rival ? '[厂商主场]' : '', a.manual ? '[人工]' : ''));
  console.log('--- 待确认日期 国内');
  out.filter(a => a.status === 'nodate' && !a.overseas).forEach(a => console.log(a.sc, a.t, '|', a.c, a.s, '|', a.src, '|', a.vo || a.ru || a.u));
})().catch(e => { console.error('更新失败：', e.message); process.exit(1); });
