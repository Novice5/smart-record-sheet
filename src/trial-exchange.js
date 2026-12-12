import jsQR from 'jsqr';
import readerWasm from 'zxing-wasm/reader/zxing_reader.wasm?url';
import QRCode from 'qrcode';
import { Share } from '@capacitor/share';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import './trial-exchange.css';

const limit = 1600;
const fields = new Map();
for (let i = 0; i < 9; i++) fields.set(`forming.${i}`, `成型温度${i + 1}（°C）`);
for (const [key, name, columns] of [
  ['injection', '射出', ['位置（mm）', '压力（MPa）', '速度（mm/s）']],
  ['holding', '保压', ['压力（MPa）', '速度（mm/s）', '位置（mm）']],
]) {
  for (const [index, segment] of [...'一二三四五'].entries()) {
    columns.forEach((column, i) => fields.set(`${key}.${index}.${i}`, `${name}${segment}段${column}`));
  }
}
Object.entries({
  dryTemp: '干燥温度（°C）', dryTime: '干燥时间（h）', shotTime: '射出时间（s）', holdTime: '保压时间（s）',
  meltTime: '熔胶时间（s）', cycle: '周期（s）', cooling: '冷却时间（s）', backPressure: '背压（MPa）',
  hotRunnerTemp: '热流道温度（°C）',
}).forEach(([key, label]) => fields.set(key, label));

const panel = document.getElementById('trial-exchange');
const byId = id => panel.querySelector('#' + id);
const status = byId('trial-status');
const rows = byId('trial-rows');
let plan = null;
let inputs = new Map();
let returnText = '';
let robustReader;
const video = byId('trial-video');
let scanToken = 0;
let scanTimer;
let stream;

const validNumber = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
function resetReturn() {
  returnText = '';
  byId('trial-output').hidden = true;
}
function showFacts(container, facts, names, showMissing = false) {
  container.replaceChildren();
  for (const name of names) {
    const text = facts?.[name];
    const present = typeof text === 'string' && text.trim();
    if (!present && !showMissing) continue;
    const label = document.createElement('dt');
    const value = document.createElement('dd');
    label.textContent = name;
    value.textContent = present ? text : '未提供';
    value.classList.toggle('trial-missing', !present);
    const pair = document.createElement('div');
    pair.append(label, value);
    container.append(pair);
  }
}

