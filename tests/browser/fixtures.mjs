// Synthetic local timestamps. No Codex home, session names or credentials are used.
export const now = +new Date(2026, 11, 29, 18, 36, 24);
const at = (d, h = 0, m = 0, s = 0) => +new Date(2026, 11, 29 + d, h, m, s);
const rates = {
  'gpt-6.3-astra': [8, 0.4, 10, 40],
  'gpt-6-luna': [0.1, 0.01, 0.125, 0.5],
  'gpt-6.2-sol': [2, 0.1, 2.5, 10],
  'gpt-5.6-luna': [0.2, 0.02, 0.25, 1.2],
  'codex-auto-review': [0.2, 0.02, 0.25, 1.2],
  free: [0, 0, 0, 0],
};
export function known() {
  return {
    threads: {a: '复习计划', b: '复习计划', c: '备忘录', d: '旧对话'},
    rates,
    events: [
      [at(-1, 8), 'a', 'gpt-6.3-astra', 500000, 250000, 0, 50000, 40000],
      [at(-1, 11), 'd', 'free', 250000, 0, 0, 0, 0],
      [at(-1, 20), 'b', 'free', 900000, 0, 0, 0, 0],
      [at(0, 8), 'a', 'gpt-6.3-astra', 600000, 500000, 50000, 50000, 30000],
      [at(0, 8, 45), 'b', 'free', 100000, 0, 0, 0, 0],
      [at(0, 12), 'a', 'gpt-6.3-astra', 200000, 100000, 0, 50000, 20000],
      [at(0, 15), 'c', 'unknown', 100000, 100000, 0, 0, 0],
    ],
  };
}
// By hand for known(): 0.4 + 0.2 + 0.5 + 2 + 0.8 + 0.04 + 2 USD.
export const expected = {
  tokens: 1100000,
  input: 1000000,
  cache: 700000,
  output: 100000,
  reason: 50000,
  previous: 800000,
  yesterday: 1700000,
  cost: 5.94,
  previousCost: 4.1,
  unknown: 100000,
  peak: 750000,
  peakHour: 8,
  top: 900000,
  share: '81.8%',
  hit: '70.0%',
  delta: '37.5%',
};
export function sample() {
  const threads = {
    design: '课程管理应用界面设计',
    notes: 'Calculus · 微积分复习笔记',
    physics: '物理实验数据分析',
    home: '个人主页重构',
    query: '数据库查询优化',
    export: '导出报表',
    icons: '图标设计',
    other: '阅读资料整理',
  };
  const ids = Object.keys(threads),
    models = Object.keys(rates).slice(0, 5);
  const events = [];
  const levels = [6, 3, 1, 0, 0, 0, 2, 5, 12, 29, 44, 33, 19, 26, 56, 41, 21, 30, 14, 18, 32, 21, 19, 8];
  for (let day = -66; day <= 0; day++) {
    for (let h = 0; h < 24; h++) {
      const volume = levels[h] * (day === 0 ? 1 : (((Math.abs(day) * 13 + h * 3) % 19) + 2) / 16);
      if (!volume) continue;
      for (let j = 0; j < 12; j++) {
        const t = at(day, h, j * 5 + 1, 13);
        if (t >= now) continue;
        const seed = Math.abs(day * 67 + h * 43 + j * 19);
        const key = ids[[0, 1, 0, 2, 3, 0, 4, 1, 2, 5, 6, 7, 0, 1, 3, 0][seed % 16]];
        const model = models[[0, 1, 0, 2, 0, 3, 1, 2, 0, 4, 1, 0, 3, 0, 2][seed % 15]];
        const input = Math.floor(volume * (1580 + (seed % 409)));
        const cached = Math.floor(input * (0.61 + (seed % 34) / 100));
        const out = Math.floor(input * (0.018 + (seed % 12) / 100));
        events.push([t, key, model, input, cached, Math.floor(input / 100), out, Math.floor(out * 0.58)]);
      }
    }
  }
  return {threads, rates, events, limits:{300:{stamp:now, used:100, reset:now+57*60000},10080:{stamp:now, used:77, reset:now+143*3600000}}};
}
export function extreme() {
  const data = sample();
  data.threads.notes = '对话很长的中文名称'.repeat(10) + ' LongConversationWithoutSpaces'.repeat(6);
  data.threads.physics = 'DeveloperTools'.repeat(26);
  data.events.push([now - 1, 'physics', 'extra-long-model-'.repeat(8), 99999999999, 0, 0, 919999999, 1]);
  data.events.push([now - 1, 'design', 'gpt-6.3-astra', 99999999999, 0, 0, 919999999, 1]);
  return data;
}
