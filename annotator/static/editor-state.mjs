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