function loadPlan(text) {
  if (new TextEncoder().encode(text).length > limit) throw new Error('二维码内容过长。');
  let next;
  try { next = JSON.parse(text); }
  catch { throw new Error('已识别二维码，请选择工作台生成的工艺参数码。'); }
  if (next?.v !== 1 || next.kind !== 'plan' || !/^[a-f0-9]{64}$/.test(next.id)
      || !Array.isArray(next.part) || next.part.length !== 4 || next.part.some(v => typeof v !== 'string')
      || next.part.slice(0, 3).some(v => !v.trim()) || !next.values || Array.isArray(next.values)
      || typeof next.values !== 'object' || !Object.keys(next.values).length
      || Object.entries(next.values).some(([key, value]) => !fields.has(key) || !validNumber(value))) {
    throw new Error('请选择工艺参数二维码。');
  }
  plan = next;
  resetReturn();
  const [materialCode, drawing, revision, mold] = plan.part;
  byId('trial-part').textContent = typeof plan.details?.零件名称 === 'string' && plan.details.零件名称.trim()
    ? plan.details.零件名称 : '物料 ' + materialCode;
  showFacts(byId('trial-details'), {
    ...plan.details, 物料编码: materialCode, 图号: drawing, 图纸版本: revision, 模具编号: mold,
  }, ['物料编码', '图号', '图纸版本', '模具编号', '原料编码', '原料名称', '色母编码', '色母名称', '制品颜色'], true);
  const conditionNames = ['材料名称', '主体壁厚', '模具流道系统类型', '模具冷却条件', '注塑机吨位', '是否为外观件', '一模重量'];
  const extraConditions = Object.keys(plan.conditions ?? {}).filter(name => !conditionNames.includes(name));
  showFacts(byId('trial-condition-values'), plan.conditions, [...conditionNames, ...extraConditions]);
  const conditions = byId('trial-conditions');
  conditions.open = true;
  conditions.hidden = !byId('trial-condition-values').children.length;
  byId('trial-conditions-title').textContent = plan.agent === true ? '发送给智能体的参数' : '生成时使用的输入参数';
  rows.replaceChildren();
  inputs = new Map();
  const groups = new Map();
  for (const [key, label] of fields) {
    const present = Object.hasOwn(plan.values, key);
    const groupName = { forming: '成型温度', injection: '射出', holding: '保压',
      dryTemp: '干燥与辅助参数', dryTime: '干燥与辅助参数', backPressure: '干燥与辅助参数',
      hotRunnerTemp: '干燥与辅助参数' }[key.split('.')[0]] || '时间与周期';
    if (!groups.has(groupName)) {
      const group = document.createElement('fieldset');
      const title = document.createElement('legend');
      title.textContent = groupName;
      const header = document.createElement('div');
      header.className = 'trial-row-head';
      for (const name of ['参数', '原值', '试模值']) {
        const cell = document.createElement('span');
        cell.textContent = name;
        header.append(cell);
      }
      group.append(title, header);
      rows.append(group);
      groups.set(groupName, group);
    }
    const row = document.createElement('label');
    row.className = 'trial-param-row';
    const title = document.createElement('span');
    title.textContent = label;
    const original = document.createElement('span');
    original.className = 'trial-original';
    original.textContent = present ? plan.values[key] : '未提供';
    if (!present) row.classList.add('trial-missing-row');
    const input = document.createElement('input');
    input.type = 'number';
    input.inputMode = 'decimal';
    input.min = '0';
    input.step = 'any';
    input.value = present ? plan.values[key] : '';
    if (!present) input.placeholder = '可补填';
    input.setAttribute('aria-label', `${label}试模值`);
    input.addEventListener('input', resetReturn);
    row.append(title, original, input);
    groups.get(groupName).append(row);
    inputs.set(key, input);
  }
  byId('trial-form').hidden = false;
  byId('trial-outcome').value = '';
  const providedCount = Object.keys(plan.values).length;
  byId('trial-completeness').textContent = providedCount + ' / ' + fields.size + ' 项有原值';
  byId('trial-missing-help').hidden = providedCount === fields.size;
  status.textContent = `已导入 ${providedCount} 项工艺参数。`;
}
byId('trial-load').onclick = () => {
  stopLiveScan();
  try { loadPlan(byId('trial-text').value.trim()); }
  catch (error) { status.textContent = error.message; }
};
async function decodeRobust(pixels) {
  robustReader ??= import('zxing-wasm/reader').then(reader => {
    reader.prepareZXingModule({ overrides: { locateFile: () => readerWasm } });
    return reader;
  });
  const { readBarcodes } = await robustReader;
  const codes = await readBarcodes(pixels, { formats: ['QRCode'], tryHarder: true });
  return [...new Set(codes.map(code => code.text).filter(Boolean))];
}

function stopLiveScan() {
  scanToken++;
  clearTimeout(scanTimer);
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  byId('trial-live').hidden = true;
  byId('trial-live-start').disabled = false;
}

