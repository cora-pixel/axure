const monitorV2 = (() => {
  const day = 86400000;
  const wakeDays = 7;
  const epoch = value => Date.parse(value.replace(' ', 'T') + '+08:00');
  const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const format = value => dateFormat.format(value);
  const defaults = { ipScore: 5, cityScore: 10, deviceIdScore: 30, newChannelScore: 30, wakeScore: 5, riskIpScore: 45, riskDeviceScore: 45, alertThreshold: 60 };
  const names = { S01: 'IP非常用', S02: '城市非常用', S03: '设备号不匹配', S04: '首次使用新端', S05: '休眠唤醒期', S06: '风险IP', S07: '风险设备' };
  const states = { pending: '未处理', normal: '确认正常', abnormal: '标记异常', ignored: '已忽略' };
  const key = 'cora001b-monitor.review-20261130';
  let data;
  try { data = JSON.parse(localStorage.getItem(key)); } catch { /* Use preview defaults. */ }
  const { wake: legacyWake, ...saved } = data || {};
  const savedDormantDays = saved.dormantDays ?? legacyWake?.gap;
  const dormantDays = Number.isSafeInteger(savedDormantDays) && savedDormantDays > 0 ? savedDormantDays : 30;
  const state = { scoring: {}, whitelist: [], decisions: {}, removed: {}, audit: [], ...saved, dormantDays };
  const persist = () => {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch { /* Keep in-session changes. */ }
  };
  const writeAudit = (title, before, after, time = format(Date.now())) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    state.audit.unshift({ title, before, after, time, by: 'Cora' });
    persist();
  };
  function reviewHistory(id) {
    const current = state.decisions[id];
    return current ? current.history ?? [current] : [];
  }

  function recordReview(id, decision) {
    state.decisions[id] = { ...decision, history: [...reviewHistory(id), decision] };
    persist();
  }

  function wakeWindow(previous, time, start = null, threshold = state.dormantDays) {
    if (start !== null && time >= start && time < start + wakeDays * day) return start;
    return previous !== null && time - previous > threshold * day ? time : null;
  }

  function score(row, scope, config = defaults) {
    if (scope.mode !== 'all' && !scope.agentLineIds.includes(row.agentLine)) return null;
    const validDevice = row.deviceValid && row.device;
    if (validDevice && (row.familiarDevice || row.registrationDeviceOnChannel) && !row.riskIp && !row.riskDevice) {
      return { score: 100, condition: '使用常用设备号', alerted: false, breakdown: [],
        scoreRemark: row.unfamiliarIp && row.unfamiliarCity && row.city && !['未知', '未获取'].includes(row.city) ? '常用设备、陌生环境' : '' };
    }
    const breakdown = [];
    const add = (id, reason, value) => breakdown.push([`${id} ${names[id]}`, reason, `-${value}`]);
    if (row.unfamiliarIp && !row.registeredIp) add('S01', 'IP不属于会员常用IP，也不是注册IP', config.ipScore);
    const cityMissing = !row.city || ['未知', '未获取'].includes(row.city);
    if (cityMissing || row.unfamiliarCity) add('S02', cityMissing ? '城市未获取' : '城市不属于会员常用地', config.cityScore);
    if (!validDevice || (row.hasCurrentDevice && !row.deviceMatchesChannel && !row.registrationDeviceOnChannel)) {
      add('S03', validDevice ? '设备号与本端常用设备不匹配' : '设备号未获取或无效', config.deviceIdScore);
    } else if (!row.hasCurrentDevice && !row.registrationDeviceOnChannel) {
      add('S04', '设备号有效，本端没有可用常用设备', config.newChannelScore);
    }
    if (row.inWakeWindow) add('S05', '本次登录处于休眠唤醒期', config.wakeScore);
    if (row.riskIp) add('S06', '命中风险IP名单', config.riskIpScore);
    if (row.riskDevice) add('S07', '命中同端风险设备名单', config.riskDeviceScore);
    const result = Math.max(0, 100 + breakdown.reduce((sum, [, , deduction]) => sum + Number(deduction), 0));
    return { score: result, alerted: result < config.alertThreshold, breakdown,
      condition: breakdown.map(([label, , deduction]) => `${label} ${deduction}`).join('；') || '无扣分条件' };
  }

  function canCount({ wake, alerted, held, risk, whitelisted, time, previousCount }) {
    return !(wake || alerted || held || risk || whitelisted) && (previousCount == null || time - previousCount >= day);
  }
  return { day, wakeDays, epoch, format, defaults, names, states, state, persist, writeAudit, reviewHistory, recordReview, wakeWindow, score, canCount };
})();
