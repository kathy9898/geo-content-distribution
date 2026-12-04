// 活动状态口径：update.js 和 index.html 共用，只改这一处
// 是否结束只看整个活动的结束日（含决赛、结果公布），报名截止不等于活动结束
// 优先级：结束日 > 长期任务 > 来源标记已结束 > 开始日 / 报名截止日未到 > 结束日待确认
// 结束日是今天的当天仍算有效
(function (root) {
  function actStatus(a, today) {
    if (a.e) return a.e < today ? 'expired' : a.e === today ? 'endsToday' : 'live';
    if (a.ongoing) return 'live'; // 持续任务制，没有截止日
    if (a.ended && a.due !== today) return 'expired';
    if ((a.s && a.s >= today) || (a.due && a.due >= today)) return 'live';
    return 'nodate'; // 报名过了但不知道活动何时结束，保留待确认
  }
  // 参赛者能否报名，和活动是否结束分开看
  function regState(a, today) {
    if (a.due === today) return 'open';
    if (a.regClosed) return 'closed';
    if (a.due) return a.due < today ? 'closed' : 'open';
    return 'unknown';
  }
  actStatus.regState = regState;
  if (typeof module !== 'undefined') module.exports = actStatus;
  else { root.actStatus = actStatus; root.regState = regState; }
})(this);
