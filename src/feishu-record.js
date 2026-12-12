const statuses = { active: "已记录", archived: "已归档", deleted: "已删除" };
const text = (value, limit = 200) => {
  if (typeof value !== "string" || value.length > limit) throw new Error("同步字段格式或长度不正确");
  return value;
};

export function feishuRecordFields(record) {
  if (!/^[a-zA-Z0-9_:-]{1,160}$/.test(record.id) || !Number.isSafeInteger(record.version) || record.version < 1) throw new Error("同步编号或版本不正确");
  if (!Object.prototype.hasOwnProperty.call(statuses, record.status) || !Number.isFinite(record.createdAt) || record.createdAt < 0 || record.createdAt > Date.now() + 86400000) throw new Error("记录状态或日期不正确");
  if (!Array.isArray(record.fields)) throw new Error("缺少模板字段");
  const attachments = [];
  const receipts = [];
  const photoIndices = new Map();
  const details = record.fields.map(field => {
    if (!Array.isArray(field.photos)) throw new Error("照片格式不正确");
    return { key: text(field.key), label: text(field.label), type: text(field.type, 30), text: text(field.text || "", 20000),
      photos: record.status === "deleted" ? [] : field.photos.map(photo => {
        if (!photo?.fileToken || !photo.hash || !photo.signature) throw new Error("缺少照片上传凭证");
        let index = photoIndices.get(photo.fileToken);
        if (index === undefined) {
          index = attachments.length;
          photoIndices.set(photo.fileToken, index);
          attachments.push({ file_token: photo.fileToken });
          receipts.push(photo);
        } else if (receipts[index].hash !== photo.hash || receipts[index].signature !== photo.signature) {
          throw new Error("重复照片的上传凭证不一致");
        }
        return { index, hash: photo.hash };
      }),
    };
  });
  const detailJson = JSON.stringify(details);
  const snapshot = JSON.stringify(record.templateSnapshot || {});
  if (detailJson.length > 20000 || snapshot.length > 20000) throw new Error("记录或模板超出飞书单元格容量，请拆分记录");
  return { receipts, fields: {
    "模板": text(record.templateName), "问题分类": text(record.category || ""), "是否紧急": record.urgent === true ? "紧急" : "普通",
    "状态": statuses[record.status], "归档分类": text(record.archiveCategory || ""), "录入时间": record.createdAt,
    "问题描述": text(record.description || "", 20000), "字段明细": detailJson, "模板快照": snapshot,
    "图片位置": JSON.stringify(details.filter(field => field.photos.length).map(({ key, label, photos }) => ({ key, label, photos }))),
    "照片": attachments, "照片数量": attachments.length, "同步版本": record.version,
  } };
}
