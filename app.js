const rules = [
  { id: 'S01', category: '常规环境', condition: '当前IP不属于会员常用IP', score: '-5', mode: '命中即扣分', desc: 'IP变化频繁，仅作为轻度风险信号', enabled: true },
  { id: 'S02', category: '常规环境', condition: '当前IP归属城市不属于会员常用城市', score: '-10', mode: '命中即扣分', desc: '城市与IP分别判断', enabled: true },
  { id: 'S03', category: '设备环境', condition: '当前设备号不属于会员常用设备号', score: '-25', mode: '命中即扣分', desc: 'H5清除站点数据后设备号可能变化', enabled: true },
  { id: 'S04', category: '设备环境', condition: '当前设备信息无法匹配会员历史设备信息', score: '-25', mode: '命中即扣分', desc: '设备信息作为设备环境辅助依据', enabled: true },
  { id: 'S05', category: '版本异常', condition: 'Web号缺失或不是当前最新打包版本', score: '-5', mode: '命中即扣分', desc: 'Web号为前端打包时间，不作为设备身份', enabled: true },
  { id: 'S06', category: '风险关联', condition: '当前IP命中风险IP名单', score: '-45', mode: '命中即扣分', desc: '关联账号数量仅在风险详情展示，不影响扣分', enabled: true },
  { id: 'S07', category: '风险关联', condition: '当前设备命中风险设备名单', score: '-45', mode: '命中即扣分', desc: '关联账号数量仅在风险详情展示，不影响扣分', enabled: true },
];

const scoringConfig = {
  ipScore: 5,
  cityScore: 10,
  deviceIdScore: 25,
  deviceInfoScore: 25,
  webVersionScore: 5,
  riskIpScore: 45,
  riskDeviceScore: 45,
  alertThreshold: 60,
};

const riskTgidConfig = {
  baseValue: '',
  defaultValue: '',
  disabled: false,
  siteValues: { h3: '', asia: '', qh: '' },
  inherited: { h3: true, asia: true, qh: true },
};

const alertMonitor = document.body.hasAttribute('data-alert-monitor');
const monitorDemoAgentName = 'cora001';
let loginScoreScope = { mode: 'agent', agentLineIds: alertMonitor ? [monitorDemoAgentName] : [] };
if (alertMonitor) {
  Object.assign(scoringConfig, monitorV2.defaults, monitorV2.state.scoring);
}
const monitorConfigKey = 'cora001b-monitor.environmentConfig';
const commonConfigDefaults = alertMonitor ? {
  ip: { days: 30, count: 2, expiryDays: 90, disabled: false },
  city: { days: 90, count: 5, disabled: false },
  device: { days: 180, count: 2, expiryDays: 180, disabled: false },
} : {
  ip: { days: 30, count: 5, disabled: false },
  device: { days: 30, count: 5, disabled: false },
};
const riskConfigDefaults = {
  ip: { days: 30, accounts: alertMonitor ? 21 : 90, exitDays: alertMonitor ? 90 : null, disabled: false },
  device: { days: 30, accounts: alertMonitor ? 6 : 90, exitDays: alertMonitor ? 180 : null, disabled: false },
};
const cloneConfig = defaults => Object.fromEntries(Object.entries(defaults).map(([type, rule]) => [type, { ...rule }]));
const commonEnvironmentConfig = cloneConfig(commonConfigDefaults);
const riskAssociationConfig = cloneConfig(riskConfigDefaults);
const isPositiveInteger = value => Number.isSafeInteger(value) && value > 0;

if (alertMonitor) {
  try {
    const saved = JSON.parse(localStorage.getItem(monitorConfigKey));
    for (const [type, defaults] of Object.entries(commonConfigDefaults)) {
      const rule = saved?.common?.[type];
      const expiryDays = rule?.expiryDays;
      if (!rule || ![rule.days, rule.count].every(isPositiveInteger) ||
          ('expiryDays' in defaults && !isPositiveInteger(expiryDays))) continue;
      commonEnvironmentConfig[type] = { ...defaults, days: rule.days, count: rule.count, disabled: rule.disabled === true };
      if ('expiryDays' in defaults) commonEnvironmentConfig[type].expiryDays = expiryDays;
    }
    for (const [type, defaults] of Object.entries(riskConfigDefaults)) {
      const rule = saved?.risk?.[type];
      if (!rule || ![rule.days, rule.accounts].every(isPositiveInteger) ||
          (rule.exitDays !== null && (!isPositiveInteger(rule.exitDays) || rule.exitDays <= rule.days))) continue;
      riskAssociationConfig[type] = { ...defaults, days: rule.days, accounts: rule.accounts,
        exitDays: rule.exitDays, disabled: rule.disabled === true };
    }
  } catch {
    // Invalid or unavailable storage falls back to the monitor defaults.
  }
}

function saveMonitorEnvironmentConfig() {
  if (!alertMonitor) return;
  try {
    localStorage.setItem(monitorConfigKey, JSON.stringify({ common: commonEnvironmentConfig, risk: riskAssociationConfig }));
  } catch {
    // Settings are still available for the current preview session.
  }
}

const frozenMemberIds = new Set(['2795074']);

const bands = [
  { range: '80至100', action: '正常放行', className: 'healthy', detail: '正常登录，不弹出验证；后台记录环境与分数。' },
  { range: '60至79', action: '预警观察', className: 'watch', detail: '不打扰用户；后台保留该次登录评分并继续观察后续登录。' },
  { range: '40至59', action: '单项验证', className: 'single', detail: '从可用方式中任选1项；成功后更新常用环境并恢复100分。' },
  { range: '20至39', action: '双项验证', className: 'double', detail: '完成2种不同验证；可用方式不足2项时转人工。' },
  { range: '0至19', action: '手动冻结', className: 'block', detail: '进入待验证名单，由运营核实后手动冻结。' },
];

const pendingRows = [
  {
    memberId: '2795074', user: 'hxm001@as', score: 0, action: '手动冻结', scoreCondition: 'IP不在常用IP中；设备无法证明为常用；长期风险设备关联51-100人（设备号：Win10-Chrome-RISK51Hxm8K2p）', reason: '陌生IP＋有效陌生设备；命中长期风险设备51至100人', ip: '103.88.14.26', currentDeviceId: 'Win10-Chrome-RISK51Hxm8K2p', device: '有效陌生设备', status: '验证失败', freezeStatus: '冻结', source: '系统评分', time: '2026-11-17 09:46', note: '高风险设备关联，已引导联系客服', operator: '系统', riskIps: [{ value: '45.76.188.92', accounts: 9 }], riskDevices: [{ value: 'Win10-Chrome-RISK51Hxm8K2p', accounts: 68 }],
    breakdown: [['评分基准', '本次登录从100分开始评分', '100', '100'], ['R03 组合规则', '陌生IP：103.88.14.26；有效陌生设备：Win10-Chrome-RISK51Hxm8K2p', '-45', '55'], ['R06 长期风险设备', '设备号Win10-Chrome-RISK51Hxm8K2p在48小时关联68个有效用户', '-65', '0']],
  },
  {
    memberId: '2826222', user: 'yongson005', score: 25, action: '双项验证', scoreCondition: 'IP不在常用IP中；有效设备号不在常用设备中；24小时内切换5个以上陌生环境', reason: '陌生IP＋有效陌生设备；短时间频繁切换登录环境', ip: '202.55.225.254', currentDeviceId: 'Android-Chrome-R8tLp7Qm2Xc9', device: '有效陌生设备', status: '验证失败', freezeStatus: '正常', source: '系统评分', time: '2026-11-17 09:18', note: '用户反馈更换手机', operator: '系统', riskIps: [], riskDevices: [{ value: 'Win10-Chrome-RISK51Hxm8K2p', accounts: 68 }],
    breakdown: [['评分基准', '本次登录从100分开始评分', '100', '100'], ['R03 组合规则', '陌生IP：202.55.225.254；有效陌生设备：Android-Chrome-R8tLp7Qm2Xc9', '-45', '55'], ['R07 频繁更换环境', '24小时切换5个以上陌生环境', '-30', '25']],
  },
  {
    memberId: '2826202', user: 'cora888@as', score: 55, action: '单项验证', scoreCondition: 'IP不在常用IP中；本次未获取到有效设备号', reason: '陌生IP＋设备无法证明可信；组合规则扣45分', ip: '47.76.91.34', currentDeviceId: '', device: '未获取有效设备号', status: '验证失败', freezeStatus: '正常', source: '系统评分', time: '2026-11-17 08:52', note: '风险评分预警', operator: '系统', riskIps: [{ value: '139.162.60.207', accounts: 27 }], riskDevices: [{ value: 'Android-Chrome-RISK21Demo7', accounts: 22 }],
    breakdown: [['评分基准', '本次登录从100分开始评分', '100', '100'], ['R03 组合规则', '陌生IP：47.76.91.34；未获取有效设备号', '-45', '55']],
  },
  {
    memberId: '2827144', user: 'evan001@h8', score: 100, action: '正常放行', scoreCondition: '无扣分条件', reason: '已完成验证并更新常用环境', ip: '139.162.60.207', currentDeviceId: 'Win10-Chrome-95T0XYr9BIOdkdF4a29J', device: '有效常用设备', status: '验证通过', freezeStatus: '正常', source: '系统评分', time: '2026-11-17 10:26', note: '用户验证通过', operator: '系统', resetFrom: 10, resetTime: '2026-11-17 10:26', resetOperator: 'cora', riskIps: [{ value: '139.162.60.207', accounts: 27 }], riskDevices: [],
    breakdown: [['评分基准', '本次登录从100分开始评分', '100', '100'], ['R03 组合规则', '陌生IP：139.162.60.207；有效陌生设备：Win10-Chrome-95T0XYr9BIOdkdF4a29J', '-45', '55'], ['R05 长期风险IP', 'IP 139.162.60.207在48小时关联27个有效用户', '-45', '10'], ['验证成功', '该次有效分数更新为100', '更新', '100']],
  },
  {
    memberId: '2827301', user: 'mika007@as', score: 70, action: '预警观察', scoreCondition: '长期风险IP关联9-20人（IP：45.76.188.92）', reason: '长期风险IP在48小时内关联9个有效用户', ip: '45.76.188.92', currentDeviceId: 'Android-Chrome-L2mQ8vP7sN4', device: '有效陌生设备', status: '验证失败', freezeStatus: '正常', source: '系统评分', time: '2026-11-17 10:05', note: '进入评分预警观察', operator: '系统', riskIps: [{ value: '45.76.188.92', accounts: 9 }], riskDevices: [{ value: 'Android-Chrome-RISK21Demo7', accounts: 22 }],
    breakdown: [['评分基准', '本次登录从100分开始评分', '100', '100'], ['R05 长期风险IP', 'IP 45.76.188.92在48小时关联9个有效用户', '-30', '70']],
  },
];

const alertStateByMember = {
  '2795074': {
    latestLoginScore: 88,
    latestLoginTime: '2026-11-17 10:32',
    alertStatus: '待处理',
    alertOpenedAt: '2026-11-17 08:20',
    riskEvents: [
      { time: '2026-11-17 09:46', type: '低分告警更新', ip: '103.88.14.26', device: 'Win10-Chrome-RISK51Hxm8K2p', rule: 'R03 -45；R06 -65', loginScore: 0, alertScore: 0, result: '手动冻结' },
      { time: '2026-11-17 08:20', type: '低分告警生成', ip: '103.88.14.26', device: 'Win10-Chrome-RISK51Hxm8K2p', rule: 'R03 -45', loginScore: 55, alertScore: 55, result: '单项验证' },
    ],
  },
  '2826222': {
    latestLoginScore: 86,
    latestLoginTime: '2026-11-17 10:18',
    alertStatus: '待处理',
    alertOpenedAt: '2026-11-17 09:18',
    riskEvents: [
      { time: '2026-11-17 09:18', type: '低分告警生成', ip: '202.55.225.254', device: 'Android-Chrome-R8tLp7Qm2Xc9', rule: 'R03 -45；R07 -30', loginScore: 25, alertScore: 25, result: '双项验证' },
    ],
  },
  '2826202': {
    latestLoginScore: 55,
    latestLoginTime: '2026-11-17 08:52',
    alertStatus: '待处理',
    alertOpenedAt: '2026-11-17 08:52',
    riskEvents: [
      { time: '2026-11-17 08:52', type: '低分告警生成', ip: '47.76.91.34', device: '未获取', rule: 'R03 -45', loginScore: 55, alertScore: 55, result: '单项验证' },
    ],
  },
  '2827144': {
    latestLoginScore: 100,
    latestLoginTime: '2026-11-17 10:26',
    alertStatus: '已关闭',
    alertOpenedAt: '2026-11-17 08:20',
    riskEvents: [
      { time: '2026-11-17 10:26', type: '告警关闭', ip: '139.162.60.207', device: 'Win10-Chrome-95T0XYr9BIOdkdF4a29J', rule: '验证通过，更新常用环境', loginScore: 10, alertScore: 100, result: '恢复正常' },
      { time: '2026-11-17 08:20', type: '低分告警生成', ip: '139.162.60.207', device: 'Win10-Chrome-95T0XYr9BIOdkdF4a29J', rule: 'R03 -45；R05 -45', loginScore: 10, alertScore: 10, result: '手动冻结' },
    ],
  },
  '2827301': {
    latestLoginScore: 70,
    latestLoginTime: '2026-11-17 10:05',
    alertStatus: '观察中',
    alertOpenedAt: '—',
    riskEvents: [
      { time: '2026-11-17 10:05', type: '风险事件', ip: '45.76.188.92', device: 'Android-Chrome-L2mQ8vP7sN4', rule: 'R05 -30', loginScore: 70, alertScore: 70, result: '预警观察' },
    ],
  },
};

pendingRows.forEach(row => Object.assign(row, alertStateByMember[row.memberId] || {
  latestLoginScore: row.score,
  latestLoginTime: row.time,
  alertStatus: row.score < 60 ? '待处理' : '观察中',
  alertOpenedAt: row.score < 60 ? row.time : '—',
  riskEvents: [],
}));

const loginAlertRows = [
  { id: 'LA202611190006', memberId: '2795074', user: 'hxm001@as', time: '2026-11-19 15:46', ip: '139.162.60.207', device: 'Win10-Chrome-RISK51Hxm8K2p', score: 10, condition: '命中风险IP；命中风险设备', control: '手动冻结', status: '待处理', breakdown: [['S06 风险IP', '30天内关联126个账号', '-45'], ['S07 风险设备', '30天内关联118个账号', '-45']] },
  { id: 'LA202611190021', memberId: '2795074', user: 'hxm001@as', time: '2026-11-19 15:40', ip: '45.76.188.92', device: 'Win10-Chrome-RISK51Hxm8K2p', riskIp: true, riskDevice: true, score: 10, condition: '命中风险IP；命中风险设备', control: '手动冻结', status: '验证失败', note: '同一会员再次触发风险登录，保留告警', breakdown: [['S06 风险IP', '30天内关联96个账号', '-45'], ['S07 风险设备', '30天内关联118个账号', '-45']] },
  { id: 'LA202611190005', memberId: '2826222', user: 'yongson005', time: '2026-11-19 15:18', ip: '202.55.225.254', device: 'Android-Chrome-NEW2Xc9', score: 50, condition: '设备号不常用；设备信息不匹配', control: '单项验证', status: '验证失败', note: '用户反馈更换新手机，等待再次核实', breakdown: [['S03 设备号', '设备号不属于常用设备', '-25'], ['S04 设备信息', '设备信息无法匹配历史设备', '-25']] },
  { id: 'LA202611190004', memberId: '2826202', user: 'cora888@as', time: '2026-11-19 14:52', ip: '47.76.91.34', device: '未获取', score: 30, condition: 'IP、城市、设备号、设备信息均不常用；Web号非最新', control: '双项验证', status: '待处理', breakdown: [['S01 IP', 'IP不常用', '-5'], ['S02 城市', '城市不常用', '-10'], ['S03 设备号', '未获取设备号', '-25'], ['S04 设备信息', '设备信息不匹配', '-25'], ['S05 Web号', 'Web号非最新', '-5']] },
  { id: 'LA202611190003', memberId: '2827301', user: 'mika007@as', time: '2026-11-19 14:20', ip: '45.76.188.92', device: 'Android-Chrome-L2mQ8vP7sN4', score: 55, condition: '命中风险IP', control: '单项验证', status: '待处理', breakdown: [['S06 风险IP', '30天内关联96个账号', '-45']] },
  { id: 'LA202611190002', memberId: '2861015', user: 'riskdev015@h8', time: '2026-11-19 14:05', ip: '103.27.15.15', device: 'Android-Chrome-RISK15', score: 55, condition: '命中风险设备', control: '单项验证', status: '待处理', breakdown: [['S07 风险设备', '30天内关联94个账号', '-45']] },
  { id: 'LA202611190001', memberId: '2861014', user: 'travelweb014@h8', time: '2026-11-19 13:50', ip: '203.0.113.14', device: 'Web-H5-RESET14', score: 55, condition: 'IP不常用；城市不常用；设备号不常用；Web号缺失', control: '单项验证', status: '待处理', breakdown: [['S01 IP', 'IP不常用', '-5'], ['S02 城市', '城市不常用', '-10'], ['S03 设备号', '清除H5数据后设备号变化', '-25'], ['S05 Web号', '未传Web号', '-5']] },
];

const loginRiskMarkers = {
  LA202611190006: { riskIp: true, riskDevice: true },
  LA202611190005: { riskIp: false, riskDevice: false },
  LA202611190004: { riskIp: false, riskDevice: false },
  LA202611190003: { riskIp: true, riskDevice: false },
  LA202611190002: { riskIp: false, riskDevice: true },
  LA202611190001: { riskIp: false, riskDevice: false },
};
loginAlertRows.forEach(row => Object.assign(row, loginRiskMarkers[row.id]));

const loginScoreRows = [
  { id: 'SR202611190020', memberId: '2861020', user: 'normal020@h8', time: '2026-11-19 16:20', ip: '118.31.22.20', device: 'iOS-Safari-NORMAL20', riskIp: false, riskDevice: false, score: 100, condition: '无扣分条件', control: '正常记录', disposition: '无需处置', note: '--', alerted: false, breakdown: [] },
  { id: 'SR202611190019', memberId: '2861019', user: 'ipchange019@h8', time: '2026-11-19 16:05', ip: '118.31.22.19', device: 'iOS-Safari-NORMAL19', riskIp: false, riskDevice: false, score: 95, condition: 'IP不常用', control: '正常记录', disposition: '无需处置', note: '--', alerted: false, breakdown: [['S01 IP', '当前IP不属于常用IP', '-5']] },
  { id: 'SR202611190018', memberId: '2861018', user: 'citychange018@h8', time: '2026-11-19 15:50', ip: '47.91.18.18', device: 'Win10-Chrome-NORMAL18', riskIp: false, riskDevice: false, score: 90, condition: '城市不常用', control: '正常记录', disposition: '无需处置', note: '--', alerted: false, breakdown: [['S02 城市', 'IP归属城市不属于常用城市', '-10']] },
  { id: 'SR202611190017', memberId: '2861017', user: 'webold017@h8', time: '2026-11-19 15:35', ip: '139.162.17.17', device: 'Android-Chrome-NORMAL17', riskIp: false, riskDevice: false, score: 95, condition: 'Web号不是最新版本', control: '正常记录', disposition: '无需处置', note: '建议刷新登录页获取最新版本', alerted: false, breakdown: [['S05 Web号', 'Web号不是当前最新打包版本', '-5']] },
  { id: 'SR202611190016', memberId: '2861016', user: 'h5clear016@h8', time: '2026-11-19 15:20', ip: '118.31.22.16', device: 'Web-H5-RESET16', riskIp: false, riskDevice: false, score: 70, condition: 'IP不常用；清除H5数据后设备号变化', control: '正常记录', disposition: '无需处置', note: '同城且设备信息匹配，Web号为最新', alerted: false, breakdown: [['S01 IP', '当前IP不属于常用IP', '-5'], ['S03 设备号', '清除H5数据后设备号变化', '-25']] },
  { id: 'SR202611190015', memberId: '2861115', user: 'travel015@h8', time: '2026-11-19 15:05', ip: '203.0.113.15', device: 'Web-H5-RESET15', riskIp: false, riskDevice: false, score: 60, condition: 'IP不常用；城市不常用；清除H5数据后设备号变化', control: '预警观察', disposition: '无需处置', note: '出差场景；设备信息匹配且Web号为最新', alerted: false, breakdown: [['S01 IP', '当前IP不属于常用IP', '-5'], ['S02 城市', 'IP归属城市不属于常用城市', '-10'], ['S03 设备号', '清除H5数据后设备号变化', '-25']] },
  { id: 'SR202611190014', memberId: '2861014', user: 'newdevice014@h8', time: '2026-11-19 14:50', ip: '118.31.22.14', device: 'Android-Chrome-NEW14', riskIp: false, riskDevice: false, score: 50, condition: '设备号不常用；设备信息不匹配', control: '单项验证', disposition: '验证通过', note: '核验为本人更换新手机', alerted: true, breakdown: [['S03 设备号', '设备号不属于常用设备', '-25'], ['S04 设备信息', '设备信息无法匹配历史设备', '-25']] },
  { id: 'SR202611190013', memberId: '2861013', user: 'unknown013@h8', time: '2026-11-19 14:35', ip: '203.0.113.13', device: '未获取', riskIp: false, riskDevice: false, score: 30, condition: 'IP、城市、设备号、设备信息均不常用；Web号缺失', control: '双项验证', disposition: '待验证', note: '--', alerted: true, breakdown: [['S01 IP', 'IP不常用', '-5'], ['S02 城市', '城市不常用', '-10'], ['S03 设备号', '未获取有效设备号', '-25'], ['S04 设备信息', '设备信息无法匹配', '-25'], ['S05 Web号', 'Web号缺失', '-5']] },
  { id: 'SR202611190012', memberId: '2827301', user: 'mika007@as', time: '2026-11-19 14:20', ip: '45.76.188.92', device: 'Android-Chrome-L2mQ8vP7sN4', riskIp: true, riskDevice: false, score: 55, condition: '命中风险IP', control: '单项验证', disposition: '待验证', note: '--', alerted: true, breakdown: [['S06 风险IP', '30天内关联96个账号', '-45']] },
  { id: 'SR202611190011', memberId: '2861015', user: 'riskdev015@h8', time: '2026-11-19 14:05', ip: '103.27.15.15', device: 'Android-Chrome-RISK15', riskIp: false, riskDevice: true, score: 55, condition: '命中风险设备', control: '单项验证', disposition: '待验证', note: '--', alerted: true, breakdown: [['S07 风险设备', '30天内关联94个账号', '-45']] },
  { id: 'SR202611190010', memberId: '2795074', user: 'hxm001@as', time: '2026-11-19 13:50', ip: '139.162.60.207', device: 'Win10-Chrome-RISK51Hxm8K2p', riskIp: true, riskDevice: true, score: 10, condition: '命中风险IP；命中风险设备', control: '手动冻结', disposition: '验证失败', note: '核验为异常登录，保留告警', alerted: true, breakdown: [['S06 风险IP', '30天内关联126个账号', '-45'], ['S07 风险设备', '30天内关联118个账号', '-45']] },
  { id: 'SR202611190009', memberId: '2861009', user: 'riskcity009@h8', time: '2026-11-19 13:35', ip: '139.162.60.207', device: 'iOS-Safari-NORMAL09', riskIp: true, riskDevice: false, score: 45, condition: '命中风险IP；城市不常用', control: '单项验证', disposition: '验证通过', note: '身份核验通过，告警已关闭', alerted: true, breakdown: [['S06 风险IP', '30天内关联126个账号', '-45'], ['S02 城市', 'IP归属城市不属于常用城市', '-10']] },
  { id: 'SR202611190008', memberId: '2861008', user: 'newweb008@h8', time: '2026-11-19 13:20', ip: '118.31.22.8', device: 'Android-Chrome-NEW08', riskIp: false, riskDevice: false, score: 45, condition: '设备号不常用；设备信息不匹配；Web号非最新', control: '单项验证', disposition: '验证失败', note: '验证失败，未更新常用设备', alerted: true, breakdown: [['S03 设备号', '设备号不属于常用设备', '-25'], ['S04 设备信息', '设备信息无法匹配历史设备', '-25'], ['S05 Web号', 'Web号非最新', '-5']] },
  { id: 'SR202611190007', memberId: '2861007', user: 'risknew007@h8', time: '2026-11-19 13:05', ip: '45.76.188.92', device: 'Android-Chrome-NEW07', riskIp: true, riskDevice: false, score: 5, condition: '命中风险IP；设备号不常用；设备信息不匹配', control: '手动冻结', disposition: '待验证', note: '--', alerted: true, breakdown: [['S06 风险IP', '30天内关联96个账号', '-45'], ['S03 设备号', '设备号不属于常用设备', '-25'], ['S04 设备信息', '设备信息无法匹配历史设备', '-25']] },
  { id: 'SR202611190006', memberId: '2861006', user: 'riskdevcity006@h8', time: '2026-11-19 12:50', ip: '198.51.100.6', device: 'Win10-Chrome-RISK51Hxm8K2p', riskIp: false, riskDevice: true, score: 45, condition: '命中风险设备；城市不常用', control: '单项验证', disposition: '验证通过', note: '身份核验通过，告警已关闭', alerted: true, breakdown: [['S07 风险设备', '30天内关联118个账号', '-45'], ['S02 城市', 'IP归属城市不属于常用城市', '-10']] },
  { id: 'SR202611190005', memberId: '2827144', user: 'evan001@h8', time: '2026-11-19 12:35', ip: '139.162.60.207', device: 'Win10-Chrome-95T0XYr9BIOdkdF4a29J', riskIp: false, riskDevice: false, score: 100, condition: '无扣分条件', control: '正常记录', disposition: '验证通过', note: '上次告警验证通过，本次环境已纳入常用', alerted: false, breakdown: [] },
  { id: 'SR202611190004', memberId: '2861004', user: 'travelweb004@h8', time: '2026-11-19 12:20', ip: '203.0.113.4', device: 'Web-H5-RESET04', riskIp: false, riskDevice: false, score: 55, condition: 'IP不常用；城市不常用；设备号不常用；Web号缺失', control: '单项验证', disposition: '待验证', note: '--', alerted: true, breakdown: [['S01 IP', 'IP不常用', '-5'], ['S02 城市', '城市不常用', '-10'], ['S03 设备号', '清除H5数据后设备号变化', '-25'], ['S05 Web号', '未传Web号', '-5']] },
  { id: 'SR202611190003', memberId: '2861003', user: 'ipdevice003@h8', time: '2026-11-19 12:05', ip: '203.0.113.3', device: 'Web-H5-RESET03', riskIp: false, riskDevice: false, score: 70, condition: 'IP不常用；设备号不常用', control: '正常记录', disposition: '无需处置', note: '同城且设备信息匹配', alerted: false, breakdown: [['S01 IP', 'IP不常用', '-5'], ['S03 设备号', '设备号不常用', '-25']] },
  { id: 'SR202611190002', memberId: '2861002', user: 'deviceinfo002@h8', time: '2026-11-19 11:50', ip: '118.31.22.2', device: 'Win10-Chrome-DEVICE02', riskIp: false, riskDevice: false, score: 75, condition: '设备信息不匹配', control: '正常记录', disposition: '无需处置', note: '--', alerted: false, breakdown: [['S04 设备信息', '设备信息无法匹配历史设备', '-25']] },
  { id: 'SR202611190021', memberId: '2795074', user: 'hxm001@as', time: '2026-11-19 15:40', ip: '45.76.188.92', device: 'Win10-Chrome-RISK51Hxm8K2p', riskIp: true, riskDevice: true, score: 10, condition: '命中风险IP；命中风险设备', control: '手动冻结', disposition: '验证失败', note: '同一会员再次触发风险登录，保留告警', alerted: true, breakdown: [['S06 风险IP', '30天内关联96个账号', '-45'], ['S07 风险设备', '30天内关联118个账号', '-45']] },
];

