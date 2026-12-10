export const topicState = ({ answered = 0, skipped = 0, total = 0 } = {}) => {
  if (answered > 0) return { kind: 'scored', label: '' };
  if (skipped > 0) {
    const all = total > 0 && skipped < total ? 'skipped ' + skipped + ' of ' + total : 'skipped all ' + skipped;
    return { kind: 'skipped_all', label: all };
  }
  return { kind: 'not_started', label: 'not started' };
};

export const cardTopicState = (s) => topicState(s).kind === 'not_started' ? null : topicState(s);
