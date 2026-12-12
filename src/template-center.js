import { openTemplateEditor } from './template-editor.js';
// Progressive template-center UI. Existing controls remain the single source of
// truth for template CRUD, persistence, import, export and opening record forms.
const paths = {
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
  box: '<path d="m12 3 9 5-9 5-9-5 9-5zM3 8v9l9 5 9-5V8M12 13v9"/>',
  gear: '<path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3z"/><circle cx="12" cy="12" r="3"/>',
  shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6"/>',
  check: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 8 1 1 2-2m-3 8 1 1 2-2m3-6h3m-3 7h3"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
  import: '<path d="M12 3v12m-5-5 5 5 5-5M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/>',
  mic: '<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3m-4 0h8"/>',
  photo: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.file}</svg>`;
const presets = {
  'new-product-trial-format': ['file', 'blue', '试制过程与问题记录'],
  'trial-report-format': ['box', 'violet', '模具试验与结果跟踪'],
  'default-process-format': ['gear', 'blue', '工艺参数与现场检查'],
  'six-s-check-format': ['check', 'green', '现场整理与规范检查'],
  'process-6s-record-format': ['check', 'green', '工艺部现场检查与改进'],
  'safety-hazard-check-format': ['shield', 'amber', '隐患排查与整改跟进'],
};
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function mount() {
  const page = document.querySelector('#templatePage');
  const source = document.querySelector('#templateList');
  if (!page || !source || page.dataset.centerMounted) return false;
  page.dataset.centerMounted = 'true';
  const $ = selector => document.querySelector(selector);
  const editor = $('#processFormatSelect').closest('section');
  const sync = $('#teamSyncDetails').closest('section');
  source.closest('section').hidden = true;
  let favorites;
  try { favorites = JSON.parse(localStorage.getItem('template-center:favorites:v1')); } catch {}
  if (!Array.isArray(favorites)) favorites = ['default-process-format', 'six-s-check-format'];
  let filter = 'all', query = '', selectedId = '', returnFocus;
  const root = document.createElement('section');
  root.className = 'tc-center';
  root.innerHTML = `
    <header class="tc-brand"><span class="tc-brand-name"><span class="tc-logo">${icon('mic')}</span>语音记录表</span><button class="tc-text-button" data-tc-import>${icon('import')}导入</button></header>
    <div class="tc-heading"><div><p class="tc-eyebrow">每一次记录，都从这里开始</p><h1>模板中心</h1></div><span class="tc-local">本地保存</span></div>
    <label class="tc-search">${icon('search')}<input id="tcSearch" type="search" placeholder="搜索模板名称" aria-label="搜索模板名称" autocomplete="off" /></label>
    <div class="tc-filters" role="group" aria-label="模板分类"><button data-tc-filter="all" aria-pressed="true">全部</button><button data-tc-filter="favorites" aria-pressed="false">常用</button><button data-tc-filter="custom" aria-pressed="false">自定义</button></div>
    <section class="tc-favorites-section"><div class="tc-section-title"><h2>常用模板</h2><span>收藏后，快速开始</span></div><div class="tc-quick-grid"></div></section>
    <section><div class="tc-section-title"><h2 id="tcListTitle">全部模板</h2><span id="tcCount" role="status"></span></div><div id="tcList" class="tc-list"></div></section>
    <div class="tc-create-bar"><button class="tc-primary" data-tc-new>${icon('plus')}新建模板</button></div>`;
  page.prepend(root);
  const dialog = document.createElement('dialog');
  dialog.className = 'tc-dialog';
  dialog.setAttribute('aria-labelledby', 'tcDialogTitle');
  dialog.innerHTML = `<div class="tc-handle"></div><header class="tc-dialog-header"><h2 id="tcDialogTitle">模板预览</h2><button class="tc-icon-button" data-tc-close aria-label="关闭弹窗">${icon('close')}</button></header><div class="tc-dialog-body"></div>`;
  document.body.append(dialog);
  const body = dialog.querySelector('.tc-dialog-body');
  const storage = document.createElement('div');
  storage.hidden = true;
  page.append(storage);
  storage.append(editor, sync);
  const nav = $('.bottom-nav');
  if (nav) {
    nav.classList.add('tc-nav');
    nav.querySelector('[data-app-page="template"]').innerHTML = `${icon('file')}<span>模板</span>`;
    nav.querySelector('[data-app-page="process"]').innerHTML = `${icon('check')}<span>记录</span>`;
    nav.querySelector('[data-app-page="trial"]').innerHTML = `${icon('import')}<span>试模回传</span>`;
    const settings = document.createElement('button');
    settings.className = 'bottom-nav__item';
    settings.innerHTML = `${icon('gear')}<span>同步设置</span>`;
    settings.addEventListener('click', () => showPanel('同步设置', sync));
    nav.append(settings);
  }
  const desktopSettings = document.createElement('button');
  desktopSettings.className = 'tc-text-button tc-desktop-settings';
  desktopSettings.innerHTML = `${icon('gear')}同步设置`;
  desktopSettings.addEventListener('click', () => showPanel('同步设置', sync));
  $('.desktop-nav')?.append(desktopSettings);

  function formats() {
    return [...source.querySelectorAll('[data-open-template]')].map(button => ({
      id: button.dataset.openTemplate,
      name: button.closest('article').querySelector('strong').textContent,
      counts: [...button.closest('article').querySelectorAll('.template-card__meta span')].map(span => span.textContent.trim()).join(' · '),
    }));
  }
  function tile(format) {
    const [symbol, color] = presets[format.id] || ['file', 'blue'];
    return `<span class="tc-template-icon tc-${color}">${icon(symbol)}</span>`;
  }
  function render() {
    const all = formats();
    const shown = all.filter(f => (!query || f.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())) && (filter === 'all' || (filter === 'favorites' ? favorites.includes(f.id) : !presets[f.id])));
    $('#tcCount').textContent = query ? `${shown.length} 个结果` : `共 ${shown.length} 个模板`;
    $('#tcListTitle').textContent = ({all:'全部模板', favorites:'常用模板', custom:'自定义模板'})[filter];
    $('#tcList').innerHTML = shown.length ? shown.map(f => `<article class="tc-template-row"><button class="tc-template-open" data-tc-preview="${escape(f.id)}">${tile(f)}<span class="tc-template-copy"><strong>${escape(f.name)}</strong><small>${escape(presets[f.id]?.[2] || '为你的工作流程定制')}</small></span></button><button class="tc-icon-button tc-favorite ${favorites.includes(f.id) ? 'is-favorite' : ''}" data-tc-favorite="${escape(f.id)}" aria-label="${favorites.includes(f.id) ? '取消收藏' : '收藏'}${escape(f.name)}" aria-pressed="${favorites.includes(f.id)}">${icon('star')}</button><button class="tc-chevron" data-tc-preview="${escape(f.id)}" aria-label="预览${escape(f.name)}">${icon('arrow')}</button></article>`).join('') : `<div class="tc-empty">${icon(query ? 'search' : 'file')}<h3>${query ? '没有找到相关模板' : filter === 'favorites' ? '还没有常用模板' : '创建你的第一个模板'}</h3><p>${query ? '试试更短的名称，或清除搜索条件。' : filter === 'favorites' ? '点击模板旁的星标，即可收藏到这里。' : '从现有模板复制，或点击下方新建模板。'}</p>${query ? '<button class="tc-text-button" data-tc-clear>清除搜索</button>' : ''}</div>`;
    const quick = all.filter(f => favorites.includes(f.id)).slice(0, 2);
    root.querySelector('.tc-favorites-section').hidden = filter !== 'all' || !!query || !quick.length;
    root.querySelector('.tc-quick-grid').innerHTML = quick.map(f => `<button class="tc-quick" data-tc-use="${escape(f.id)}" aria-label="使用${escape(f.name)}">${tile(f)}<strong>${escape(f.name)}</strong>${icon('arrow')}</button>`).join('');
  }
  function restorePanels() { storage.append(editor, sync); }
  function showDialog(title) {
    returnFocus = dialog.open ? returnFocus : document.activeElement;
    restorePanels();
    body.replaceChildren();
    $('#tcDialogTitle').textContent = title;
    dialog.classList.remove('tc-dialog-editor');
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('tc-modal-open');
  }
  function showPanel(title, panel) {
    showDialog(title);
    dialog.classList.add('tc-dialog-editor');
    body.append(panel);
    if (panel === sync) $('#teamSyncDetails').open = true;
    if (panel === editor) $('#processFormatNameInput').focus();
  }
  function choose(id) {
    $('#processFormatSelect').value = id;
    $('#processFormatSelect').dispatchEvent(new Event('change', {bubbles:true}));
  }
  function use(id) {
    if (dialog.open) dialog.close();
    source.querySelectorAll('[data-open-template]').forEach(button => { if (button.dataset.openTemplate === id) button.click(); });
  }
  function preview(id) {
    const f = formats().find(item => item.id === id);
    if (!f) return;
    selectedId = id;
    showDialog('模板预览');
    body.innerHTML = `<div class="tc-preview-title">${tile(f)}<div><h3>${escape(f.name)}</h3><span class="tc-badge">${presets[id] ? '系统模板' : '自定义模板'}</span></div></div><p class="tc-description">${escape(presets[id]?.[2] || '为你的工作流程定制')}</p><p class="tc-preview-count">${escape(f.counts)}</p><div class="tc-preview-features"><div>${icon('mic')}<strong>语音录入</strong><span>也支持手动输入</span></div><div>${icon('photo')}<strong>现场图片</strong><span>按模板配置拍照与标注</span></div><div>${icon('shield')}<strong>本地保存</strong><span>离线也能记录</span></div><div>${icon('file')}<strong>Excel 导出</strong><span>按模板列名整理</span></div></div><div class="tc-preview-actions"><button class="tc-secondary" data-tc-copy>复制并编辑</button><button class="tc-primary" data-tc-use="${escape(id)}">使用模板</button></div><button class="tc-text-button tc-edit-original" data-tc-edit>编辑此模板</button>`;
  }
  async function create(copyId) {
    if (dialog.open) dialog.close();
    openTemplateEditor(copyId, copyId ? 'copy' : 'new');
  }
  function onAction(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-tc-preview')) preview(button.dataset.tcPreview);
    if (button.hasAttribute('data-tc-use')) use(button.dataset.tcUse);
    if (button.hasAttribute('data-tc-favorite')) {
      const id = button.dataset.tcFavorite;
      favorites = favorites.includes(id) ? favorites.filter(value => value !== id) : [...favorites, id];
      try { localStorage.setItem('template-center:favorites:v1', JSON.stringify(favorites)); } catch {}
      render();
      [...root.querySelectorAll('[data-tc-favorite]')].find(b => b.dataset.tcFavorite === id)?.focus();
    }
    if (button.hasAttribute('data-tc-filter')) {
      filter = button.dataset.tcFilter;
      root.querySelectorAll('[data-tc-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tcFilter === filter)));
      render();
    }
    if (button.hasAttribute('data-tc-import')) $('#processFormatImportInput').click();
    if (button.hasAttribute('data-tc-new')) create();
    if (button.hasAttribute('data-tc-copy')) create(selectedId);
    if (button.hasAttribute('data-tc-edit')) { dialog.close(); openTemplateEditor(selectedId); }
    if (button.hasAttribute('data-tc-close')) dialog.close();
    if (button.hasAttribute('data-tc-clear')) { $('#tcSearch').value = ''; query = ''; render(); $('#tcSearch').focus(); }
  }
  root.addEventListener('click', onAction);
  dialog.addEventListener('click', onAction);
  dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { restorePanels(); document.body.classList.remove('tc-modal-open'); returnFocus?.focus(); });
  $('#tcSearch').addEventListener('input', event => { query = event.target.value.trim(); render(); });
  new MutationObserver(render).observe(source, {childList:true, subtree:true});
  const trackPage = () => document.body.classList.toggle('tc-page-active', page.classList.contains('is-active'));
  new MutationObserver(trackPage).observe(page, {attributes:true, attributeFilter:['class']});
  trackPage();
  render();
  return true;
}

if (!mount()) {
  const observer = new MutationObserver(() => { if (mount()) observer.disconnect(); });
  observer.observe(document.documentElement, {childList:true, subtree:true});
}