if (alertMonitor) {
  const loginKey = row => JSON.stringify([row.memberId, row.time, row.ip, row.device]);
  const scoreRecordsByKey = new Map(loginScoreRows.map(row => [loginKey(row), row]));
  for (const { id, ...alert } of loginAlertRows) {
    const key = loginKey(alert);
    const existing = scoreRecordsByKey.get(key);
    if (existing) {
      existing.alertId = id;
      continue;
    }
    const scoreRecord = { ...alert, id: `SR-${id}`, alertId: id, alerted: true };
    loginScoreRows.push(scoreRecord);
    scoreRecordsByKey.set(key, scoreRecord);
  }
  // Correct the old demo snapshots that deducted points for missing devices.
  for (const row of [...loginAlertRows, ...loginScoreRows]) {
    if (row.device !== '未获取') continue;
    const breakdown = row.breakdown.filter(([rule]) => !/^S0[34] /.test(rule));
    if (breakdown.length === row.breakdown.length) continue;
    row.breakdown = breakdown;
    row.score = Math.max(0, 100 + breakdown.reduce((total, [, , deduction]) => total + Number(deduction), 0));
    row.condition = breakdown.map(([, reason]) => reason).join('；') || '无扣分条件';
    row.alerted = row.score < scoringConfig.alertThreshold;
  }
  const correctedAlerts = loginAlertRows.filter(row => row.device !== '未获取' || row.score < scoringConfig.alertThreshold);
  loginAlertRows.splice(0, loginAlertRows.length, ...correctedAlerts);
}

const riskIpRows = [
  { value: '139.162.60.207', accounts: 126, healthy: 123, alerts: 3, logins: 486, tier: '达到30天90账号门槛', first: '2026-10-22 08:12', last: '2026-11-19 13:35', whitelisted: false, members: [['2861009', 'riskcity009@h8', 45, '告警'], ['2827144', 'evan001@h8', 100, '健康'], ['2862302', 'healthy302@h8', 90, '健康']] },
  { value: '45.76.188.92', accounts: 96, healthy: 93, alerts: 3, logins: 274, tier: '达到30天90账号门槛', first: '2026-10-28 03:40', last: '2026-11-19 14:20', whitelisted: false, members: [['2861007', 'risknew007@h8', 5, '告警'], ['2827301', 'mika007@as', 55, '告警'], ['2862401', 'healthy401@as', 100, '健康']] },
];

const riskDeviceRows = [
  { value: 'Win10-Chrome-RISK51Hxm8K2p', accounts: 118, healthy: 115, alerts: 3, logins: 412, tier: '达到30天90账号门槛', first: '2026-10-23 22:18', last: '2026-11-19 15:46', whitelisted: false, members: [['2795074', 'hxm001@as', 10, '告警'], ['2861006', 'riskdevcity006@h8', 45, '告警'], ['2862501', 'healthy501@as', 100, '健康']] },
  { value: 'Android-Chrome-RISK15', accounts: 94, healthy: 92, alerts: 2, logins: 215, tier: '达到30天90账号门槛', first: '2026-10-30 14:20', last: '2026-11-19 14:05', whitelisted: false, members: [['2861011', 'riskdev011@h8', 55, '告警'], ['2862601', 'healthy601@as', 90, '健康'], ['2862602', 'healthy602@as', 100, '健康']] },
];
if (alertMonitor) {
  riskDeviceRows[0].channel = 'PC';
  riskDeviceRows[1].channel = 'H5';
}

function isRiskEntityValue(type, value, channel) {
  const rows = type === 'ip' ? riskIpRows : riskDeviceRows;
  return rows.some(item => item.value === value && !item.whitelisted &&
    (!alertMonitor || type === 'ip' || item.channel === channel));
}

function loginChannel(row) {
  return row.channel || (row.device && row.device !== '未获取' ? deviceInfoForDevice(row.device).split(' / ').at(-1) : '未获取');
}

function isRiskLoginDevice(row) {
  return (!alertMonitor || row.deviceValid !== false) && isRiskEntityValue('device', row.device, loginChannel(row));
}

const prototypeIpLocations = [
  ['139.162.', '中国', '上海市'], ['45.76.', '新加坡', '新加坡'], ['202.55.', '菲律宾', '马尼拉市'],
  ['47.76.', '中国', '杭州市'], ['203.0.113.', '中国', '深圳市'], ['118.31.', '中国', '杭州市'],
  ['103.27.', '中国', '广州市'], ['103.88.', '泰国', '曼谷市'], ['198.51.100.', '中国', '北京市'],
];

function ipLocation(ip) {
  const [, country = '未知', city = '未知'] = prototypeIpLocations.find(([prefix]) => ip.startsWith(prefix)) || [];
  return { country, city };
}

function cityForIp(ip) {
  return ipLocation(ip).city;
}

function loginCity(row) {
  if (!alertMonitor || (!row.revised && row.city == null)) return row.city ?? cityForIp(row.ip);
  return monitorKnown(row.city) ? row.city : '未获取';
}

function deviceInfoForDevice(device) {
  if (!device || device === '未获取') return '未获取';
  if (device.startsWith('iphone-app-')) return 'iOS 18 / App';
  if (device.includes('iOS')) return 'iOS 18 / Safari / H5';
  if (device.includes('Android')) return 'Android 15 / Chrome 130 / H5';
  if (device.includes('Web-H5')) return 'Windows 11 / Chrome 130 / H5';
  return 'Windows 10 / Chrome 130 / PC';
}

function loginEnvironmentProfile(row) {
  const city = loginCity(row);
  const commonCities = alertMonitor
    ? [...monitorMemberState(row).common.values()].filter(item => item.kind === 'city').map(item => item.value).join('、') || '暂无常用城市'
    : row.condition.includes('城市不常用') ? '上海市、杭州市' : city;
  const deviceInfo = row.deviceInfo || (alertMonitor && (row.revised || row.device === '未获取') ? '未采集' : deviceInfoForDevice(row.device));
  const buildVersion = row.condition.includes('Web号缺失')
    ? '未获取'
    : row.condition.includes('Web号非最新') || row.condition.includes('不是最新')
      ? '2026.11.18.2210（非最新）'
      : '2026.11.19.1540（最新）';
  return { city, commonCities, deviceInfo, buildVersion };
}

function renderLoginEnvironmentRows(row, actionLabel) {
  const environment = loginEnvironmentProfile(row);
  const channelRow = alertMonitor
    ? `<tr><td>登录渠道</td><td colspan="3">${loginChannel(row)}</td></tr>` : '';
  return `<tr><td>登录IP</td><td class="${isRiskEntityValue('ip', row.ip) ? 'risk-detail-value' : ''}">${row.ip}</td><td>登录设备</td><td class="device-value ${isRiskLoginDevice(row) ? 'risk-detail-value' : ''}">${row.device}</td></tr>
    <tr><td>登录城市</td><td>${environment.city}</td><td>常用城市</td><td>${environment.commonCities}</td></tr>
    ${channelRow}
    <tr><td>设备信息</td><td>${monitorEscape(environment.deviceInfo)}</td><td>构建版本</td><td>${environment.buildVersion}</td></tr>
    ${readOnlyAlerts
      ? `<tr><td>扣分判断条件</td><td colspan="3">${monitorScoreCondition(row)}</td></tr>`
      : `<tr><td>${actionLabel}</td><td>${row.control}</td><td>扣分判断条件</td><td>${row.condition}</td></tr>
    <tr><td>备注</td><td colspan="3">${row.note || '--'}</td></tr>`}`;
}

const monitorDemoDeviceInfo = 'Windows 10 / Chrome 130 / zh-CN / 1920×1080';

const commonEnvironmentByMember = {
  '2795074': {
    ips: [['139.162.87.78', '72', '2026-11-15 20:18', '阈值命中'], ['47.76.91.34', '53', '2026-11-12 09:42', '阈值命中']],
    cityLogins: [['广州市', ['2026-11-04 20:10:00', '2026-11-06 20:10:00', '2026-11-08 20:10:00', '2026-11-10 20:10:00', '2026-11-12 20:10:00']]],
    devices: [['Win10-Chrome-xpMhmJ2mV5SVx2NRNZUW', '32', '2026-11-15 20:18', '阈值命中'], ['iOS-Safari-JRPu3of08JTLzcQXOVB8', '9', '2026-11-08 18:06', '验证通过']],
    registration: { ip: '139.162.87.78', device: 'Win10-Chrome-xpMhmJ2mV5SVx2NRNZUW' },
  },
  '2826222': {
    ips: [['202.55.225.254', '26', '2026-11-16 22:10', '阈值命中']],
    devices: [['Android-Chrome-VKgIPg9S6c8pXd8C0fB6', '18', '2026-11-16 22:10', '阈值命中']],
  },
  '2827301': {
    ips: [['103.27.186.14', '18', '2026-11-16 16:40', '阈值命中'], ['45.76.188.92', '4', '2026-11-17 10:05', '观察中']],
    devices: [['Android-Chrome-P8vK3sM2qL9', '11', '2026-11-16 16:40', '阈值命中']],
  },
  '2826202': {
    ips: [['47.76.91.34', '18', '2026-11-14 16:35', '验证通过']],
    devices: [['Win10-Edge-eDC760OPpeNearzyKXK', '12', '2026-11-14 16:35', '验证通过']],
  },
  '2827144': {
    ips: [['139.162.60.207', '42', '2026-11-17 10:26', '验证通过']],
    devices: [['Win10-Chrome-95T0XYr9BIOdkdF4a29J', '23', '2026-11-17 10:26', '验证通过']],
  },
  '2861031': {
    ips: [['198.51.100.11', '8', '2026-11-18 11:45', '阈值命中']],
    devices: [['iphone-app-COMMON31', '8', '2026-11-18 11:45', '阈值命中']],
  },
  '2861033': {
    ips: [['198.51.100.13', '8', '2026-11-18 11:45', '阈值命中']],
    devices: [['Win10-Chrome-COMMON33', '8', '2026-11-18 11:45', '阈值命中', monitorDemoDeviceInfo]],
  },
  '2861035': {
    ips: [],
    devices: [['Win10-Chrome-COMMON35', '3', '2026-11-20 09:15', '阈值命中', monitorDemoDeviceInfo]],
  },
};

const commonEnvironmentDisplayByUser = {
  'travelweb014@h8': {
    ips: ['118.31.22.14', '118.31.22.114', '118.31.88.14', '139.162.14.14'],
    cities: ['杭州市', '杭州市', '杭州市', '上海市'],
    cityLogins: [['苏州市', ['2026-11-06 16:20:00', '2026-11-08 16:20:00', '2026-11-10 16:20:00', '2026-11-12 16:20:00', '2026-11-14 16:20:00']]],
    devices: ['Win10-Chrome-PC14', 'Web-H5-COMMON14', 'iOS-Safari-HISTORY14'],
    deviceInfos: ['Windows 10 / Chrome 130 / PC', 'Windows 11 / Chrome 130 / H5', 'iOS 18 / Safari / H5'],
  },
};

const commonDeviceScoreCondition = '使用常用设备号';
const commonDeviceRuleName = '常用设备跳过验证';

function monitorScoreCondition(row) {
  return alertMonitor && row.condition === commonDeviceScoreCondition ? `S00 ${commonDeviceRuleName}` : row.condition;
}

function recordMonitorLogin(row, scope = loginScoreScope, config = scoringConfig, dormancy = monitorV2.state) {
  const useIpBaseline = row.unfamiliarIp === undefined && monitorKnown(row.ip);
  const useCityBaseline = row.unfamiliarCity === undefined && row.time && monitorKnown(row.city);
  const useDeviceBaseline = row.familiarDevices === undefined && row.deviceValid && monitorKnown(row.device);
  const { common } = useIpBaseline || useCityBaseline || useDeviceBaseline
    ? monitorMemberState(row, row.time ? monitorV2.epoch(row.time) : undefined) : {};
  const subject = {
    ...row,
    riskIp: row.riskIp ?? isRiskEntityValue('ip', row.ip),
    riskDevice: row.riskDevice ?? isRiskLoginDevice(row),
    unfamiliarIp: useIpBaseline ? !common.has(monitorEntityKey({ kind: 'ip', value: row.ip })) : row.unfamiliarIp,
    unfamiliarCity: useCityBaseline ? !common.has(monitorEntityKey({ kind: 'city', value: row.city })) : row.unfamiliarCity,
    familiarDevices: useDeviceBaseline ? [...common.values()].filter(entity => entity.kind === 'device').map(entity => ({
      device: entity.value, channel: entity.channel, deviceInfo: entity.deviceInfo, registered: entity.source === '注册',
    })) : row.familiarDevices,
  };
  const result = monitorV2.score(subject, scope, config, dormancy);
  if (!result) return null;
  const record = { ...row, riskIp: subject.riskIp, riskDevice: subject.riskDevice,
    whitelistedIp: monitorV2.state.whitelist.includes(row.ip), ...result };
  loginScoreRows.push(record);
  if (record.alerted) loginAlertRows.push(record);
  return record;
}

if (alertMonitor) {
  const matchedDevice = { device: 'Win10-Chrome-COMMON33', channel: 'PC', deviceInfo: monitorDemoDeviceInfo };
  const mismatchDevice = { ...matchedDevice, device: 'Win10-Chrome-COMMON35' };
  const demos = [
    { id: 'review-new-a', memberId: '2861030', user: 'reviewdemo@h8', time: '2026-11-29 23:45:00', ip: '192.0.2.30', city: '苏州市', unfamiliarCity: true },
    { id: 'review-new-b', memberId: '2861030', user: 'reviewdemo@h8', time: '2026-11-30 00:15:00', ip: '192.0.2.31', city: '苏州市', unfamiliarCity: true },
    { id: 'review-wake', memberId: '2861031', user: 'wakedemo@h8', time: '2026-11-29 09:30:00', ip: '198.51.100.31', city: '未获取', inWakeWindow: true },
    { id: 'review-100', memberId: '2861033', user: 'familiar100demo@h8', time: '2026-11-30 13:05:00', ip: '203.0.113.33', city: '深圳市', unfamiliarCity: true, device: matchedDevice.device, deviceInfo: matchedDevice.deviceInfo, familiarDevices: [matchedDevice] },
    { id: 'review-missing', memberId: '2861034', user: 'missingdemo@h8', time: '2026-11-30 13:20:00', ip: '192.0.2.34', city: '未获取', deviceValid: false, device: '未获取' },
    { id: 'review-info-mismatch', memberId: '2861035', user: 'infodemo@h8', time: '2026-11-30 13:25:00', ip: '192.0.2.35', city: '深圳市', unfamiliarCity: true, device: mismatchDevice.device, deviceInfo: 'Windows 11 / Chrome 130 / zh-CN / 1920×1080', familiarDevices: [mismatchDevice] },
    ...['2026-12-07 10:00:00', '2026-12-08 11:00:00'].map((time, index) => ({
      id: `review-recount-${index + 1}`, memberId: '2861036', user: 'recountdemo@h8', time,
      ip: '192.0.2.36', city: '苏州市', unfamiliarCity: true, device: 'Win10-Chrome-DEMO-RECOUNT', deviceInfo: monitorDemoDeviceInfo,
    })),
  ];
  // These records are snapshots from when the demo agent line was in scope.
  const demoScope = { mode: 'agent', agentLineIds: [monitorDemoAgentName] };
  for (const scenario of demos) {
    const row = { revised: true, channel: 'PC', deviceValid: true, unfamiliarIp: true, familiarDevices: [], agentLine: monitorDemoAgentName, device: `Win10-Chrome-DEMO-${scenario.id}`, ...scenario };
    recordMonitorLogin(row, demoScope, monitorV2.defaults, monitorV2.defaultDormancy);
  }
}

function fallbackCommonDevice(row) {
  const suffix = row.memberId.slice(-2);
  if (row.device.includes('iOS')) return `iOS-Safari-COMMON${suffix}`;
  if (row.device.includes('Android')) return `Android-Chrome-COMMON${suffix}`;
  if (row.device.includes('Web-H5') || row.device === '未获取') return `Web-H5-COMMON${suffix}`;
  return `Win10-Chrome-COMMON${suffix}`;
}

function commonEnvironmentForRow(row) {
  const configured = commonEnvironmentDisplayByUser[row.user];
  const stored = commonEnvironmentByMember[row.memberId] || { ips: [], devices: [] };
  const ipIsUncommon = row.condition.includes('IP不常用') || row.riskIp;
  const deviceIsUncommon = row.condition.includes('设备号不常用') || row.condition.includes('设备信息不匹配') || row.riskDevice || row.device === '未获取';
  const fallbackIp = `118.31.22.${Math.max(1, Number(row.memberId.slice(-2)) || 18)}`;
  const ips = configured?.ips || stored.ips.filter(item => !alertMonitor || item[3] !== '观察中').map(item => item[0]);
  const availableIps = alertMonitor || ips.length ? ips : [ipIsUncommon ? fallbackIp : row.ip];
  const displayIps = alertMonitor ? availableIps.filter(ip => !isRiskEntityValue('ip', ip)) : availableIps;
  const cities = configured?.cities || [...new Set(displayIps.map(cityForIp).filter(city => city !== '未知'))];
  const displayCities = cities.length ? cities : row.condition.includes('城市不常用') ? ['上海市', '杭州市'] : [cityForIp(row.ip)];
  const devices = configured?.devices || stored.devices.map(item => item[0]) || [];
  const displayDevices = alertMonitor || devices.length ? devices : [deviceIsUncommon ? fallbackCommonDevice(row) : row.device];
  const deviceInfos = configured?.deviceInfos || (alertMonitor
    ? displayDevices.map(deviceInfoForDevice)
    : [...new Set(displayDevices.map(deviceInfoForDevice).filter(info => info !== '未获取'))]);
  const displayDeviceInfos = deviceInfos.length ? deviceInfos : ['暂无常用设备信息'];
  return { ips: displayIps, cities: displayCities,
    devices: displayDevices, deviceInfos: displayDeviceInfos, registration: stored.registration };
}

function openUserCommonEnvironmentDialog(row, source) {
  if (alertMonitor) return openMonitorMemberEnvironment(row, () => {
    if (source === 'alert') openLoginAlertDetail(row.id);
    else openScoreRecordDetail(row.id);
  });
  const environment = commonEnvironmentForRow(row);
  const registrationTag = (type, value, label) => alertMonitor && environment.registration?.[type] === value
    ? ` <span class="common-registration-label" title="不按时间过期；命中生效风险名单时不算常用">${label}（永久常用）</span>` : '';
  const ipRows = environment.ips.map((ip, index) => {
    const { country, city } = ipLocation(ip);
    const locationCells = alertMonitor ? `<td>${country}</td><td>${city}</td>` : `<td>${environment.cities[index] || city}</td>`;
    return `<tr><td>${index + 1}</td><td>${ip}${registrationTag('ip', ip, '注册IP')}</td>${locationCells}</tr>`;
  }).join('');
  const deviceRows = environment.devices.map((device, index) => `<tr><td>${index + 1}</td><td class="device-value">${device}${registrationTag('device', device, '注册设备')}</td><td>${environment.deviceInfos[index] || deviceInfoForDevice(device)}</td></tr>`).join('');
  openDialog('用户常用环境', `
    <div class="environment-account"><span>会员ID／账号</span><strong>${row.memberId}／${row.user}</strong></div>
    <div class="detail-section"><h3>${alertMonitor ? '常用IP' : 'IP维度'}</h3><table class="mini-table"><thead><tr><th>序号</th><th>常用IP</th>${alertMonitor ? '<th>归属国家／地区</th><th>归属城市</th>' : '<th>对应城市</th>'}</tr></thead><tbody>${ipRows || `<tr><td colspan="${alertMonitor ? 4 : 3}">暂无常用IP</td></tr>`}</tbody></table></div>
    <div class="detail-section"><h3>设备维度</h3><table class="mini-table"><thead><tr><th>序号</th><th>常用设备号</th><th>对应设备信息</th></tr></thead><tbody>${deviceRows || '<tr><td colspan="3">暂无常用设备</td></tr>'}</tbody></table></div>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-back-score-detail>返回评分明细</button><button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $('[data-back-score-detail]').addEventListener('click', () => {
    if (source === 'alert') openLoginAlertDetail(row.id);
    else openScoreRecordDetail(row.id);
  });
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

const methodMeta = {
  phone: { name: '手机验证', sub: '+86 137****8374', placeholder: '请输入6位验证码', expected: '863921', hint: '验证码已发送至 +86 137****8374' },
  email: { name: '邮箱验证', sub: 'cor***@mail.com', placeholder: '请输入6位验证码', expected: '863921', hint: '验证码已发送至 cor***@mail.com' },
  withdraw: { name: '上次成功提款账号', sub: '银行卡／支付宝／微信／电子钱包', placeholder: '请输入完整账号', expected: '6222533452567006509', hint: '请输入上一次成功提款使用的完整账号' },
  fund: { name: '资金密码验证', sub: '已设置资金密码', placeholder: '请输入资金密码', expected: '123456', hint: '请输入当前资金密码' },
};

const state = {
  score: 55,
  attempts: 3,
  maxAttempts: 3,
  required: 1,
  completed: [],
  selectedMethod: null,
  available: { phone: true, email: true, withdraw: true, fund: false },
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const readOnlyAlerts = document.body.hasAttribute('data-readonly-alerts');
const loginScoreScopeKey = alertMonitor ? 'cora001b-monitor.loginScoreScope' : 'cora001b.loginScoreScope';

function scoreClass(score) {
  if (score >= 80) return 'score-healthy';
  if (score >= 60) return 'score-watch';
  if (score >= 40) return 'score-single';
  if (score >= 20) return 'score-double';
  return 'score-block';
}

function actionForScore(score) {
  if (score >= 80) return '正常放行';
  if (score >= 60) return '预警观察';
  if (score >= 40) return '单项验证';
  if (score >= 20) return '双项验证';
  return '手动冻结';
}

function formatLoginTime(value) {
  return value && value.length === 16 ? `${value}:00` : value;
}

function getScoreVerificationRecords(row) {
  if (row.verificationHistory?.length) return row.verificationHistory;
  const result = row.disposition || row.status;
  if (!['验证通过', '验证失败'].includes(result)) return [];
  return [{ time: formatLoginTime(row.time), result, note: row.note || '--', operator: 'Cora' }];
}

function appendScoreVerificationRecord(row, result, note) {
  row.verificationHistory = [...getScoreVerificationRecords(row), {
    time: `${formatAdminTime()}:00`, result, note, operator: 'Cora',
  }];
}

function renderScoreVerificationSection(row) {
  const records = getScoreVerificationRecords(row);
  const rows = records.length
    ? records.map(item => `<tr><td>${item.time}</td><td><span class="alert-record-status ${item.result === '验证失败' ? 'failed' : 'closed'}">${item.result}</span></td>${readOnlyAlerts ? '' : `<td>${item.note || '--'}</td>`}<td>${item.operator}</td></tr>`).join('')
    : `<tr><td colspan="${readOnlyAlerts ? 3 : 4}">暂无验证记录</td></tr>`;
  return `<div class="detail-section"><h3>本次评分验证记录</h3><table class="mini-table"><thead><tr><th>验证时间</th><th>验证结果</th>${readOnlyAlerts ? '' : '<th>备注</th>'}<th>操作人</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function setFrontState(title, detail) {
  $('#frontState').textContent = title;
  $('#frontStateDetail').textContent = detail;
}

function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.add('hidden'), 3200);
}