byId('trial-live-start').onclick = async () => {
  stopLiveScan();
  const token = scanToken;
  byId('trial-live-start').disabled = true;
  byId('trial-live').hidden = false;
  status.textContent = '正在打开摄像头…';
  try {
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false,
    });
    if (token !== scanToken || !panel.classList.contains("is-active")) {
      camera.getTracks().forEach(track => track.stop());
      return;
    }
    stream = camera;
    video.srcObject = camera;
    await video.play();
    if (token !== scanToken) return;
    status.textContent = '将工作台二维码完整放入画面。';
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const scan = async () => {
      if (token !== scanToken) return;
      try {
        if (video.videoWidth) {
          const scale = Math.min(1, 1800 / Math.max(video.videoWidth, video.videoHeight));
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          const texts = await decodeRobust(context.getImageData(0, 0, canvas.width, canvas.height));
          if (token !== scanToken) return;
          if (texts.length > 1) status.textContent = '画面中有多个二维码，请对准一个工艺参数码。';
          else if (texts.length === 1) {
            try { loadPlan(texts[0]); }
            catch (error) {
              status.textContent = error.message;
              scanTimer = setTimeout(scan, 500);
              return;
            }
            stopLiveScan();
            byId('trial-form').scrollIntoView({ block: 'start' });
            return;
          }
        }
      } catch {
        if (token === scanToken) {
          stopLiveScan();
          status.textContent = '实时识码无法运行，请从相册导入二维码图片。';
        }
        return;
      }
      if (token === scanToken) scanTimer = setTimeout(scan, 250);
    };
    scan();
  } catch (error) {
    if (token !== scanToken) return;
    stopLiveScan();
    status.textContent = error.name === 'NotAllowedError'
      ? '请在系统设置中授权摄像头，或从相册选图。'
      : '无法打开摄像头，请从相册选图。';
  }
};
byId('trial-live-stop').onclick = () => {
  stopLiveScan();
  status.textContent = '取景已关闭。';
};
panel.addEventListener('trial-page-leave', stopLiveScan);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLiveScan();
});

async function readPhoto(file) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const pixels = maxSide => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return context.getImageData(0, 0, canvas.width, canvas.height);
    };
    const preview = pixels(1800);
    const first = jsQR(preview.data, preview.width, preview.height);
    if (first) return first.data;
    const texts = await decodeRobust(pixels(3200));
    if (texts.length > 1) throw new Error('照片中有多个二维码，请选只包含工艺参数码的一张图。');
    return texts[0];
  } finally {
    image.close();
  }
}

async function importPhoto(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  stopLiveScan();
  const controls = ['trial-gallery', 'trial-load', 'trial-live-start'].map(byId);
  controls.forEach(control => { control.disabled = true; });
  status.textContent = '正在识读二维码…';
  try {
    const text = await readPhoto(file);
    if (!text) throw new Error('没读到二维码。请保留四周白边，或从相册选工作台保存的原图。');
    loadPlan(text);
  } catch (error) { status.textContent = error.message; }
  finally { controls.forEach(control => { control.disabled = false; }); }
}
byId('trial-gallery').onchange = importPhoto;
byId('trial-outcome').onchange = resetReturn;
byId('trial-generate').onclick = async () => {
  try {
    resetReturn();
    const outcome = byId('trial-outcome').value;
    if (!plan || !outcome) throw new Error('请先导入方案并选择试模结论。');
    const changes = {};
    for (const [key, input] of inputs) {
      const provided = Object.hasOwn(plan.values, key);
      if (!provided && !input.value && !input.validity.badInput) continue;
      const value = input.valueAsNumber;
      if (!validNumber(value)) throw new Error(`${fields.get(key)}请输入有效非负数。`);
      if (value !== plan.values[key]) changes[key] = value;
    }
    const text = JSON.stringify({ v: 1, kind: 'trial', id: plan.id, part: plan.part, outcome, changes });
    if (new TextEncoder().encode(text).length > limit) throw new Error('回传内容超过单张二维码容量。');
    await QRCode.toCanvas(byId('trial-qr'), text, { errorCorrectionLevel: 'M', width: 280, margin: 4 });
    returnText = text;
    byId('trial-output').hidden = false;
    status.textContent = `已生成回传码，共修改 ${Object.keys(changes).length} 项。`;
  } catch (error) { status.textContent = error.message; }
};
byId('trial-share').onclick = async () => {
  if (!returnText) return;
  try {
    if (Capacitor.isNativePlatform()) {
      const file = await Filesystem.writeFile({
        path: `trial-${Date.now()}.json`, directory: Directory.Cache, data: returnText, encoding: Encoding.UTF8,
      });
      await Share.share({ title: '试模回传', files: [file.uri] });
    } else await Share.share({ title: '试模回传', text: returnText });
  }
  catch (error) { status.textContent = error.message; }
};
byId('trial-download').hidden = Capacitor.isNativePlatform();
byId('trial-download').onclick = () => {
  if (!returnText) return;
  const url = URL.createObjectURL(new Blob([returnText], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = '试模回传.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
