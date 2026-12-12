import { readImportedTemplateDraft, readTemplateDraft, commitTemplateDraft, shareTemplateById, deleteTemplateById } from './main.js';
import './template-editor.css';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const svg = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({back:'<path d="m15 5-7 7 7 7"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',voice:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/>',image:'<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 5-5 4 4 4-6 5 7"/>',option:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h1m3 0h4m-8 5h1m3 0h4m-8 5h1m3 0h4"/>',sequence:'<path d="M9 3 7 21M17 3l-2 18M4 8h17M3 16h17"/>',up:'<path d="m6 12 6-6 6 6m-6-6v14"/>',down:'<path d="m6 12 6 6 6-6m-6 6V4"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',arrow:'<path d="m9 5 7 7-7 7"/>'})[name] || ''}</svg>`;
const types = {voice:'文字 / 语音',image:'图片',option:'选项',sequence:'自动序号'};

export function openTemplateEditor(id, mode = 'edit') {
  if (document.querySelector('.te-editor')) return;
  const draft = readTemplateDraft(id, mode);
  const initial = JSON.stringify(draft);
  let sorting = false, saving = false, moduleSheet, focusBefore = document.activeElement;
  const editor = document.createElement('dialog');
  editor.className = 'te-editor';
  editor.setAttribute('aria-labelledby','teTitle');
  editor.innerHTML = `<header class="te-header"><button data-te-cancel class="te-icon" aria-label="返回模板中心">${svg('back')}</button><h1 id="teTitle">${mode === 'new' ? '新建模板' : '编辑模板'}</h1><button class="te-icon" data-te-more aria-label="更多模板操作" aria-expanded="false">${svg('more')}</button></header><div class="te-more" hidden><button data-te-share>分享已保存的模板</button></div><div class="te-content"><div class="te-badges"><span>${mode === 'edit' ? '模板编辑' : '自定义模板'}</span><span id="teDirty">${mode === 'edit' ? '已保存' : '未保存'}</span></div><section class="te-basic"><h2>基本信息</h2><label for="teName">模板名称</label><input id="teName" maxlength="80" value="${esc(draft.name)}" /></section><section><div class="te-section-heading"><div><h2>记录模块 <span id="teCount"></span></h2><p>按顺序填写，按此顺序导出 Excel。</p></div><button class="te-outline" data-te-sort aria-pressed="false">${svg('up')}排序</button></div><div class="te-modules"></div><button class="te-add" data-te-add>${svg('plus')}添加模块</button></section></div><footer class="te-footer"><p id="teError" role="alert" hidden></p><button class="te-secondary" data-te-cancel>取消</button><button class="te-primary" data-te-save>保存模板</button></footer>`;
  document.body.append(editor);
  const deleteButton = document.createElement('button');
  deleteButton.textContent = '删除模板';
  deleteButton.dataset.teDelete = '';
  deleteButton.className = 'te-delete-template';
  deleteButton.disabled = mode !== 'edit';
  editor.querySelector('.te-more').append(deleteButton);
  if (mode === 'new') {
    const importArea = document.createElement('div');
    importArea.className = 'te-import-area';
    importArea.innerHTML = '<button type="button" class="te-outline" data-te-import>从模板文件导入</button><p>支持其他人分享的模板，也支持自己创建并导出的模板。导入后可继续编辑，保存后生效。</p><input type="file" accept=".json,application/json" hidden data-te-import-file>';
    editor.querySelector('.te-basic').append(importArea);
    const input = importArea.querySelector('input');
    importArea.querySelector('button').onclick = () => { if (!saving) input.click(); };
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; if (!file) return;
      saving = true;
      try {
        const imported = await readImportedTemplateDraft(file);
        if (!editor.isConnected) return;
        if (JSON.stringify(draft) !== initial && !window.confirm('用导入模板替换当前未保存的内容吗？')) return;
        Object.assign(draft, imported, {id:draft.id});
        editor.querySelector('#teName').value = draft.name;
        editor.querySelector('#teError').hidden = true;
        render();
      } catch (error) { showError('导入失败：' + error.message); }
      finally { saving = false; input.value = ''; }
    });
  }
  editor.showModal();
  document.body.classList.add('te-lock');
  const dirty = () => JSON.stringify(draft) !== initial || mode !== 'edit';
  function updateDirty() { editor.querySelector('#teDirty').textContent = dirty() ? '未保存' : '已保存'; }
  function render() {
    editor.querySelector('#teCount').textContent = `${draft.fields.length} 个`;
    editor.querySelector('.te-modules').innerHTML = draft.fields.map((f,i) => `<article class="te-module ${f.enabled ? '' : 'is-disabled'}"><span class="te-number">${String(i+1).padStart(2,'0')}</span><button class="te-module-open" data-te-field="${i}" aria-label="编辑${esc(f.displayName || f.label)}"><span class="te-type-icon te-type-${f.type}">${svg(f.type)}</span><span class="te-module-text"><strong>${esc(f.displayName || f.label)}</strong><small>${types[f.type] || '文字'} · Excel 列名：${esc(f.label)}</small></span></button>${sorting ? `<div class="te-reorder"><button class="te-icon" data-te-move="${i}" data-direction="-1" ${i===0?'disabled':''} aria-label="上移${esc(f.displayName || f.label)}">${svg('up')}</button><button class="te-icon" data-te-move="${i}" data-direction="1" ${i===draft.fields.length-1?'disabled':''} aria-label="下移${esc(f.displayName || f.label)}">${svg('down')}</button></div>` : `<button class="te-switch" role="switch" aria-checked="${f.enabled!==false}" aria-label="显示${esc(f.displayName || f.label)}" data-te-toggle="${i}"></button><button class="te-icon te-chevron" data-te-field="${i}" aria-label="设置${esc(f.displayName || f.label)}">${svg('arrow')}</button>`}</article>`).join('');
    updateDirty();
  }
  function finish() { editor.close(); }
  function cancel() { if (!saving && (!dirty() || window.confirm('放弃尚未保存的模板修改吗？'))) finish(); }
  editor.addEventListener('cancel',event=>{event.preventDefault();cancel();});
  editor.addEventListener('close',()=>{moduleSheet?.close();editor.remove();document.body.classList.remove('te-lock');focusBefore?.focus();},{once:true});
  editor.querySelector('#teName').addEventListener('input',event=>{draft.name=event.target.value;updateDirty();});
  function sheet(title, content) {
    const d=document.createElement('dialog');d.className='te-sheet';d.setAttribute('aria-labelledby','teSheetTitle');
    d.innerHTML=`<div class="te-grip"></div><header><h2 id="teSheetTitle">${title}</h2><button class="te-icon" data-sheet-close aria-label="关闭模块弹窗">${svg('close')}</button></header>${content}`;
    document.body.append(d); d.showModal(); moduleSheet=d;
    d.querySelector('[data-sheet-close]').onclick=()=>d.close();
    d.addEventListener('close',()=>{d.remove();moduleSheet=null;},{once:true});
    return d;
  }
  function editField(index, fresh = null) {
    const f=structuredClone(fresh || draft.fields[index]);
    let position=index;
    const d=sheet('编辑模块',`<div class="te-type-banner"><span class="te-type-icon te-type-${f.type}">${svg(f.type)}</span><div><strong>${types[f.type]}</strong><p>${({voice:'支持手动填写和离线语音输入',image:'拍照、导入图片与现场标注',option:'从常用选项中选择，也可手动填写',sequence:'导出时自动生成序号'})[f.type]}</p></div></div><label class="te-field">模块名称<input id="teFieldName" maxlength="80" value="${esc(f.displayName || f.label)}" /></label><label class="te-field">Excel 列名<input id="teColumn" maxlength="80" value="${esc(f.label)}" /><small>导出表格时使用此名称。</small></label><div class="te-sheet-row"><span>在记录表中显示</span><button class="te-switch" id="teFieldEnabled" role="switch" aria-label="在记录表中显示" aria-checked="${f.enabled!==false}"></button></div><div class="te-sheet-row"><span>位置</span><span id="tePosition">第 ${position+1} 项</span><button class="te-outline" id="teUp">${svg('up')}上移</button><button class="te-outline" id="teDown">${svg('down')}下移</button></div>${fresh?'':`<button class="te-remove" id="teRemove">${svg('trash')}移除模块</button>`}<p id="teFieldError" class="te-error" role="alert" hidden></p><button class="te-primary te-done" id="teDone">完成</button>`);
    function moveButtons(){d.querySelector('#teUp').disabled=position===0;d.querySelector('#teDown').disabled=position>=(fresh?draft.fields.length:draft.fields.length-1);d.querySelector('#tePosition').textContent=`第 ${position+1} 项`;}
    moveButtons();
    d.querySelector('#teUp').onclick=()=>{position--;moveButtons();};d.querySelector('#teDown').onclick=()=>{position++;moveButtons();};
    d.querySelector('#teFieldEnabled').onclick=event=>{f.enabled=!f.enabled;event.currentTarget.setAttribute('aria-checked',String(f.enabled));};
    d.querySelector('#teRemove')?.addEventListener('click',()=>{
      if(draft.fields.length===1){d.querySelector('#teFieldError').hidden=false;d.querySelector('#teFieldError').textContent='至少保留一个模块';return;}
      if(!window.confirm(`移除“${f.displayName || f.label}”模块？保存模板后生效。`))return;
      draft.fields.splice(index,1);render();d.close();
    });
    d.querySelector('#teDone').onclick=()=>{
      f.displayName=d.querySelector('#teFieldName').value.trim();f.label=d.querySelector('#teColumn').value.trim();
      if(!f.displayName || !f.label){d.querySelector('#teFieldError').hidden=false;d.querySelector('#teFieldError').textContent='请填写模块名称和 Excel 列名';return;}
      if(!fresh)draft.fields.splice(index,1);
      draft.fields.splice(position,0,f);render();d.close();
    };
  }
  editor.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button || saving)return;
    if(button.hasAttribute('data-te-cancel'))cancel();
    if(button.hasAttribute('data-te-field'))editField(Number(button.dataset.teField));
    if(button.hasAttribute('data-te-toggle')){const f=draft.fields[Number(button.dataset.teToggle)];f.enabled=!f.enabled;render();}
    if(button.hasAttribute('data-te-sort')){sorting=!sorting;button.setAttribute('aria-pressed',String(sorting));button.innerHTML=sorting?'完成排序':`${svg('up')}排序`;render();}
    if(button.hasAttribute('data-te-move')){const i=Number(button.dataset.teMove),j=i+Number(button.dataset.direction);const [f]=draft.fields.splice(i,1);draft.fields.splice(j,0,f);render();}
    if(button.hasAttribute('data-te-add')){
      const d=sheet('添加模块',`<p class="te-picker-hint">选择记录方式，下一步设置名称。</p><div class="te-type-picker">${['voice','image','option'].map(t=>`<button data-type="${t}"><span class="te-type-icon te-type-${t}">${svg(t)}</span><span>${types[t]}</span>${svg('arrow')}</button>`).join('')}</div>`);
      d.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{const type=b.dataset.type;d.close();editField(draft.fields.length,{key:`custom_${type}_${crypto.randomUUID()}`,type,label:({voice:'问题描述',image:'现场照片',option:'选择项'})[type],enabled:true,options:[],width:type==='image'?28:24});});
    }
    if(button.hasAttribute('data-te-more')){const menu=editor.querySelector('.te-more');menu.hidden=!menu.hidden;button.setAttribute('aria-expanded',String(!menu.hidden));editor.querySelector('[data-te-share]').disabled=mode!=='edit';}
    if(button.hasAttribute('data-te-share')){try{await shareTemplateById(draft.id);}catch(error){showError(error.message);}}
    if(button.hasAttribute('data-te-delete')){try{if(await deleteTemplateById(draft.id))finish();}catch(error){showError(error.message);}}
    if(button.hasAttribute('data-te-save')){
      saving=true;button.disabled=true;button.textContent='正在保存…';
      try{await commitTemplateDraft(draft);finish();}catch(error){showError(error.message || '保存失败，请重试');}finally{saving=false;button.disabled=false;button.textContent='保存模板';}
    }
  });
  function showError(message){const error=editor.querySelector('#teError');error.hidden=false;error.textContent=message;}
  render();
}