function setPrototypeScreen(screen) {
  const background = $('#prototypeBackground');
  if (!background) return;
  const isLogin = screen === 'login';
  const isAuthenticated = screen === 'authenticated';
  background.src = isLogin
    ? 'assets/cora001-login.png'
    : isAuthenticated
      ? 'assets/cora001-home-authenticated.png?v=20261117-9'
      : 'assets/cora001-home.png';
  background.alt = isLogin ? '杏彩体育登录页面' : isAuthenticated ? '杏彩体育已登录首页' : '杏彩体育首页';
  background.closest('.prototype-stage').classList.toggle('authenticated-stage', isAuthenticated);
  if ($('#loginBtn')) $('#loginBtn').classList.toggle('hidden', !isLogin);
  if ($('#loginCloseBtn')) $('#loginCloseBtn').classList.toggle('hidden', !isLogin);
}

function showHome() {
  setPrototypeScreen('home');
}

function showAuthenticatedHome() {
  setPrototypeScreen('authenticated');
}

function resetFront() {
  state.attempts = state.maxAttempts;
  state.completed = [];
  state.selectedMethod = null;
  $('#modalMask').classList.add('hidden');
  $('#securityModal').innerHTML = '';
  setPrototypeScreen('login');
  setFrontState('等待登录', '风险分数将在登录时生效');
}

function openSecurityModal(html, options = {}) {
  $('#securityModal').innerHTML = html;
  $('#modalMask').dataset.maskClose = options.maskClose ? 'true' : 'false';
  $('#modalMask').dataset.closeScreen = options.closeScreen || '';
  $('#modalMask').classList.remove('hidden');
  $('#securityModal').scrollTop = 0;
  bindModalCommon();
}

function closeSecurityModal() {
  $('#modalMask').classList.add('hidden');
}

function modalFrame(title, body, showClose = true) {
  return `<div class="modal-head"><h2>${title}</h2>${showClose ? '<button class="icon-close" data-close>×</button>' : ''}</div><div class="modal-body">${body}</div>`;
}

function bindModalCommon() {
  $$('[data-close]').forEach(button => button.addEventListener('click', closeSecurityModal));
}

function startLoginFlow() {
  state.attempts = state.maxAttempts;
  state.completed = [];
  state.selectedMethod = null;
  const score = state.score;
  const action = actionForScore(score);
  setFrontState(action, `登录风险分数：${score}分`);
  showHome();

  if (score >= 80) {
    showHome();
    return;
  }
  if (score >= 60) {
    showHome();
    return;
  }
  if (score < 20) {
    renderManualBlock('当前登录存在较高安全风险');
    return;
  }
  state.required = score < 40 ? 2 : 1;
  const usableCount = Object.values(state.available).filter(Boolean).length;
  if (usableCount < state.required) {
    renderManualBlock(`可用验证方式不足${state.required}项`);
    return;
  }
  renderSecurityPrompt();
}

function renderSecurityPrompt() {
  const countText = state.required === 1 ? '完成1项验证后继续登录' : '需要完成2项不同的验证';
  openSecurityModal(modalFrame('温馨提示', `
    <a class="customer-link" href="javascript:void(0)">联系客服</a>
    <div class="modal-copy"><strong>检测到您正在新的登录环境中登录</strong><span>为了保障账号安全，${countText}</span></div>
    <div class="modal-actions"><button class="secondary-action" data-cancel>取消</button><button class="primary" data-start>立即验证</button></div>
  `));
  $('[data-cancel]').addEventListener('click', closeSecurityModal);
  $('[data-start]').addEventListener('click', renderMethodChoice);
}

function renderMethodChoice() {
  const isDouble = state.required === 2;
  const remaining = state.required - state.completed.length;
  const title = isDouble ? `选择第${state.completed.length + 1}种验证方式` : '选择验证方式';
  const progress = state.completed.length / state.required * 100;
  const methods = Object.entries(methodMeta).map(([key, meta]) => {
    const available = state.available[key];
    const completed = state.completed.includes(key);
    const disabled = !available || completed;
    const stateClass = completed ? 'completed' : disabled ? 'disabled' : state.selectedMethod === key ? 'selected' : '';
    const sub = completed ? '已验证完成' : available ? meta.sub : '未绑定或未设置';
    return `<button class="method-option ${stateClass}" data-method="${key}" ${disabled ? 'disabled' : ''}><strong>${meta.name}</strong><span>${sub}</span></button>`;
  }).join('');

  openSecurityModal(modalFrame(title, `
    <div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>
    <div class="progress-label">${isDouble ? `双项验证 ${state.completed.length} / 2` : '单项验证 0 / 1'}</div>
    <div class="method-note">请选择可用方式完成剩余${remaining}项验证</div>
    <div class="method-grid">${methods}</div>
    <div class="modal-actions"><button class="secondary-action" data-back-login>返回登录</button><button class="primary" data-method-next ${state.selectedMethod ? '' : 'disabled'}>下一步</button></div>
  `));
  $$('[data-method]').forEach(button => button.addEventListener('click', () => {
    state.selectedMethod = button.dataset.method;
    renderMethodChoice();
  }));
  $('[data-back-login]').addEventListener('click', () => { closeSecurityModal(); setFrontState('已取消验证', '返回登录页'); });
  $('[data-method-next]').addEventListener('click', () => renderVerifyInput());
}

function renderVerifyInput(error = '') {
  const meta = methodMeta[state.selectedMethod];
  openSecurityModal(modalFrame(meta.name, `
    <div class="progress-track"><div class="progress-fill" style="width:${(state.completed.length + 1) / state.required * 100}%"></div></div>
    <div class="progress-label">${state.required === 2 ? `双项验证 ${state.completed.length + 1} / 2` : '单项验证 1 / 1'}</div>
    <div class="modal-copy"><span>${meta.hint}</span></div>
    <div class="field-row">
      <div class="field-meta"><span>${meta.placeholder}</span><span class="attempts">剩余验证次数：${state.attempts}次</span></div>
      <input class="verify-input" id="verifyValue" placeholder="${meta.placeholder}" ${state.selectedMethod === 'fund' ? 'type="password"' : ''}>
      <div class="field-hint">输入演示校验值后确认验证</div>
      ${error ? `<div class="error-copy">${error}</div>` : ''}
    </div>
    <div class="modal-actions"><button class="secondary-action" data-back-method>上一步</button><button class="primary" data-confirm>确认验证</button></div>
  `));
  $('[data-back-method]').addEventListener('click', renderMethodChoice);
  $('[data-confirm]').addEventListener('click', confirmVerification);
  $('#verifyValue').addEventListener('keydown', event => { if (event.key === 'Enter') confirmVerification(); });
  $('#verifyValue').focus();
}

function confirmVerification() {
  const meta = methodMeta[state.selectedMethod];
  const value = $('#verifyValue').value.trim();
  if (value !== meta.expected) {
    state.attempts -= 1;
    if (state.attempts <= 0) {
      renderManualBlock('验证次数已达上限');
      setFrontState('手动冻结', '验证失败次数已达到上限');
      return;
    }
    renderVerifyInput('您输入的信息与原记录不一致，请重新输入');
    setFrontState('验证未通过', `剩余验证次数：${state.attempts}次`);
    return;
  }

  state.completed.push(state.selectedMethod);
  state.selectedMethod = null;
  if (state.completed.length < state.required) {
    setFrontState('双项验证中', `已完成${state.completed.length}/2项验证`);
    renderMethodChoice();
    return;
  }
  renderVerificationSuccess();
}

function renderVerificationSuccess() {
  state.score = 100;
  updateScoreUI();
  setFrontState('验证成功', '本次分数恢复100分；下次登录重新评分');
  showAuthenticatedHome();
  closeSecurityModal();
  window.setTimeout(() => {
    openSecurityModal(modalFrame('恭喜您，通过安全验证。', `
      <div class="status-icon success">✓</div>
      <div class="modal-copy success-fund-copy"><span>检测到您未设置资金密码请立即设定。</span></div>
      <div class="modal-actions"><button class="primary wide" data-set-fund disabled>立即设定</button></div>
    `), { maskClose: false, closeScreen: 'authenticated' });
    const setFundButton = $('[data-set-fund]');
    window.clearTimeout(renderVerificationSuccess.readyTimer);
    renderVerificationSuccess.readyTimer = window.setTimeout(() => {
      setFundButton.disabled = false;
      $('#modalMask').dataset.maskClose = 'true';
    }, 800);
    setFundButton.addEventListener('click', () => {
      closeSecurityModal();
      showAuthenticatedHome();
      setFrontState('验证成功', '等待设置资金密码');
    });
  }, 160);
}

function renderManualBlock(reason) {
  openSecurityModal(modalFrame('需要人工协助', `
    <div class="status-icon failure">×</div>
    <div class="modal-copy"><strong>${reason}</strong><span>为保障账号安全，请联系客服核实身份后处理</span></div>
    <div class="modal-actions"><button class="primary wide" data-service>联系客服</button></div>
  `));
  $('[data-service]').addEventListener('click', () => showToast('已打开客服入口（原型演示）'));
  setFrontState('手动冻结', reason);
}

function updateScoreUI() {
  $('#scoreOrb').textContent = state.score;
  $('#scoreOrb').style.background = state.score >= 80 ? '#3e8e68' : state.score >= 60 ? '#315f9c' : state.score >= 40 ? '#7656a8' : state.score >= 20 ? '#d88618' : '#d9534f';
  $('#controlAction').textContent = actionForScore(state.score);
}

const monitorRuleConditions = {
  S01: '本次 IP 不是常用 IP',
  S02: '本次定位的城市不是会员常用城市，或未获取到城市',
  S03: '设备号未获取、无效或不属于本端常用设备（含本端没有常用设备）',
  S04: '本端常用设备号匹配，但本次设备信息与该设备记录不一致；任一方未采集时不判断',
  S05: '本次登录处于休眠唤醒期',
  S06: '当前IP命中生效且未加白的风险IP名单',
  S07: '当前有效设备号命中同端生效且未加白的风险设备名单',
};

function monitorRiskRuleDescription(type) {
  const rule = riskAssociationConfig[type];
  const match = type === 'ip' ? '命中有效且未加白的风险 IP 时扣分。' : '命中本端有效且未加白的风险设备时扣分。';
  if (rule.disabled) return `${match}自动入名单已禁用。`;
  const target = type === 'ip' ? '同一有效公网 IP（不分端）' : '同一端的同一有效设备号';
  const expiry = rule.exitDays === null ? '退出天数未配置。'
    : `最近${rule.exitDays}天的会员数少于${rule.accounts}人时退出名单。`;
  return `${match}最近${rule.days}天有至少${rule.accounts}名不同会员用${target}成功登录时入名单。${expiry}`;
}

function monitorRuleDescription(id) {
  const { ip, city, device } = commonEnvironmentConfig;
  switch (id) {
    case 'S01':
      return `不是常用 IP 时扣分。${ip.disabled ? '按登录次数认定已禁用。' : `同一会员最近${ip.days}天用同一有效 IP 成功登录至少${ip.count}次（间隔至少24小时）即算常用，满${ip.expiryDays}天未有效使用则过期。`}注册 IP为永久常用IP，风险 IP 不记为常用。`;
    case 'S02':
      return `不是常用城市或城市未获取时扣分。${city.disabled ? '按同城登录次数认定已禁用。' : `按登录时实际定位的城市统计，同一会员最近${city.days}天在同一城市成功登录至少${city.count}次（间隔至少24小时，可跨 IP、跨端）即算常用；次数不足时失效。`}常用城市和常用 IP 分开判断，互不影响。`;
    case 'S03':
      return `设备号缺失、无效或不是本端常用设备号时扣分，不再判断 S04。PC、H5、App 分开统计。${device.disabled ? '按登录次数认定已禁用。' : `同一会员最近${device.days}天在同一端用同一有效设备号成功登录至少${device.count}次（间隔至少24小时）即算常用，满${device.expiryDays}天未有效使用则过期。`}注册设备仅在注册端永久常用，风险设备不记为常用。`;
    case 'S04':
      return '本端常用设备号匹配，但本次完整设备信息和该设备的记录不一致时扣分。设备信息跟随常用设备记录，不单独累计次数。';
    case 'S05':
      if (monitorV2.state.dormancyDisabled) return '休眠账号设定已禁用，新登录不扣本项。已保存的评分不变。';
      return `连续${monitorV2.state.dormantDays}天及以上未成功登录，重新登录时触发。从该次登录起${monitorV2.state.wakePenaltyDays}×24小时内扣分，再次登录不顺延，期间不累计常用环境。两项天数取自基本配置的「休眠账号设定」。`;
    case 'S06': return monitorRiskRuleDescription('ip');
    case 'S07': return monitorRiskRuleDescription('device');
    default: return '';
  }
}

function renderRules(filter = 'all') {
  const body = $('#ruleTableBody');
  const ruleRows = rules.filter(rule => filter === 'all' || rule.category === filter).map(rule => {
    return `
    <tr>
      <td>${rule.id}</td><td>${alertMonitor ? `<strong>${monitorV2.names[rule.id]}</strong>` : rule.condition}</td>
      <td class="score-text score-block">${rule.score}</td>${alertMonitor ? '' : `<td>${rule.mode}</td>`}<td>${alertMonitor ? monitorRuleDescription(rule.id) : rule.desc}</td>
    </tr>`;
  }).join('');
  const commonDeviceRow = alertMonitor && filter === 'all' ? `
    <tr>
      <td>S00</td>
      <td><strong>${commonDeviceRuleName}</strong></td>
      <td class="score-text score-healthy">直接记100分</td>
      <td>设备号和完整设备信息都匹配同一条常用设备记录，且未命中风险 IP 或风险设备，直接记100分，不再计算其他项。常用设备可跨端匹配，注册设备仅限注册端。</td>
    </tr>` : '';
  const thresholdRow = filter === 'all' ? `
    <tr class="alert-threshold-row">
      <td>告警阈值</td>
      <td>${alertMonitor ? '<strong>低分告警</strong>' : '本次登录评分低于设定分数时进入登录评分告警'}</td>
      <td class="alert-threshold-score">低于${scoringConfig.alertThreshold}分</td>
      ${alertMonitor ? '' : '<td>满足即告警</td>'}
      <td>${alertMonitor ? `范围内的登录低于${scoringConfig.alertThreshold}分才告警，等于不告警。范围外不评分，不产生评分或告警记录。已保存的评分不重算。` : '可在“规则设置”中修改，支持1至100分'}</td>
    </tr>` : '';
  body.innerHTML = commonDeviceRow + ruleRows + thresholdRow;
}

function renderBands() {
  $('#bandGrid').innerHTML = bands.map(band => `<article class="band-card ${band.className}"><strong>${band.range}分</strong><h3>${band.action}</h3><p>${band.detail}</p></article>`).join('');
}

let activeRiskQuickFilter = null;

function riskEntries(row, type) {
  return type === 'ip' ? (row.riskIps || []) : (row.riskDevices || []);
}

function topRiskEntry(row, type) {
  return [...riskEntries(row, type)].sort((a, b) => b.accounts - a.accounts || a.value.localeCompare(b.value))[0] || null;
}

function riskQuickCount(type) {
  return new Set(pendingRows.flatMap(row => riskEntries(row, type).map(item => item.value))).size;
}

function updateRiskQuickCounts() {
  if ($('#riskIpQuickCount')) $('#riskIpQuickCount').textContent = `风险IP共${riskQuickCount('ip')}条`;
  if ($('#riskDeviceQuickCount')) $('#riskDeviceQuickCount').textContent = `风险设备共${riskQuickCount('device')}条`;
}

function riskProfileDisplay(row, type) {
  const values = [...new Set(riskEntries(row, type).map(item => item.value))];
  return values.length ? values.join('<br>') : '--';
}

function renderPending(rows = pendingRows) {
  const sortedRows = [...rows].sort((a, b) => {
    if (!activeRiskQuickFilter) return b.time.localeCompare(a.time);
    const aRisk = topRiskEntry(a, activeRiskQuickFilter);
    const bRisk = topRiskEntry(b, activeRiskQuickFilter);
    const countDifference = (bRisk?.accounts || 0) - (aRisk?.accounts || 0);
    if (countDifference) return countDifference;
    const profileDifference = (aRisk?.value || '').localeCompare(bRisk?.value || '');
    if (profileDifference) return profileDifference;
    return a.score - b.score || b.time.localeCompare(a.time);
  });
  $('#pendingTableBody').innerHTML = sortedRows.map((row, index) => `
    <tr>
      <td><input type="checkbox" class="account-select" data-select-user="${row.user}" aria-label="选择${row.user}"></td><td>${row.memberId}</td><td>${row.user}</td><td class="score-text ${scoreClass(row.score)}">${row.score}</td><td class="score-condition">${row.scoreCondition}</td><td class="risk-profile-cell">${riskProfileDisplay(row, 'ip')}</td><td class="risk-profile-cell">${riskProfileDisplay(row, 'device')}</td><td><span class="verify-status ${row.status === '验证通过' ? 'normal' : 'failed'}">${row.status}</span></td><td><span class="freeze-status ${row.freezeStatus === '冻结' ? 'frozen' : 'normal'}">${row.freezeStatus || '正常'}</span></td><td>${row.note || '—'}</td><td>${row.time}</td><td>${row.operator}</td>
      <td><button class="table-link" data-detail-id="${row.memberId}">评分详情</button><button class="table-link" data-common-id="${row.memberId}">常用IP／设备</button><button class="table-link" data-manual-id="${row.memberId}">手动验证</button><button class="table-link" data-note-id="${row.memberId}">修改备注</button></td>
    </tr>`).join('');
  $('#accountTotal').textContent = sortedRows.length;
  $$('[data-detail-id]').forEach(button => button.addEventListener('click', () => openPendingDetail(button.dataset.detailId)));
  $$('[data-common-id]').forEach(button => button.addEventListener('click', () => openCommonEnvironmentDialog(button.dataset.commonId)));
  $$('[data-manual-id]').forEach(button => button.addEventListener('click', () => openManualVerifyDialog(button.dataset.manualId)));
  $$('[data-note-id]').forEach(button => button.addEventListener('click', () => openNoteDialog(button.dataset.noteId)));
  if ($('#selectAllAccounts')) {
    $('#selectAllAccounts').checked = false;
    $('#selectAllAccounts').indeterminate = false;
  }
  $$('.account-select').forEach(input => input.addEventListener('change', updateAccountSelectionState));
}

function updateAccountSelectionState() {
  const visible = $$('.account-select');
  const checked = visible.filter(input => input.checked);
  if (!$('#selectAllAccounts')) return;
  $('#selectAllAccounts').checked = visible.length > 0 && checked.length === visible.length;
  $('#selectAllAccounts').indeterminate = checked.length > 0 && checked.length < visible.length;
}

function matchesAccountSearch(row, type, keyword) {
  if (!keyword) return true;
  if (type === 'memberId') return row.memberId.includes(keyword);
  if (type === 'user') return row.user.toLowerCase().includes(keyword);
  const environment = commonEnvironmentByMember[row.memberId] || { ips: [], devices: [] };
  if (type === 'ip') return [row.ip, ...environment.ips.map(item => item[0]), ...riskEntries(row, 'ip').map(item => item.value)].filter(Boolean).some(value => value.toLowerCase().includes(keyword));
  if (type === 'device') return [row.currentDeviceId, ...environment.devices.map(item => item[0]), ...riskEntries(row, 'device').map(item => item.value)].filter(Boolean).some(value => value.toLowerCase().includes(keyword));
  return true;
}

function matchesScoreTier(score, tier) {
  const [min, max] = tier.split('-').map(Number);
  return score >= min && score <= max;
}

function selectedScoreTiers() {
  return $$('.score-tier-option:checked').map(input => input.value);
}

function setLowScoreTiers() {
  $$('.score-tier-option').forEach(input => { input.checked = ['40-59', '20-39', '0-19'].includes(input.value); });
  updateScoreTierSummary();
}

function clearScoreTiers() {
  $$('.score-tier-option').forEach(input => { input.checked = false; });
  updateScoreTierSummary();
}

function updateScoreTierSummary() {
  const selected = selectedScoreTiers();
  const toggle = $('#pendingScoreTierToggle');
  if (!toggle) return;
  const isBelow60 = selected.length === 3 && ['40-59', '20-39', '0-19'].every(value => selected.includes(value));
  toggle.textContent = selected.length === 0 || selected.length === 5 ? '全部档位' : isBelow60 ? '60分以下（3档）' : `已选${selected.length}个档位`;
}

function renderFilteredPending() {
  const keyword = $('#pendingUserFilter').value.trim().toLowerCase();
  const searchType = $('#pendingUserType').value;
  const condition = $('#pendingConditionFilter').value.trim().toLowerCase();
  const scoreTiers = selectedScoreTiers();
  const verificationStatus = $('#pendingVerificationStatus').value;
  renderPending(pendingRows.filter(row =>
    matchesAccountSearch(row, searchType, keyword) &&
    (!condition || row.scoreCondition.toLowerCase().includes(condition)) &&
    (scoreTiers.length === 0 || scoreTiers.some(tier => matchesScoreTier(row.score, tier))) &&
    (verificationStatus === 'all' || row.status === verificationStatus) &&
    (!activeRiskQuickFilter || riskEntries(row, activeRiskQuickFilter).length > 0)
  ));
}

function memberAccountStatus(memberId) {
  return frozenMemberIds.has(memberId) ? '冻结' : '正常';
}

function renderAccountStatus(memberId) {
  const status = memberAccountStatus(memberId);
  return `<span class="account-status ${status === '冻结' ? 'frozen' : 'normal'}">${status}</span>`;
}

const monitorClock = () => Math.max(Date.now(), monitorV2.epoch('2026-11-30 16:00:00'));
const monitorEscape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const monitorStatus = row => monitorV2.state.decisions[row.id]?.status || 'pending';
const pendingMonitorAlert = row => monitorStatus(row) === 'pending';
const monitorAlertIndex = () => alertMonitor ? new Map(loginAlertRows.map(row => [row.id, row])) : null;
function monitorScoreRecordAlert(row, alertsById) {
  return alertsById?.get(row.alertId || row.id) ?? (alertMonitor && row.alerted && !row.alertId ? row : null);
}
function monitorScoreRecordStatus(row, alertsById) {
  const alert = monitorScoreRecordAlert(row, alertsById);
  return alert ? monitorStatus(alert) : null;
}
const monitorHits = row => {
  const hits = row.breakdown.map(([rule, , score]) => `${rule} ${score}`).join('；');
  return hits ? (row.revised ? '' : '历史：') + hits : monitorScoreCondition(row);
};
const monitorMemberLink = row => `<button class="table-link" data-member-environment="${row.memberId}" aria-label="查看会员${row.memberId}常用环境">${row.memberId}</button>`;
function bindMonitorMemberLinks(container, rows) {
  container.querySelectorAll('[data-member-environment]').forEach(button => button.addEventListener('click', () =>
    openMonitorMemberEnvironment(rows.find(row => row.memberId === button.dataset.memberEnvironment))));
}

