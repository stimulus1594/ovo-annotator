import { stagesOf, stepsOf, historyFor, ranges } from './behavior.mjs';

// The editor, progress checks and export must count the same current rows.
// In particular, automatic and manual states share a step/time identity.
export const idOf = (tab, row) =>
  (tab === 'states' ? row?.key : '') || row?.event_id || row?.id || row?.key || '';
export const rowKey = (tab, row, index) => tab + ':' + (idOf(tab, row) || index);
export function rowStatus(doc, tab, row, index, key = rowKey(tab, row, index)) {
  return doc.astra?.reviews?.[key]?.status || (tab === 'plan' && row.reviewed ? '通过' : '');
}

export const auditRows = (d, tab) => {
  const details = d.astra?.details || {};
  switch (tab) {
    case 'plan':
      return [...stagesOf(d), ...stepsOf(d)];
    case 'rules':
      return stepsOf(d);
    case 'evidence':
      return details.events || [];
    case 'revisions':
      return details.revisions || [];
    case 'dialogue':
      return d.dialogues || [];
    case 'states':
      return stepsOf(d)
        .flatMap((n) =>
          historyFor(n).map((x) => ({ ...x, key: n.id + '@' + x.time, node: n.id, label: n.label }))
        )
        .sort((a, b) => a.time - b.time);
    case 'deviation':
      return [...d.events.filter((x) => x.kind === 'error'), ...(d.outside || [])];
    case 'guidance':
      return ranges(d);
    default:
      return [];
  }
};
