const KEY = 'call-it/v1';
const BLOCKED = new Set(['ASS', 'CUM', 'FAG', 'FUK', 'FUC', 'FUX', 'FCK', 'JAP', 'KKK', 'KYS', 'NIG', 'NGR', 'SEX', 'SHT', 'TIT', 'DIK', 'COK', 'CNT', 'HOE', 'WTF', 'PTO', 'PTA', 'CTM', 'VRG']);

export const isBlocked = (name) => BLOCKED.has(name);
export const dayOf = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * @param {{ storage: Pick<Storage, 'getItem' | 'setItem'>, channel?: BroadcastChannel | null, now?: () => number, lang?: string }} options
 * Everything stays on this machine. `storage` and `channel` are injected so it can be tested.
 */
export function createStore({ storage, channel = null, now = () => Date.now(), lang = 'en' }) {
  const EMPTY = { scores: [], pro: null, settings: { lang, sound: true, target: 0, event: '', magnet: '#ffc91f' } };
  let data = load();
  const listeners = new Set();

  function load() {
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      if (!saved || !Array.isArray(saved.scores)) return structuredClone(EMPTY);
      return { ...structuredClone(EMPTY), ...saved, settings: { ...EMPTY.settings, ...saved.settings } };
    } catch {
      return structuredClone(EMPTY); // a damaged save must never stop the booth
    }
  }
  function changed(announce = true) {
    if (announce) {
      try {
        storage.setItem(KEY, JSON.stringify(data));
      } catch { /* storage full or blocked: keep playing from memory */ }
      channel?.postMessage('changed');
    }
    listeners.forEach((fn) => fn());
  }
  const refresh = () => {
    data = load();
    changed(false);
  };
  if (channel) channel.onmessage = refresh;

  const today = () =>
    data.scores.filter((s) => dayOf(s.at) === dayOf(now())).sort((a, b) => b.score - a.score || a.at - b.at);

  return {
    refresh,
    today,
    all: () => data.scores,
    settings: () => data.settings,
    pro: () => data.pro,
    rankOf: (score) => today().filter((s) => s.score >= score).length + 1,
    add(entry) {
      const row = { ...entry, at: now() };
      data.scores.push(row);
      changed();
      return row;
    },
    clearToday() {
      const day = dayOf(now());
      data.scores = data.scores.filter((s) => dayOf(s.at) !== day);
      changed();
    },
    set(patch) {
      data.settings = { ...data.settings, ...patch };
      changed();
    },
    setPro(pro) {
      data.pro = pro;
      changed();
    },
    csv: () =>
      ['name,score,correct_calls,mode,time', ...data.scores.map((s) => [s.name, s.score, s.hits, s.mode, new Date(s.at).toISOString()].join(','))].join('\n'),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