const monitorEntityKey = ({ kind, value, channel = '' }) => JSON.stringify([kind, channel, value]);
function monitorKnown(value) {
  return value && !['未获取', '未知', '未采集', '--'].includes(value);
}

function monitorLoginEntities(row) {
  const city = row.city;
  const channel = loginChannel(row);
  return [
    monitorKnown(row.ip) && { kind: 'ip', value: row.ip },
    monitorKnown(city) && { kind: 'city', value: city },
    monitorKnown(row.device) && row.deviceValid !== false && monitorKnown(channel) &&
      { kind: 'device', value: row.device, channel, deviceInfo: row.deviceInfo },
  ].filter(Boolean);
}

function monitorMemberState(row, now = monitorClock()) {
  const base = commonEnvironmentByMember[row.memberId];
  const example = commonEnvironmentDisplayByUser[row.user];
  const common = new Map();
  const holds = new Map();
  const alerts = loginAlertRows.filter(item => item.memberId === row.memberId);
  // Historical score-only alerts are tracked here once reviewed from the score table.
  alerts.push(...loginScoreRows.filter(item => item.memberId === row.memberId && item.alerted && !item.revised && !item.alertId && monitorV2.state.decisions[item.id]));
  const confirmed = new Map();
  const decisionAt = id => {
    const decision = monitorV2.state.decisions[id];
    if (!decision || decision.time <= now) return decision;
    return [...monitorV2.reviewHistory(id)].reverse().find(entry => entry.time <= now);
  };
  for (const alert of alerts) {
    if (!alert.time || monitorV2.epoch(alert.time) > now) continue;
    const decision = decisionAt(alert.id);
    for (const entity of monitorLoginEntities(alert)) {
      const key = monitorEntityKey(entity);
      if (decision?.status === 'normal') {
        if (entity.kind !== 'city' && (confirmed.get(key)?.time ?? -Infinity) < decision.time) {
          confirmed.set(key, { entity, time: decision.time, logins: [] });
        }
        continue;
      }
      const existing = holds.get(key) || { ...entity, alerts: [], abnormal: false };
      existing.alerts.push(alert);
      existing.abnormal ||= decision?.status === 'abnormal';
      holds.set(key, existing);
    }
  }
  const insert = (entity, source, count, last, expiresAt = null, reviewed = null) => {
    const key = monitorEntityKey(entity);
    const removed = monitorV2.state.removed[row.memberId]?.[key];
    if (removed && (reviewed === null || removed.time >= reviewed)) return;
    if (entity.kind === 'ip' && (isRiskEntityValue('ip', entity.value) || monitorV2.state.whitelist.includes(entity.value))) return;
    if (entity.kind === 'device' && isRiskEntityValue('device', entity.value, entity.channel)) return;
    const expiration = source === '注册' ? Infinity : expiresAt ?? (last + commonEnvironmentConfig[entity.kind].expiryDays * monitorV2.day);
    if (expiration <= now) return;
    const previous = common.get(key);
    if (previous && (previous.source === '注册' || previous.last >= last)) return;
    common.set(key, { ...entity, key, source, count, last, expiration });
  };
  const storedIps = example?.ips.map(ip => [ip, '—', '2026-11-18 10:00:00']) ??
    base?.ips.filter(item => item[3] !== '观察中') ?? [];
  for (const [value, count, last] of storedIps) {
    const source = base?.registration?.ip === value ? '注册' : '自动累计';
    insert({ kind: 'ip', value }, source, count, monitorV2.epoch(last));
  }
  const storedDevices = example?.devices.map(device => [device, '—', '2026-11-18 10:00:00']) ?? base?.devices ?? [];
  for (const [value, count, last, , deviceInfo] of storedDevices) {
    const source = base?.registration?.device === value ? '注册' : '自动累计';
    const info = example?.deviceInfos?.[example.devices.indexOf(value)] || deviceInfoForDevice(value);
    insert({ kind: 'device', value, channel: info.split(' / ').at(-1), deviceInfo }, source, count, monitorV2.epoch(last));
  }
  for (const [value, times] of example?.cityLogins ?? base?.cityLogins ?? []) {
    const city = monitorV2.cityBaseline(times.map(monitorV2.epoch), now, commonEnvironmentConfig.city);
    if (city) insert({ kind: 'city', value }, '自动累计', city.count, city.last, city.expiration);
  }
  if (confirmed.size) {
    // The score table has one row per login; an alert mirrors the same login.
    for (const login of loginScoreRows) {
      if (login.memberId !== row.memberId || !login.time || login.success === false) continue;
      const time = monitorV2.epoch(login.time);
      const cleared = decisionAt(login.alertId || login.id)?.status === 'normal';
      const hit = id => login.breakdown.some(([label]) => label.startsWith(`${id} `));
      const wake = login.inWakeWindow || login.breakdown.some(([label]) => label === 'S05 休眠唤醒期');
      for (const entity of monitorLoginEntities(login)) {
        const key = monitorEntityKey(entity);
        const replay = confirmed.get(key);
        if (!replay || holds.has(key)) continue;
        const risk = entity.kind === 'ip' ? login.riskIp || hit('S06') : login.riskDevice || hit('S07');
        if (monitorV2.canCount({ time, wake, risk, alerted: login.alerted && !cleared, whitelisted: login.whitelistedIp && entity.kind === 'ip' })) {
          replay.logins.push({ time, deviceInfo: entity.deviceInfo });
        }
      }
    }
    for (const { entity, time, logins } of confirmed.values()) {
      const result = monitorV2.reviewedBaseline(logins, time, now, commonEnvironmentConfig[entity.kind]);
      if (result) insert({ ...entity, deviceInfo: result.deviceInfo }, '确认后重算', result.count, result.last, result.expiration, time);
    }
  }
  return { common, holds };
}

