const EN = { not_started: 'not started', skipped_one: 'skipped', skipped_all: 'skipped all {n}', skipped_some: 'skipped {s} of {t}' };

export const topicState = ({ answered = 0, skipped = 0, total = 0, words } = {}) => {
  const w = { ...EN, ...(words || {}) };
  if (answered > 0) return { kind: 'scored', label: '' };
  if (skipped > 0) {
    const label = total > 1 && skipped < total
      ? w.skipped_some.replace('{s}', skipped).replace('{t}', total)
      : skipped === 1 ? w.skipped_one : w.skipped_all.replace('{n}', skipped);
    return { kind: 'skipped_all', label };
  }
  return { kind: 'not_started', label: w.not_started };
};

export const cardTopicState = (s) => topicState(s).kind === 'not_started' ? null : topicState(s);
