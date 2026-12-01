const CHAT_TYPE = 'language';
const NON_CHAT_TAGS = new Set(['image-generation', 'video-generation']);
const PRICE_EPSILON = 1e-9;

function modalities(model, direction) {
  const list = model.modalities?.[direction];
  return Array.isArray(list) ? list : [];
}

function tagsOf(model) {
  return Array.isArray(model.tags) ? model.tags : [];
}

function tokenPrice(value) {
  const price = Number(value);
  return Number.isFinite(price) && price > 0 ? price : null;
}

function isChatModel(model) {
  const output = modalities(model, 'output');
  return (
    typeof model.id === 'string' &&
    model.type === CHAT_TYPE &&
    modalities(model, 'input').includes('text') &&
    output.length > 0 &&
    output.every((modality) => modality === 'text') &&
    !tagsOf(model).some((tag) => NON_CHAT_TAGS.has(tag))
  );
}

function toEntry(model, eurRate) {
  const tags = tagsOf(model);
  return {
    id: model.id,
    label: model.name ?? model.id,
    owner: model.owned_by ?? 'unknown',
    inMicrosPerTok: tokenPrice(model.pricing?.input) * 1_000_000 * eurRate,
    outMicrosPerTok: tokenPrice(model.pricing?.output) * 1_000_000 * eurRate,
    vision: tags.includes('vision') || modalities(model, 'input').includes('image'),
    structuredOutput: tags.includes('structured-output'),
    free: tags.includes('free')
  };
}

export function selectCatalogEntries(models, { eurRate = 0.92 } = {}) {
  return models
    .filter(isChatModel)
    .filter((model) => !tagsOf(model).includes('free'))
    .filter((model) => tokenPrice(model.pricing?.input) !== null && tokenPrice(model.pricing?.output) !== null)
    .map((model) => toEntry(model, eurRate))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function missingRequiredModels(entries, requiredIds) {
  const present = new Set(entries.map((entry) => entry.id));
  return [...new Set(requiredIds)].filter((id) => !present.has(id));
}

function priceChanged(left, right) {
  return Math.abs(left - right) > PRICE_EPSILON * Math.max(Math.abs(left), Math.abs(right), 1);
}

export function priceChanges(before, after, ids) {
  const previous = new Map(before.map((entry) => [entry.id, entry]));
  const next = new Map(after.map((entry) => [entry.id, entry]));
  const changes = [];
  for (const id of new Set(ids)) {
    const old = previous.get(id);
    const current = next.get(id);
    if (!old || !current) continue;
    if (priceChanged(old.inMicrosPerTok, current.inMicrosPerTok) || priceChanged(old.outMicrosPerTok, current.outMicrosPerTok)) {
      changes.push({
        id,
        before: { inMicrosPerTok: old.inMicrosPerTok, outMicrosPerTok: old.outMicrosPerTok },
        after: { inMicrosPerTok: current.inMicrosPerTok, outMicrosPerTok: current.outMicrosPerTok }
      });
    }
  }
  return changes;
}

export function parseModelIdList(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === 'string')) {
      throw new Error('model ids must be a JSON array of strings');
    }
    return [...new Set(parsed.map((id) => id.trim()).filter(Boolean))];
  }
  return [...new Set(trimmed.split('\n').map((line) => line.trim()).filter(Boolean))];
}