function renderMonitorCommonEnvironment(common) {
  const groups = [
    { kind: 'ip', title: '常用IP', registration: '注册IP', columns: ['常用IP', '归属国家／地区', '归属城市'], extra: ({ value }) => {
      const { country, city } = ipLocation(value);
      return [country, city];
    } },
    { kind: 'city', title: '常用城市', columns: ['常用城市'], extra: () => [] },
    { kind: 'device', title: '常用设备', registration: '注册设备', columns: ['常用设备号', '渠道', '对应设备信息'],
      extra: ({ channel, deviceInfo }) => [channel || '--', monitorKnown(deviceInfo) ? deviceInfo : '未采集'] },
  ];
  return groups.map(({ kind, title, registration, columns, extra }) => {
    const headers = [...columns, '来源', '计数', '最后使用时间', '失效时间'];
    const rows = [...common.values()].filter(entity => entity.kind === kind).map(entity => {
      const tag = registration && entity.source === '注册' ? `<span class="common-registration-label">${registration}（永久常用）</span>` : '';
      const additionalCells = [...extra(entity), entity.source, entity.count, monitorV2.format(entity.last),
        entity.expiration === Infinity ? '永久' : monitorV2.format(entity.expiration)]
        .map(value => `<td>${monitorEscape(value)}</td>`).join('');
      return `<tr><td class="device-value">${monitorEscape(entity.value)}${tag}</td>${additionalCells}</tr>`;
    }).join('');
    const headingId = `monitorCommon-${kind}`;
    return `<div class="detail-section"><h3 id="${headingId}">${title}</h3><div class="monitor-alert-details">
      <table class="mini-table" aria-labelledby="${headingId}"><thead><tr>${headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${headers.length}" class="empty-table-cell">暂无${title}</td></tr>`}</tbody></table>
    </div></div>`;
  }).join('');
}

function openMonitorMemberEnvironment(row, back = null) {
  const { common } = monitorMemberState(row);
  openDialog('会员常用环境', `
    <div class="environment-account"><span>会员ID／账号</span><strong>${row.memberId}／${row.user}</strong></div>
    <div id="monitorCommonEnvironment">${renderMonitorCommonEnvironment(common)}</div>
    <div class="admin-dialog-actions">${back ? '<button class="admin-btn secondary" data-back-score-detail>返回评分明细</button>' : ''}<button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $('#adminDialog').classList.add('score-detail-dialog');
  $('[data-back-score-detail]')?.addEventListener('click', back);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function renderMonitorLoginAlerts(rows) {
  const sorted = rows.filter(pendingMonitorAlert).sort((a, b) => b.time.localeCompare(a.time));
  $('#loginAlertTableBody').innerHTML = sorted.map(row => {
    const state = monitorStatus(row);
    return `<tr><td>${monitorMemberLink(row)}</td><td>${row.user}</td><td>${formatLoginTime(row.time)}</td><td>${loginChannel(row)}</td><td class="${isRiskEntityValue('ip', row.ip) ? 'risk-login-value' : ''}">${row.ip}</td><td>${loginCity(row)}</td><td class="device-value ${isRiskLoginDevice(row) ? 'risk-login-value' : ''}">${row.device}</td><td class="score-text ${scoreClass(row.score)}">${row.score}</td><td class="score-condition">${monitorHits(row)}</td><td>${renderAccountStatus(row.memberId)}</td><td>${monitorV2.states[state]}</td><td><button class="table-link" data-login-alert-detail="${row.id}">告警明细</button></td></tr>`;
  }).join('') || '<tr><td colspan="12" class="empty-table-cell">暂无数据</td></tr>';
  $('#loginAlertTotal').textContent = sorted.length;
  const pendingCount = loginAlertRows.filter(pendingMonitorAlert).length;
  $('#pendingAlertCount').textContent = pendingCount;
  for (const id of ['loginAlertTabBadge', 'accountAlertBadge']) {
    const badge = $(`#${id}`);
    badge.textContent = pendingCount;
    badge.hidden = pendingCount === 0;
  }
  $$('#loginAlertTableBody [data-login-alert-detail]').forEach(button => button.addEventListener('click', () => {
    openLoginAlertDetail(button.dataset.loginAlertDetail);
  }));
  bindMonitorMemberLinks($('#loginAlertTableBody'), rows);
}

function renderMonitorReviewButtons(row) {
  if (!row) return '';
  const status = monitorStatus(row);
  const button = (action, label) => `<button class="admin-btn secondary" data-review-action="${action}">${label}</button>`;
  if (status === 'abnormal') return button('normal', '确认正常');
  const abnormal = button('abnormal', '标记异常');
  return status === 'normal' ? abnormal : button('normal', '确认正常') + abnormal;
}

function bindMonitorReviewButtons(row, reopen) {
  $$('[data-review-action]').forEach(button => button.addEventListener('click', () => reviewMonitorAlert(row, button.dataset.reviewAction, reopen)));
}

function hasMonitorReviewRisk(row) {
  return isRiskEntityValue('ip', row.ip) || isRiskLoginDevice(row);
}

function showMonitorReviewRiskWarning(reopen) {
  openDialog('提示', '<p>风险ip和风险设备的登录不可标记为正常</p><div class="admin-dialog-actions"><button class="admin-btn" data-review-warning-ok>确定</button></div>');
  $('[data-review-warning-ok]').addEventListener('click', reopen);
  const close = $('[data-dialog-close]');
  close.removeEventListener('click', closeDialog);
  close.addEventListener('click', reopen);
  $('[data-review-warning-ok]').focus();
}

const batchFields = { ip: 'IP', device: '设备号', memberId: '会员ID', user: '会员账号' };
const monitorReviewNoteLabel = (action, correcting = false) =>
  action === 'abnormal' ? '标记原因' : correcting ? '更正原因' : '备注';

function renderMonitorBatchHistory() {
  const batches = new Map();
  for (const row of loginAlertRows) {
    for (const entry of monitorV2.reviewHistory(row.id)) {
      // Older batches stored the selected field only in the generated note.
      const field = entry.batch === undefined
        ? Object.keys(batchFields).find(key => entry.note === `按${batchFields[key]}批量处理`)
        : entry.batch?.field;
      if (!field) continue;
      const id = entry.batch?.id ?? JSON.stringify([entry.time, entry.by, entry.status, field]);
      if (!batches.has(id)) batches.set(id, { ...entry, field, values: new Set(), count: 0 });
      const batch = batches.get(id);
      batch.values.add(row[field]);
      batch.count++;
    }
  }
  const rows = [...batches.values()].sort((a, b) => b.time - a.time).map(batch => `<tr>
    <td>${monitorV2.format(batch.time)}</td><td>${monitorEscape(batch.by)}</td>
    <td>${batchFields[batch.field]}</td><td>${monitorEscape([...batch.values].join('，'))}</td>
    <td>${batch.count}</td><td>${monitorV2.states[batch.status]}</td>
    <td class="review-note">${monitorEscape(batch.note) || '--'}</td>
  </tr>`).join('');
  return `<div class="detail-section"><h3 id="batchHistoryTitle">操作记录</h3>
    <div class="batch-history-scroll"><table class="mini-table" aria-labelledby="batchHistoryTitle">
      <thead><tr><th>操作时间</th><th>操作人</th><th>处理依据</th><th>处理对象</th><th>告警条数</th><th>处理结果</th><th>备注／原因</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" class="empty-table-cell">暂无操作记录</td></tr>'}</tbody>
    </table></div></div>`;
}

function openMonitorBatchReview(draft = {}) {
  openDialog('批量处理', `
    <div class="admin-form">
      <label for="batchReviewType">处理依据</label>
      <select id="batchReviewType">${Object.entries(batchFields).map(([key, label]) =>
        `<option value="${key}">${label}</option>`).join('')}</select>
      <label for="batchReviewQuery" id="batchInputLabel"></label>
      <textarea id="batchReviewQuery" rows="4" spellcheck="false"></textarea>
      <span id="batchResultLabel">处理结果</span>
      <div class="manual-result-options" role="radiogroup" aria-labelledby="batchResultLabel">
        <label><input type="radio" name="batchReviewResult" value="normal">确认正常</label>
        <label><input type="radio" name="batchReviewResult" value="abnormal">标记异常</label>
      </div>
      <label for="batchReviewNote" id="batchReviewNoteLabel">${monitorReviewNoteLabel(draft.action)} *</label>
      <textarea id="batchReviewNote" maxlength="300" required aria-describedby="batchReviewError"></textarea>
    </div>
    <p class="config-error" id="batchReviewError" role="alert"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button>
      <button class="admin-btn" id="batchReviewSubmit">提交</button></div>
    ${renderMonitorBatchHistory()}`);
  $('#adminDialog').classList.add('batch-review-dialog', 'batch-review-editor');
  $('#batchReviewSubmit').disabled = !loginAlertRows.some(pendingMonitorAlert);
  const type = $('#batchReviewType');
  const query = $('#batchReviewQuery');
  const noteInput = $('#batchReviewNote');
  const error = $('#batchReviewError');
  function setField() {
    const label = batchFields[type.value];
    $('#batchInputLabel').textContent = label;
    query.placeholder = `请输入${label}，多个值用英文逗号分隔`;
    error.textContent = '';
  }
  type.value = draft.type || 'ip';
  setField();
  query.value = draft.query || '';
  type.onchange = () => {
    query.value = '';
    setField();
    query.focus();
  };
  noteInput.value = draft.note || '';
  query.oninput = noteInput.oninput = () => { error.textContent = ''; };
  for (const radio of $$('input[name="batchReviewResult"]')) {
    radio.checked = radio.value === draft.action;
    radio.onchange = () => {
      $('#batchReviewNoteLabel').textContent = `${monitorReviewNoteLabel(radio.value)} *`;
      error.textContent = '';
    };
  }
  $('[data-dialog-cancel]').onclick = closeDialog;
  $('#batchReviewSubmit').onclick = () => {
    const field = type.value;
    const label = batchFields[field];
    const action = $('input[name="batchReviewResult"]:checked')?.value;
    const inputs = query.value.split(/[,，\n]/).map(value => value.trim()).filter(Boolean);
    if (!inputs.length) {
      error.textContent = `请输入${label}。`;
      return query.focus();
    }
    if (!action) {
      error.textContent = '请选择处理结果。';
      return;
    }
    const key = value => {
      if (field === 'ip') return normalizeMonitorIp(value);
      return field === 'user' ? value.toLowerCase() : value;
    };
    const requested = new Map(inputs.map(value => [key(value), value]));
    const matched = new Set();
    const rows = loginAlertRows.filter(row => {
      if (!pendingMonitorAlert(row) || !monitorKnown(row[field]) || (field === 'device' && row.deviceValid === false)) return false;
      const value = key(row[field]);
      if (!value || !requested.has(value)) return false;
      matched.add(value);
      return true;
    });
    if (!rows.length) {
      error.textContent = `未找到匹配的未处理告警，请核对${label}。`;
      return;
    }
    const note = noteInput.value.trim();
    if (!note) {
      error.textContent = `请填写${monitorReviewNoteLabel(action)}。`;
      return noteInput.focus();
    }
    const unmatched = [...requested].filter(([value]) => !matched.has(value)).map(([, original]) => original);
    const back = () => openMonitorBatchReview({ type: field, query: query.value, action, note: noteInput.value });
    confirmMonitorBatch(rows, action, field, note, unmatched, back);
  };
  query.focus();
}

function confirmMonitorBatch(rows, action, field, note, unmatched, back) {
  const normal = action === 'normal';
  const blocked = new Set(normal ? rows.filter(hasMonitorReviewRisk) : []);
  const eligible = rows.filter(row => !blocked.has(row));
  if (!eligible.length) return showMonitorReviewRiskWarning(back);
  const result = normal ? '正常' : '异常';
  const details = Object.entries(batchFields).map(([key, label]) => {
    const values = new Set(eligible.map(row => row[key] || '未获取'));
    return `<dt>${key === 'ip' ? '涉及' : ''}${label}：</dt><dd>${monitorEscape([...values].join('，'))}</dd>`;
  }).join('');
  openDialog('二次确认', `
    <dl class="batch-review-details">${details}
      <dt>${monitorReviewNoteLabel(action)}：</dt><dd class="review-note">${monitorEscape(note)}</dd>
    </dl>
    ${unmatched.length ? `<p class="config-error">未匹配到未处理告警的${batchFields[field]}：${monitorEscape(unmatched.join('，'))}</p>` : ''}
    ${blocked.size ? `<p class="config-error">风险ip和风险设备的登录不可标记为正常，已跳过 ${blocked.size} 条，仍保留在告警表。</p>` : ''}
    <p class="batch-review-summary">共 <strong>${eligible.length}</strong> 条告警标记为<strong>${result}</strong>，是否确认？</p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-review-back>取消</button>
      <button class="admin-btn" id="batchReviewConfirm">确认</button></div>`);
  $('#adminDialog').classList.add('batch-review-dialog');
  $('[data-review-back]').onclick = back;
  $('#batchReviewConfirm').onclick = () => {
    if (rows.some(row => !pendingMonitorAlert(row) || (normal && blocked.has(row) !== hasMonitorReviewRisk(row)))) {
      renderFilteredLoginAlerts();
      renderFilteredScoreRecords();
      closeDialog();
      showToast('告警状态已变化，请重新选择。');
      return;
    }
    saveMonitorReviews(eligible, action, '', note, field);
    openMonitorBatchReview({ type: field });
    showToast(`已将 ${eligible.length} 条告警标记为${result}`);
  };
}

function saveMonitorReviews(rows, action, method, note, field = null) {
  const batch = field ? { id: crypto.randomUUID(), field } : null;
  monitorV2.recordReviews(rows.map(row => row.id), { status: action, method, note, time: monitorClock(), by: 'Cora', batch });
  renderFilteredLoginAlerts();
  renderFilteredScoreRecords();
}

function reviewMonitorAlert(row, action, reopen) {
  const previousStatus = monitorStatus(row);
  const markAbnormal = action === 'abnormal';
  if (markAbnormal ? previousStatus === 'abnormal' : previousStatus === 'normal') return;
  if (!markAbnormal && hasMonitorReviewRisk(row)) return showMonitorReviewRiskWarning(reopen);
  const correcting = previousStatus === 'abnormal';
  const title = markAbnormal ? '标记异常' : '确认正常';
  const fromAlerts = $('#alertsPanel').classList.contains('active');
  const help = markAbnormal
    ? `${previousStatus === 'normal' ? '本笔登录从常用IP和设备的重算中排除。' : ''}本笔登录的IP、城市和设备号在更正前不累计常用，不改变原评分或账号状态。`
    : `${correcting ? '保留原异常处理记录。' : ''}只解除本笔标记。常用IP和同端设备按实际登录时间及配置重新计算，达标才认定，其他告警标记不变。`;
  const preview = `
    <div class="environment-account"><span>会员／登录时间</span><strong>${row.user}／${formatLoginTime(row.time)}</strong></div>
    <p class="detail-help">${help}</p>`;
  openMonitorReviewForm(title, preview, action, correcting, reopen, (method, note) => {
    if (monitorStatus(row) !== previousStatus) return reopen();
    if (!markAbnormal && hasMonitorReviewRisk(row)) return showMonitorReviewRiskWarning(reopen);
    saveMonitorReviews([row], action, method, note);
    if (!fromAlerts) return reopen();
    closeDialog();
    showToast(`已${title}，处理记录已保存至登录评分总表`);
  });
}

function openMonitorReviewForm(title, preview, action, correcting, reopen, save) {
  const markAbnormal = action === 'abnormal';
  const noteLabel = monitorReviewNoteLabel(action, correcting);
  openDialog(title, `${preview}
    <div class="admin-form">${markAbnormal ? '' : '<label for="monitorVerifyMethod">核实方式 *</label><select id="monitorVerifyMethod"><option value="">请选择</option><option>联系本人</option><option>核对资料</option></select>'}<label for="monitorReviewNote">${noteLabel} *</label><textarea id="monitorReviewNote" maxlength="300"></textarea></div>
    <p class="config-error" id="monitorReviewError" aria-live="polite"></p><div class="admin-dialog-actions"><button class="admin-btn secondary" data-review-back>取消</button><button class="admin-btn" data-save-review>确认</button></div>`);
  $('[data-review-back]').addEventListener('click', reopen);
  $('[data-save-review]').addEventListener('click', () => {
    const method = $('#monitorVerifyMethod')?.value || '';
    const note = $('#monitorReviewNote').value.trim();
    if (!note || (!markAbnormal && !method)) {
      $('#monitorReviewError').textContent = markAbnormal ? `请填写${noteLabel}。` : `请选择核实方式并填写${noteLabel}。`;
      return;
    }
    save(method, note);
  });
}

function renderMonitorReviewHistory(row) {
  const entries = [...monitorV2.reviewHistory(row.id)].reverse();
  const environmentStatus = { normal: '已解除本笔标记', abnormal: '不累计，直至更正' };
  const rows = entries.map(({ status, by, time, method, note }) => `<tr>
    <td>${monitorV2.states[status]}</td><td>${environmentStatus[status] || '待确认，不累计'}</td>
    <td>${monitorEscape(by) || '--'}</td><td>${Number.isFinite(time) ? monitorV2.format(time) : '--'}</td>
    <td>${monitorEscape(method) || '--'}</td><td class="score-condition review-note">${monitorEscape(note) || '--'}</td>
  </tr>`).join('') || '<tr><td colspan="6" class="empty-table-cell">暂无处理记录</td></tr>';
  return `<div class="detail-section"><h3 id="monitorReviewHistoryTitle">处理记录</h3><div class="review-history-scroll">
    <table class="mini-table review-history-table" aria-labelledby="monitorReviewHistoryTitle"><thead><tr>
    <th scope="col">处理状态</th><th scope="col">环境累计</th><th scope="col">操作人</th><th scope="col">处理时间</th><th scope="col">核实方式</th><th scope="col">备注／原因</th>
    </tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

function renderLoginAlerts(rows = loginAlertRows) {
  if (alertMonitor) return renderMonitorLoginAlerts(rows);
  const sortedRows = [...rows].sort((a, b) => b.time.localeCompare(a.time));
  $('#loginAlertTableBody').innerHTML = sortedRows.map(row => {
    const selectCell = readOnlyAlerts ? '' : `<td><input type="checkbox" class="login-alert-select" data-alert-id="${row.id}" aria-label="选择${row.user}的登录告警"></td>`;
    const verifyButton = readOnlyAlerts ? '' : `<button class="table-link" data-login-alert-verify="${row.id}">手动验证</button>`;
    const operationCells = readOnlyAlerts ? '' : `<td>${row.control}</td><td class="record-note">${row.note || '--'}</td><td><span class="alert-record-status ${row.status === '验证失败' ? 'failed' : row.status === '验证通过' ? 'closed' : 'pending'}">${row.status}</span></td>`;
    return `<tr>${selectCell}<td>${row.memberId}</td><td>${row.user}</td><td>${formatLoginTime(row.time)}</td><td class="${isRiskEntityValue('ip', row.ip) ? 'risk-login-value' : ''}">${row.ip}</td><td class="device-value ${isRiskLoginDevice(row) ? 'risk-login-value' : ''}">${row.device}</td><td class="score-text ${scoreClass(row.score)}">${row.score}</td><td class="score-condition">${row.condition}</td>${operationCells}<td>${renderAccountStatus(row.memberId)}</td><td><button class="table-link" data-login-alert-detail="${row.id}">评分明细</button>${verifyButton}</td></tr>`;
  }).join('');
  if (!sortedRows.length) $('#loginAlertTableBody').innerHTML = `<tr><td colspan="${alertMonitor ? 10 : readOnlyAlerts ? 9 : 13}" class="empty-table-cell">暂无数据</td></tr>`;
  $('#loginAlertTotal').textContent = sortedRows.length;
  const alertCount = loginAlertRows.length;
  if ($('#loginAlertTabBadge')) {
    $('#loginAlertTabBadge').textContent = alertCount;
    $('#loginAlertTabBadge').hidden = alertCount === 0;
  }
  if ($('#accountAlertBadge')) {
    $('#accountAlertBadge').textContent = alertCount;
    $('#accountAlertBadge').hidden = alertCount === 0;
  }
  $$('[data-login-alert-detail]').forEach(button => button.addEventListener('click', () => openLoginAlertDetail(button.dataset.loginAlertDetail)));
  $$('[data-login-alert-verify]').forEach(button => button.addEventListener('click', () => openLoginAlertVerifyDialog(button.dataset.loginAlertVerify)));
  if ($('#selectAllLoginAlerts')) {
    $('#selectAllLoginAlerts').checked = false;
    $('#selectAllLoginAlerts').indeterminate = false;
  }
  $$('.login-alert-select').forEach(input => input.addEventListener('change', updateLoginAlertSelectionState));
}

function updateLoginAlertSelectionState() {
  const visible = $$('.login-alert-select');
  const checked = visible.filter(input => input.checked);
  if (!$('#selectAllLoginAlerts')) return;
  $('#selectAllLoginAlerts').checked = visible.length > 0 && checked.length === visible.length;
  $('#selectAllLoginAlerts').indeterminate = checked.length > 0 && checked.length < visible.length;
}

function matchesLoginTimeRange(start, end) {
  const startTime = start ? new Date(start).getTime() : null;
  const endTime = end ? new Date(end).getTime() : null;
  if (startTime === null && endTime === null) return () => true;
  return row => {
    const time = new Date(row.time.replace(' ', 'T')).getTime();
    return (startTime === null || time >= startTime) && (endTime === null || time <= endTime);
  };
}

function matchesMonitorRule(row, rule) {
  return rule === 'all' || ((row.revised || !['S04', 'S05'].includes(rule)) &&
    row.breakdown.some(([label]) => label.startsWith(rule + ' ')));
}

function renderFilteredLoginAlerts() {
  const type = $('#loginAlertSearchType').value;
  const keyword = $('#loginAlertKeyword').value.trim().toLowerCase();
  const tier = $('#loginAlertScoreTier').value;
  const status = $('#loginAlertStatus')?.value ?? 'all';
  const accountStatus = $('#loginAlertAccountStatus').value;
  const rule = $('#loginAlertRule')?.value || 'all';
  const matchesTime = matchesLoginTimeRange($('#loginAlertLoginStart')?.value, $('#loginAlertLoginEnd')?.value);
  renderLoginAlerts(loginAlertRows.filter(row => {
    const searchable = { memberId: row.memberId, user: row.user, ip: row.ip, device: row.device }[type].toLowerCase();
    return (!keyword || searchable.includes(keyword)) &&
      (tier === 'all' || matchesScoreTier(row.score, tier)) &&
      (status === 'all' || row.status === status) &&
      matchesMonitorRule(row, rule) && matchesTime(row) &&
      (accountStatus === 'all' || memberAccountStatus(row.memberId) === accountStatus);
  }));
}

function renderBreakdownRule(record, ruleName) {
  const environment = loginEnvironmentProfile(record);
  const currentValues = {
    S01: record.ip,
    S02: environment.city,
    S03: record.device,
    S04: environment.deviceInfo,
    S05: record.revised ? '' : environment.buildVersion,
    S06: record.ip,
    S07: record.device,
  };
  const ruleId = ruleName.split(' ')[0];
  const currentValue = currentValues[ruleId];
  if (!currentValue) return ruleName;
  if (ruleName.includes('风险IP')) {
    return `${ruleName}：<strong class="breakdown-risk-value">${record.ip}</strong>`;
  }
  if (ruleName.includes('风险设备')) {
    return `${ruleName}：<strong class="breakdown-risk-value">${record.device}</strong>`;
  }
  return `${ruleName}：<strong class="breakdown-current-value">${monitorEscape(currentValue)}</strong>`;
}

function renderBreakdownCondition(ruleName, fallback) {
  const ruleId = ruleName.split(' ')[0];
  if (alertMonitor) return monitorEscape(fallback);
  return rules.find(rule => rule.id === ruleId)?.condition || fallback;
}

function openLoginAlertDetail(alertId) {
  const alert = loginAlertRows.find(item => item.id === alertId);
  const verifyButton = readOnlyAlerts ? '' : `<button class="admin-btn secondary" data-alert-verify="${alert.id}">手动验证</button>`;
  const verificationStatus = readOnlyAlerts ? '' : `<div><span>验证状态</span><strong class="alert-record-status ${alert.status === '验证失败' ? 'failed' : alert.status === '验证通过' ? 'closed' : 'pending'}">${alert.status}</strong></div>`;
  const breakdownRows = alert.breakdown.map((item, index) => `<tr><td>${index + 1}</td><td>${renderBreakdownRule(alert, item[0])}</td><td>${renderBreakdownCondition(item[0], item[1])}</td><td>${item[2]}</td></tr>`).join('');
  const reviewButton = alertMonitor ? renderMonitorReviewButtons(alert) : '';
  openDialog('登录评分告警明细', `
    <div class="detail-summary login-alert-summary"><div><span>会员ID／账号</span><strong>${alert.memberId}／${alert.user}</strong></div><div><span>登录时间</span><strong>${formatLoginTime(alert.time)}</strong></div><div><span>本次评分</span><strong class="${scoreClass(alert.score)}">${alert.score}</strong></div>${verificationStatus}</div>
    <div class="detail-section"><h3>本次登录环境</h3><table class="mini-table"><tbody>${renderLoginEnvironmentRows(alert, '控制结果')}</tbody></table></div>
    <div class="detail-section"><div class="detail-section-head"><h3>本次评分明细</h3><button class="table-link" data-view-user-common>查看用户常用环境</button></div><table class="mini-table"><thead><tr><th>顺序</th><th>规则</th><th>命中内容</th><th>扣分</th></tr></thead><tbody>${breakdownRows}</tbody></table></div>
    ${alertMonitor ? renderMonitorReviewHistory(alert) : renderScoreVerificationSection(alert)}
    <div class="admin-dialog-actions">${reviewButton}${verifyButton}<button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $('#adminDialog').classList.add('score-detail-dialog');
  $('[data-view-user-common]').addEventListener('click', () => openUserCommonEnvironmentDialog(alert, 'alert'));
  if (alertMonitor) bindMonitorReviewButtons(alert, () => openLoginAlertDetail(alertId));
  if (!readOnlyAlerts) $('[data-alert-verify]').addEventListener('click', () => openLoginAlertVerifyDialog(alert.id));
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function renderScoreRecords(rows = loginScoreRows, alertsById = monitorAlertIndex()) {
  const sortedRows = [...rows].sort((a, b) => b.time.localeCompare(a.time));
  $('#scoreRecordTableBody').innerHTML = sortedRows.map(row => {
    const canVerify = !readOnlyAlerts && ['待验证', '验证失败', '验证通过'].includes(row.disposition);
    const selectCell = readOnlyAlerts ? '' : `<td>${canVerify ? `<input type="checkbox" class="score-record-select" data-record-id="${row.id}" aria-label="选择${row.user}的评分记录">` : ''}</td>`;
    const statusCell = readOnlyAlerts ? '' : `<td><span class="alert-record-status ${row.disposition === '验证失败' ? 'failed' : row.disposition === '待验证' ? 'pending' : 'closed'}">${row.disposition === '无需处置' ? '正常' : row.disposition}</span></td>`;
    const reviewCell = alertMonitor ? `<td>${monitorV2.states[monitorScoreRecordStatus(row, alertsById)] || '—'}</td>` : '';
    const noteCell = readOnlyAlerts ? '' : `<td class="record-note">${row.note || '--'}</td>`;
    const verifyButton = canVerify ? `<button class="table-link" data-score-record-verify="${row.id}">手动验证</button>` : '';
    return `<tr>${selectCell}<td>${alertMonitor ? monitorMemberLink(row) : row.memberId}</td><td>${row.user}</td><td>${formatLoginTime(row.time)}</td><td class="${isRiskEntityValue('ip', row.ip) ? 'risk-login-value' : ''}">${row.ip}</td><td class="device-value ${isRiskLoginDevice(row) ? 'risk-login-value' : ''}">${row.device}</td><td class="score-text ${scoreClass(row.score)}">${row.score}</td><td class="score-condition">${alertMonitor ? monitorHits(row) : row.condition}</td>${statusCell}<td>${renderAccountStatus(row.memberId)}</td>${reviewCell}${noteCell}<td><button class="table-link" data-score-record-detail="${row.id}">评分明细</button>${verifyButton}</td></tr>`;
  }).join('');
  if (!sortedRows.length) $('#scoreRecordTableBody').innerHTML = `<tr><td colspan="${alertMonitor ? 10 : readOnlyAlerts ? 9 : 12}" class="empty-table-cell">暂无数据</td></tr>`;
  $('#scoreRecordTotal').textContent = sortedRows.length;
  if (alertMonitor) bindMonitorMemberLinks($('#scoreRecordTableBody'), sortedRows);
  $$('[data-score-record-detail]').forEach(button => button.addEventListener('click', () => openScoreRecordDetail(button.dataset.scoreRecordDetail)));
  $$('[data-score-record-verify]').forEach(button => button.addEventListener('click', () => openScoreRecordVerifyDialog(button.dataset.scoreRecordVerify)));
  if ($('#selectAllScoreRecords')) {
    $('#selectAllScoreRecords').checked = false;
    $('#selectAllScoreRecords').indeterminate = false;
  }
  $$('.score-record-select').forEach(input => input.addEventListener('change', updateScoreRecordSelectionState));
}

function updateScoreRecordSelectionState() {
  const visible = $$('.score-record-select');
  const checked = visible.filter(input => input.checked);
  if (!$('#selectAllScoreRecords')) return;
  $('#selectAllScoreRecords').checked = visible.length > 0 && checked.length === visible.length;
  $('#selectAllScoreRecords').indeterminate = checked.length > 0 && checked.length < visible.length;
}

let scoreRecordRiskScope = null;

function setScoreRecordRiskScope(scope) {
  scoreRecordRiskScope = scope;
  const label = $('#scoreRecordRiskScope');
  if (!label) return;
  label.hidden = !scope?.channel;
  label.textContent = scope?.channel ? `登录渠道：${scope.channel}` : '';
}

function renderFilteredScoreRecords() {
  const type = $('#scoreRecordSearchType').value;
  const keyword = $('#scoreRecordKeyword').value.trim().toLowerCase();
  const tier = $('#scoreRecordTier').value;
  const status = $('#scoreRecordStatus')?.value ?? 'all';
  const accountStatus = $('#scoreRecordAccountStatus').value;
  const rule = $('#scoreRecordRule')?.value || 'all';
  const reviewStatus = $('#scoreRecordReviewStatus')?.value || 'all';
  const alertsById = monitorAlertIndex();
  const matchesTime = matchesLoginTimeRange($('#scoreRecordLoginStart').value, $('#scoreRecordLoginEnd').value);
  renderScoreRecords(loginScoreRows.filter(row => {
    const searchable = { memberId: row.memberId, user: row.user, ip: row.ip, device: row.device }[type].toLowerCase();
    const displayStatus = row.disposition === '无需处置' ? '正常' : row.disposition;
    const matchesKeyword = scoreRecordRiskScope
      ? searchable === keyword && (!scoreRecordRiskScope.channel || loginChannel(row) === scoreRecordRiskScope.channel)
      : !keyword || searchable.includes(keyword);
    return matchesKeyword &&
      (tier === 'all' || matchesScoreTier(row.score, tier)) &&
      (status === 'all' || displayStatus === status) &&
      (accountStatus === 'all' || memberAccountStatus(row.memberId) === accountStatus) &&
      matchesMonitorRule(row, rule) && matchesTime(row) &&
      (reviewStatus === 'all' || monitorScoreRecordStatus(row, alertsById) === reviewStatus);
  }), alertsById);
}

function openScoreRecordDetail(recordId) {
  const record = loginScoreRows.find(item => item.id === recordId);
  const alert = monitorScoreRecordAlert(record, monitorAlertIndex());
  const verificationStatus = readOnlyAlerts ? '' : `<div><span>状态</span><strong class="alert-record-status ${record.disposition === '验证失败' ? 'failed' : record.disposition === '待验证' ? 'pending' : 'closed'}">${record.disposition === '无需处置' ? '正常' : record.disposition}</strong></div>`;
  const breakdownRows = record.breakdown.length
    ? record.breakdown.map((item, index) => `<tr><td>${index + 1}</td><td>${renderBreakdownRule(record, item[0])}</td><td>${renderBreakdownCondition(item[0], item[1])}</td><td>${item[2]}</td></tr>`).join('')
    : `<tr><td colspan="4">${record.condition === commonDeviceScoreCondition ? monitorScoreCondition(record) : '本次登录未命中扣分规则'}</td></tr>`;
  openDialog('登录评分明细', `
    <div class="detail-summary login-alert-summary"><div><span>会员ID／账号</span><strong>${record.memberId}／${record.user}</strong></div><div><span>登录时间</span><strong>${formatLoginTime(record.time)}</strong></div><div><span>本次评分</span><strong class="${scoreClass(record.score)}">${record.score}</strong></div>${verificationStatus}</div>
    <div class="detail-section"><h3>本次登录环境</h3><table class="mini-table"><tbody>${renderLoginEnvironmentRows(record, '建议动作')}</tbody></table></div>
    <div class="detail-section"><div class="detail-section-head"><h3>本次评分明细</h3><button class="table-link" data-view-user-common>查看用户常用环境</button></div><table class="mini-table"><thead><tr><th>顺序</th><th>规则</th><th>命中内容</th><th>扣分</th></tr></thead><tbody>${breakdownRows}</tbody></table></div>
    ${alert ? renderMonitorReviewHistory(alert) : alertMonitor ? '' : renderScoreVerificationSection(record)}
    <div class="admin-dialog-actions">${renderMonitorReviewButtons(alert)}<button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $('#adminDialog').classList.add('score-detail-dialog');
  $('[data-view-user-common]').addEventListener('click', () => openUserCommonEnvironmentDialog(record, 'score'));
  if (alert) bindMonitorReviewButtons(alert, () => openScoreRecordDetail(recordId));
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function openLoginAlertVerifyDialog(alertId) {
  const alert = loginAlertRows.find(item => item.id === alertId);
  openDialog('登录告警手动验证', `
    <div class="admin-form"><label>会员账号</label><input value="${alert.user}" disabled><label>登录时间</label><input value="${formatLoginTime(alert.time)}" disabled><label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="alertVerifyResult" value="验证通过">验证通过</label><label><input type="radio" name="alertVerifyResult" value="验证失败">验证失败</label></div><label>备注</label><textarea id="alertVerifyNote" placeholder="请输入验证说明，必填"></textarea></div>
    <p class="field-help">验证失败时本条告警继续保留；验证通过后从告警表移除。验证结果和备注均同步写入登录评分总表。</p><p class="config-error" id="alertVerifyError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-alert-verify>确认</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-alert-verify]').addEventListener('click', () => {
    const result = $('input[name="alertVerifyResult"]:checked')?.value;
    const note = $('#alertVerifyNote').value.trim();
    if (!result || !note) { $('#alertVerifyError').textContent = '请选择验证结果并填写备注。'; return; }
    applyLoginAlertVerification(alert, result, note);
    closeDialog();
    renderFilteredLoginAlerts();
    renderFilteredScoreRecords();
  });
}

function openScoreRecordVerifyDialog(recordId) {
  const record = loginScoreRows.find(item => item.id === recordId);
  openDialog('修改验证结果', `
    <div class="admin-form"><label>会员账号</label><input value="${record.user}" disabled><label>登录时间</label><input value="${formatLoginTime(record.time)}" disabled><label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="scoreVerifyResult" value="验证通过" ${record.disposition === '验证通过' ? 'checked' : ''}>验证通过</label><label><input type="radio" name="scoreVerifyResult" value="验证失败" ${record.disposition === '验证失败' ? 'checked' : ''}>验证失败</label></div><label>备注</label><textarea id="scoreVerifyNote" placeholder="请输入验证说明，必填">${record.note === '--' ? '' : record.note}</textarea></div>
    <p class="field-help">修改为验证失败后重新进入告警表；修改为验证通过后从告警表移除。</p><p class="config-error" id="scoreVerifyError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-score-verify>确认修改</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-score-verify]').addEventListener('click', () => {
    const result = $('input[name="scoreVerifyResult"]:checked')?.value;
    const note = $('#scoreVerifyNote').value.trim();
    if (!result || !note) { $('#scoreVerifyError').textContent = '请选择验证结果并填写备注。'; return; }
    applyScoreRecordVerification(record, result, note);
    closeDialog();
    renderFilteredScoreRecords();
    renderFilteredLoginAlerts();
  });
}

function applyScoreRecordVerification(record, result, note) {
  appendScoreVerificationRecord(record, result, note);
  record.disposition = result;
  record.note = note;
  record.alerted = true;
  const alertId = record.id.replace(/^SR/, 'LA');
  const existingAlert = loginAlertRows.find(item => item.id === alertId);
  if (result === '验证通过') {
    const alertIndex = loginAlertRows.findIndex(item => item.id === alertId);
    if (alertIndex >= 0) loginAlertRows.splice(alertIndex, 1);
  } else if (existingAlert) {
    existingAlert.status = '验证失败';
    existingAlert.note = note;
  } else {
    loginAlertRows.push({
      id: alertId, memberId: record.memberId, user: record.user, time: record.time,
      ip: record.ip, device: record.device, riskIp: record.riskIp, riskDevice: record.riskDevice,
      score: record.score, condition: record.condition, control: record.control,
      status: '验证失败', note, breakdown: record.breakdown,
    });
  }
}

function openScoreRecordBatchVerifyDialog(recordIds) {
  const selectedRecords = loginScoreRows.filter(item => recordIds.includes(item.id));
  if (!selectedRecords.length) {
    openDialog('批量验证', '<p class="config-error">请先在登录评分总表中勾选需要验证的记录。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  const records = selectedRecords.filter(item => !frozenMemberIds.has(item.memberId));
  const users = [...new Set(records.map(item => item.user))];
  const excludedUsers = [...new Set(selectedRecords.filter(item => frozenMemberIds.has(item.memberId)).map(item => item.user))];
  if (!records.length) {
    openDialog('批量验证', '<p class="config-error">所选记录中的账号均已冻结，请先解冻后再验证。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  openDialog('批量验证', `
    <div class="admin-form"><label>会员账号</label><div class="batch-user-field"><textarea disabled>${users.join(',')}</textarea><strong class="batch-user-count">共${users.length}个用户</strong></div><label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="batchScoreResult" value="验证通过">验证通过</label><label><input type="radio" name="batchScoreResult" value="验证失败">验证失败</label></div><label>备注 <em class="required-mark">*</em></label><textarea id="batchScoreNote" placeholder="请输入本次批量验证说明"></textarea></div>
    <p class="field-help">同一会员账号只展示一次；本次选择${selectedRecords.length}条记录，可验证${records.length}条，涉及${users.length}个会员账号${excludedUsers.length ? `；已自动过滤${excludedUsers.length}个冻结中的用户` : ''}。验证失败的记录进入或继续保留在告警表；验证通过的记录从告警表移除。</p><p class="config-error" id="batchScoreError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-batch-score>确认</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-batch-score]').addEventListener('click', () => {
    const result = $('input[name="batchScoreResult"]:checked')?.value;
    const note = $('#batchScoreNote').value.trim();
    if (!result || !note) { $('#batchScoreError').textContent = '请选择验证结果并填写备注。'; return; }
    records.forEach(record => applyScoreRecordVerification(record, result, note));
    closeDialog();
    renderFilteredScoreRecords();
    renderFilteredLoginAlerts();
  });
}

function applyLoginAlertVerification(alert, result, note) {
  appendScoreVerificationRecord(alert, result, note);
  const existingRecord = loginScoreRows.find(item => item.id === alert.id.replace(/^LA/, 'SR'));
  const record = { ...alert, id: alert.id.replace(/^LA/, 'SR'), disposition: result, note, alerted: true };
  if (existingRecord) Object.assign(existingRecord, record);
  else loginScoreRows.push(record);
  if (result === '验证通过') {
    const alertIndex = loginAlertRows.findIndex(item => item.id === alert.id);
    if (alertIndex >= 0) loginAlertRows.splice(alertIndex, 1);
  } else {
    alert.status = '验证失败';
    alert.note = note;
  }
}

function openLoginAlertBatchVerifyDialog(alertIds) {
  const selectedAlerts = loginAlertRows.filter(item => alertIds.includes(item.id));
  if (!selectedAlerts.length) {
    openDialog('批量验证', '<p class="config-error">请先在告警列表中选择需要验证的记录。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  const alerts = selectedAlerts.filter(item => !frozenMemberIds.has(item.memberId));
  const users = [...new Set(alerts.map(item => item.user))];
  const excludedUsers = [...new Set(selectedAlerts.filter(item => frozenMemberIds.has(item.memberId)).map(item => item.user))];
  if (!alerts.length) {
    openDialog('批量验证', '<p class="config-error">所选告警中的账号均已冻结，请先解冻后再验证。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  openDialog('批量验证', `
    <div class="admin-form"><label>会员账号</label><div class="batch-user-field"><textarea disabled>${users.join(',')}</textarea><strong class="batch-user-count">共${users.length}个用户</strong></div><label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="batchAlertResult" value="验证通过">验证通过</label><label><input type="radio" name="batchAlertResult" value="验证失败">验证失败</label></div><label>备注 <em class="required-mark">*</em></label><textarea id="batchAlertNote" placeholder="请输入本次批量验证说明"></textarea></div>
    <p class="field-help">同一会员账号只展示一次；本次选择${selectedAlerts.length}条告警，可验证${alerts.length}条，涉及${users.length}个会员账号${excludedUsers.length ? `；已自动过滤${excludedUsers.length}个冻结中的用户` : ''}。验证失败的记录继续保留在告警表；验证通过的记录从告警表移除。</p><p class="config-error" id="batchAlertError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-batch-alert>确认</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-batch-alert]').addEventListener('click', () => {
    const result = $('input[name="batchAlertResult"]:checked')?.value;
    const note = $('#batchAlertNote').value.trim();
    if (!result || !note) { $('#batchAlertError').textContent = '请选择验证结果并填写备注。'; return; }
    alerts.forEach(alert => applyLoginAlertVerification(alert, result, note));
    closeDialog();
    renderFilteredLoginAlerts();
    renderFilteredScoreRecords();
  });
}

function openLoginAlertBatchFreezeDialog(alertIds) {
  const selectedAlerts = loginAlertRows.filter(item => alertIds.includes(item.id));
  if (!selectedAlerts.length) {
    openDialog('批量冻结', '<p class="config-error">请先在告警列表中选择需要冻结的记录。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  const alerts = selectedAlerts.filter(item => !frozenMemberIds.has(item.memberId));
  const users = [...new Set(alerts.map(item => item.user))];
  const memberIds = [...new Set(alerts.map(item => item.memberId))];
  const excludedUsers = [...new Set(selectedAlerts.filter(item => frozenMemberIds.has(item.memberId)).map(item => item.user))];
  if (!memberIds.length) {
    openDialog('批量冻结', '<p class="config-error">所选记录中的账号均已冻结，无需重复操作。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  openDialog('批量冻结', `
    <div class="admin-form"><label>会员账号</label><div class="batch-user-field"><textarea disabled>${users.join(',')}</textarea><strong class="batch-user-count">共${users.length}个用户</strong></div><label>冻结原因 <em class="required-mark">*</em></label><textarea id="batchFreezeNote" placeholder="请输入本次批量冻结原因"></textarea></div>
    <p class="field-help">按会员维度冻结；同一会员选中多条告警时只执行一次。本次选择${selectedAlerts.length}条告警，可冻结${users.length}个用户${excludedUsers.length ? `，已自动过滤${excludedUsers.length}个冻结中的用户` : ''}。</p><p class="config-error" id="batchFreezeError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn danger" data-save-batch-freeze>确认冻结</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-batch-freeze]').addEventListener('click', () => {
    const note = $('#batchFreezeNote').value.trim();
    if (!note) { $('#batchFreezeError').textContent = '请填写冻结原因。'; return; }
    memberIds.forEach(memberId => frozenMemberIds.add(memberId));
    [...loginAlertRows, ...loginScoreRows].forEach(row => {
      if (frozenMemberIds.has(row.memberId)) {
        row.frozen = true;
        row.freezeNote = note;
      }
    });
    closeDialog();
    renderFilteredLoginAlerts();
    renderFilteredScoreRecords();
    showToast(`已冻结${users.length}个用户，同一用户仅执行一次`);
  });
}

function openLoginAlertBatchUnfreezeDialog(alertIds) {
  const selectedAlerts = loginAlertRows.filter(item => alertIds.includes(item.id));
  if (!selectedAlerts.length) {
    openDialog('批量解冻', '<p class="config-error">请先在告警列表中选择需要解冻的记录。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  const alerts = selectedAlerts.filter(item => frozenMemberIds.has(item.memberId));
  const memberIds = [...new Set(alerts.map(item => item.memberId))];
  const users = [...new Set(alerts.map(item => item.user))];
  const excludedUsers = [...new Set(selectedAlerts.filter(item => !frozenMemberIds.has(item.memberId)).map(item => item.user))];
  if (!memberIds.length) {
    openDialog('批量解冻', '<p class="config-error">所选记录中的账号均为正常状态，无需解冻。</p><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>');
    $('[data-dialog-cancel]').addEventListener('click', closeDialog);
    return;
  }
  openDialog('批量解冻', `
    <div class="admin-form"><label>会员账号</label><div class="batch-user-field"><textarea disabled>${users.join(',')}</textarea><strong class="batch-user-count">共${users.length}个用户</strong></div><label>解冻原因 <em class="required-mark">*</em></label><textarea id="batchUnfreezeNote" placeholder="请输入本次批量解冻原因"></textarea></div>
    <p class="field-help">按会员维度解冻；同一会员选中多条告警时只执行一次。本次选择${selectedAlerts.length}条告警，可解冻${users.length}个用户${excludedUsers.length ? `，已自动过滤${excludedUsers.length}个正常状态用户` : ''}。</p><p class="config-error" id="batchUnfreezeError"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-batch-unfreeze>确认解冻</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-batch-unfreeze]').addEventListener('click', () => {
    const note = $('#batchUnfreezeNote').value.trim();
    if (!note) { $('#batchUnfreezeError').textContent = '请填写解冻原因。'; return; }
    memberIds.forEach(memberId => frozenMemberIds.delete(memberId));
    [...loginAlertRows, ...loginScoreRows].forEach(row => {
      if (memberIds.includes(row.memberId)) {
        row.frozen = false;
        row.unfreezeNote = note;
      }
    });
    closeDialog();
    renderFilteredLoginAlerts();
    renderFilteredScoreRecords();
    showToast(`已解冻${users.length}个用户，同一用户仅执行一次`);
  });
}

function renderRiskEntities(type, rows) {
  const body = type === 'ip' ? $('#riskIpTableBody') : $('#riskDeviceTableBody');
  body.innerHTML = rows.map(row => `<tr><td class="device-value">${row.value}</td><td>${row.accounts}</td><td>${row.healthy}</td><td>${row.alerts}</td><td>${row.logins}</td><td>${row.tier.replace('-', '至')}人</td><td>${row.first}</td><td>${row.last}</td><td><button class="table-link" data-risk-entity="${type}" data-risk-value="${row.value}">关联账号</button></td></tr>`).join('');
  $(`#risk${type === 'ip' ? 'Ip' : 'Device'}Total`).textContent = rows.length;
  $$('[data-risk-entity]').forEach(button => button.addEventListener('click', () => openRiskEntityDetail(button.dataset.riskEntity, button.dataset.riskValue)));
}

function filterRiskEntities(type) {
  const rows = type === 'ip' ? riskIpRows : riskDeviceRows;
  const prefix = type === 'ip' ? 'riskIp' : 'riskDevice';
  const keyword = $(`#${prefix}Keyword`).value.trim().toLowerCase();
  const tier = $(`#${prefix}Tier`).value;
  renderRiskEntities(type, rows.filter(row => (!keyword || row.value.toLowerCase().includes(keyword)) && (tier === 'all' || row.tier === tier)));
}

function openRiskEntityDetail(type, value) {
  const row = (type === 'ip' ? riskIpRows : riskDeviceRows).find(item => item.value === value);
  const memberRows = row.members.sort((a, b) => a[2] - b[2]).map(item => `<tr><td>${item[0]}</td><td>${item[1]}</td><td class="score-text ${scoreClass(item[2])}">${item[2]}</td><td><span class="${item[3] === '告警' ? 'alert-record-status pending' : 'record-alert-flag no'}">${item[3]}</span></td></tr>`).join('');
  openDialog(type === 'ip' ? '风险IP关联账号' : '风险设备关联账号', `<div class="environment-account"><span>${type === 'ip' ? '风险IP' : '风险设备号'}</span><strong>${row.value}</strong></div><div class="detail-section"><table class="mini-table"><thead><tr><th>会员ID</th><th>会员账号</th><th>最近登录评分</th><th>当前状态</th></tr></thead><tbody>${memberRows}</tbody></table><p class="detail-help">关联账号包含健康分用户；示例仅展示部分账号，完整数量为${row.accounts}人。</p></div><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function openRiskListDialog(type) {
  const isIp = type === 'ip';
  const showChannel = alertMonitor && !isIp;
  const canManageRisk = !readOnlyAlerts || alertMonitor;
  const rows = [...(isIp ? riskIpRows : riskDeviceRows)].sort((a, b) =>
    Number(a.whitelisted) - Number(b.whitelisted) || b.accounts - a.accounts || b.logins - a.logins);
  const listRows = rows.map(row => {
    const statusCell = `<td><span class="risk-list-status ${row.whitelisted ? 'whitelisted' : 'active'}">${row.whitelisted ? '已加白' : '风险'}</span></td>`;
    const riskChannel = showChannel ? row.channel : '';
    const whitelistAction = canManageRisk ? `<button class="table-link risk-toggle-action" data-toggle-risk-entity="${row.value}" data-risk-type="${type}" data-risk-channel="${riskChannel}">${row.whitelisted ? '标记风险' : '加白'}</button>` : '';
    const displayValue = row.whitelisted ? `${row.value}<span class="risk-whitelist-label">（手动加白）</span>` : row.value;
    return `<tr><td class="${isIp ? '' : 'device-value'}">${displayValue}</td>${showChannel ? `<td>${riskChannel}</td>` : ''}<td>${row.accounts}个</td><td>${alertMonitor ? row.first : row.last}</td><td>${row.logins}次</td>${statusCell}<td><button class="table-link" data-view-risk-records="${type}" data-risk-value="${row.value}" data-risk-channel="${riskChannel}">查看</button>${whitelistAction}</td></tr>`;
  }).join('');
  const whitelistHelp = canManageRisk ? `<p class="detail-help">加白后仍保留在${isIp ? '风险IP' : '风险设备'}名单中，但后续登录不再按“命中${isIp ? '风险IP' : '风险设备'}”扣分；历史评分记录不回算。</p>` : '';
  openDialog(isIp ? '风险IP名单' : '风险设备名单', `<div class="detail-section"><table class="mini-table risk-list-table"><thead><tr><th>${isIp ? '风险IP' : '风险设备'}</th>${showChannel ? '<th>渠道</th>' : ''}<th>关联账号</th><th>风控时间</th><th>登录次数</th><th>状态</th><th>${canManageRisk ? '操作' : '查看'}</th></tr></thead><tbody>${listRows}</tbody></table>${whitelistHelp}</div><div class="admin-dialog-actions"><button class="admin-btn" data-dialog-cancel>关闭</button></div>`);
  $$('[data-view-risk-records]').forEach(button => button.addEventListener('click', () => {
    closeDialog();
    $('[data-admin-tab="records"]').click();
    $('#scoreRecordSearchType').value = button.dataset.viewRiskRecords;
    $('#scoreRecordKeyword').value = button.dataset.riskValue;
    $('#scoreRecordKeyword').placeholder = button.dataset.viewRiskRecords === 'ip' ? '输入登录IP' : '输入登录设备号';
    $('#scoreRecordTier').value = 'all';
    if ($('#scoreRecordStatus')) $('#scoreRecordStatus').value = 'all';
    if (alertMonitor) {
      $('#scoreRecordAccountStatus').value = 'all';
      $('#scoreRecordRule').value = 'all';
      $('#scoreRecordReviewStatus').value = 'all';
    }
    $('#scoreRecordLoginStart').value = '';
    $('#scoreRecordLoginEnd').value = '';
    if (alertMonitor) setScoreRecordRiskScope({ channel: button.dataset.riskChannel });
    renderFilteredScoreRecords();
  }));
  $$('[data-toggle-risk-entity]').forEach(button => button.onclick = () => {
    const entityType = button.dataset.riskType;
    const entityRows = entityType === 'ip' ? riskIpRows : riskDeviceRows;
    const row = entityRows.find(item => item.value === button.dataset.toggleRiskEntity &&
      (!showChannel || item.channel === button.dataset.riskChannel));
    if (!row) return;
    row.whitelisted = !row.whitelisted;
    const entityName = entityType === 'ip' ? '风险IP' : '风险设备';
    showToast(row.whitelisted ? `已将${row.value}加白，名单记录继续保留` : `已将${row.value}重新标记为${entityName}`);
    if (alertMonitor) {
      renderFilteredLoginAlerts();
      renderFilteredScoreRecords();
    }
    openRiskListDialog(entityType);
  });
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function syncRulesFromConfig() {
  const update = (id, values) => Object.assign(rules.find(rule => rule.id === id), values);
  update('S01', { score: `-${scoringConfig.ipScore}` });
  update('S02', { score: `-${scoringConfig.cityScore}` });
  update('S03', { score: `-${scoringConfig.deviceIdScore}` });
  update('S04', { score: `-${scoringConfig.deviceInfoScore}` });
  update('S05', { score: `-${alertMonitor ? scoringConfig.wakeScore : scoringConfig.webVersionScore}` });
  update('S06', { score: `-${scoringConfig.riskIpScore}` });
  update('S07', { score: `-${scoringConfig.riskDeviceScore}` });
}

function configNumber(key, label = '', suffix = '') {
  return `<label class="config-number">${label ? `<span>${label}</span>` : ''}<input type="number" min="1" step="1" data-config-key="${key}" value="${scoringConfig[key]}">${suffix ? `<em>${suffix}</em>` : ''}</label>`;
}

function openScoringSettingsDialog() {
  const row = (id, title, condition, score) => `<tr><td><strong>${id}</strong><span>${title}</span></td><td><div class="config-fields">${(alertMonitor && monitorRuleConditions[id]) || condition}</div></td><td><div class="config-fields">${score}</div></td></tr>`;
  openDialog('规则设置', `
    <p class="config-help">配置固定扣分值和告警阈值。每次登录从100分开始，命中哪项就扣哪项；扣分值无需输入负号。</p>
    <div class="config-table-wrap"><table class="config-table"><thead><tr><th>规则</th><th>触发条件</th><th>扣分值</th></tr></thead><tbody>
      ${row('S01', 'IP不常用', '当前IP不属于会员常用IP', configNumber('ipScore'))}
      ${row('S02', '城市不常用', '当前IP归属城市不属于会员常用城市', configNumber('cityScore'))}
      ${row('S03', '设备号不常用', '当前设备号不属于会员常用设备号', configNumber('deviceIdScore'))}
      ${row('S04', alertMonitor ? '设备信息不符' : '设备信息不匹配', '当前设备信息无法匹配历史设备信息', configNumber('deviceInfoScore'))}
      ${row('S05', alertMonitor ? '休眠唤醒期' : 'Web号异常', 'Web号缺失或不是当前最新打包版本', configNumber(alertMonitor ? 'wakeScore' : 'webVersionScore'))}
      ${row('S06', '命中风险IP', '当前IP存在于风险IP名单', configNumber('riskIpScore'))}
      ${row('S07', '命中风险设备', '当前设备存在于风险设备名单', configNumber('riskDeviceScore'))}
      ${row('告警阈值', '进入告警', '本次登录评分低于设定分数时进入登录评分告警', configNumber('alertThreshold', '低于', '分'))}
    </tbody></table></div>
    <p class="config-error" id="configError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-scoring>保存设置</button></div>
  `);
  $('#adminDialog').classList.add('rule-settings-dialog');
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-scoring]').addEventListener('click', () => {
    const values = {};
    $$('[data-config-key]').forEach(input => { values[input.dataset.configKey] = Number(input.value); });
    const invalidNumber = Object.values(values).some(value => !Number.isInteger(value) || value < 1);
    if (invalidNumber || values.alertThreshold > 100) {
      $('#configError').textContent = '扣分值需填写大于0的整数；告警阈值需填写1至100的整数。';
      return;
    }
    if (alertMonitor) {
      const before = Object.fromEntries(Object.keys(monitorV2.defaults).map(key => [key, scoringConfig[key]]));
      monitorV2.state.scoring = values;
      monitorV2.writeAudit('评分规则和告警阈值', before, values);
    }
    Object.assign(scoringConfig, values);
    syncRulesFromConfig();
    renderRules();
    closeDialog();
  });
}

function renderLoginScoreScope() {
  const { mode, agentLineIds } = loginScoreScope;
  const agents = alertMonitor ? agentLineIds.join('、') : `${agentLineIds.length}条`;
  $('#loginScoreScopeSummary').textContent = mode === 'all'
    ? '全部用户'
    : `指定代理线（${agentLineIds.length ? agents : '未配置，不评分'}）`;
}

function openLoginScoreScopeDialog() {
  openDialog('登录评分范围', `
    <form id="loginScoreScopeForm">
      <div class="admin-form">
        <span id="loginScoreScopeLabel">适用用户</span>
        <div class="manual-result-options" role="group" aria-labelledby="loginScoreScopeLabel">
          <label><input type="radio" name="loginScoreScope" value="agent" ${loginScoreScope.mode === 'agent' ? 'checked' : ''}>指定代理线</label>
          <label><input type="radio" name="loginScoreScope" value="all" ${loginScoreScope.mode === 'all' ? 'checked' : ''}>全部用户</label>
        </div>
      </div>
      <div data-login-score-agent-fields>
        <div class="admin-form"><label for="loginScoreAgentLineIds">${alertMonitor ? '代理名称' : '代理线 ID'}</label><textarea id="loginScoreAgentLineIds" placeholder="${alertMonitor ? `如：${monitorDemoAgentName}。每行一个，也可用逗号分隔` : '每行一个，也可用逗号分隔'}"></textarea></div>
      </div>
      <p class="config-help" id="loginScoreScopeImpact"></p>
      <p class="config-help">${alertMonitor ? '仅对保存后的新登录生效。' : '仅适用于保存后的新登录。历史记录补算仍按实际评分规则和告警阈值处理。'}</p>
      <p class="config-error" id="loginScoreScopeError" aria-live="polite"></p>
      <div class="admin-dialog-actions"><button type="button" class="admin-btn secondary" data-dialog-cancel>取消</button><button type="submit" class="admin-btn">保存设置</button></div>
    </form>`);
  const form = $('#loginScoreScopeForm');
  const input = $('#loginScoreAgentLineIds');
  const error = $('#loginScoreScopeError');
  input.value = loginScoreScope.agentLineIds.join('\n');
  const updateMode = () => {
    const allUsers = form.elements.loginScoreScope.value === 'all';
    $('[data-login-score-agent-fields]').hidden = allUsers;
    input.disabled = allUsers;
    $('#loginScoreScopeImpact').textContent = allUsers
      ? '保存后，所有用户的新登录都会触发评分。'
      : '仅所填代理线下用户的新登录参与评分；留空时不对任何新登录评分。';
    error.textContent = '';
  };
  updateMode();
  $$('[name="loginScoreScope"]').forEach(radio => radio.addEventListener('change', updateMode));
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const mode = form.elements.loginScoreScope.value;
    const agentLineIds = mode === 'agent' ? [...new Set(input.value.split(/[\s,，]+/).filter(Boolean))] : [];
    const next = { mode, agentLineIds };
    try {
      localStorage.setItem(loginScoreScopeKey, JSON.stringify(next));
    } catch {
      error.textContent = '当前浏览器无法保存设置，请确认浏览器允许存储网站数据。';
      return;
    }
    if (alertMonitor) monitorV2.writeAudit('登录评分范围', loginScoreScope, next);
    loginScoreScope = next;
    renderLoginScoreScope();
    closeDialog();
  });
}

function normalizeMonitorIp(value) {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value) && value.split('.').every(part => Number(part) <= 255)) {
    return value.split('.').map(Number).join('.');
  }
  if (value.includes(':') && /^[\da-f:.]+$/i.test(value)) {
    try { return new URL(`http://[${value}]/`).hostname.slice(1, -1).toLowerCase(); } catch { return null; }
  }
  return null;
}

function openMonitorParameters() {
  const specs = [
    ['ip', '常用IP', '统计天数,次数,失效天数', commonConfigValue(commonEnvironmentConfig.ip), 3],
    ['city', '常用城市', '统计天数,次数', commonConfigValue(commonEnvironmentConfig.city), 2],
    ['device', '常用设备（按端）', '统计天数,次数,失效天数', commonConfigValue(commonEnvironmentConfig.device), 3],
    ['riskIp', '风险IP', '入名单天数,去重会员数,退出观察天数', riskConfigValue(riskAssociationConfig.ip, ''), 3],
    ['riskDevice', '风险设备（按端）', '入名单天数,去重会员数,退出观察天数', riskConfigValue(riskAssociationConfig.device, ''), 3],
  ];
  openDialog('参数配置', `<div class="config-detail-form">
    ${specs.map(([id, label, hint, value]) => `<label class="config-detail-label" for="monitor-param-${id}">${label}</label><div><input id="monitor-param-${id}" value="${value}"><p class="field-help">${hint}</p></div>`).join('')}
    <span class="config-detail-label">注册IP／设备</span><div>永久常用；设备只在注册端有效</div>
    <label class="config-detail-label" for="monitorWhiteList">IP白名单</label><div><textarea id="monitorWhiteList" placeholder="每行一个IP，也可用逗号分隔">${monitorEscape(monitorV2.state.whitelist.join('\n'))}</textarea><p class="field-help">白名单IP不参与常用及风险名单计数。初始IP待技术确认。</p></div>
    </div><p class="config-error" id="monitorParamError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-monitor-params>保存设置</button></div>`);
  $('#adminDialog').classList.add('config-detail-dialog');
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-monitor-params]').addEventListener('click', () => {
    const values = {};
    for (const [id, label, , , size] of specs) {
      const raw = $(`#monitor-param-${id}`).value.replace(/\s/g, '');
      const parsed = raw.split(',').map(Number);
      if (parsed.length !== size || !/^\d+(,\d+)*$/.test(raw) || !parsed.every(isPositiveInteger) ||
          (id.startsWith('risk') && parsed[2] <= parsed[0])) {
        $('#monitorParamError').textContent = `${label}：请填${size}个正整数，用英文逗号分隔。${id.startsWith('risk') ? '退出观察天数须大于入名单天数。' : ''}`;
        return;
      }
      values[id] = parsed;
    }
    const whitelist = [...new Set($('#monitorWhiteList').value.split(/[\s,，]+/).filter(Boolean).map(normalizeMonitorIp))];
    if (whitelist.includes(null)) { $('#monitorParamError').textContent = 'IP白名单包含无效IP。'; return; }
    const before = Object.fromEntries(specs.map(([id, , , value]) => [id, value]));
    for (const type of ['ip', 'city', 'device']) {
      const [days, count, expiryDays] = values[type];
      Object.assign(commonEnvironmentConfig[type], { days, count, ...(expiryDays ? { expiryDays } : {}) });
    }
    for (const [type, key] of [['ip', 'riskIp'], ['device', 'riskDevice']]) {
      const [days, accounts, exitDays] = values[key];
      Object.assign(riskAssociationConfig[type], { days, accounts, exitDays });
    }
    const oldWhitelist = monitorV2.state.whitelist;
    monitorV2.state.whitelist = whitelist;
    monitorV2.writeAudit('环境和风险参数', before, Object.fromEntries(Object.entries(values).map(([id, numbers]) => [id, numbers.join(',')])));
    monitorV2.writeAudit('IP白名单', oldWhitelist, whitelist);
    saveMonitorEnvironmentConfig();
    monitorV2.persist();
    renderRules();
    renderCommonEnvironmentConfigRows();
    renderRiskAssociationConfigRows();
    closeDialog();
  });
}

const dormancyConfigValue = ({ dormantDays, wakePenaltyDays }) => `${dormantDays},${wakePenaltyDays}`;

function renderDormantAccountConfig() {
  if (!$('#dormantAccountBaseValue')) return;
  $('#dormantAccountBaseValue').textContent = dormancyConfigValue(monitorV2.state);
  $('#dormantAccountDefaultValue').textContent = dormancyConfigValue(monitorV2.defaultDormancy);
  const disabled = monitorV2.state.dormancyDisabled;
  $('#dormantAccountStatus').textContent = disabled ? '禁用' : '启用';
  $('#dormantAccountStatus').className = disabled ? 'status-disabled' : 'status-enabled';
  $('#toggleDormantAccountBtn').textContent = disabled ? '设为启用' : '设为禁用';
}

function confirmDeleteConfigOverride(title, defaultValue, reset) {
  openDialog('删除配置', `<p>删除「${title}」的自定义值后，恢复默认值 ${defaultValue}，系统配置项保留。</p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-confirm-delete-config>确认删除</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-confirm-delete-config]').addEventListener('click', () => {
    reset();
    renderRules();
    closeDialog();
  });
}

function openCombinationConfigDialog({ title, group, systemName, valueId, value, valueLabel, hint, defaultValue, attributes, description, criterion, errorId, saveAttribute, inheritOnly = false }) {
  const sites = ['恒行3', '亚体', '启航'].map(site => `<div class="config-detail-label">${site}配置属性：</div><div class="config-site-field"><input disabled><label><input type="checkbox" checked${inheritOnly ? ' disabled' : ''}>继承</label></div>`).join('');
  openDialog(`设置配置：${title}`, `
    <div class="config-detail-form">
      <div class="config-detail-label">配置分组：</div><select><option>${group}</option></select>
      <div class="config-detail-label">系统名称：</div><input value="${systemName}" disabled>
      <div class="config-detail-label">配置标题：</div><input value="${title}" disabled>
      <label class="config-detail-label" for="${valueId}">基础配置：</label><div><input id="${valueId}" value="${value}" placeholder="${valueLabel}" aria-describedby="${valueId}Help"><p class="field-help" id="${valueId}Help">${hint}</p></div>
      ${sites}
      <div class="config-detail-label">配置默认值：</div><input value="${defaultValue}" disabled>
      <div class="config-detail-label">配置类型：</div><select><option>组合值</option></select>
      <div class="config-detail-label">配置值属性：</div><select><option>${attributes}</option></select>
      <div class="config-detail-label">配置描述：</div><textarea disabled>${description}</textarea>
      <div class="config-detail-label">统计口径：</div><textarea disabled>${criterion}</textarea>
    </div>
    <p class="config-error" id="${errorId}" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn" ${saveAttribute}>保存配置</button><button class="admin-btn secondary" data-dialog-cancel>返回列表</button></div>`);
  $('#adminDialog').classList.add('config-detail-dialog');
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function openDormantAccountConfig() {
  const defaultValue = dormancyConfigValue(monitorV2.defaultDormancy);
  const valueLabel = '未成功登录天数,唤醒后扣分天数';
  openCombinationConfigDialog({
    title: '休眠账号设定', group: '风险评分配置', systemName: 'dormant_account_rule',
    valueId: 'dormantAccountValue', value: dormancyConfigValue(monitorV2.state), valueLabel,
    hint: `${valueLabel}。用英文逗号分隔，例如${defaultValue}。`, defaultValue, attributes: '整数,整数',
    description: '第1项为未成功登录天数，达到该天数后重新登录即触发休眠唤醒。第2项为唤醒后扣分天数。',
    criterion: '从唤醒的那次登录起，每满24小时算1天。包含唤醒当次，期间再次登录不顺延，到期停止扣分。',
    errorId: 'dormantAccountError', saveAttribute: 'data-save-dormant-account', inheritOnly: true,
  });
  $('[data-save-dormant-account]').addEventListener('click', () => {
    const value = $('#dormantAccountValue').value.trim();
    const days = value.split(',').map(Number);
    if (!/^\d+\s*,\s*\d+$/.test(value) || !days.every(isPositiveInteger)) {
      $('#dormantAccountError').textContent = '请用英文逗号分隔两个大于0的整数天数，例如30,7。';
      return;
    }
    const previous = dormancyConfigValue(monitorV2.state);
    const [dormantDays, wakePenaltyDays] = days;
    Object.assign(monitorV2.state, { dormantDays, wakePenaltyDays });
    monitorV2.writeAudit('休眠账号设定', previous, dormancyConfigValue(monitorV2.state));
    renderDormantAccountConfig();
    renderRules();
    closeDialog();
  });
}

function renderRiskTgidConfigRow() {
  if (!$('#riskTgidBaseValue')) return;
  $('#riskTgidBaseValue').textContent = riskTgidConfig.baseValue || '—';
  $('#riskTgidDefaultValue').textContent = riskTgidConfig.defaultValue || '—';
  $('#riskTgidStatus').textContent = riskTgidConfig.disabled ? '禁用' : '启用';
  $('#riskTgidStatus').className = riskTgidConfig.disabled ? 'status-disabled' : 'status-enabled';
  $('#toggleRiskTgidBtn').textContent = riskTgidConfig.disabled ? '设为启用' : '设为禁用';
}

function configSiteField(label, key) {
  const inherited = riskTgidConfig.inherited[key];
  return `<div class="config-detail-label">${label}配置属性：</div><div class="config-site-field"><input data-site-value="${key}" value="${riskTgidConfig.siteValues[key]}" ${inherited ? 'disabled' : ''}><label><input type="checkbox" data-site-inherit="${key}" ${inherited ? 'checked' : ''}>继承</label></div>`;
}

function openRiskTgidConfigDialog() {
  openDialog('设置配置：风险评分提醒tgid', `
    <div class="config-detail-form">
      <div class="config-detail-label">配置分组：</div><select><option>风险评分配置</option></select>
      <div class="config-detail-label">系统名称：</div><input value="risk_score_alert_tgid" disabled>
      <div class="config-detail-label">配置标题：</div><input value="风险评分提醒tgid" disabled>
      <div class="config-detail-label">基础配置：</div><div><input id="riskTgidBaseInput" value="${riskTgidConfig.baseValue}" placeholder="请输入TGID，多个用英文逗号分隔"><p class="field-help">填写接收风险评分提醒的Telegram ID，多个TGID使用英文逗号分隔。</p></div>
      ${configSiteField('恒行3', 'h3')}
      ${configSiteField('亚体', 'asia')}
      ${configSiteField('启航', 'qh')}
      <div class="config-detail-label">配置默认值：</div><input id="riskTgidDefaultInput" value="${riskTgidConfig.defaultValue}" placeholder="未配置站点值时使用">
      <div class="config-detail-label">配置分组：</div><select><option>单值型</option></select>
      <div class="config-detail-label">配置值属性：</div><select><option>字符串</option></select>
      <div class="config-detail-label">配置描述：</div><textarea disabled>${alertMonitor ? '每笔登录告警独立向启用的TGID推送，不合并、不限频。多个TGID用英文逗号分隔。' : '用于配置用户账号风险评分提醒的Telegram ID。账号分数进入提醒范围时，系统向配置的TGID发送预警消息；多个TGID使用英文逗号分隔。'}</textarea>
      <div class="config-detail-label">是否禁用：</div><label class="config-disabled-check"><input type="checkbox" id="riskTgidDisabled" ${riskTgidConfig.disabled ? 'checked' : ''}>选中禁用</label>
    </div>
    <p class="config-error" id="riskTgidError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn" data-save-tgid>保存配置</button><button class="admin-btn secondary" data-reset-tgid>重新设置</button><button class="admin-btn secondary" data-dialog-cancel>返回列表</button></div>
  `);
  $('#adminDialog').classList.add('config-detail-dialog');
  $$('[data-site-inherit]').forEach(input => input.addEventListener('change', () => {
    const field = $(`[data-site-value="${input.dataset.siteInherit}"]`);
    field.disabled = input.checked;
    if (input.checked) field.value = '';
  }));
  $('[data-reset-tgid]').addEventListener('click', () => {
    $('#riskTgidBaseInput').value = riskTgidConfig.baseValue;
    $('#riskTgidDefaultInput').value = riskTgidConfig.defaultValue;
    $('#riskTgidDisabled').checked = riskTgidConfig.disabled;
    $$('[data-site-inherit]').forEach(input => {
      const key = input.dataset.siteInherit;
      input.checked = riskTgidConfig.inherited[key];
      const field = $(`[data-site-value="${key}"]`);
      field.value = riskTgidConfig.siteValues[key];
      field.disabled = input.checked;
    });
    $('#riskTgidError').textContent = '';
  });
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-tgid]').addEventListener('click', () => {
    const normalize = value => value.trim().replace(/\s+/g, '');
    const baseValue = normalize($('#riskTgidBaseInput').value);
    const defaultValue = normalize($('#riskTgidDefaultInput').value);
    const isValid = value => !value || /^-?\d+(,-?\d+)*$/.test(value);
    const siteValues = {};
    const inherited = {};
    $$('[data-site-inherit]').forEach(input => {
      const key = input.dataset.siteInherit;
      inherited[key] = input.checked;
      siteValues[key] = input.checked ? '' : normalize($(`[data-site-value="${key}"]`).value);
    });
    if (![baseValue, defaultValue, ...Object.values(siteValues)].every(isValid)) {
      $('#riskTgidError').textContent = 'TGID仅支持整数；多个TGID请使用英文逗号分隔。';
      return;
    }
    Object.assign(riskTgidConfig, { baseValue, defaultValue, siteValues, inherited, disabled: $('#riskTgidDisabled').checked });
    renderRiskTgidConfigRow();
    closeDialog();
  });
}

const commonConfigFields = {
  ip: { suffix: 'Ip', targetLabel: 'IP', systemName: 'common_ip_rule' },
  city: { suffix: 'City', targetLabel: '地', systemName: 'common_city_rule' },
  device: { suffix: 'Device', targetLabel: '设备', systemName: 'common_device_rule' },
};

function commonConfigValue(config) {
  return [config.days, config.count, config.expiryDays].filter(value => value !== undefined).join(',');
}

function renderCommonEnvironmentConfigRows() {
  for (const [type, config] of Object.entries(commonEnvironmentConfig)) {
    const { suffix } = commonConfigFields[type];
    const defaults = alertMonitor ? commonConfigDefaults[type] : config;
    const base = $(`#common${suffix}BaseValue`);
    const defaultValue = $(`#common${suffix}DefaultValue`);
    if (base) base.textContent = commonConfigValue(config);
    if (defaultValue) defaultValue.textContent = commonConfigValue(defaults);
    const status = $(`#common${suffix}Status`);
    const toggle = $(`#toggleCommon${suffix}Btn`);
    if (status) {
      status.textContent = config.disabled ? '禁用' : '启用';
      status.className = config.disabled ? 'status-disabled' : 'status-enabled';
    }
    if (toggle) toggle.textContent = config.disabled ? '设为启用' : '设为禁用';
  }
}

function openCommonEnvironmentConfigDialog(type) {
  const { targetLabel, systemName } = commonConfigFields[type];
  const isCity = type === 'city';
  const config = commonEnvironmentConfig[type];
  const defaults = alertMonitor ? commonConfigDefaults[type] : config;
  const title = `常用${targetLabel}判定配置`;
  const hasExpiry = 'expiryDays' in defaults;
  const valueLabel = `统计天数,${isCity ? '同城成功登录次数' : `${targetLabel}使用次数`}${hasExpiry ? ',过期天数' : ''}`;
  const expiryHint = '。第3项从最后一次有效使用起算，注册环境不受此限制。';
  const description = alertMonitor ? {
    ip: '同一会员在统计窗口内使用同一有效IP成功登录达到配置次数，认定为常用IP。有效注册IP可直接认定，不按时间过期；生效中的风险IP不能算常用。',
    city: '按登录时实际定位的城市统计。会员在滚动窗口内同城成功登录达到配置次数，即记为常用城市，次数不足时失效。可跨IP和渠道，与常用IP的认定和过期无关。',
    device: 'PC、H5、App分开统计，Android和iOS同属App。有效注册设备仅归属注册端，不按时间过期；风险设备不能算常用，完整设备信息跟随常用设备。',
  }[type] : `配置格式为“${valueLabel}”。例如30,5表示同一账号的同一有效${targetLabel}在30天内成功登录达到5次后，认定为常用${targetLabel}。`;
  const criterion = alertMonitor ? `相邻两次计入的成功登录须间隔至少24小时。页面刷新、Token续期不计；${isCity ? '城市未获取、无效IP或风险IP的登录不累计。刚达标从下次登录生效。' : `无效${targetLabel}和风险期间的使用不累计。刚达标从下次登录生效。`}`
    : `只统计成功登录；页面刷新、Token续期和无效${targetLabel}不计次数。同一${targetLabel}按会员ID分别统计。`;
  openCombinationConfigDialog({
    title, group: alertMonitor ? '常用环境配置' : '常用IP／设备配置', systemName,
    valueId: 'commonConfigValue', value: commonConfigValue(config), valueLabel,
    hint: `${valueLabel}${hasExpiry ? expiryHint : '；例如30,5表示30天内使用达到5次。'}`,
    defaultValue: commonConfigValue(defaults), attributes: hasExpiry ? '整数,整数,整数' : '整数,整数',
    description, criterion, errorId: 'commonConfigError', saveAttribute: 'data-save-common-config',
  });
  $('[data-save-common-config]').addEventListener('click', () => {
    const value = $('#commonConfigValue').value.trim().replace(/\s+/g, '');
    if (!(hasExpiry ? /^\d+,\d+,\d+$/ : /^\d+,\d+$/).test(value)) {
      $('#commonConfigError').textContent = `请按“${valueLabel}”填写，并使用英文逗号。`;
      return;
    }
    const fields = value.split(',').map(Number);
    const [days, count, expiryDays] = fields;
    if (!fields.every(isPositiveInteger)) {
      $('#commonConfigError').textContent = '各项配置值均须为大于0的整数。';
      return;
    }
    commonEnvironmentConfig[type] = { ...config, days, count, ...(hasExpiry ? { expiryDays } : {}) };
    if (alertMonitor) monitorV2.writeAudit(title, commonConfigValue(config), commonConfigValue(commonEnvironmentConfig[type]));
    saveMonitorEnvironmentConfig();
    renderCommonEnvironmentConfigRows();
    closeDialog();
  });
}

function riskConfigValue(config, unset = '待配置') {
  const entry = `${config.days},${config.accounts}`;
  return alertMonitor ? `${entry},${config.exitDays ?? unset}` : entry;
}

function renderRiskAssociationConfigRows() {
  ['ip', 'device'].forEach(type => {
    const isIp = type === 'ip';
    const prefix = isIp ? 'riskIpRule' : 'riskDeviceRule';
    const config = riskAssociationConfig[type];
    const defaults = alertMonitor ? riskConfigDefaults[type] : config;
    if ($(`#${prefix}BaseValue`)) $(`#${prefix}BaseValue`).textContent = riskConfigValue(config);
    if ($(`#${prefix}DefaultValue`)) $(`#${prefix}DefaultValue`).textContent = riskConfigValue(defaults);
    const status = $(`#${prefix}Status`);
    const toggle = $(`#toggle${isIp ? 'RiskIp' : 'RiskDevice'}RuleBtn`);
    if (status) {
      status.textContent = config.disabled ? '禁用' : '启用';
      status.className = config.disabled ? 'status-disabled' : 'status-enabled';
    }
    if (toggle) toggle.textContent = config.disabled ? '设为启用' : '设为禁用';
  });
}

function openRiskAssociationConfigDialog(type) {
  const isIp = type === 'ip';
  const config = riskAssociationConfig[type];
  const targetLabel = isIp ? 'IP' : '设备号';
  const title = isIp ? '风险IP判定配置' : '风险设备判定配置';
  const systemName = isIp ? 'risk_ip_rule' : 'risk_device_rule';
  const defaults = alertMonitor ? riskConfigDefaults[type] : config;
  const defaultAccounts = alertMonitor ? defaults.accounts : 90;
  const valueLabel = `入名单统计天数,去重关联账号数${alertMonitor ? ',过期观察天数' : ''}`;
  const expiryCriterion = '第3项须大于第1项。已入名单项在滚动第3项天数内的去重账号数低于门槛才过期；等于门槛保留。第3项未定可留空。';
  const example = `例如30,${defaultAccounts}表示滚动30天内，至少有${defaultAccounts}个不同会员ID使用同一有效${targetLabel}成功登录后，将该${targetLabel}加入${isIp ? '风险IP' : '风险设备'}名单。`;
  const scope = alertMonitor ? ` ${isIp ? '同一公网IP跨端统计。' : 'PC、H5、App分开统计，Android和iOS同属App；无效设备号不计。'} 达到人数门槛后只影响后续登录，不由单次低分入名单。` : '';
  openDialog(`设置配置：${title}`, `
    <div class="config-detail-form">
      <div class="config-detail-label">配置分组：</div><select><option>风险IP／设备配置</option></select>
      <div class="config-detail-label">系统名称：</div><input value="${systemName}" disabled>
      <div class="config-detail-label">配置标题：</div><input value="${title}" disabled>
      <label class="config-detail-label" for="riskRuleConfigValue">基础配置：</label><div><input id="riskRuleConfigValue" value="${riskConfigValue(config, '')}" placeholder="${valueLabel}"><p class="field-help">${valueLabel}。${alertMonitor ? expiryCriterion : example}</p></div>
      <div class="config-detail-label">恒行3配置属性：</div><div class="config-site-field"><input disabled><label><input type="checkbox" checked>继承</label></div>
      <div class="config-detail-label">亚体配置属性：</div><div class="config-site-field"><input disabled><label><input type="checkbox" checked>继承</label></div>
      <div class="config-detail-label">启航配置属性：</div><div class="config-site-field"><input disabled><label><input type="checkbox" checked>继承</label></div>
      <div class="config-detail-label">配置默认值：</div><input value="${riskConfigValue(defaults)}" disabled>
      <div class="config-detail-label">配置类型：</div><select><option>组合值</option></select>
      <div class="config-detail-label">配置值属性：</div><select><option>${alertMonitor ? '整数,整数,整数（可留空）' : '整数,整数'}</option></select>
      <div class="config-detail-label">配置描述：</div><textarea disabled>${example}</textarea>
      <div class="config-detail-label">统计口径：</div><textarea disabled>仅统计成功登录；关联账号数按会员ID去重。同一会员在同一${targetLabel}下重复登录多次只计算1个关联账号。${scope}</textarea>
      <div class="config-detail-label">是否禁用：</div><label class="config-disabled-check"><input type="checkbox" id="riskRuleDisabled" ${config.disabled ? 'checked' : ''}>选中禁用</label>
    </div>
    <p class="config-error" id="riskRuleConfigError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn" data-save-risk-rule>保存配置</button><button class="admin-btn secondary" data-dialog-cancel>返回列表</button></div>
  `);
  $('#adminDialog').classList.add('config-detail-dialog');
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-risk-rule]').addEventListener('click', () => {
    const value = $('#riskRuleConfigValue').value.trim().replace(/\s+/g, '');
    if (!(alertMonitor ? /^\d+,\d+(?:,\d*)?$/ : /^\d+,\d+$/).test(value)) {
      $('#riskRuleConfigError').textContent = `请按“${valueLabel}”填写，并使用英文逗号。`;
      return;
    }
    const [days, accounts] = value.split(',').map(Number);
    if (![days, accounts].every(isPositiveInteger)) {
      $('#riskRuleConfigError').textContent = '统计天数和关联账号数均须为大于0的整数。';
      return;
    }
    const exitPart = value.split(',')[2];
    const exitDays = exitPart ? Number(exitPart) : null;
    if (exitDays !== null && (!isPositiveInteger(exitDays) || exitDays <= days)) {
      $('#riskRuleConfigError').textContent = '第3项过期观察天数须大于入名单统计天数，未定可留空。';
      return;
    }
    riskAssociationConfig[type] = { ...config, days, accounts, exitDays, disabled: $('#riskRuleDisabled').checked };
    if (alertMonitor) monitorV2.writeAudit(title, config, riskAssociationConfig[type]);
    saveMonitorEnvironmentConfig();
    renderRiskAssociationConfigRows();
    closeDialog();
  });
}

