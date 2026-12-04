# 优刻得 · 外部合作推广信息源（交付说明）

纯静态页面，无后端、无数据库、无构建步骤，原生 JavaScript。

## 目录
- site/     页面运行所需的全部文件，整个目录放到任意静态路径即可（如 /tools/promo-radar/）
- updater/  数据更新脚本（Node.js 18+，仅用内置模块，无需 npm install）

## 一、接入页面（site/）
入口 site/index.html，依赖同目录 4 个脚本（相对路径，保持同目录即可）：
- dashboard_data.js  原始数据（window.META / ACT / OPC，约 1.7MB）
- status.js          活动状态口径（window 与 Node 共用）
- ucloud_act.js      活动数据（window.ACT_U，页面优先读取）
- ucloud_opc.js      园区数据（window.OPC_U，页面优先读取，约 1.6MB）

接入建议：
1. 推荐用 iframe 或独立路由挂载。页面带自有全局样式，直接内联进现有页面可能样式冲突。
2. 无外部 CDN、无接口请求，内网可直接用。
3. 页面按「打开当天」判断活动状态，已结束的活动自动隐藏，无需定时任务。
4. 若要接入中台的登录/权限，在中台路由层拦截即可，页面本身不处理鉴权。
5. 数据合计约 3.6MB，如需优化可开 gzip，或把 ucloud_opc.js 改为按需加载。

## 二、数据更新（updater/）
cd updater
node update.js            # 用本地数据重新合并、去重、评分
node update.js --fetch    # 先联网刷新黑客松.com / HackerTrip / 平台详情页日期，失败自动沿用本地
产出：ucloud_act.js、ucloud_opc.js（覆盖到 site/ 即生效），另有 changes.md、dup_review.md。

人工维护文件：
- extra_activities.json  人工补充的活动
- date_patches.json      人工核实过的日期（优先级最高）

注意：dashboard_data.js 来自原站，原站现在拒绝脚本抓取（403/502），--fetch 时会自动跳过，需要时手动替换该文件。

## 三、关键字段语义
s 活动开始日 / e 活动完整结束日（含决赛、颁奖，不是报名截止）/ due 报名截止日 / ongoing 长期开放
状态：未结束、今天结束、结束日待确认；结束日或截止日是今天的仍算有效。
活动评分：(客群匹配*45 + 产品匹配*25 + 合作形态*15 + 声量*10 + 时点窗口*5) / 5
客群优先级：OPC/FDE > 小B > 泛开发者 > 企业/高校
