// OPC 园区按优刻得业务重新打分（算力 / GPU / 云主机 + OPC、FDE、小 B 客群）
const DIMS = ['客群匹配', '算力需求', '合作抓手', '带量能力', '依据可信'];
const WEIGHTS = [30, 30, 20, 10, 10];

const POLICY = /算力券|模型券|(?<![A-Za-z])tokens?(?![a-z])|词元|算力补贴|算力补助|算力费|算力奖补|算力资源|算力支持|卡时/i;
const HEAVY = /大模型|具身|机器人|自动驾驶|智能网联|生物|医药|仿真|视频|漫剧|动画|科研/;
const ACTIVITY = /大赛|沙龙|路演|黑客松|训练营|峰会|工作坊/;
const RIVAL = /华为云|昇腾|阿里云|腾讯云|火山引擎|百度智能云|天翼云|移动云|京东云/;
const BAD = ['dead', 'noevi', 'unreachable'];

function scoreOne(o) {
  const ind = o.i || '', cp = o.cp || '', all = [o.n, o.g, cp].join(' ');
  const aud = /FDE|前线部署|企业服务|SaaS|数字化|转型/i.test(ind) ? 5
    : /AI应用|Agent|智能体|软件|开发|大模型|人工智能/i.test(ind) ? 4
    : /AIGC|内容|漫剧|短剧|电商|跨境|设计|游戏/i.test(ind) ? 3 : 2;
  const policy = POLICY.test(cp), heavy = HEAVY.test(ind);
  const power = policy ? (heavy ? 5 : 4) : heavy ? 3 : cp ? 2 : 1;
  const act = ACTIVITY.test((o.g || '') + cp);
  const hook = Math.min(5, 1 + (o.ph ? 2 : o.ct ? 1 : 0) + (act ? 2 : 0));
  const size = o.d[0] || 1;
  const proof = BAD.includes(o.vg) ? 1 : o.nm ? 5 : o.sh ? 3 : o.vg === 'ok' || o.vg === 'weak' ? 2 : 1;
  const d = [aud, power, hook, size, proof];
  const sc = d.reduce((s, v, i) => s + v / 5 * WEIGHTS[i], 0);
  const rival = RIVAL.test(all);

  const pl = BAD.includes(o.vg) || (!o.ph && !o.nm) ? '待核实'
    : sc >= 80 ? '主攻园区' : sc >= 68 ? '重点跟进' : sc >= 54 ? '轻量试水' : '暂不投入';

  const steps = [];
  if (pl === '待核实') steps.push(o.ph ? '先打电话确认园区是否在运营、在园 OPC 数量' : '先找到有效联系方式，再确认是否在运营');
  else {
    steps.push(policy ? '问清算力券 / 模型券的承接方和准入条件，争取把优刻得 GPU 与云主机列入可兑付清单'
      : heavy ? '园内产业吃算力但未见补贴政策，先了解团队现在用谁的 GPU，给试用额度'
      : '用云主机赠金做入驻礼包切入');
    steps.push(act ? '园区在办赛事或沙龙，联合出一场，我们给讲师和算力额度' : '提议联合办一场 Agent 实战工作坊');
  }
  if (rival) steps.push('材料里提到其他云厂商，先问有没有排他条款');

  return Object.assign({}, o, {
    sc0: o.sc, od: o.d, d, sc: Math.round(sc * 10) / 10, pl,
    ac: steps.map((s, i) => '①②③'[i] + ' ' + s).join('；'),
    un: [o.cp, o.ph, o.i].filter(x => !x).length,
    policy, rival,
  });
}

function scoreOpc(list) {
  const out = list.map(scoreOne).sort((a, b) => b.sc - a.sc);
  const plays = {};
  out.forEach(o => { plays[o.pl] = (plays[o.pl] || 0) + 1; });
  return { list: out, meta: { dims: DIMS, weights: WEIGHTS, plays, policy: out.filter(o => o.policy).length, namedPhone: out.filter(o => o.nm && o.ph).length } };
}
module.exports = { scoreOpc };
