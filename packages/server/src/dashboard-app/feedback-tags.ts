const COMPLETE_SUFFIX = /\s*\[tags:([^\]]*)\]\s*$/i;
const TRUNCATED_SUFFIX = /\s*\[tags:[^\]]*$/i;

export function splitFeedbackTags(raw: string): { text: string; tags: string[] } {
  const complete = COMPLETE_SUFFIX.exec(raw);
  if (complete) {
    const tags = complete[1].split(',').map((tag) => tag.trim()).filter(Boolean);
    return { text: raw.slice(0, complete.index), tags };
  }
  const truncated = TRUNCATED_SUFFIX.exec(raw);
  if (truncated) return { text: raw.slice(0, truncated.index), tags: [] };
  return { text: raw, tags: [] };
}
