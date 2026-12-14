// Keep unsaved node settings separate from the persisted annotation document.
export function nodeForm(node) {
  return {
    standard: node.criterion || '',
    available: String(node.from || 0),
    sourceRefs: (node.sourceIds || []).join(', '),
    fromSpeech: !!node.needsDialogue,
    optional: !!node.optional,
    groups: structuredClone(node.gates || []),
  };
}

export class NodeDrafts {
  #drafts = new Map();
  get(node) {
    return structuredClone(this.#drafts.get(node.id) || nodeForm(node));
  }
  set(node, form) {
    if (JSON.stringify(form) === JSON.stringify(nodeForm(node))) this.delete(node.id);
    else this.#drafts.set(node.id, structuredClone(form));
  }
  delete(id) {
    this.#drafts.delete(id);
  }
  clear() {
    this.#drafts.clear();
  }
  get ids() {
    return Array.from(this.#drafts.keys());
  }
  get dirty() {
    return this.#drafts.size > 0;
  }
}

const typeFields = [
  'criterion',
  'gates',
  'versions',
  'requirement',
  'from',
  'needsDialogue',
  'optional',
  'changes',
  'parts',
  'result',
  'skipWindow',
  'targets',
  'modes',
  'promptId',
  'sourceIds',
  'recoveryIds',
  'cue',
  'category',
  'until',
  'correction',
  'textOnlyReason',
  'cueRating',
];
const actionKind = (kind) => kind === 'fine' || kind === 'coarse';
export function discardedTypeFields(event, kind) {
  return typeFields.filter(
    (key) =>
      !(key === 'sourceIds' || (key === 'criterion' && actionKind(event.kind) && actionKind(kind)))
  );
}
export function hasTypeDataLoss(event, kind) {
  return discardedTypeFields(event, kind).some((key) => {
    const value = event[key];
    return Array.isArray(value) ? value.length > 0 : value != null && value !== '' && value !== false;
  });
}
export function changeEventKind(event, kind) {
  if (event.kind === kind) return;
  for (const key of discardedTypeFields(event, kind)) delete event[key];
  event.kind = kind;
  event.parent = '';
}