function showAdminFeature(feature) {
  const showConfig = feature === 'config';
  $('#scoreFeature').classList.toggle('hidden', showConfig);
  $('#basicConfigFeature').classList.toggle('hidden', !showConfig);
  $('#accountScoreMenu').classList.toggle('active', !showConfig);
  $('#basicConfigMenu').classList.toggle('active', showConfig);
  if (!showConfig && alertMonitor) renderRules();
}

function openDialog(title, body) {
  $('#adminDialog').className = 'admin-dialog';
  $('#adminDialog').innerHTML = `<div class="admin-dialog-head"><h2>${title}</h2><button data-dialog-close>×</button></div><div class="admin-dialog-body">${body}</div>`;
  $('#dialogMask').classList.remove('hidden');
  $('[data-dialog-close]').addEventListener('click', closeDialog);
}

function closeDialog() { $('#dialogMask').classList.add('hidden'); }

function openRuleDialog(ruleId = null) {
  const rule = ruleId ? rules.find(item => item.id === ruleId) : { id: `R${String(rules.length + 1).padStart(2, '0')}`, category: '环境变化', condition: '', score: '', mode: '单项扣分', desc: '', enabled: true };
  openDialog(ruleId ? '修改评分规则' : '新增评分规则', `
    <div class="admin-form">
      <label>规则ID</label><input id="dialogRuleId" value="${rule.id}" ${ruleId ? 'disabled' : ''}>
      <label>规则分类</label><select id="dialogRuleCategory"><option ${rule.category === '环境变化' ? 'selected' : ''}>环境变化</option><option ${rule.category === '风险关联' ? 'selected' : ''}>风险关联</option><option ${rule.category === '行为风险' ? 'selected' : ''}>行为风险</option></select>
      <label>判断条件</label><textarea id="dialogRuleCondition">${rule.condition}</textarea>
      <label>扣分值</label><input id="dialogRuleScore" value="${rule.score}" placeholder="例如：-10或-10至-20">
      <label>累计方式</label><input id="dialogRuleMode" value="${rule.mode}">
      <label>规则说明</label><textarea id="dialogRuleDesc">${rule.desc}</textarea>
    </div>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-rule>保存</button></div>
  `);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-rule]').addEventListener('click', () => {
    const payload = {
      id: $('#dialogRuleId').value.trim(), category: $('#dialogRuleCategory').value,
      condition: $('#dialogRuleCondition').value.trim(), score: $('#dialogRuleScore').value.trim(),
      mode: $('#dialogRuleMode').value.trim(), desc: $('#dialogRuleDesc').value.trim(), enabled: true,
    };
    if (!payload.condition || !payload.score) return;
    if (ruleId) Object.assign(rule, payload); else rules.push(payload);
    closeDialog(); renderRules();
  });
}

