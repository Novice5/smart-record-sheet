export function reconcileEntries(previous, records) {
  const entries = { ...previous };
  const present = new Set();
  for (const record of records) {
    present.add(record.id);
    const old = entries[record.id];
    if (old && JSON.stringify(old.record) === JSON.stringify(record)) continue;
    entries[record.id] = {
      record, version: (old?.version || 0) + 1,
      acknowledged: old?.acknowledged || 0, photos: old?.photos || {},
    };
  }
  for (const [id, old] of Object.entries(entries)) {
    if (present.has(id) || old.record.status === "deleted") continue;
    const record = { ...old.record, status: "deleted", fields: old.record.fields.map(field => ({ ...field, images: [] })) };
    entries[id] = { ...old, record, version: old.version + 1 };
  }
  return entries;
}

export function pendingEntries(entries) {
  return Object.values(entries).filter(item => item.version > item.acknowledged);
}

export function acknowledge(entries, id, version) {
  if (!entries[id]) return entries;
  return { ...entries, [id]: { ...entries[id], acknowledged: Math.max(entries[id].acknowledged, version) } };
}

export function summarizeRecords(records) {
  const result = { total: 0, photos: 0, urgent: 0, byUser: Object.create(null), byTemplate: Object.create(null), byCategory: Object.create(null), byStatus: Object.create(null), byDay: Object.create(null) };
  const increment = (group, key) => { group[key] = (group[key] || 0) + 1; };
  for (const record of records) {
    if (record.status === "deleted") continue;
    result.total++;
    result.photos += record.photoCount || 0;
    if (record.urgent) result.urgent++;
    increment(result.byUser, `${record.userId} / ${record.userName}`);
    increment(result.byTemplate, record.templateName || "未命名模板");
    increment(result.byCategory, record.category || "未分类");
    increment(result.byStatus, record.status);
    // Business dates are presented in China Standard Time, regardless of cloud region.
    const date = new Date(Number(record.createdAt) + 8 * 3600000).toISOString().slice(0, 10);
    increment(result.byDay, date);
  }
  return result;
}
