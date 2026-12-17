const monitorV2 = (() => {
  const day = 86400000;
  const defaultDormancy = { dormantDays: 30, wakePenaltyDays: 7 };
  const epoch = value => Date.parse(value.replace(' ', 'T') + '+08:00');
  const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const format = value => dateFormat.format(value);
  const defaults = { ipScore: 5, cityScore: 10, deviceIdScore: 30, deviceInfoScore: 30, wakeScore: 5, riskIpScore: 45, riskDeviceScore: 45, alertThreshold: 60 };
  const names = { S01: 'IP非常用', S02: '城市非常用', S03: '设备号非本端常用', S04: '设备信息不符', S05: '休眠唤醒期', S06: '风险IP', S07: '风险设备' };
  const states = { pending: '未处理', normal: '确认正常', abnormal: '标记异常', ignored: '已忽略' };
  const key = 'cora001b-monitor.review-20261130';
  let data;
  try { data = JSON.parse(localStorage.getItem(key)); } catch { /* Use preview defaults. */ }
  const { wake: legacyWake, ...saved } = data || {};
  const positiveDays = (value, fallback) => Number.isSafeInteger(value) && value > 0 ? value : fallback;
  const dormantDays = positiveDays(saved.dormantDays ?? legacyWake?.gap, defaultDormancy.dormantDays);
  const wakePenaltyDays = positiveDays(saved.wakePenaltyDays ?? legacyWake?.length, defaultDormancy.wakePenaltyDays);
  const state = { scoring: {}, whitelist: [], decisions: {}, removed: {}, audit: [], ...saved, dormantDays, wakePenaltyDays, dormancyDisabled: saved.dormancyDisabled === true };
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

  function recordReviews(ids, decision) {
    for (const id of new Set(ids)) {
      state.decisions[id] = { ...decision, history: [...reviewHistory(id), decision] };
    }
    persist();
  }

  function recordReview(id, decision) {
    recordReviews([id], decision);
  }

  function wakeWindow(previous, time, start = null, config = state) {
    if (config.dormancyDisabled) return null;
    if (start !== null && time >= start && time < start + config.wakePenaltyDays * day) return start;
    return previous !== null && time - previous >= config.dormantDays * day ? time : null;
  }

  function completeDeviceInfo(value) {
    const text = typeof value === 'string' ? value.trim() : '';
    return ['未采集', '未获取', '未知', '--'].includes(text) ? '' : text;
  }

  function score(row, scope, config = defaults, dormancy = state) {
    if (scope.mode !== 'all' && !scope.agentLineIds.includes(row.agentLine)) return null;
    const validDevice = row.deviceValid && row.device;
    const matchingDevices = validDevice ? (row.familiarDevices ?? []).filter(device =>
      device.device === row.device && (!device.registered || device.channel === row.channel)) : [];
    const currentInfo = completeDeviceInfo(row.deviceInfo);
    const matchesInfo = device => Boolean(currentInfo) && completeDeviceInfo(device.deviceInfo) === currentInfo;
    const riskDevice = validDevice && row.riskDevice;
    if (!row.riskIp && !riskDevice && matchingDevices.some(matchesInfo)) {
      return { score: 100, condition: '使用常用设备号', alerted: false, breakdown: [] };
    }
    const breakdown = [];
    const add = (id, reason, value) => breakdown.push([`${id} ${names[id]}`, reason, `-${value}`]);
    if (row.unfamiliarIp && !row.registeredIp) add('S01', 'IP不属于会员常用IP，也不是注册IP', config.ipScore);
    const cityMissing = !row.city || ['未知', '未获取'].includes(row.city);
    if (cityMissing || row.unfamiliarCity) add('S02', cityMissing ? '城市未获取' : '城市不属于会员常用地', config.cityScore);
    const localDevices = matchingDevices.filter(device => device.channel === row.channel);
    if (!localDevices.length) {
      add('S03', validDevice ? '设备号不属于本端常用设备' : '设备号未获取或无效', config.deviceIdScore);
    } else if (currentInfo && !localDevices.some(matchesInfo)) {
      const savedInfos = [...new Set(localDevices.map(device => completeDeviceInfo(device.deviceInfo)).filter(Boolean))];
      if (savedInfos.length) {
        add('S04', `设备号属于本端常用设备，但设备信息与记录不符。常用设备信息：${savedInfos.join('；')}`, config.deviceInfoScore);
      }
    }
    const inWakeWindow = !dormancy.dormancyDisabled && (row.inWakeWindow ?? (row.time &&
      wakeWindow(row.previousSuccessAt ?? null, epoch(row.time), row.wakeStartedAt, dormancy) !== null));
    if (inWakeWindow) add('S05', '本次登录处于休眠唤醒期', config.wakeScore);
    if (row.riskIp) add('S06', '命中风险IP名单', config.riskIpScore);
    if (riskDevice) add('S07', '命中同端风险设备名单', config.riskDeviceScore);
    const result = Math.max(0, 100 + breakdown.reduce((sum, [, , deduction]) => sum + Number(deduction), 0));
    return { score: result, alerted: result < config.alertThreshold, breakdown,
      condition: breakdown.map(([label, , deduction]) => `${label} ${deduction}`).join('；') || '无扣分条件' };
  }

  function canCount({ wake, alerted, held, risk, whitelisted, time, previousCount }) {
    return !(wake || alerted || held || risk || whitelisted) && (previousCount == null || time - previousCount >= day);
  }

  function cityBaseline(loginTimes, now, { days, count, disabled }) {
    if (disabled) return null;
    const window = days * day;
    const eligible = loginTimes.filter(time => time <= now && time > now - window).sort((a, b) => b - a);
    const counted = [];
    for (const time of eligible) {
      if (!counted.length || counted.at(-1) - time >= day) counted.push(time);
    }
    return counted.length >= count ? { count: counted.length, last: counted[0], expiration: counted[count - 1] + window } : null;
  }

  function reviewedBaseline(logins, reviewedAt, now, { days, count, expiryDays, disabled }) {
    if (disabled || reviewedAt > now) return null;
    const history = logins.filter(login => login.time <= now).sort((a, b) => a.time - b.time);
    const inactivity = expiryDays * day;
    const window = days * day;
    const qualify = (at, end) => {
      if (!end || history[end - 1].time + inactivity <= at) return null;
      let total = 0;
      let previousCount = null;
      let deviceInfo = '';
      for (let i = 0; i < end; i++) {
        const login = history[i];
        if (login.time <= at - window) continue;
        if (canCount({ time: login.time, previousCount })) {
          previousCount = login.time;
          total++;
        }
        deviceInfo = completeDeviceInfo(login.deviceInfo) || deviceInfo;
      }
      const last = history[end - 1].time;
      return total >= count ? { count: total, last, expiration: last + inactivity, deviceInfo, previousCount } : null;
    };
    const firstLaterLogin = history.findIndex(login => login.time > reviewedAt);
    const future = firstLaterLogin === -1 ? history.length : firstLaterLogin;
    let baseline = qualify(reviewedAt, future);
    for (let i = future; i < history.length; i++) {
      const { time, deviceInfo } = history[i];
      if (!baseline || time >= baseline.expiration) {
        baseline = qualify(time, i + 1);
        continue;
      }
      if (canCount({ time, previousCount: baseline.previousCount })) {
        baseline.previousCount = time;
        baseline.count++;
      }
      baseline.last = time;
      baseline.expiration = time + inactivity;
      baseline.deviceInfo = completeDeviceInfo(deviceInfo) || baseline.deviceInfo;
    }
    return baseline?.expiration > now ? baseline : null;
  }

  return { day, defaultDormancy, epoch, format, defaults, names, states, state, persist, writeAudit, reviewHistory, recordReview, recordReviews, wakeWindow, score, canCount, cityBaseline, reviewedBaseline };
})();