function openBandsDialog() {
  openDialog('修改风险控制区间', `
    <div class="admin-form">
      ${bands.map((band, index) => `<label>${band.action}</label><input data-band-range="${index}" value="${band.range}">`).join('')}
    </div>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-bands>保存</button></div>
  `);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-bands]').addEventListener('click', () => {
    $$('[data-band-range]').forEach(input => bands[Number(input.dataset.bandRange)].range = input.value.trim());
    closeDialog(); renderBands();
  });
}

function openPendingDetail(memberId) {
  const row = pendingRows.find(item => item.memberId === memberId);
  const breakdownRows = row.breakdown.map((item, order) => `<tr><td>${order + 1}</td><td>${item[0]}</td><td>${item[1]}</td><td>${item[2]}</td><td>${item[3]}</td></tr>`).reverse().join('');
  const riskEventRows = row.riskEvents.length
    ? row.riskEvents.map(event => `<tr><td>${event.time}</td><td>${event.type}</td><td>${event.ip || '--'}</td><td class="device-value">${event.device || '--'}</td><td>${event.rule}</td><td>${event.loginScore}</td><td>${event.alertScore}</td><td>${event.result}</td></tr>`).join('')
    : '<tr><td colspan="8">暂无需要关注的风险评分事件</td></tr>';
  const resetRecord = row.resetFrom !== undefined
    ? `<tr><td>${row.resetTime}</td><td>验证记录</td><td>${row.manualResult === '验证通过' ? '手动验证通过' : '验证成功'}，该次登录有效分数由${row.resetFrom}更新为100，并更新常用环境</td><td>${row.resetOperator}</td></tr>`
    : '';
  const latestRecord = row.resetFrom === undefined
    ? `<tr><td>${row.time}</td><td>${row.source}</td><td>分数更新为${row.score}；扣分条件：${row.scoreCondition}${row.manualResult ? `；手动验证：${row.manualResult}` : ''}</td><td>${row.operator}</td></tr>`
    : '';
  openDialog('账号评分详情', `
    <div class="detail-summary alert-detail-summary">
      <div><span>会员ID／账号</span><strong>${row.memberId}／${row.user}</strong></div><div><span>当前告警分数</span><strong class="${scoreClass(row.score)}">${row.score}</strong></div><div><span>最近登录评分</span><strong class="${scoreClass(row.latestLoginScore)}">${row.latestLoginScore}</strong><small>${row.latestLoginTime}</small></div><div class="condition-summary"><span>告警扣分判断条件</span><strong>${row.scoreCondition}</strong></div><div><span>告警状态</span><strong class="alert-status ${row.alertStatus === '待处理' ? 'pending' : 'closed'}">${row.alertStatus}</strong></div><div><span>冻结状态</span><strong class="freeze-status ${row.freezeStatus === '冻结' ? 'frozen' : 'normal'}">${row.freezeStatus || '正常'}</strong></div>
    </div>
    <div class="alert-lock-note"><strong>告警分数已锁定：</strong>每次登录仍从100分独立评分；在当前告警处理完成前，后续高分不覆盖告警分数，只有新的更低分会更新该告警。</div>
    <div class="detail-section"><h3>当前告警评分明细</h3><table class="mini-table"><thead><tr><th>顺序</th><th>规则</th><th>命中内容</th><th>分值</th><th>告警分数</th></tr></thead><tbody>${breakdownRows}</tbody></table></div>
    <div class="detail-section"><h3>风险评分事件明细</h3><p class="detail-help">仅记录低于60分、高危规则命中、验证和人工处理事件；普通登录不在此处逐条展示。</p><div class="table-wrap"><table class="mini-table risk-event-history"><thead><tr><th>事件时间</th><th>事件类型</th><th>风险IP</th><th>风险设备</th><th>命中规则／处理</th><th>本次登录评分</th><th>更新后告警分数</th><th>控制结果</th></tr></thead><tbody>${riskEventRows}</tbody></table></div></div>
    <div class="detail-section"><div class="detail-section-head"><h3>风险与环境信息</h3><button class="table-link" data-view-common="${row.memberId}">查看常用IP／设备</button></div><table class="mini-table"><tbody><tr><td>触发原因</td><td colspan="3">${row.reason}</td></tr><tr><td>当前IP</td><td>${row.ip}</td><td>当前设备号</td><td class="device-value">${row.currentDeviceId || '未获取'}</td></tr><tr><td>备注</td><td colspan="3">${row.note || '—'}</td></tr></tbody></table></div>
    <div class="detail-section"><h3>验证及变更记录</h3><table class="mini-table"><thead><tr><th>时间</th><th>类型</th><th>内容</th><th>操作人</th></tr></thead><tbody>${resetRecord}${latestRecord}<tr><td>2026-11-17 08:20</td><td>评分记录</td><td>${row.reason}</td><td>系统</td></tr></tbody></table></div>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>关闭</button></div>
  `);
  $('#adminDialog').classList.add('score-detail-dialog');
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-view-common]').addEventListener('click', () => openCommonEnvironmentDialog(row.memberId, true));
}

function openCommonEnvironmentDialog(memberId, returnToDetail = false) {
  const row = pendingRows.find(item => item.memberId === memberId);
  const environment = commonEnvironmentByMember[memberId] || { ips: [], devices: [] };
  const ipRows = environment.ips.length
    ? environment.ips.map(item => `<tr><td>${item[0]}</td><td>${item[1]}</td><td>${item[2]}</td><td>${item[3]}</td></tr>`).join('')
    : '<tr><td colspan="4">暂无常用IP</td></tr>';
  const deviceRows = environment.devices.length
    ? environment.devices.map(item => `<tr><td class="device-value">${item[0]}</td><td>${item[1]}</td><td>${item[2]}</td><td>${item[3]}</td></tr>`).join('')
    : '<tr><td colspan="4">暂无常用设备</td></tr>';
  openDialog('常用IP／设备', `
    <div class="environment-account"><span>会员ID／账号</span><strong>${row.memberId}／${row.user}</strong></div>
    <div class="detail-section"><h3>常用IP</h3><table class="mini-table"><thead><tr><th>IP</th><th>${commonEnvironmentConfig.ip.days}天内使用次数（达到${commonEnvironmentConfig.ip.count}次）</th><th>最近活跃时间</th><th>来源</th></tr></thead><tbody>${ipRows}</tbody></table></div>
    <div class="detail-section"><h3>常用设备</h3><table class="mini-table"><thead><tr><th>设备号</th><th>${commonEnvironmentConfig.device.days}天内使用次数（达到${commonEnvironmentConfig.device.count}次）</th><th>最近活跃时间</th><th>来源</th></tr></thead><tbody>${deviceRows}</tbody></table></div>
    <div class="admin-dialog-actions">${returnToDetail ? '<button class="admin-btn secondary" data-back-detail>返回评分详情</button>' : ''}<button class="admin-btn" data-dialog-cancel>关闭</button></div>
  `);
  if ($('[data-back-detail]')) $('[data-back-detail]').addEventListener('click', () => openPendingDetail(memberId));
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
}

function formatAdminTime() {
  const now = new Date();
  const pad = value => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function applyVerificationResult(row, result, note) {
  const previousScore = row.score;
  row.manualResult = result;
  row.status = result;
  row.source = '手动验证';
  row.operator = 'Cora';
  row.time = formatAdminTime();
  if (result === '验证通过') {
    row.score = 100;
    row.action = '正常放行';
    row.freezeStatus = '正常';
    row.scoreCondition = '无扣分条件';
    row.resetFrom = previousScore;
    row.resetTime = row.time;
    row.resetOperator = 'Cora';
    row.reason = '后台确认验证通过并更新常用环境';
    row.note = note || '后台手动确认验证通过';
    row.alertStatus = '已关闭';
    row.latestLoginScore = 100;
    row.latestLoginTime = row.time;
    row.riskEvents.unshift({ time: row.time, type: '告警关闭', ip: row.ip, device: row.currentDeviceId || '未获取', rule: '手动验证通过，更新常用环境', loginScore: previousScore, alertScore: 100, result: '恢复正常' });
    if (previousScore < 100) row.breakdown.push(['验证通过', '该次登录有效分数更新为100并写入常用环境', '更新', '100']);
  } else {
    row.reason = '后台确认验证失败，冻结状态保持不变';
    row.note = note || '后台手动确认验证失败';
    row.alertStatus = '待处理';
    row.riskEvents.unshift({ time: row.time, type: '验证失败', ip: row.ip, device: row.currentDeviceId || '未获取', rule: '保留当前未处理告警', loginScore: row.latestLoginScore, alertScore: row.score, result: '告警继续保留' });
    row.breakdown.push(['验证失败', '保留当前告警分数和冻结状态；后续登录独立评分但不覆盖未处理告警', '—', row.score]);
    delete row.resetFrom;
    delete row.resetTime;
    delete row.resetOperator;
  }
}

function openManualVerifyDialog(memberId) {
  const row = pendingRows.find(item => item.memberId === memberId);
  openDialog('手动验证', `
    <div class="admin-form">
      <label>会员ID</label><input value="${row.memberId}" disabled>
      <label>会员账号</label><input value="${row.user}" disabled>
      <label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="manualResult" value="验证通过">验证通过</label><label><input type="radio" name="manualResult" value="验证失败">验证失败</label></div>
      <label>备注</label><textarea id="manualVerifyNote" placeholder="原备注：${row.note || '无'}；请输入本次验证说明"></textarea>
    </div>
    <p class="config-error" id="manualVerifyError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-manual>确认</button></div>
  `);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-manual]').addEventListener('click', () => {
    const selected = $('input[name="manualResult"]:checked');
    if (!selected) {
      $('#manualVerifyError').textContent = '请选择验证通过或验证失败。';
      return;
    }
    applyVerificationResult(row, selected.value, $('#manualVerifyNote').value.trim());
    closeDialog();
    renderFilteredPending();
  });
}

function openBatchVerifyDialog(initialUsers = []) {
  openDialog('批量验证', `
    <div class="admin-form batch-verify-form">
      <label>会员账号</label><textarea id="batchVerifyUsers" placeholder="例如：hxm001@as,yongson005">${initialUsers.join(',')}</textarea>
      <span></span><div class="batch-input-help">多个会员账号请使用英文逗号分隔，不填写会员ID。</div>
      <label>验证结果</label><div class="manual-result-options"><label><input type="radio" name="batchResult" value="验证通过">验证通过</label><label><input type="radio" name="batchResult" value="验证失败">验证失败</label></div>
      <label>备注 <em class="required-mark">*</em></label><textarea id="batchVerifyNote" placeholder="请输入本次批量验证说明"></textarea>
    </div>
    <p class="config-error" id="batchVerifyError" aria-live="polite"></p>
    <div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-batch>确认</button></div>
  `);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-batch]').addEventListener('click', () => {
    const raw = $('#batchVerifyUsers').value.trim();
    const result = $('input[name="batchResult"]:checked');
    const note = $('#batchVerifyNote').value.trim();
    if (!raw) {
      $('#batchVerifyError').textContent = '请输入会员账号。';
      return;
    }
    if (raw.includes('，')) {
      $('#batchVerifyError').textContent = '会员账号之间请使用英文逗号分隔。';
      return;
    }
    const parts = raw.split(',').map(value => value.trim());
    if (parts.some(value => !value)) {
      $('#batchVerifyError').textContent = '请检查会员账号格式，英文逗号前后都需要填写账号。';
      return;
    }
    const users = [...new Set(parts)];
    const unknown = users.filter(user => !pendingRows.some(row => row.user === user));
    if (unknown.length) {
      $('#batchVerifyError').textContent = `未找到会员账号：${unknown.join('、')}`;
      return;
    }
    if (!result) {
      $('#batchVerifyError').textContent = '请选择验证通过或验证失败。';
      return;
    }
    if (!note) {
      $('#batchVerifyError').textContent = '备注为必填项。';
      return;
    }
    users.forEach(user => applyVerificationResult(pendingRows.find(row => row.user === user), result.value, note));
    closeDialog();
    renderFilteredPending();
  });
}

function openNoteDialog(memberId) {
  const row = pendingRows.find(item => item.memberId === memberId);
  openDialog('修改备注', `<div class="admin-form"><label>会员ID／账号</label><input value="${row.memberId}／${row.user}" disabled><label>备注</label><textarea id="noteValue">${row.note || ''}</textarea></div><div class="admin-dialog-actions"><button class="admin-btn secondary" data-dialog-cancel>取消</button><button class="admin-btn" data-save-note>保存</button></div>`);
  $('[data-dialog-cancel]').addEventListener('click', closeDialog);
  $('[data-save-note]').addEventListener('click', () => { row.note = $('#noteValue').value.trim(); row.operator = 'Cora'; row.time = '2026-11-17 11:30'; closeDialog(); renderFilteredPending(); });
}

$$('.view-tab').forEach(tab => tab.addEventListener('click', () => {
  $$('.view-tab').forEach(item => item.classList.toggle('active', item === tab));
  $$('.view').forEach(view => view.classList.remove('active'));
  $(`#${tab.dataset.view}View`).classList.add('active');
}));

$$('.admin-page-tab').forEach(tab => tab.addEventListener('click', () => {
  $$('.admin-page-tab').forEach(item => item.classList.toggle('active', item === tab));
  $$('.admin-tab-panel').forEach(panel => panel.classList.remove('active'));
  $(`#${tab.dataset.adminTab}Panel`).classList.add('active');
  const breadcrumb = $('.admin-breadcrumb span');
  const breadcrumbTitles = { alerts: '用户登录评分告警报表', records: '用户登录评分告警报表', rules: '用户登录评分告警报表' };
  if (breadcrumb) breadcrumb.textContent = breadcrumbTitles[tab.dataset.adminTab];
}));

if ($('#scenarioButtons')) $('#scenarioButtons').addEventListener('click', event => {
  const button = event.target.closest('button[data-score]');
  if (!button) return;
  $$('#scenarioButtons button').forEach(item => item.classList.toggle('active', item === button));
  state.score = Number(button.dataset.score);
  updateScoreUI();
  resetFront();
});

$$('[data-method-toggle]').forEach(toggle => toggle.addEventListener('change', () => { state.available[toggle.dataset.methodToggle] = toggle.checked; }));
if ($('#loginBtn')) $('#loginBtn').addEventListener('click', startLoginFlow);
if ($('#loginCloseBtn')) $('#loginCloseBtn').addEventListener('click', () => {
  showHome();
  setFrontState('已关闭登录弹框', '当前显示首页背景');
});
if ($('#modalMask')) $('#modalMask').addEventListener('click', event => {
  if (event.target === $('#modalMask') && $('#modalMask').dataset.maskClose === 'true') {
    const closeScreen = $('#modalMask').dataset.closeScreen;
    closeSecurityModal();
    if (closeScreen === 'authenticated') showAuthenticatedHome();
    else if (closeScreen === 'home') showHome();
  }
});
if ($('#password')) $('#password').addEventListener('keydown', event => { if (event.key === 'Enter') startLoginFlow(); });

if ($('#ruleSettingsBtn')) $('#ruleSettingsBtn').addEventListener('click', openScoringSettingsDialog);
if ($('#monitorParamsBtn')) $('#monitorParamsBtn').addEventListener('click', openMonitorParameters);
if ($('#dormantAccountBaseValue')) {
  renderDormantAccountConfig();
  $('#setDormantAccountBtn').addEventListener('click', openDormantAccountConfig);
  $('#editDormantAccountBtn').addEventListener('click', openDormantAccountConfig);
  $('#deleteDormantAccountBtn').addEventListener('click', () => {
    const defaultValue = dormancyConfigValue(monitorV2.defaultDormancy);
    confirmDeleteConfigOverride('休眠账号设定', defaultValue, () => {
      const previous = dormancyConfigValue(monitorV2.state);
      Object.assign(monitorV2.state, monitorV2.defaultDormancy);
      monitorV2.writeAudit('休眠账号设定', previous, defaultValue);
      renderDormantAccountConfig();
    });
  });
  $('#toggleDormantAccountBtn').addEventListener('click', () => {
    const wasEnabled = !monitorV2.state.dormancyDisabled;
    monitorV2.state.dormancyDisabled = wasEnabled;
    monitorV2.writeAudit('休眠账号启用状态', wasEnabled, !wasEnabled);
    renderDormantAccountConfig();
    renderRules();
  });
}
if ($('#loginScoreScopeBtn')) {
  try {
    const saved = JSON.parse(localStorage.getItem(loginScoreScopeKey));
    if (saved && ['agent', 'all'].includes(saved.mode) && Array.isArray(saved.agentLineIds) &&
        saved.agentLineIds.every(id => typeof id === 'string')) loginScoreScope = saved;
  } catch {
    // Keep scoring limited when no valid configuration can be read.
  }
  renderLoginScoreScope();
  $('#loginScoreScopeBtn').addEventListener('click', openLoginScoreScopeDialog);
}
if ($('#editBandsBtn')) $('#editBandsBtn').addEventListener('click', openBandsDialog);
if ($('#websiteManagementMenu')) $('#websiteManagementMenu').addEventListener('click', event => {
  if (event.target.closest('#basicConfigMenu')) return;
  const submenu = $('.website-submenu');
  const willOpen = submenu.classList.contains('hidden');
  submenu.classList.toggle('hidden', !willOpen);
  $('#websiteManagementMenu').firstChild.nodeValue = willOpen ? '－ 网站管理' : '＋ 网站管理';
});
if ($('#basicConfigMenu')) $('#basicConfigMenu').addEventListener('click', event => {
  event.stopPropagation();
  showAdminFeature('config');
});
if ($('#accountScoreMenu')) $('#accountScoreMenu').addEventListener('click', () => showAdminFeature('score'));
if ($('#setRiskTgidBtn')) $('#setRiskTgidBtn').addEventListener('click', openRiskTgidConfigDialog);
if ($('#editRiskTgidBtn')) $('#editRiskTgidBtn').addEventListener('click', openRiskTgidConfigDialog);
for (const [type, { suffix }] of Object.entries(commonConfigFields)) {
  $(`#setCommon${suffix}Btn`)?.addEventListener('click', () => openCommonEnvironmentConfigDialog(type));
  $(`#editCommon${suffix}Btn`)?.addEventListener('click', () => openCommonEnvironmentConfigDialog(type));
  $(`#toggleCommon${suffix}Btn`)?.addEventListener('click', () => {
    commonEnvironmentConfig[type].disabled = !commonEnvironmentConfig[type].disabled;
    saveMonitorEnvironmentConfig();
    renderCommonEnvironmentConfigRows();
  });
}
$('#deleteCommonCityBtn')?.addEventListener('click', () => {
  const config = commonEnvironmentConfig.city;
  const { days, count } = commonConfigDefaults.city;
  const defaultValue = commonConfigValue(commonConfigDefaults.city);
  confirmDeleteConfigOverride('常用地判定配置', defaultValue, () => {
    const previous = commonConfigValue(config);
    Object.assign(config, { days, count });
    saveMonitorEnvironmentConfig();
    monitorV2.writeAudit('常用地判定配置', previous, defaultValue);
    renderCommonEnvironmentConfigRows();
  });
});
if ($('#setRiskIpRuleBtn')) $('#setRiskIpRuleBtn').addEventListener('click', () => openRiskAssociationConfigDialog('ip'));
if ($('#editRiskIpRuleBtn')) $('#editRiskIpRuleBtn').addEventListener('click', () => openRiskAssociationConfigDialog('ip'));
if ($('#setRiskDeviceRuleBtn')) $('#setRiskDeviceRuleBtn').addEventListener('click', () => openRiskAssociationConfigDialog('device'));
if ($('#editRiskDeviceRuleBtn')) $('#editRiskDeviceRuleBtn').addEventListener('click', () => openRiskAssociationConfigDialog('device'));
if ($('#toggleRiskIpRuleBtn')) $('#toggleRiskIpRuleBtn').addEventListener('click', () => {
  riskAssociationConfig.ip.disabled = !riskAssociationConfig.ip.disabled;
  saveMonitorEnvironmentConfig();
  renderRiskAssociationConfigRows();
});
if ($('#toggleRiskDeviceRuleBtn')) $('#toggleRiskDeviceRuleBtn').addEventListener('click', () => {
  riskAssociationConfig.device.disabled = !riskAssociationConfig.device.disabled;
  saveMonitorEnvironmentConfig();
  renderRiskAssociationConfigRows();
});
if ($('#addConfigBtn')) $('#addConfigBtn').addEventListener('click', openRiskTgidConfigDialog);
if ($('#toggleRiskTgidBtn')) $('#toggleRiskTgidBtn').addEventListener('click', () => {
  riskTgidConfig.disabled = !riskTgidConfig.disabled;
  renderRiskTgidConfigRow();
});
if ($('#configSearchBtn')) $('#configSearchBtn').addEventListener('click', () => {
  const systemKeyword = $('#configSystemFilter').value.trim().toLowerCase();
  const titleKeyword = $('#configTitleFilter').value.trim().toLowerCase();
  $$('[data-config-row]').forEach(row => {
    const matchesSystem = (row.dataset.configSystem || '').toLowerCase().includes(systemKeyword);
    const matchesTitle = (row.dataset.configTitle || '').toLowerCase().includes(titleKeyword);
    row.classList.toggle('hidden', !matchesSystem || !matchesTitle);
  });
});
if ($('#refreshConfigBtn')) $('#refreshConfigBtn').addEventListener('click', () => {
  $('#configSystemFilter').value = '';
  $('#configTitleFilter').value = '';
  $$('[data-config-row]').forEach(row => row.classList.remove('hidden'));
  renderRiskTgidConfigRow();
  renderCommonEnvironmentConfigRows();
  renderDormantAccountConfig();
  renderRiskAssociationConfigRows();
});
if ($('#batchVerifyBtn')) $('#batchVerifyBtn').addEventListener('click', () => {
  openBatchVerifyDialog($$('.account-select:checked').map(input => input.dataset.selectUser));
});
if ($('#selectAllAccounts')) $('#selectAllAccounts').addEventListener('change', event => {
  $$('.account-select').forEach(input => { input.checked = event.target.checked; });
  updateAccountSelectionState();
});
if ($('#pendingSearchBtn')) $('#pendingSearchBtn').addEventListener('click', () => {
  renderFilteredPending();
});
if ($('#pendingScoreTierToggle')) $('#pendingScoreTierToggle').addEventListener('click', event => {
  event.stopPropagation();
  const menu = $('#pendingScoreTierMenu');
  const willOpen = menu.classList.contains('hidden');
  menu.classList.toggle('hidden', !willOpen);
  $('#pendingScoreTierToggle').setAttribute('aria-expanded', String(willOpen));
});
if ($('#pendingScoreTierMenu')) $('#pendingScoreTierMenu').addEventListener('click', event => event.stopPropagation());
$$('.score-tier-option').forEach(input => input.addEventListener('change', updateScoreTierSummary));
$$('[data-risk-quick]').forEach(button => button.addEventListener('click', () => {
  activeRiskQuickFilter = button.dataset.riskQuick;
  $$('[data-risk-quick]').forEach(item => item.classList.toggle('active', item === button));
  clearScoreTiers();
  $('#pendingUserFilter').value = '';
  $('#pendingConditionFilter').value = '';
  $('#pendingVerificationStatus').value = 'all';
  $('#pendingScoreTierMenu').classList.add('hidden');
  $('#pendingScoreTierToggle').setAttribute('aria-expanded', 'false');
  renderFilteredPending();
  $('.table-wrap').scrollIntoView({ block: 'nearest' });
}));
document.addEventListener('click', () => {
  if (!$('#pendingScoreTierMenu')) return;
  $('#pendingScoreTierMenu').classList.add('hidden');
  $('#pendingScoreTierToggle').setAttribute('aria-expanded', 'false');
});
if ($('#pendingUserType')) $('#pendingUserType').addEventListener('change', () => {
  const placeholders = { memberId: '输入会员ID', user: '输入会员账号', ip: '请输入关联IP', device: '请输入关联设备号' };
  $('#pendingUserFilter').value = '';
  $('#pendingUserFilter').placeholder = placeholders[$('#pendingUserType').value];
});
if ($('#pendingResetBtn')) $('#pendingResetBtn').addEventListener('click', () => {
  activeRiskQuickFilter = null;
  $$('[data-risk-quick]').forEach(button => button.classList.remove('active'));
  $('#pendingUserType').value = 'memberId';
  $('#pendingUserFilter').value = '';
  $('#pendingUserFilter').placeholder = '输入会员ID';
  $('#pendingConditionFilter').value = '';
  setLowScoreTiers();
  $('#pendingVerificationStatus').value = 'all';
  renderFilteredPending();
});
if ($('#loginAlertSearchType')) $('#loginAlertSearchType').addEventListener('change', () => {
  const placeholders = { memberId: '输入会员ID', user: '输入会员账号', ip: '输入登录IP', device: '输入登录设备号' };
  $('#loginAlertKeyword').value = '';
  $('#loginAlertKeyword').placeholder = placeholders[$('#loginAlertSearchType').value];
});
if ($('#loginAlertSearchBtn')) $('#loginAlertSearchBtn').addEventListener('click', renderFilteredLoginAlerts);
$('#loginAlertBatchReviewBtn')?.addEventListener('click', () => openMonitorBatchReview());
if ($('#loginAlertBatchVerifyBtn')) $('#loginAlertBatchVerifyBtn').addEventListener('click', () => openLoginAlertBatchVerifyDialog($$('.login-alert-select:checked').map(input => input.dataset.alertId)));
if ($('#loginAlertBatchUnfreezeBtn')) $('#loginAlertBatchUnfreezeBtn').addEventListener('click', () => openLoginAlertBatchUnfreezeDialog($$('.login-alert-select:checked').map(input => input.dataset.alertId)));
if ($('#loginAlertBatchFreezeBtn')) $('#loginAlertBatchFreezeBtn').addEventListener('click', () => openLoginAlertBatchFreezeDialog($$('.login-alert-select:checked').map(input => input.dataset.alertId)));
if ($('#riskIpListBtn')) $('#riskIpListBtn').addEventListener('click', () => openRiskListDialog('ip'));
if ($('#riskDeviceListBtn')) $('#riskDeviceListBtn').addEventListener('click', () => openRiskListDialog('device'));
if ($('#selectAllLoginAlerts')) $('#selectAllLoginAlerts').addEventListener('change', event => {
  $$('.login-alert-select').forEach(input => { input.checked = event.target.checked; });
  updateLoginAlertSelectionState();
});
if ($('#loginAlertResetBtn')) $('#loginAlertResetBtn').addEventListener('click', () => {
  $('#loginAlertSearchType').value = 'memberId';
  $('#loginAlertKeyword').value = '';
  $('#loginAlertKeyword').placeholder = '输入会员ID';
  $('#loginAlertScoreTier').value = 'all';
  if ($('#loginAlertStatus')) $('#loginAlertStatus').value = 'all';
  $('#loginAlertAccountStatus').value = 'all';
  if (alertMonitor) {
    $('#loginAlertRule').value = 'all';
    $('#loginAlertLoginStart').value = '';
    $('#loginAlertLoginEnd').value = '';
  }
  renderLoginAlerts();
});
if ($('#scoreRecordSearchType')) $('#scoreRecordSearchType').addEventListener('change', () => {
  setScoreRecordRiskScope(null);
  const placeholders = { memberId: '输入会员ID', user: '输入会员账号', ip: '输入登录IP', device: '输入登录设备号' };
  $('#scoreRecordKeyword').value = '';
  $('#scoreRecordKeyword').placeholder = placeholders[$('#scoreRecordSearchType').value];
});
if (alertMonitor) $('#scoreRecordKeyword')?.addEventListener('input', () => setScoreRecordRiskScope(null));
if ($('#scoreRecordSearchBtn')) $('#scoreRecordSearchBtn').addEventListener('click', renderFilteredScoreRecords);
if ($('#scoreRecordBatchVerifyBtn')) $('#scoreRecordBatchVerifyBtn').addEventListener('click', () => openScoreRecordBatchVerifyDialog($$('.score-record-select:checked').map(input => input.dataset.recordId)));
if ($('#selectAllScoreRecords')) $('#selectAllScoreRecords').addEventListener('change', event => {
  $$('.score-record-select').forEach(input => { input.checked = event.target.checked; });
  updateScoreRecordSelectionState();
});
if ($('#scoreRecordResetBtn')) $('#scoreRecordResetBtn').addEventListener('click', () => {
  setScoreRecordRiskScope(null);
  $('#scoreRecordSearchType').value = 'memberId';
  $('#scoreRecordKeyword').value = '';
  $('#scoreRecordKeyword').placeholder = '输入会员ID';
  $('#scoreRecordTier').value = 'all';
  if ($('#scoreRecordStatus')) $('#scoreRecordStatus').value = 'all';
  $('#scoreRecordAccountStatus').value = 'all';
  if (alertMonitor) {
    $('#scoreRecordRule').value = 'all';
    $('#scoreRecordReviewStatus').value = 'all';
  }
  $('#scoreRecordLoginStart').value = '';
  $('#scoreRecordLoginEnd').value = '';
  renderScoreRecords();
});
if ($('#dialogMask')) $('#dialogMask').addEventListener('click', event => { if (event.target === $('#dialogMask')) closeDialog(); });

if ($('#ruleTableBody')) { syncRulesFromConfig(); renderRules(); }
if ($('#bandGrid')) renderBands();
if ($('#pendingTableBody')) { updateRiskQuickCounts(); updateScoreTierSummary(); renderFilteredPending(); }
if (alertMonitor) {
  const ruleOptions = Object.entries(monitorV2.names).map(([id, name]) => `<option value="${id}">${id} ${name}</option>`).join('');
  $('#loginAlertRule').insertAdjacentHTML('beforeend', ruleOptions);
  $('#scoreRecordRule').insertAdjacentHTML('beforeend', ruleOptions);
}
if ($('#loginAlertTableBody')) renderLoginAlerts();
if ($('#riskIpListCount')) $('#riskIpListCount').textContent = riskIpRows.length;
if ($('#riskDeviceListCount')) $('#riskDeviceListCount').textContent = riskDeviceRows.length;
if ($('#scoreRecordTableBody')) renderScoreRecords();
renderRiskAssociationConfigRows();
if ($('#riskTgidBaseValue')) renderRiskTgidConfigRow();
if ($('#commonIpBaseValue')) renderCommonEnvironmentConfigRows();
if ($('#scoreOrb')) updateScoreUI();
