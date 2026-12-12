import { Capacitor, registerPlugin } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { createTeamSync } from "./team-sync.js";
import { createDirectRequest } from "./feishu-direct.js";
import "./styles.css";

const app = document.querySelector("#app");

app.innerHTML = `
  <div class="shell">
    <button id="installBtn" class="ghost-btn install-hidden" hidden>安装到手机</button>
    <header class="desktop-header" aria-label="电脑版演示导航">
      <div>
        <strong>语音记录表电脑版</strong>
        <span>现场检查记录演示</span>
      </div>
      <nav class="desktop-nav">
        <button class="desktop-nav__item" type="button" data-app-page="template">模板</button>
        <button class="desktop-nav__item is-active" type="button" data-app-page="process">检查记录</button>
        <button class="desktop-nav__item" type="button" data-app-page="trial">试模回传</button>
      </nav>
    </header>

    <main id="recordPage" class="container app-page">
      <section class="card">
        <div class="section-title">
          <span>新增记录</span>
          <small id="composerSummary">语音识别不支持时，也可以直接手动输入。</small>
        </div>

        <div id="composerBody">
          <button id="voiceBtn" class="voice-btn">
          <span class="voice-btn-label">
            <span class="voice-waveform">
              <span class="voice-waveform-bar"></span><span class="voice-waveform-bar"></span><span class="voice-waveform-bar"></span><span class="voice-waveform-bar"></span><span class="voice-waveform-bar"></span>
            </span>
            <span id="voiceBtnLabel">点击开始语音输入</span>
          </span>
        </button>
          <div id="voiceStatus" class="voice-status">仅使用本地离线语音模型（sherpa-onnx）</div>
          <button class="text-btn asr-install-btn" data-asr-install type="button" hidden>安装独立语音模型包</button>
          <div class="voice-tools">
            <button id="voiceDiagBtn" class="text-btn" type="button">语音诊断</button>
          </div>
          <div id="voiceDiagnostic" class="voice-diagnostic" hidden></div>

          <textarea
            id="textInput"
            class="text-input"
            placeholder="识别结果会出现在这里，也可以直接输入说明..."
          ></textarea>

          <div class="tag-fields">
            <label class="field-control">
              <span>问题分类</span>
              <select id="categorySelect" class="select-input"></select>
            </label>
            <button id="addIssueCategoryBtn" class="secondary-btn compact-btn" type="button">添加分类</button>
            <label class="urgent-toggle">
              <input id="urgentInput" type="checkbox" />
              <span>紧急</span>
            </label>
          </div>

          <div class="field-title">图片（最多 3 张，可标注）</div>
          <div id="photoGrid" class="photo-grid"></div>
          <input id="cameraInput" type="file" accept="image/*" capture="environment" multiple hidden />
          <input id="localImageInput" type="file" accept="image/*" multiple hidden />

          <div class="actions-row photo-actions">
            <button id="addPhotoBtn" class="secondary-btn">拍照</button>
            <button id="addLocalImageBtn" class="secondary-btn">导入本地图片</button>
            <button id="addRowBtn" class="primary-btn">添加到记录列表</button>
            <button id="cancelEditRowBtn" class="secondary-btn danger-btn" hidden>取消修改</button>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="section-title">
          <span>记录与存档</span>
          <small id="recordHint">切换查看当前列表，不再把记录和存档同时铺满整页。</small>
        </div>

        <div class="segmented-tabs">
          <button id="activeTabBtn" class="segmented-tab is-active" data-view-tab="active">
            已记录
          </button>
          <button id="archivedTabBtn" class="segmented-tab" data-view-tab="archived">
            已存档
          </button>
        </div>

        <section id="activePanel" class="view-panel is-active">
          <div class="list-header list-header--compact">
            <div class="list-header__meta">
              <span id="recordCount" class="count-pill">0 条</span>
              <select id="archiveCategorySelect" class="select-input select-input--compact" hidden></select>
              <button id="addArchiveCategoryBtn" class="text-btn" type="button">新建保存</button>
              <button id="archiveAllBtn" class="text-btn" type="button">全部保存到</button>
              <button id="clearBtn" class="text-btn" type="button">清空</button>
            </div>
          </div>
          <div id="recordsList" class="records-list"></div>
          <div class="actions-row actions-row--single">
            <button id="exportBtn" class="export-btn" disabled>导出 Excel</button>
          </div>
        </section>

        <section id="archivedPanel" class="view-panel">
          <div class="list-header list-header--compact">
            <div class="list-header__meta">
              <span id="archivedCount" class="count-pill count-pill--muted">0 条</span>
              <select id="archivedCategoryFilter" class="select-input select-input--compact"></select>
            </div>
          </div>
          <div id="archivedList" class="records-list"></div>
        </section>
      </section>
    </main>

    <main id="templatePage" class="container app-page">
      <section class="card team-sync-card">
        <details id="teamSyncDetails">
          <summary>飞书同步 <span id="teamSyncStatus" role="status">未连接，记录保存在本机</span></summary>
          <p>加入后，现有及新增记录、模板内容和照片将同步至团队飞书表格。断网仍可录入，联网并打开 App 后自动补传。语音原始录音不上传。</p>
          <p id="teamSyncIdentity"></p>
          <label for="teamSyncName">提交姓名（自行填写）</label>
          <input id="teamSyncName" type="text" maxlength="100" autocomplete="name" placeholder="填写你的姓名后再同步">
          <button id="teamSyncNameSave" class="secondary-btn" type="button">保存姓名</button>
          <p>姓名会记在每条记录中，修改姓名不改变已有记录的署名。</p>
          <div class="actions-row">
            <button id="teamSyncImportBtn" class="secondary-btn" type="button">导入加密配置</button>
            <button id="teamSyncNowBtn" class="secondary-btn" type="button">立即同步</button>
          </div>
        </details>
      </section>
      <section class="card">
        <div class="section-title">
          <span>模板主页</span>
        </div>
        <div id="templateList" class="template-list"></div>
      </section>
      <section class="card">
        <div class="section-title">
          <span>格式模板</span>
          <small>不同场景可保存不同模块和列名，导出时使用当前模板。</small>
        </div>

        <div class="format-manager">
          <select id="processFormatSelect" class="select-input"></select>
          <input id="processFormatNameInput" class="text-line-input" placeholder="模板名称，例如：工艺监督" />
          <div id="processFormatModules" class="format-modules"></div>
          <div class="actions-row module-add-actions">
            <button id="addVoiceModuleBtn" class="secondary-btn" type="button">添加语音模块</button>
            <button id="addImageModuleBtn" class="secondary-btn" type="button">添加图片模块</button>
            <button id="addOptionModuleBtn" class="secondary-btn" type="button">添加选项模块</button>
          </div>
          <div class="actions-row format-action-row">
            <button id="newProcessFormatBtn" class="secondary-btn" type="button">新建格式</button>
            <button id="saveProcessFormatBtn" class="primary-btn" type="button">保存格式</button>
            <button id="deleteProcessFormatBtn" class="secondary-btn danger-btn" type="button">删除格式</button>
            <button id="shareProcessFormatBtn" class="secondary-btn" type="button">分享模板</button>
            <button id="importProcessFormatBtn" class="secondary-btn" type="button">导入模板</button>
            <input id="processFormatImportInput" type="file" accept="application/json,.json" hidden />
          </div>
        </div>
      </section>
    </main>

    <main id="processPage" class="container app-page is-active">
      <section class="template-page-bar">
        <button id="backToTemplatesBtn" class="secondary-btn compact-btn" type="button">返回模板</button>
        <div>
          <strong id="activeTemplateTitle">自定义表格</strong>
        </div>
        <select id="processQuickFormatSelect" class="select-input select-input--compact template-switch-select" aria-label="切换默认模板"></select>
      </section>

      <section id="processComposerCard" class="card process-composer-card">
        <small id="processSummary" hidden></small>

        <div id="processProblemSection" class="voice-field-compact">
          <textarea
            id="processProblemInput"
            class="text-input"
            placeholder="问题描述"
          ></textarea>
          <button id="processVoiceBtn" class="voice-btn voice-btn--secondary" type="button">
            <span id="processVoiceBtnLabel">语音输入问题描述</span>
          </button>
          <div id="processVoiceStatus" class="voice-status voice-status--compact" hidden></div>
          <button class="text-btn asr-install-btn" data-asr-install type="button" hidden>安装独立语音模型包</button>
        </div>

        <div id="processContentSection" class="voice-field-compact">
          <textarea
            id="processContentInput"
            class="text-input compact-text-input"
            placeholder="工艺内容"
          ></textarea>
          <button id="processContentVoiceBtn" class="voice-btn voice-btn--secondary" type="button">
            <span id="processContentVoiceBtnLabel">语音输入工艺内容</span>
          </button>
        </div>

        <div id="processReferenceSection" class="option-field">
          <select id="processReferenceSelect" class="select-input">
            <option value="">选择参考文件</option>
          </select>
          <input id="processReferenceInput" class="text-line-input" placeholder="参考文件，也可手动输入" />
          <div class="option-inline-actions">
            <button id="saveReferenceOptionBtn" class="option-icon-btn" type="button" aria-label="保存常用">+</button>
            <button id="deleteReferenceOptionBtn" class="option-icon-btn option-icon-btn--danger" type="button" aria-label="删除常用">×</button>
          </div>
        </div>
        <div id="processRemarkSection" class="option-field">
          <select id="processRemarkSelect" class="select-input">
            <option value="">选择备注</option>
          </select>
          <input id="processRemarkInput" class="text-line-input" placeholder="备注，例如：箱体预装" />
          <div class="option-inline-actions">
            <button id="saveRemarkOptionBtn" class="option-icon-btn" type="button" aria-label="保存常用">+</button>
            <button id="deleteRemarkOptionBtn" class="option-icon-btn option-icon-btn--danger" type="button" aria-label="删除常用">×</button>
          </div>
        </div>

        <div id="processImageSection">
          <div class="field-title">异常图片</div>
          <div class="process-image-line">
            <div id="processImageGrid" class="photo-grid process-photo-grid"></div>
            <button id="processCameraBtn" class="secondary-btn" type="button">拍照</button>
          </div>
          <button id="processLocalImageBtn" class="secondary-btn" type="button" hidden>导入本地图片</button>
          <input id="processCameraInput" type="file" accept="image/*" capture="environment" multiple hidden />
          <input id="processLocalImageInput" type="file" accept="image/*" multiple hidden />
        </div>

        <div id="customProcessModuleSections" class="custom-module-sections"></div>

        <div class="actions-row photo-actions process-submit-actions">
          <button id="addProcessRowBtn" class="primary-btn">添加到记录</button>
          <button id="cancelProcessEditBtn" class="secondary-btn danger-btn" hidden>取消修改</button>
        </div>
      </section>

      <section class="card">
        <div class="section-title">
          <span>记录与存档</span>
        </div>

        <div class="segmented-tabs segmented-tabs--three">
          <button id="processActiveTabBtn" class="segmented-tab is-active" data-process-view-tab="active">
            已记录
          </button>
          <button id="processArchivedTabBtn" class="segmented-tab" data-process-view-tab="archived">
            已存档
          </button>
          <button id="processTrashTabBtn" class="segmented-tab" data-process-view-tab="trash">
            回收站
          </button>
        </div>
        <div class="actions-row actions-row--single process-export-row">
          <button id="exportProcessBtn" class="export-btn" disabled>一键分享</button>
        </div>

        <section id="processActivePanel" class="view-panel is-active">
          <input id="processSearchInput" class="quick-search-input" type="search" placeholder="搜索已记录内容..." aria-label="搜索已记录内容" />
          <div class="list-header list-header--compact">
            <div class="list-header__meta process-action-strip">
              <span id="processCount" class="count-pill">0 条</span>
              <select id="processArchiveCategorySelect" class="select-input select-input--compact" hidden></select>
              <button id="addProcessArchiveCategoryBtn" class="text-btn" type="button">新建保存</button>
              <button id="archiveAllProcessBtn" class="text-btn" type="button">全部保存到</button>
              <button id="clearProcessBtn" class="text-btn" type="button">清空</button>
            </div>
          </div>
          <div id="processList" class="records-list"></div>
        </section>

        <section id="processArchivedPanel" class="view-panel">
          <input id="processArchivedSearchInput" class="quick-search-input" type="search" placeholder="搜索已存档内容或分类..." aria-label="搜索已存档内容或分类" />
          <div class="list-header list-header--compact">
            <div class="list-header__meta">
              <span id="processArchivedCount" class="count-pill count-pill--muted">0 条</span>
              <select id="processArchivedCategoryFilter" class="select-input select-input--compact" hidden></select>
              <button id="backProcessArchiveCategoriesBtn" class="text-btn" type="button" hidden>返回分类</button>
            </div>
          </div>
          <div id="processArchivedList" class="records-list"></div>
        </section>

        <section id="processTrashPanel" class="view-panel">
          <input id="processTrashSearchInput" class="quick-search-input" type="search" placeholder="搜索回收站内容..." aria-label="搜索回收站内容" />
          <div class="list-header list-header--compact">
            <div class="list-header__meta">
              <span id="processTrashCount" class="count-pill count-pill--muted">0 条</span>
              <button id="emptyProcessTrashBtn" class="text-btn danger-text" type="button">清空回收站</button>
            </div>
          </div>
          <div id="processTrashList" class="records-list"></div>
        </section>
      </section>
    </main>

    <div id="editorOverlay" class="editor-overlay">
      <div class="editor-panel">
        <div class="editor-toolbar">
          <button class="tool-btn active" data-tool="pen">画笔</button>
          <button class="tool-btn" data-tool="circle">圆圈</button>
          <button class="tool-btn" data-tool="arrow">箭头</button>
          <button class="tool-btn" data-tool="text">文字</button>
          <button class="tool-btn" data-tool="move">拖动</button>
          <div class="toolbar-divider"></div>
          <button class="color-dot active" data-color="#ef4444" style="background:#ef4444"></button>
          <button class="color-dot" data-color="#f59e0b" style="background:#f59e0b"></button>
          <button class="color-dot" data-color="#10b981" style="background:#10b981"></button>
          <button class="color-dot" data-color="#3b82f6" style="background:#3b82f6"></button>
          <button class="color-dot" data-color="#ffffff" style="background:#ffffff"></button>
          <input id="sizeSlider" class="size-slider" type="range" min="2" max="18" value="4" />
        </div>
        <div class="editor-canvas-wrap">
          <canvas id="editorCanvas"></canvas>
        </div>
        <div class="editor-actions">
          <button id="cancelEditBtn" class="secondary-btn">取消</button>
          <button id="undoBtn" class="secondary-btn">撤销</button>
          <button id="clearCanvasBtn" class="secondary-btn danger-btn">清除</button>
          <button id="saveEditBtn" class="primary-btn">保存标注</button>
        </div>
      </div>
    </div>

    <div id="textPromptOverlay" class="text-prompt-overlay" hidden>
      <div class="text-prompt-panel" role="dialog" aria-modal="true" aria-labelledby="textPromptTitle">
        <h3 id="textPromptTitle">新增内容</h3>
        <input id="textPromptInput" class="text-line-input" />
        <div class="text-prompt-actions">
          <button id="cancelTextPromptBtn" class="secondary-btn" type="button">取消</button>
          <button id="confirmTextPromptBtn" class="primary-btn" type="button">确定</button>
        </div>
      </div>
    </div>

    <div id="categoryPromptOverlay" class="text-prompt-overlay" hidden>
      <div class="text-prompt-panel" role="dialog" aria-modal="true" aria-labelledby="categoryPromptTitle">
        <h3 id="categoryPromptTitle">选择保存分类</h3>
        <div id="categoryPromptOptions" class="category-choice-list"></div>
        <div class="text-prompt-actions text-prompt-actions--single">
          <button id="cancelCategoryPromptBtn" class="secondary-btn" type="button">取消</button>
        </div>
      </div>
    </div>

    <nav class="bottom-nav" aria-label="手机端导航">
      <button class="bottom-nav__item" type="button" data-app-page="template">模板</button>
      <button class="bottom-nav__item is-active" type="button" data-app-page="process">检查记录</button>
      <button class="bottom-nav__item" type="button" data-app-page="trial">试模回传</button>
    </nav>

    <div id="toast" class="toast"></div>
  </div>
`;

const trialPage = document.getElementById("trial-exchange");
app.querySelector(".bottom-nav").before(trialPage);

const state = {
  records: [],
  currentImages: [],
  processRecords: [],
  processTrash: [],
  currentProcessImages: [],
  currentProcessCustom: {},
  db: null,
  deferredPrompt: null,
  recognition: null,
  recognitionBaseText: "",
  recognitionTarget: null,
  speechMode: "unsupported",
  isRecognizing: false,
  voiceDiagnosticVisible: false,
  voiceDiagnostics: {
    platform: "",
    offline: "未检测",
    system: "已禁用",
    browser: "已禁用",
    mode: "",
    lastError: "",
  },
  currentView: "active",
  currentProcessView: "active",
  processArchivedDetailCategory: "",
  editingRecordId: null,
  editingProcessId: null,
  currentPage: "process",
  issueCategories: [],
  archiveCategories: [],
  processReferenceOptions: [],
  processRemarkOptions: [],
  processFormats: [],
  activeProcessFormatId: "",
  lastProcessOptionValues: {},
  editingProcessFormat: null,
  editor: {
    imageIndex: -1,
    target: "record",
    fieldKey: "",
    tool: "pen",
    color: "#ef4444",
    size: 4,
    strokes: [],
    currentStroke: null,
    isDrawing: false,
    selectedStrokeIndex: -1,
    dragLastPoint: null,
    isDraggingStroke: false,
    baseImage: null,
  },
};

const DB_NAME = "voice-photo-local-db";
const STORE_NAME = "app_state";
const STORAGE_KEY = "records";
const MAX_IMAGES = 3;
const EMU = 9525;
const ROW_HEIGHT_PT = 90;
const COL_WIDTHS = [18, 12, 36, 20, 20, 20];
const PROCESS_COL_WIDTHS = [8, 34, 30, 24, 28, 16];
const PROCESS_ROW_HEIGHT_PT = 132;
const PROCESS_IMAGE_SLOT_HEIGHT_PX = 88;
const PROCESS_IMAGE_GAP_PX = 6;
const PADDING_PX = 10;
const PROCESS_TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const APP_EXPORT_DIR = "语音记录表";
const DEFAULT_ISSUE_CATEGORIES = ["未分类", "设备问题", "工艺问题", "质量问题", "物料问题", "安全问题", "其他"];
const LEGACY_ARCHIVE_CATEGORIES = ["普通归档", "已解决", "待复盘", "重复问题", "无需处理", "其他"];
const DEFAULT_ARCHIVE_CATEGORIES = [];
const DEFAULT_PROCESS_REFERENCES = ["GY00630352冰箱总装通用要求的工艺总则", "各机型作业指导书"];
const DEFAULT_PROCESS_REMARKS = ["箱体预装"];
const PROCESS_FIELD_DEFINITIONS = [
  { key: "sequence", type: "sequence", label: "自动序号模块", defaultColumn: "序号", hint: "自动生成序号", width: 8, defaultEnabled: true },
  { key: "problem", type: "voice", label: "语音输入模块 1", defaultColumn: "问题描述", hint: "文字输入 + 离线语音识别", width: 34, defaultEnabled: true },
  { key: "content", type: "voice", label: "语音输入模块 2", defaultColumn: "工艺内容", hint: "文字输入 + 离线语音识别", width: 30, defaultEnabled: true },
  { key: "images", type: "image", label: "图片模块", defaultColumn: "异常图片", hint: "拍照 + 导入本地图片", width: 28, defaultEnabled: true },
];
const LEGACY_FIXED_PROCESS_FIELD_KEYS = new Set(["reference", "remark"]);
const DEFAULT_PROCESS_FORMAT = {
  id: "default-process-format",
  name: "工艺监督",
  title: "",
  fields: [
    { key: "custom_process_factory", label: "分厂", type: "option", enabled: true, order: 1, width: 14, options: ["东区总装工厂", "西区总装工厂", "商用总装工厂", "试制中心", "两器管路分厂", "控制器分厂", "注塑分厂", "钣金喷涂分厂", "质控部"] },
    { key: "custom_process_workshop", label: "车间", type: "option", enabled: true, order: 2, width: 14, options: [] },
    { key: "custom_process_step", label: "工序", type: "voice", enabled: true, order: 3, width: 18 },
    { key: "problem", label: "问题描述", type: "voice", enabled: true, order: 4, width: 34 },
    { key: "images", label: "问题图片", type: "image", enabled: true, order: 5, width: 26 },
    { key: "content", label: "工艺文件要求", type: "voice", enabled: true, order: 6, width: 28 },
    {
      key: "custom_process_primary_category",
      label: "一级类别",
      type: "option",
      enabled: true,
      order: 7,
      width: 16,
      options: ["R人员", "J设备", "L物料", "F方法", "H环境", "C检测"],
    },
    {
      key: "custom_process_secondary_category",
      label: "二级类别",
      type: "option",
      enabled: true,
      order: 8,
      width: 22,
      options: ["J01设备", "J02维护保养", "J03设备点检", "J04设备参数", "J05选型错误", "J06其他"],
    },
  ],
};
const TRIAL_REPORT_FORMAT = {
  id: "trial-report-format",
  name: "试模通报",
  title: "",
  fields: [
    { key: "sequence", label: "序号", type: "sequence", enabled: true, order: 1, width: 8 },
    { key: "custom_trial_tooling_code", label: "工装编号", type: "voice", enabled: true, order: 2, width: 16 },
    { key: "custom_trial_consistency", label: "一致性评价", type: "option", enabled: true, order: 3, width: 14, options: ["合格", "不合格"] },
    { key: "problem", label: "问题描述", type: "voice", enabled: true, order: 4, width: 34 },
    { key: "images", label: "图片", type: "image", enabled: true, order: 5, width: 24 },
    { key: "custom_trial_reason", label: "原因分析", type: "voice", enabled: true, order: 6, width: 24 },
    { key: "custom_trial_plan", label: "整改方案", type: "voice", enabled: true, order: 7, width: 24 },
    { key: "custom_trial_unit", label: "整改单位", type: "voice", enabled: true, order: 8, width: 18 },
    { key: "custom_trial_time", label: "试模时间", type: "voice", enabled: true, order: 9, width: 18 },
  ],
};
const NEW_PRODUCT_TRIAL_FORMAT = {
  id: "new-product-trial-format",
  name: "新品试制",
  title: "",
  fields: [
    {
      key: "custom_new_product_issue_type",
      label: "问题类型",
      type: "option",
      enabled: true,
      order: 1,
      width: 16,
      options: ["结构问题", "其他", "明细问题", "效率问题", "图文问题", "走线问题"],
    },
    { key: "problem", label: "问题描述", type: "voice", enabled: true, order: 2, width: 34 },
    { key: "images", label: "问题图片", type: "image", enabled: true, order: 3, width: 26 },
    { key: "custom_new_product_reason", label: "原因分析", type: "voice", enabled: true, order: 4, width: 24 },
    { key: "custom_new_product_temporary_action", label: "整改措施", type: "voice", enabled: true, order: 5, width: 24 },
  ],
};
const PROCESS_6S_RECORD_FORMAT = {
  id: "process-6s-record-format",
  name: "工艺部6S检查记录表",
  title: "",
  fields: [
    { key: "custom_6s_record_department", label: "科室", type: "voice", enabled: true, order: 1, width: 16 },
    { key: "custom_6s_record_doorplate", label: "门牌", type: "voice", enabled: true, order: 2, width: 14, hint: "办公室、会议室均须设门牌。" },
    { key: "custom_6s_record_desktop", label: "桌面", type: "voice", enabled: true, order: 3, width: 14, hint: "所有物品蓝胶定置并加文字标注。" },
    { key: "custom_6s_record_post_sign", label: "岗位标识牌", type: "voice", enabled: true, order: 4, width: 16, hint: "每一个在用工位均须配备。" },
    { key: "custom_6s_record_computer_host", label: "电脑主机", type: "voice", enabled: true, order: 5, width: 16, hint: "线缆绑扎整齐；黄胶定置；机身无尘；周边禁放易燃物。" },
    { key: "custom_6s_record_cabinet_sign", label: "侧柜标识", type: "voice", enabled: true, order: 6, width: 16, hint: "贴于靠近过道侧的每层抽屉最上边缘。" },
    { key: "custom_6s_record_seat_requirement", label: "坐位要求", type: "voice", enabled: true, order: 7, width: 16, hint: "人走关屏、清桌、椅归位；椅面除背垫外禁放杂物。" },
    { key: "custom_6s_record_floor", label: "地面", type: "voice", enabled: true, order: 8, width: 14, hint: "黄胶定置：办公及清洁设备（带字标）；红胶定置：消防设施及垃圾篓。" },
    { key: "custom_6s_record_appliance", label: "家电电器", type: "voice", enabled: true, order: 9, width: 16, hint: "定置摆放，并标明责任人。" },
    { key: "custom_6s_record_ceiling", label: "天花板", type: "voice", enabled: true, order: 10, width: 14, hint: "无蛛网，空调口干净无尘。" },
    { key: "custom_6s_record_wall", label: "墙面", type: "voice", enabled: true, order: 11, width: 14, hint: "宣传板/黑板下边缘统一离地1.5米。" },
    { key: "custom_6s_record_office_hygiene", label: "办公区域卫生", type: "voice", enabled: true, order: 12, width: 18, hint: "地面、门窗、设备无尘无污；严禁乱张贴，整体明亮。" },
    { key: "custom_6s_record_highlight_bonus", label: "亮点加分", type: "voice", enabled: true, order: 13, width: 16, hint: "办公室文化墙制作新颖美观。" },
  ],
};
const SIX_S_CHECK_FORMAT = {
  id: "six-s-check-format",
  name: "6S检查",
  title: "",
  fields: [
    { key: "custom_6s_check_department", label: "科室", type: "voice", enabled: true, order: 1, width: 16 },
    { key: "custom_6s_check_overall_photo", label: "总体照片", type: "image", enabled: true, order: 2, width: 26 },
    { key: "custom_6s_check_problem_photo", label: "问题照片", type: "image", enabled: true, order: 3, width: 26 },
    { key: "custom_6s_check_problem_desc", label: "问题描述", type: "voice", enabled: true, order: 4, width: 30 },
    { key: "custom_6s_check_highlight", label: "亮点", type: "voice", enabled: true, order: 5, width: 24 },
    { key: "custom_6s_check_highlight_photo", label: "亮点照片", type: "image", enabled: true, order: 6, width: 26 },
    { key: "custom_6s_check_remark", label: "备注", type: "voice", enabled: true, order: 7, width: 24 },
  ],
};
const SAFETY_HAZARD_CHECK_FORMAT = {
  id: "safety-hazard-check-format",
  name: "安全隐患检查问题点汇总",
  title: "",
  fields: [
    { key: "custom_safety_check_date", label: "检查日期", type: "voice", enabled: true, order: 1, width: 16 },
    { key: "custom_safety_responsible_unit", label: "责任单位", type: "voice", enabled: true, order: 2, width: 18 },
    { key: "custom_safety_hazard_desc", label: "隐患描述", type: "voice", enabled: true, order: 3, width: 30 },
    {
      key: "custom_safety_hazard_category",
      label: "隐患类别",
      type: "option",
      enabled: true,
      order: 4,
      width: 18,
      options: ["消防器材、设施", "火源、气源", "禁烟管理", "危化品", "热源设备管理", "用电安全", "制度落实", "其他消防违规情况"],
      defaultText: "消防器材、设施",
    },
    {
      key: "custom_safety_hazard_nature",
      label: "隐患性质",
      type: "option",
      enabled: true,
      order: 5,
      width: 16,
      options: ["一般隐患", "重大隐患"],
      defaultText: "一般隐患",
    },
    { key: "custom_safety_check_photo", label: "检查照片", type: "image", enabled: true, order: 6, width: 26 },
    { key: "custom_safety_rectifier", label: "整改负责人", type: "voice", enabled: true, order: 7, width: 18 },
    { key: "custom_safety_rectification_photo", label: "整改照片", type: "image", enabled: true, order: 8, width: 26 },
    {
      key: "custom_safety_rectification_status",
      label: "整改情况",
      type: "option",
      enabled: true,
      order: 9,
      width: 16,
      options: ["现场整改", "待续整改", "未整改"],
      defaultText: "现场整改",
    },
    { key: "custom_safety_remark", label: "备注", type: "voice", enabled: true, order: 10, width: 24 },
  ],
};
const DEFAULT_PROCESS_FORMATS = [
  NEW_PRODUCT_TRIAL_FORMAT,
  TRIAL_REPORT_FORMAT,
  DEFAULT_PROCESS_FORMAT,
  SIX_S_CHECK_FORMAT,
  PROCESS_6S_RECORD_FORMAT,
  SAFETY_HAZARD_CHECK_FORMAT,
];

const installBtn = document.querySelector("#installBtn");
const composerBody = document.querySelector("#composerBody");
const composerSummary = document.querySelector("#composerSummary");
const voiceBtn = document.querySelector("#voiceBtn");
const voiceBtnLabel = document.querySelector("#voiceBtnLabel");
const voiceStatus = document.querySelector("#voiceStatus");
const voiceDiagBtn = document.querySelector("#voiceDiagBtn");
const asrInstallBtns = document.querySelectorAll("[data-asr-install]");
const voiceDiagnostic = document.querySelector("#voiceDiagnostic");
const textInput = document.querySelector("#textInput");
const categorySelect = document.querySelector("#categorySelect");
const addIssueCategoryBtn = document.querySelector("#addIssueCategoryBtn");
const urgentInput = document.querySelector("#urgentInput");
const photoGrid = document.querySelector("#photoGrid");
const cameraInput = document.querySelector("#cameraInput");
const localImageInput = document.querySelector("#localImageInput");
const addPhotoBtn = document.querySelector("#addPhotoBtn");
const addLocalImageBtn = document.querySelector("#addLocalImageBtn");
const addRowBtn = document.querySelector("#addRowBtn");
const cancelEditRowBtn = document.querySelector("#cancelEditRowBtn");
const recordCount = document.querySelector("#recordCount");
const recordsList = document.querySelector("#recordsList");
const archivedList = document.querySelector("#archivedList");
const archivedCount = document.querySelector("#archivedCount");
const archiveCategorySelect = document.querySelector("#archiveCategorySelect");
const addArchiveCategoryBtn = document.querySelector("#addArchiveCategoryBtn");
const archiveAllBtn = document.querySelector("#archiveAllBtn");
const archivedCategoryFilter = document.querySelector("#archivedCategoryFilter");
const activePanel = document.querySelector("#activePanel");
const archivedPanel = document.querySelector("#archivedPanel");
const tabButtons = document.querySelectorAll("[data-view-tab]");
const exportBtn = document.querySelector("#exportBtn");
const clearBtn = document.querySelector("#clearBtn");
const recordPage = document.querySelector("#recordPage");
const templatePage = document.querySelector("#templatePage");
const processPage = document.querySelector("#processPage");
const appPageButtons = document.querySelectorAll("[data-app-page]");
const templateList = document.querySelector("#templateList");
const backToTemplatesBtn = document.querySelector("#backToTemplatesBtn");
const activeTemplateTitle = document.querySelector("#activeTemplateTitle");
const processQuickFormatSelect = document.querySelector("#processQuickFormatSelect");
const processSummary = document.querySelector("#processSummary");
const processComposerCard = document.querySelector("#processComposerCard");
const processProblemSection = document.querySelector("#processProblemSection");
const processProblemInput = document.querySelector("#processProblemInput");
const processVoiceBtn = document.querySelector("#processVoiceBtn");
const processVoiceBtnLabel = document.querySelector("#processVoiceBtnLabel");
const processVoiceStatus = document.querySelector("#processVoiceStatus");
const processContentSection = document.querySelector("#processContentSection");
const processContentInput = document.querySelector("#processContentInput");
const processContentVoiceBtn = document.querySelector("#processContentVoiceBtn");
const processContentVoiceBtnLabel = document.querySelector("#processContentVoiceBtnLabel");
const processReferenceSection = document.querySelector("#processReferenceSection");
const processReferenceInput = document.querySelector("#processReferenceInput");
const processRemarkSection = document.querySelector("#processRemarkSection");
const processRemarkInput = document.querySelector("#processRemarkInput");
const processReferenceSelect = document.querySelector("#processReferenceSelect");
const processRemarkSelect = document.querySelector("#processRemarkSelect");
const saveReferenceOptionBtn = document.querySelector("#saveReferenceOptionBtn");
const saveRemarkOptionBtn = document.querySelector("#saveRemarkOptionBtn");
const deleteReferenceOptionBtn = document.querySelector("#deleteReferenceOptionBtn");
const deleteRemarkOptionBtn = document.querySelector("#deleteRemarkOptionBtn");
const processImageSection = document.querySelector("#processImageSection");
const processImageGrid = document.querySelector("#processImageGrid");
const customProcessModuleSections = document.querySelector("#customProcessModuleSections");
const processCameraInput = document.querySelector("#processCameraInput");
const processLocalImageInput = document.querySelector("#processLocalImageInput");
const processCameraBtn = document.querySelector("#processCameraBtn");
const processLocalImageBtn = document.querySelector("#processLocalImageBtn");
const addProcessRowBtn = document.querySelector("#addProcessRowBtn");
const cancelProcessEditBtn = document.querySelector("#cancelProcessEditBtn");
const processCount = document.querySelector("#processCount");
const processList = document.querySelector("#processList");
const processSearchInput = document.querySelector("#processSearchInput");
const clearProcessBtn = document.querySelector("#clearProcessBtn");
const exportProcessBtn = document.querySelector("#exportProcessBtn");
const processTabButtons = document.querySelectorAll("[data-process-view-tab]");
const processActivePanel = document.querySelector("#processActivePanel");
const processArchivedPanel = document.querySelector("#processArchivedPanel");
const processArchivedList = document.querySelector("#processArchivedList");
const processArchivedSearchInput = document.querySelector("#processArchivedSearchInput");
const processArchivedCount = document.querySelector("#processArchivedCount");
const processTrashPanel = document.querySelector("#processTrashPanel");
const processTrashList = document.querySelector("#processTrashList");
const processTrashSearchInput = document.querySelector("#processTrashSearchInput");
const processTrashCount = document.querySelector("#processTrashCount");
const emptyProcessTrashBtn = document.querySelector("#emptyProcessTrashBtn");
const processArchiveCategorySelect = document.querySelector("#processArchiveCategorySelect");
const addProcessArchiveCategoryBtn = document.querySelector("#addProcessArchiveCategoryBtn");
const archiveAllProcessBtn = document.querySelector("#archiveAllProcessBtn");
const processArchivedCategoryFilter = document.querySelector("#processArchivedCategoryFilter");
const backProcessArchiveCategoriesBtn = document.querySelector("#backProcessArchiveCategoriesBtn");
const processFormatSelect = document.querySelector("#processFormatSelect");
const processFormatNameInput = document.querySelector("#processFormatNameInput");
const processFormatModules = document.querySelector("#processFormatModules");
const addVoiceModuleBtn = document.querySelector("#addVoiceModuleBtn");
const addImageModuleBtn = document.querySelector("#addImageModuleBtn");
const addOptionModuleBtn = document.querySelector("#addOptionModuleBtn");
const newProcessFormatBtn = document.querySelector("#newProcessFormatBtn");
const saveProcessFormatBtn = document.querySelector("#saveProcessFormatBtn");
const deleteProcessFormatBtn = document.querySelector("#deleteProcessFormatBtn");
const shareProcessFormatBtn = document.querySelector("#shareProcessFormatBtn");
const importProcessFormatBtn = document.querySelector("#importProcessFormatBtn");
const processFormatImportInput = document.querySelector("#processFormatImportInput");
const editorOverlay = document.querySelector("#editorOverlay");
const canvas = document.querySelector("#editorCanvas");
const sizeSlider = document.querySelector("#sizeSlider");
const textPromptOverlay = document.querySelector("#textPromptOverlay");
const textPromptTitle = document.querySelector("#textPromptTitle");
const textPromptInput = document.querySelector("#textPromptInput");
const cancelTextPromptBtn = document.querySelector("#cancelTextPromptBtn");
const confirmTextPromptBtn = document.querySelector("#confirmTextPromptBtn");
const categoryPromptOverlay = document.querySelector("#categoryPromptOverlay");
const categoryPromptTitle = document.querySelector("#categoryPromptTitle");
const categoryPromptOptions = document.querySelector("#categoryPromptOptions");
const cancelCategoryPromptBtn = document.querySelector("#cancelCategoryPromptBtn");
const toast = document.querySelector("#toast");

const ctx = canvas.getContext("2d");

const OfflineAsr = registerPlugin("OfflineAsr");
const FeishuDirect = registerPlugin("FeishuDirect");
let teamSync = null;
let recordsLoaded = false;
const APP_VERSION = "1.0.0";
let exportDependenciesPromise = null;
let textPromptResolver = null;
let categoryPromptResolver = null;

const MIC_ICON = `
  <svg class="mic-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 14.5a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v5.5a3 3 0 0 0 3 3Z"></path>
    <path d="M6.8 10.8a5.2 5.2 0 0 0 10.4 0"></path>
    <path d="M12 16v4"></path>
    <path d="M8.5 20h7"></path>
  </svg>
`;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 2200);
}

window.addEventListener("error", (event) => {
  console.error(event.error || event.message);
  showToast(`页面脚本错误：${event.message || "未知错误"}`);
});

window.addEventListener("unhandledrejection", (event) => {
  const message = getErrorMessage(event.reason);
  console.error(event.reason);
  showToast(`操作失败：${message}`);
});

function closeTextPrompt(value = "") {
  textPromptOverlay.hidden = true;
  if (textPromptResolver) {
    textPromptResolver(value);
    textPromptResolver = null;
  }
}

function requestTextInput(title, placeholder = "") {
  textPromptTitle.textContent = title;
  textPromptInput.value = "";
  textPromptInput.placeholder = placeholder;
  textPromptOverlay.hidden = false;
  window.setTimeout(() => textPromptInput.focus(), 30);

  return new Promise((resolve) => {
    textPromptResolver = resolve;
  });
}

function closeCategoryPrompt(value = "") {
  categoryPromptOverlay.hidden = true;
  categoryPromptOptions.innerHTML = "";
  if (categoryPromptResolver) {
    categoryPromptResolver(value);
    categoryPromptResolver = null;
  }
}

function requestArchiveCategory(title = "选择保存分类") {
  const options = state.archiveCategories.filter(Boolean);
  if (!options.length) {
    showToast("请先新建保存分类");
    return Promise.resolve("");
  }

  categoryPromptTitle.textContent = title;
  categoryPromptOptions.innerHTML = options
    .map((category) => `<button class="category-choice-btn" type="button" data-category-choice="${escapeHtml(category)}">${escapeHtml(category)}</button>`)
    .join("");
  categoryPromptOverlay.hidden = false;

  return new Promise((resolve) => {
    categoryPromptResolver = resolve;
  });
}

async function confirmDeleteAction({ title = "确认删除", detail = "" } = {}) {
  const message = `${title}${detail ? `\n${detail}` : ""}\n删除后不能恢复。`;
  return window.confirm(message);
}

function isCancelError(message = "") {
  return /cancel/i.test(message) || message.includes("取消") || message.includes("用户取消");
}

function getDeviceSummary() {
  return `${typeof Capacitor.getPlatform === "function" ? Capacitor.getPlatform() : "web"} / ${navigator.userAgent}`;
}

function getAndroidVersion() {
  const match = navigator.userAgent.match(/Android\s+([^;\)]+)/i);
  return match ? `Android ${match[1].trim()}` : Capacitor.getPlatform();
}

function reportUsageEvent({ eventType, templateName = "", result = "成功", errorMessage = "" }) {
  teamSync?.sendEvent({
    eventTime: new Date().toISOString(),
    eventType,
    templateName,
    appVersion: APP_VERSION,
    systemVersion: getAndroidVersion(),
    result,
    errorMessage: String(errorMessage || "").slice(0, 200),
  });
}

function collectTeamSyncRecords() {
  const plain = state.records.map(record => ({
    id: `legacy:${record.id}`, createdAt: record.createdAt, templateName: "记录表", templateSnapshot: {},
    status: record.archivedAt ? "archived" : "active", archiveCategory: record.archiveCategory || "",
    description: record.text || "", category: record.category || "", urgent: Boolean(record.isUrgent),
    fields: [
      { key: "text", label: "问题描述", type: "voice", text: record.text || "" },
      { key: "category", label: "问题分类", type: "option", text: record.category || "" },
      { key: "images", label: "图片", type: "image", text: "", images: record.images || [] },
    ],
  }));
  const process = [...state.processRecords, ...state.processTrash].map(record => {
    const format = record.formatSnapshot || DEFAULT_PROCESS_FORMAT;
    const fields = getEnabledProcessFields(format).filter(field => field.type !== "sequence").map(field => ({
      key: field.key, label: field.label, type: field.type,
      text: field.type === "image" ? "" : String(getProcessFieldValue(record, field.key, 0)),
      images: field.type === "image" && !record.deletedAt ? getProcessFieldImages(record, field.key) : [],
    }));
    return {
      id: `process:${record.id}`, createdAt: record.createdAt, templateName: format.name,
      templateSnapshot: format, fields,
      status: record.deletedAt ? "deleted" : record.archivedAt ? "archived" : "active",
      archiveCategory: record.archiveCategory || "",
      description: fields.find(field => /^(问题描述|隐患描述)$/.test(field.label))?.text || record.problem || "",
      category: fields.find(field => /^(问题分类|问题类型|隐患类别|一级类别)$/.test(field.label))?.text || "",
      urgent: fields.some(field => /紧急/.test(field.label) && /^(是|紧急|重大隐患)$/.test(field.text)),
    };
  });
  return JSON.parse(JSON.stringify([...plain, ...process]));
}

async function initializeTeamSync() {
  const db = await openDB();
  const nativeDirect = Capacitor.getPlatform() === "android";
  const status = document.querySelector("#teamSyncStatus");
  const read = () => new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).get("feishu-direct-sync");
    request.onsuccess = () => resolve(request.result?.value);
    request.onerror = () => reject(request.error);
  });
  const write = value => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put({ key: "feishu-direct-sync", value });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  teamSync = await createTeamSync({ read, write, direct: true, getSubmitterName: () => localStorage.getItem("feishu-submit-name") || "", request: createDirectRequest(FeishuDirect),
    digest: async value => {
      if (nativeDirect) return (await FeishuDirect.digest({ value })).hash;
      const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
      return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, "0")).join("");
    },
    onStatus: value => {
      status.textContent = !value.connected ? "未连接，记录保存在本机"
        : value.lastError ? `待同步 ${value.pending} 条：${value.lastError}`
        : !value.online ? `离线，待同步 ${value.pending} 条`
        : value.running ? `正在同步，剩余 ${value.pending} 条`
        : value.pending ? `待同步 ${value.pending} 条` : "记录已同步";
      document.querySelector("#teamSyncIdentity").textContent = value.profile ? `${localStorage.getItem("feishu-submit-name") || "请填写提交姓名"}${value.lastSuccess ? ` · 最近同步 ${new Date(value.lastSuccess).toLocaleString()}` : ""}` : nativeDirect ? "管理员导入加密配置后直接连接飞书，不使用云函数。" : "网页端仅供本地预览；飞书直连请使用 Android App，网页不接收密钥。";
      document.querySelector("#teamSyncNowBtn").disabled = !value.connected || value.running;
    },
  });
  const nameInput = document.querySelector("#teamSyncName");
  nameInput.value = localStorage.getItem("feishu-submit-name") || "";
  document.querySelector("#teamSyncNameSave").addEventListener("click", async () => {
    try {
      const name = nameInput.value.trim();
      if (!name || name.length > 100) throw new Error("请填写 1–100 字的提交姓名");
      localStorage.setItem("feishu-submit-name", name);
      await teamSync.reconcile(collectTeamSyncRecords());
      showToast("姓名已保存，已有署名保持不变");
    } catch (error) { showToast(error.message); }
  });
  const importButton = document.querySelector("#teamSyncImportBtn");
  importButton.disabled = !nativeDirect;
  importButton.addEventListener("click", async () => {
    try {
      const result = await FeishuDirect.configure();
      if (result.cancelled) return;
      await teamSync.bindNative(result);
      await teamSync.reconcile(collectTeamSyncRecords());
      showToast("飞书直连已配置，联网后自动同步");
    } catch (error) { showToast(error.message); }
  });
  document.querySelector("#teamSyncNowBtn").addEventListener("click", () => teamSync.flush());
  await teamSync.bindNative(nativeDirect ? await FeishuDirect.status() : { connected: false });
  window.addEventListener("online", () => teamSync.flush());
  window.addEventListener("offline", () => teamSync.status());
  document.addEventListener("visibilitychange", () => { if (!document.hidden) teamSync.flush(); });
  await teamSync.reconcile(collectTeamSyncRecords());
  teamSync.flush();
}

function getErrorMessage(error) {
  return error?.message || error?.errorMessage || error?.code || String(error || "未知错误");
}

function createId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function replaceAllText(value, search, replacement) {
  return String(value).split(search).join(replacement);
}

function compactDateText() {
  return replaceAllText(new Date().toLocaleDateString("zh-CN"), "/", "");
}

function updateVoiceDiagnostics(patch = {}) {
  state.voiceDiagnostics = {
    ...state.voiceDiagnostics,
    ...patch,
    platform: Capacitor.isNativePlatform()
      ? getDeviceSummary()
      : `web / ${navigator.userAgent}`,
    system: "已禁用",
    browser: "已禁用",
    mode: state.speechMode,
  };

  voiceDiagnostic.hidden = !state.voiceDiagnosticVisible;
  if (state.voiceDiagnosticVisible) {
    voiceDiagnostic.innerHTML = `
      <div><strong>当前模式：</strong>${escapeHtml(state.voiceDiagnostics.mode || "未启用")}</div>
      <div><strong>离线识别：</strong>${escapeHtml(state.voiceDiagnostics.offline)}</div>
      ${state.voiceDiagnostics.deviceInfo ? `<div><strong>设备：</strong>${escapeHtml(state.voiceDiagnostics.deviceInfo)}</div>` : ""}
      ${state.voiceDiagnostics.memoryInfo ? `<div><strong>内存：</strong>${escapeHtml(state.voiceDiagnostics.memoryInfo)}</div>` : ""}
      <div><strong>系统/浏览器识别：</strong>已禁用，仅保留离线模型</div>
      ${state.voiceDiagnostics.lastError ? `<div><strong>最近错误：</strong>${escapeHtml(state.voiceDiagnostics.lastError)}</div>` : ""}
    `;
  }
}

function showVoiceDiagnostic() {
  state.voiceDiagnosticVisible = !state.voiceDiagnosticVisible;
  updateVoiceDiagnostics();
}

function normalizeCategoryList(value, defaults) {
  const merged = [...defaults, ...(Array.isArray(value) ? value : [])]
    .map((item) => String(item || "").trim())
    .filter(Boolean);
  return [...new Set(merged)];
}

function getUsedArchiveCategories(records = []) {
  return records
    .map((record) => String(record?.archiveCategory || "").trim())
    .filter(Boolean);
}

function normalizeArchiveCategoryList(value, records = []) {
  const usedCategories = getUsedArchiveCategories(records);
  const storedCategories = (Array.isArray(value) ? value : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .filter((item) => !LEGACY_ARCHIVE_CATEGORIES.includes(item) || usedCategories.includes(item));
  return [...new Set([...storedCategories, ...usedCategories])];
}

function renderSelectOptions(select, options, extraOptions = []) {
  select.innerHTML = [...extraOptions, ...options]
    .map((option) => `<option value="${escapeHtml(option.value ?? option)}">${escapeHtml(option.label ?? option)}</option>`)
    .join("");
}

function renderDatalistOptions(datalist, options) {
  datalist.innerHTML = options
    .map((option) => `<option value="${escapeHtml(option)}"></option>`)
    .join("");
}

function getIssueCategory(record) {
  return state.issueCategories.includes(record.category)
    ? record.category
    : state.issueCategories[0];
}

function getArchiveCategory(record) {
  const category = String(record?.archiveCategory || "").trim();
  return category || "未分类";
}

function renderCategoryControls() {
  const currentIssue = categorySelect.value || state.issueCategories[0];
  const currentArchive = archiveCategorySelect.value || state.archiveCategories[0] || "";
  const currentFilter = archivedCategoryFilter.value || "all";
  const currentProcessArchive = processArchiveCategorySelect.value || state.archiveCategories[0] || "";
  const currentProcessFilter = processArchivedCategoryFilter.value || "all";

  renderSelectOptions(categorySelect, state.issueCategories);
  renderSelectOptions(archiveCategorySelect, state.archiveCategories);
  renderSelectOptions(archivedCategoryFilter, state.archiveCategories, [
    { value: "all", label: "全部保存" },
  ]);
  renderSelectOptions(processArchiveCategorySelect, state.archiveCategories);
  renderSelectOptions(processArchivedCategoryFilter, state.archiveCategories, [
    { value: "all", label: "全部保存" },
  ]);

  categorySelect.value = state.issueCategories.includes(currentIssue) ? currentIssue : state.issueCategories[0];
  archiveCategorySelect.value = state.archiveCategories.includes(currentArchive) ? currentArchive : state.archiveCategories[0] || "";
  archivedCategoryFilter.value = currentFilter === "all" || state.archiveCategories.includes(currentFilter)
    ? currentFilter
    : "all";
  processArchiveCategorySelect.value = state.archiveCategories.includes(currentProcessArchive)
    ? currentProcessArchive
    : state.archiveCategories[0] || "";
  processArchivedCategoryFilter.value =
    currentProcessFilter === "all" || state.archiveCategories.includes(currentProcessFilter)
      ? currentProcessFilter
      : "all";
}

function renderProcessOptionControls() {
  const currentReference = processReferenceSelect.value;
  const currentRemark = processRemarkSelect.value;

  renderSelectOptions(processReferenceSelect, state.processReferenceOptions, [
    { value: "", label: "选择参考文件" },
  ]);
  renderSelectOptions(processRemarkSelect, state.processRemarkOptions, [
    { value: "", label: "选择备注" },
  ]);

  processReferenceSelect.value = state.processReferenceOptions.includes(currentReference) ? currentReference : "";
  processRemarkSelect.value = state.processRemarkOptions.includes(currentRemark) ? currentRemark : "";
}

function normalizeProcessField(field, index, legacyColumn = "") {
  const base = PROCESS_FIELD_DEFINITIONS.find((definition) => definition.key === field?.key);
  const type = field?.type || base?.type || "voice";
  const fallbackLabel = legacyColumn || base?.defaultColumn || field?.label || "自定义模块";
  const normalizedKey = field?.key || `custom_${type}_${Date.now()}_${index}`;
  return {
    key: normalizedKey,
    type,
    label: String(field?.label || fallbackLabel).trim() || fallbackLabel,
    displayName: String(field?.displayName || field?.label || fallbackLabel).trim() || fallbackLabel,
    enabled: field?.enabled !== false,
    order: Number(field?.order) || index + 1,
    options: Array.isArray(field?.options) ? field.options : [],
    defaultText: String(field?.defaultText || "").trim(),
    hint: String(field?.hint || "").trim(),
    width: Number(field?.width) || base?.width || (type === "image" ? 28 : 24),
  };
}

function syncPresetProcessFormat(format, preset) {
  const existingByKey = new Map((format.fields || []).map((field) => [field.key, field]));
  const presetFields = preset.fields.map((presetField, fieldIndex) => {
    const existing = existingByKey.get(presetField.key) || {};
    return normalizeProcessField(
      {
        ...existing,
        ...presetField,
        options: presetField.options || existing.options || [],
      },
      fieldIndex
    );
  });
  const customFields = (format.fields || [])
    .filter((field) =>
      !preset.fields.some((presetField) => presetField.key === field.key) &&
      !PROCESS_FIELD_DEFINITIONS.some((definition) => definition.key === field.key)
    )
    .map((field, index) => normalizeProcessField(field, presetFields.length + index));

  return {
    ...format,
    name: preset.name,
    title: preset.title || "",
    fields: [...presetFields, ...customFields],
  };
}

function normalizeProcessFormats(value) {
  const rawFormats = Array.isArray(value) && value.length ? value : DEFAULT_PROCESS_FORMATS;
  let formats = rawFormats.map((format, index) => {
    const columns = Array.isArray(format?.columns) ? format.columns : [];
    const rawFields =
      Array.isArray(format?.fields) && format.fields.length
        ? format.fields
        : PROCESS_FIELD_DEFINITIONS.map((definition, fieldIndex) => ({
            key: definition.key,
            type: definition.type,
            label: columns[fieldIndex] || definition.defaultColumn,
            enabled: definition.defaultEnabled,
            order: fieldIndex + 1,
          }));
    const fields = rawFields
      .filter((field) => !LEGACY_FIXED_PROCESS_FIELD_KEYS.has(field?.key))
      .map((field, fieldIndex) => normalizeProcessField(field, fieldIndex, columns[fieldIndex]))
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

    return {
      id: format?.id || `process-format-${index}-${Date.now()}`,
      name: String(format?.name || DEFAULT_PROCESS_FORMAT.name).trim() || DEFAULT_PROCESS_FORMAT.name,
      title: String(format?.title || "").trim(),
      customized: format?.customized === true,
      fields: fields.length ? fields : DEFAULT_PROCESS_FORMAT.fields.map((field, fieldIndex) => normalizeProcessField(field, fieldIndex)),
    };
  });

  formats = formats.map((format) => {
    const preset = DEFAULT_PROCESS_FORMATS.find((item) => item.id === format.id);
    return preset && !format.customized ? syncPresetProcessFormat(format, preset) : format;
  });

  [...DEFAULT_PROCESS_FORMATS].reverse().forEach((preset) => {
    if (!formats.some((format) => format.id === preset.id)) {
      formats.unshift({
        ...preset,
        columns: Array.isArray(preset.columns) ? [...preset.columns] : preset.fields.map((field) => field.label),
        fields: preset.fields.map((field, fieldIndex) => normalizeProcessField(field, fieldIndex)),
      });
    }
  });

  const presetOrder = new Map(DEFAULT_PROCESS_FORMATS.map((format, index) => [format.id, index]));
  formats.sort((a, b) => {
    const aOrder = presetOrder.has(a.id) ? presetOrder.get(a.id) : Number.MAX_SAFE_INTEGER;
    const bOrder = presetOrder.has(b.id) ? presetOrder.get(b.id) : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    return 0;
  });

  return formats;
}

function getActiveProcessFormat() {
  return (
    state.processFormats.find((format) => format.id === state.activeProcessFormatId) ||
    state.processFormats[0] ||
    DEFAULT_PROCESS_FORMAT
  );
}

function cloneProcessFormat(format) {
  return {
    ...format,
    fields: (format.fields || []).map((field) => ({
      ...field,
      options: Array.isArray(field.options) ? [...field.options] : [],
    })),
  };
}

function getProcessFormFormat() {
  return state.editingProcessFormat || getActiveProcessFormat();
}

function getProcessOptionDefaultText(field) {
  if (field?.defaultText) {
    return field.defaultText;
  }
  return Array.isArray(field?.options) ? field.options[0] || "" : "";
}

function getProcessOptionMemoryKey(formatId, fieldKey) {
  return `${formatId || DEFAULT_PROCESS_FORMAT.id}:${fieldKey}`;
}

function shouldRememberProcessOption(formatId, fieldKey) {
  return (
    (formatId === NEW_PRODUCT_TRIAL_FORMAT.id && fieldKey === "custom_new_product_issue_type") ||
    (formatId === DEFAULT_PROCESS_FORMAT.id && fieldKey === "custom_process_factory")
  );
}

function rememberLastProcessOption(formatId, fieldKey, value) {
  if (!shouldRememberProcessOption(formatId, fieldKey)) {
    return;
  }
  const option = String(value || "").trim();
  if (!option) {
    return;
  }
  state.lastProcessOptionValues[getProcessOptionMemoryKey(formatId, fieldKey)] = option;
}

function getRememberedProcessOptionText(format, field) {
  const remembered = state.lastProcessOptionValues[getProcessOptionMemoryKey(format?.id, field?.key)];
  const options = Array.isArray(field?.options) ? field.options : [];
  if (remembered && (!options.length || options.includes(remembered))) {
    return remembered;
  }
  return "";
}

function renderProcessFormatControls() {
  const activeFormat = getActiveProcessFormat();
  renderTemplateHome();
  const formatOptions = state.processFormats.map((format) => ({ value: format.id, label: format.name }));
  renderSelectOptions(processQuickFormatSelect, formatOptions);
  processQuickFormatSelect.value = activeFormat.id;
  renderSelectOptions(
    processFormatSelect,
    formatOptions
  );
  processFormatSelect.value = activeFormat.id;
  processFormatNameInput.value = activeFormat.name;
  processFormatModules.innerHTML = activeFormat.fields.map((field, index) => {
    const definition = getProcessFieldDefinition(field);
    return `
      <div class="format-module-row" data-process-format-field="${field.key}" data-format-field-type="${definition.type}">
        <label class="urgent-toggle">
          <input type="checkbox" data-format-field-enabled="${field.key}" ${field.enabled ? "checked" : ""} />
          <span>${escapeHtml(field.label || definition.label)}</span>
        </label>
        <div class="module-hint" aria-label="${escapeHtml(definition.hint)}">${renderModuleFeatureIcons(definition.type)}</div>
        <label class="field-control">
          <span>导出顺序</span>
          <input class="text-line-input" type="number" min="1" data-format-field-order="${field.key}" value="${escapeHtml(String(field.order || index + 1))}" />
        </label>
        <label class="field-control">
          <span>Excel 列名</span>
          <input class="text-line-input" data-format-field-label="${field.key}" value="${escapeHtml(field.label || definition.defaultColumn)}" />
        </label>
        <button class="text-btn danger-text" type="button" data-delete-format-field="${field.key}">删除模块</button>
      </div>
      `
  }).join("");
  applyProcessFormatFeatures(activeFormat);
}

function renderModuleFeatureIcons(type) {
  const iconMap = {
    voice: [
      { icon: MIC_ICON, label: "离线语音识别" },
    ],
    image: [
      { icon: "📷", label: "拍照和导入图片" },
    ],
    option: [
      { icon: "☰", label: "预存选项" },
    ],
    sequence: [
      { icon: "#", label: "自动序号" },
    ],
  };
  return (iconMap[type] || [{ icon: "□", label: "自定义列" }])
    .map((item) => `<span class="module-icon-chip" title="${escapeHtml(item.label)}">${item.icon}</span>`)
    .join("");
}

function renderTemplateHome() {
  if (!templateList || !state.processFormats.length) {
    return;
  }

  templateList.innerHTML = state.processFormats.map((format) => {
    const activeCount = state.processRecords.filter(
      (record) => getRecordFormatId(record) === format.id && !record.archivedAt
    ).length;
    const archivedCount = state.processRecords.filter(
      (record) => getRecordFormatId(record) === format.id && record.archivedAt
    ).length;
    return `
      <article class="template-card ${format.id === state.activeProcessFormatId ? "is-current" : ""}">
        <div>
          <strong>${escapeHtml(format.name)}</strong>
          <div class="template-card__meta">
            <span>${activeCount} 条记录</span>
            <span>${archivedCount} 条存档</span>
          </div>
        </div>
        <button class="primary-btn compact-btn" type="button" data-open-template="${format.id}">进入</button>
      </article>
    `;
  }).join("");
}

function getProcessFieldDefinition(fieldOrKey) {
  const key = typeof fieldOrKey === "string" ? fieldOrKey : fieldOrKey.key;
  const field = typeof fieldOrKey === "string" ? null : fieldOrKey;
  const base = PROCESS_FIELD_DEFINITIONS.find((definition) => definition.key === key);
  if (base) {
    return { ...base, width: Number(field?.width) || base.width };
  }
  const type = field?.type || "voice";
  const typeLabel = type === "image" ? "图片模块" : type === "option" ? "预存选项模块" : "语音输入模块";
  const hint = type === "image" ? "拍照 + 导入本地图片" : type === "option" ? "可提前保存常用选项" : "文字输入 + 离线语音识别";
  return { key, type, label: typeLabel, defaultColumn: field?.label || typeLabel, hint, width: Number(field?.width) || (type === "image" ? 28 : 24), defaultEnabled: true };
}

function applyProcessFormatFeatures(format = getProcessFormFormat()) {
  processComposerCard.dataset.templateId = format.id || "";
  const enabledKeys = getEnabledProcessFields(format).map((field) => field.key);
  const enableProblem = enabledKeys.includes("problem");
  const enableContent = enabledKeys.includes("content");
  const enableReference = enabledKeys.includes("reference");
  const enableRemark = enabledKeys.includes("remark");
  const enableImages = enabledKeys.includes("images");

  processProblemSection.hidden = !enableProblem;
  processContentSection.hidden = !enableContent;
  processReferenceSection.hidden = !enableReference;
  processRemarkSection.hidden = !enableRemark;
  processImageSection.hidden = !enableImages;
  processCameraBtn.hidden = !enableImages;
  processLocalImageBtn.hidden = true;
  const getFieldLabel = (key, fallback) => { const field = format.fields.find(field => field.key === key); return field?.displayName || field?.label || fallback; };
  const getFieldOrder = (key) => Number(format.fields.find((field) => field.key === key)?.order) || 999;
  processProblemSection.style.order = getFieldOrder("problem");
  processContentSection.style.order = getFieldOrder("content");
  processReferenceSection.style.order = getFieldOrder("reference");
  processRemarkSection.style.order = getFieldOrder("remark");
  processImageSection.style.order = getFieldOrder("images");
  processProblemInput.placeholder = `请输入：${getFieldLabel("problem", "问题描述")}`;
  processContentInput.placeholder = `请输入：${getFieldLabel("content", "工艺内容")}`;
  processReferenceInput.placeholder = `${getFieldLabel("reference", "参考文件")}，也可手动输入`;
  processRemarkInput.placeholder = getFieldLabel("remark", "备注");
  processVoiceBtn.setAttribute("aria-label", `语音输入${getFieldLabel("problem", "问题描述")}`);
  processContentVoiceBtn.setAttribute("aria-label", `语音输入${getFieldLabel("content", "工艺内容")}`);
  processVoiceBtnLabel.innerHTML = MIC_ICON;
  processContentVoiceBtnLabel.innerHTML = MIC_ICON;
  processImageSection.querySelector(".field-title").textContent = getFieldLabel("images", "异常图片");
  renderCustomProcessModules(format);
  reorderProcessComposerFields(format);
}

function renderCustomProcessModules(format = getProcessFormFormat()) {
  const customFields = getEnabledProcessFields(format).filter(
    (field) => !PROCESS_FIELD_DEFINITIONS.some((definition) => definition.key === field.key)
  );
  processComposerCard
    .querySelectorAll("[data-custom-module]")
    .forEach((element) => {
      if (element.parentElement !== customProcessModuleSections) {
        element.remove();
      }
    });
  customProcessModuleSections.innerHTML = customFields.map((field) => {
    const value = state.currentProcessCustom[field.key] || {};
    if (field.type === "image") {
      const images = Array.isArray(value.images) ? value.images : [];
      return `
        <section class="custom-module-card" style="order:${Number(field.order) || 999}" data-custom-module="${field.key}" data-custom-module-type="image">
          <div class="field-title">${escapeHtml(field.displayName || field.label)}</div>
          <div class="process-image-line custom-image-line">
            <div class="photo-grid">
              ${images.map((image, index) => `
                <article class="photo-item">
                  <img src="${image}" alt="${escapeHtml(field.displayName || field.label)} ${index + 1}" />
                  <div class="photo-item__actions">
                    <button data-custom-image-edit="${field.key}" data-custom-image-index="${index}">标注</button>
                    <button data-custom-image-remove="${field.key}" data-custom-image-index="${index}">删除</button>
                  </div>
                </article>
              `).join("")}
              <button class="add-photo-card" type="button" data-custom-image-import="${field.key}"><strong>+</strong><span>导入图片</span></button>
            </div>
            <button class="secondary-btn" type="button" data-custom-image-camera="${field.key}">拍照</button>
          </div>
          <input type="file" accept="image/*" multiple hidden data-custom-image-input="${field.key}" />
        </section>
      `;
    }
    if (field.type === "option") {
      const options = Array.isArray(field.options) ? field.options : [];
      const rememberedText = (
        shouldRememberProcessOption(format.id, field.key)
          ? getRememberedProcessOptionText(format, field)
          : ""
      );
      const selectedText = value.text || rememberedText;
      if (rememberedText && !value.text) {
        state.currentProcessCustom[field.key] = { ...value, text: rememberedText };
      }
      return `
        <section class="custom-module-card" style="order:${Number(field.order) || 999}" data-custom-module="${field.key}" data-custom-module-type="option">
          <div class="field-title">${escapeHtml(field.displayName || field.label)}</div>
          <div class="option-field">
            <select class="select-input" data-custom-option-select="${field.key}">
              <option value="" ${selectedText ? "" : "selected"}>请选择</option>
              ${options.map((option) => `<option value="${escapeHtml(option)}" ${selectedText === option ? "selected" : ""}>${escapeHtml(option)}</option>`).join("")}
            </select>
            <input class="text-line-input" data-custom-input="${field.key}" value="${escapeHtml(selectedText)}" placeholder="${escapeHtml(field.displayName || field.label)}" />
            <div class="option-inline-actions">
              <button class="option-icon-btn" type="button" data-custom-option-save="${field.key}" aria-label="保存常用">+</button>
              <button class="option-icon-btn option-icon-btn--danger" type="button" data-custom-option-delete="${field.key}" aria-label="删除常用">×</button>
            </div>
          </div>
        </section>
      `;
    }
    const voicePlaceholder = field.hint || `请输入：${field.displayName || field.label}`;
    return `
      <section class="custom-module-card voice-field-compact" style="order:${Number(field.order) || 999}" data-custom-module="${field.key}" data-custom-module-type="voice">
        <div class="field-title">${escapeHtml(field.displayName || field.label)}</div>
        <textarea class="text-input compact-text-input" data-custom-input="${field.key}" placeholder="${escapeHtml(voicePlaceholder)}">${escapeHtml(value.text || "")}</textarea>
        <button class="voice-btn voice-btn--secondary voice-icon-btn" type="button" data-custom-voice="${field.key}" aria-label="语音输入${escapeHtml(field.displayName || field.label)}">${MIC_ICON}</button>
      </section>
    `;
  }).join("");
}

function reorderProcessComposerFields(format = getProcessFormFormat()) {
  const submitActions = processComposerCard.querySelector(".process-submit-actions");
  const fixedSections = [
    ["problem", processProblemSection],
    ["content", processContentSection],
    ["reference", processReferenceSection],
    ["remark", processRemarkSection],
    ["images", processImageSection],
  ];
  const fieldOrder = new Map(getEnabledProcessFields(format).map((field) => [field.key, Number(field.order) || 999]));
  const customSections = [...customProcessModuleSections.querySelectorAll("[data-custom-module]")];
  [...fixedSections.map(([key, element]) => ({ key, element })), ...customSections.map((element) => ({
    key: element.dataset.customModule,
    element,
  }))]
    .filter(({ element }) => element && !element.hidden)
    .sort((a, b) => (fieldOrder.get(a.key) || 999) - (fieldOrder.get(b.key) || 999))
    .forEach(({ element }) => processComposerCard.insertBefore(element, submitActions));
}

function getEnabledProcessFields(format = getActiveProcessFormat()) {
  const fields = Array.isArray(format.fields) ? format.fields : DEFAULT_PROCESS_FORMAT.fields;
  return fields
    .filter((field) => field.enabled !== false)
    .sort((a, b) => (Number(a.order) || 999) - (Number(b.order) || 999));
}

function isProcessFieldEnabled(key, format = getActiveProcessFormat()) {
  return getEnabledProcessFields(format).some((field) => field.key === key);
}

function getRecordFormatId(record) {
  return record.formatId || record.formatSnapshot?.id || DEFAULT_PROCESS_FORMAT.id;
}

function getVisibleProcessRecords({ archived = false } = {}) {
  const activeFormatId = state.activeProcessFormatId || getActiveProcessFormat().id;
  return state.processRecords.filter(
    (record) => getRecordFormatId(record) === activeFormatId && Boolean(record.archivedAt) === archived
  );
}

function renderRecordTags(record, { archived = false } = {}) {
  const tags = [`<span class="record-tag">${escapeHtml(getIssueCategory(record))}</span>`];

  if (record.isUrgent) {
    tags.push(`<span class="record-tag record-tag--urgent">紧急</span>`);
  }

  if (archived) {
    tags.push(`<span class="record-tag record-tag--archive">${escapeHtml(getArchiveCategory(record))}</span>`);
  }

  return `<div class="record-tags">${tags.join("")}</div>`;
}

function renderProcessTags(record, { archived = false } = {}) {
  const tags = [];

  if (record.remark) {
    tags.push(`<span class="record-tag record-tag--archive">${escapeHtml(record.remark)}</span>`);
  }

  if (archived) {
    tags.push(`<span class="record-tag">${escapeHtml(getArchiveCategory(record))}</span>`);
  }

  return tags.length ? `<div class="record-tags">${tags.join("")}</div>` : "";
}

function setComposerEditingMode(recordId = null) {
  state.editingRecordId = recordId;
  const isEditing = Boolean(recordId);
  addRowBtn.textContent = isEditing ? "保存修改" : "添加到记录列表";
  cancelEditRowBtn.hidden = !isEditing;
  composerSummary.textContent = isEditing ? "正在修改已保存的记录。" : composerSummary.textContent;
}

function resetComposer() {
  textInput.value = "";
  urgentInput.checked = false;
  state.currentImages = [];
  setComposerEditingMode(null);
  renderPhotoGrid();
  updateComposerSummary();
}

function editRecord(id) {
  const record = state.records.find((item) => item.id === id);
  if (!record) {
    showToast("没有找到这条记录");
    return;
  }

  textInput.value = record.text || "";
  categorySelect.value = getIssueCategory(record);
  urgentInput.checked = Boolean(record.isUrgent);
  state.currentImages = [...(record.images || [])];
  setComposerEditingMode(record.id);
  renderPhotoGrid();
  updateComposerSummary();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function addCustomCategory(type) {
  const isArchive = type === "archive";
  const label = isArchive ? "保存分类" : "问题分类";
  const input = await requestTextInput(`新增${label}`, `请输入新的${label}`);
  const category = String(input || "").trim();

  if (!category) {
    return;
  }

  const target = isArchive ? state.archiveCategories : state.issueCategories;
  if (target.includes(category)) {
    showToast(`${label}已存在`);
    return;
  }

  target.push(category);
  renderCategoryControls();
  if (isArchive) {
    archiveCategorySelect.value = category;
    processArchiveCategorySelect.value = category;
  } else {
    categorySelect.value = category;
  }
  renderRecords();
  renderProcessRecords();
  await persistRecords();
  showToast(`已添加${label}`);
}

function rememberProcessOption(type, value) {
  const option = String(value || "").trim();
  if (!option) {
    return false;
  }

  const key = type === "remark" ? "processRemarkOptions" : "processReferenceOptions";
  if (state[key].includes(option)) {
    return false;
  }

  state[key].push(option);
  state[key] = normalizeCategoryList(state[key], []);
  renderProcessOptionControls();
  return true;
}

async function saveProcessOption(type) {
  const input = type === "remark" ? processRemarkInput : processReferenceInput;
  const select = type === "remark" ? processRemarkSelect : processReferenceSelect;
  const label = type === "remark" ? "备注" : "参考文件";
  const saved = rememberProcessOption(type, input.value);

  if (!String(input.value || "").trim()) {
    showToast(`请先输入${label}内容`);
    return;
  }

  if (!saved) {
    showToast(`${label}常用项已存在`);
    return;
  }

  select.value = input.value.trim();
  await persistRecords();
  showToast(`已保存${label}常用项`);
}

async function deleteProcessOption(type) {
  const key = type === "remark" ? "processRemarkOptions" : "processReferenceOptions";
  const select = type === "remark" ? processRemarkSelect : processReferenceSelect;
  const input = type === "remark" ? processRemarkInput : processReferenceInput;
  const label = type === "remark" ? "备注" : "参考文件";
  const option = select.value;

  if (!option) {
    showToast(`请先选择要删除的${label}常用项`);
    return;
  }

  if (!window.confirm(`确定删除这个${label}常用项吗？\n${option}`)) {
    return;
  }

  state[key] = state[key].filter((item) => item !== option);
  select.value = "";
  if (input.value.trim() === option) {
    input.value = "";
  }
  renderProcessOptionControls();
  await persistRecords();
  showToast(`已删除${label}常用项`);
}

function collectProcessFormatFromEditor() {
  const activeFormat = getActiveProcessFormat();
  const fields = [...processFormatModules.querySelectorAll("[data-process-format-field]")].map((row, index) => {
    const key = row.dataset.processFormatField;
    const existing = activeFormat.fields.find((field) => field.key === key) || {};
    const definition = getProcessFieldDefinition(existing.key ? existing : { key, type: row.dataset.formatFieldType });
    return {
      key,
      type: definition.type,
      label: row.querySelector(`[data-format-field-label="${key}"]`)?.value.trim() || definition.defaultColumn,
      enabled: Boolean(row.querySelector(`[data-format-field-enabled="${key}"]`)?.checked),
      order: Number(row.querySelector(`[data-format-field-order="${key}"]`)?.value) || index + 1,
      options: Array.isArray(existing.options) ? [...existing.options] : [],
      defaultText: existing.defaultText || "",
      hint: existing.hint || "",
      width: Number(existing.width) || definition.width,
    };
  });

  return {
    ...activeFormat,
    name: processFormatNameInput.value.trim() || activeFormat.name || "未命名格式",
    title: "",
    fields,
  };
}

async function saveProcessFormat() {
  const activeFormat = getActiveProcessFormat();
  const payload = collectProcessFormatFromEditor();
  const fields = payload.fields;

  if (!fields.some((field) => field.enabled)) {
    showToast("请至少启用一个模块");
    return;
  }

  state.processFormats = state.processFormats.map((format) =>
    format.id === activeFormat.id ? payload : format
  );
  state.activeProcessFormatId = payload.id;
  if (!state.editingProcessId) {
    applyProcessFormatFeatures(payload);
  }
  renderProcessFormatControls();
  renderProcessRecords();
  await persistRecords();
  showToast("格式模板已保存");
}

function createProcessFormatSharePayload(format) {
  return {
    kind: "voice-photo-process-template",
    version: 1,
    template: {
      name: String(format?.name || "未命名格式").trim() || "未命名格式",
      title: String(format?.title || "").trim(),
      fields: (format?.fields || []).map((field) => ({
        key: field.key,
        type: field.type,
        label: field.label,
        displayName: field.displayName || field.label,
        enabled: field.enabled !== false,
        order: Number(field.order) || 1,
        options: Array.isArray(field.options) ? [...field.options] : [],
        defaultText: field.defaultText || "",
        hint: field.hint || "",
        width: Number(field.width) || 24,
      })),
    },
  };
}

function normalizeImportedProcessFormat(payload) {
  const template = payload?.template || payload?.format || payload;
  if (!template || !Array.isArray(template.fields) || !template.fields.length) {
    throw new Error("模板文件中没有有效模块");
  }

  const supportedTypes = new Set(["sequence", "voice", "image", "option"]);
  const sharedKeys = new Set(["sequence", "problem", "content", "images"]);
  const usedKeys = new Set();
  const fields = template.fields.map((field, index) => {
    const type = supportedTypes.has(field?.type) ? field.type : "voice";
    let key = sharedKeys.has(field?.key) && !usedKeys.has(field.key)
      ? field.key
      : `custom_import_${createId()}_${index}`;
    while (usedKeys.has(key)) {
      key = `custom_import_${createId()}_${index}`;
    }
    usedKeys.add(key);
    return normalizeProcessField({
      ...field,
      key,
      type,
      label: String(field?.label || "").trim() || `${type === "image" ? "图片" : type === "option" ? "选项" : "描述"}${index + 1}`,
      order: Number(field?.order) || index + 1,
      enabled: field?.enabled !== false,
      options: Array.isArray(field?.options) ? field.options : [],
    }, index);
  }).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));

  if (!fields.some((field) => field.enabled)) {
    fields[0].enabled = true;
  }

  const sourceName = String(template.name || "导入模板").trim() || "导入模板";
  let name = sourceName;
  let suffix = 2;
  while (state.processFormats.some((format) => format.name === name)) {
    name = `${sourceName}（${suffix}）`;
    suffix += 1;
  }

  return {
    id: createId(),
    name,
    title: String(template.title || "").trim(),
    fields,
  };
}

async function shareProcessFormat() {
  const format = cloneProcessFormat(collectProcessFormatFromEditor());
  const payload = createProcessFormatSharePayload(format);
  const json = JSON.stringify(payload, null, 2);
  const safeName = String(format.name || "模板")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_") || "模板";
  const filename = `${safeName}.template.json`;

  try {
    if (Capacitor.isNativePlatform()) {
      const fileResult = await saveNativeFile({
        filename,
        data: arrayBufferToBase64(new TextEncoder().encode(json).buffer),
        title: `分享${format.name}模板`,
      });
      const shareSupport = await Share.canShare().catch(() => ({ value: false }));
      if (shareSupport.value && fileResult?.openUri) {
        await Share.share({
          title: `分享${format.name}模板`,
          dialogTitle: "分享模板",
          text: `语音记录表模板：${format.name}`,
          files: [fileResult.openUri],
          mimeType: "application/json",
        });
        showToast("模板已生成并弹出分享");
        return;
      }
      showToast(`模板已保存到 ${APP_EXPORT_DIR}`);
      return;
    }

    const templateFile = new File([json], filename, {
      type: "application/json;charset=utf-8",
    });
    const browserCanShareFile =
      typeof navigator.share === "function" &&
      (typeof navigator.canShare !== "function" || navigator.canShare({ files: [templateFile] }));
    if (browserCanShareFile) {
      await navigator.share({
        title: `分享${format.name}模板`,
        text: `语音记录表模板：${format.name}`,
        files: [templateFile],
      });
      showToast("模板已生成并弹出分享");
      return;
    }

    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    showToast("模板文件已下载");
  } catch (error) {
    if (!isCancelError(getErrorMessage(error))) {
      showToast(`分享模板失败：${getErrorMessage(error)}`);
    }
  }
}

async function importProcessFormatFile(file) {
  if (!file) {
    return;
  }
  try {
    const payload = JSON.parse(await file.text());
    const importedFormat = normalizeImportedProcessFormat(payload);
    state.processFormats.push(importedFormat);
    state.activeProcessFormatId = importedFormat.id;
    renderProcessFormatControls();
    renderTemplateHome();
    await persistRecords();
    showToast(`已导入模板：${importedFormat.name}`);
  } catch (error) {
    showToast(`导入模板失败：${getErrorMessage(error)}`);
  } finally {
    processFormatImportInput.value = "";
  }
}

async function createProcessFormat() {
  const newFormat = {
    ...DEFAULT_PROCESS_FORMAT,
    id: createId(),
    name: "新格式",
    fields: getActiveProcessFormat().fields.map((field) => ({ ...field, options: [...(field.options || [])] })),
    title: "",
  };
  state.processFormats.push(newFormat);
  state.activeProcessFormatId = newFormat.id;
  renderProcessFormatControls();
  renderTemplateHome();
  await persistRecords();
  showToast("已新建格式模板");
}

async function deleteProcessFormat() {
  const activeFormat = getActiveProcessFormat();
  if (state.processFormats.length <= 1 || activeFormat.id === DEFAULT_PROCESS_FORMAT.id) {
    showToast("默认格式不能删除");
    return;
  }

  if (!window.confirm(`确定删除格式模板“${activeFormat.name}”吗？`)) {
    return;
  }

  state.processFormats = state.processFormats.filter((format) => format.id !== activeFormat.id);
  state.activeProcessFormatId = state.processFormats[0]?.id || DEFAULT_PROCESS_FORMAT.id;
  renderProcessFormatControls();
  renderProcessRecords();
  await persistRecords();
  showToast("格式模板已删除");
}

async function addProcessModule(type) {
  const activeFormat = getActiveProcessFormat();
  const typeLabel = type === "image" ? "图片模块" : type === "option" ? "预存选项模块" : "语音输入模块";
  const defaultColumn = type === "image" ? "图片" : type === "option" ? "选项" : "描述";
  const sameTypeCount = activeFormat.fields.filter((field) => field.type === type).length + 1;
  const columnName = await requestTextInput("新增模块列名", `${defaultColumn}${sameTypeCount}`);
  const label = columnName.trim();
  if (!label) {
    showToast("列名不能为空");
    return;
  }
  const newField = {
    key: `custom_${type}_${createId()}`,
    type,
    label,
    enabled: true,
    order: activeFormat.fields.length + 1,
    options: [],
  };
  state.processFormats = state.processFormats.map((format) =>
    format.id === activeFormat.id ? { ...format, fields: [...format.fields, newField] } : format
  );
  applyProcessFormatFeatures({ ...activeFormat, fields: [...activeFormat.fields, newField] });
  renderProcessFormatControls();
  renderProcessRecords();
  await persistRecords();
  showToast(`已添加${typeLabel}：${label}`);
}

async function deleteProcessModule(fieldKey) {
  const activeFormat = getActiveProcessFormat();
  const field = activeFormat.fields.find((item) => item.key === fieldKey);
  if (!field) {
    return;
  }
  if (activeFormat.fields.length <= 1) {
    showToast("至少保留一个模块");
    return;
  }
  if (!window.confirm(`确定删除模块“${field.label}”吗？`)) {
    return;
  }
  state.processFormats = state.processFormats.map((format) =>
    format.id === activeFormat.id
      ? { ...format, fields: format.fields.filter((item) => item.key !== fieldKey) }
      : format
  );
  delete state.currentProcessCustom[fieldKey];
  applyProcessFormatFeatures({
    ...activeFormat,
    fields: activeFormat.fields.filter((item) => item.key !== fieldKey),
  });
  renderProcessFormatControls();
  renderProcessRecords();
  await persistRecords();
  showToast("模块已删除");
}

async function updateCustomFieldOption(fieldKey, value, action) {
  const option = String(value || "").trim();
  if (!option) {
    showToast(action === "save" ? "请先输入选项内容" : "请先选择要删除的选项");
    return;
  }
  const activeFormat = getActiveProcessFormat();
  state.processFormats = state.processFormats.map((format) => {
    if (format.id !== activeFormat.id) {
      return format;
    }
    return {
      ...format,
      fields: format.fields.map((field) => {
        if (field.key !== fieldKey) {
          return field;
        }
        const options = Array.isArray(field.options) ? field.options : [];
        return {
          ...field,
          options:
            action === "save"
              ? [...new Set([...options, option])]
              : options.filter((item) => item !== option),
        };
      }),
    };
  });
  renderProcessFormatControls();
  await persistRecords();
  showToast(action === "save" ? "已保存常用选项" : "已删除常用选项");
}

function applyProcessOption(type) {
  const select = type === "remark" ? processRemarkSelect : processReferenceSelect;
  const input = type === "remark" ? processRemarkInput : processReferenceInput;
  if (select.value) {
    input.value = select.value;
  }
}

function setVoiceButtonRecordingState(isRecording) {
  state.isRecognizing = isRecording;
  const target = state.recognitionTarget || "record";
  voiceBtn.classList.toggle("is-recording", isRecording && target === "record");
  processVoiceBtn.classList.toggle("is-recording", isRecording && target === "process");
  processContentVoiceBtn.classList.toggle("is-recording", isRecording && target === "processContent");

  // 自定义模块的语音按钮
  const customKey = target.startsWith("custom:") ? target.slice("custom:".length) : null;
  processComposerCard.querySelectorAll("[data-custom-voice]").forEach((button) => {
    button.classList.toggle("is-recording", isRecording && button.dataset.customVoice === customKey);
    if (isRecording) {
      button.innerHTML = button.dataset.customVoice === customKey
        ? `<span class="voice-stop-icon">■</span>`
        : MIC_ICON;
    } else {
      button.innerHTML = MIC_ICON;
    }
  });

  voiceBtn.disabled = isRecording && target !== "record";
  processVoiceBtn.disabled = state.speechMode === "offline-native" && isRecording && target !== "process";
  processContentVoiceBtn.disabled = state.speechMode === "offline-native" && isRecording && target !== "processContent";
  voiceBtnLabel.innerHTML = isRecording && target === "record"
    ? `<span class="recording-dot"></span> 点击结束离线识别`
    : "点击开始语音输入";
  processVoiceBtnLabel.innerHTML = isRecording && target === "process"
    ? `<span class="voice-stop-icon">■</span>`
    : MIC_ICON;
  processContentVoiceBtnLabel.innerHTML =
    isRecording && target === "processContent"
      ? `<span class="voice-stop-icon">■</span>`
      : MIC_ICON;
}

function setSpeechMode(mode, statusText) {
  state.speechMode = mode;
  if (statusText) {
    voiceStatus.textContent = statusText;
  }
  updateVoiceDiagnostics();
}

function appendRecognizedText(baseText, transcript) {
  const cleanTranscript = String(transcript || "").trim();
  if (!cleanTranscript) {
    return baseText;
  }

  if (!String(baseText || "").trim()) {
    return cleanTranscript;
  }

  const normalizedBase = String(baseText).replace(/\s+$/, "");
  return `${normalizedBase}\n${cleanTranscript}`;
}

function buildDefaultExportName() {
  return `本地记录_${compactDateText()}`;
}

function requestExportFilename() {
  const defaultName = buildDefaultExportName();
  const input = window.prompt("请输入导出的 Excel 文件名", defaultName);
  if (input === null) {
    return null;
  }

  const sanitized = input
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\.xlsx$/i, "");

  return sanitized || defaultName;
}

async function loadExportDependencies() {
  if (!exportDependenciesPromise) {
    exportDependenciesPromise = Promise.all([import("exceljs"), import("file-saver")]).then(
      ([exceljsModule, fileSaverModule]) => ({
        ExcelJS: exceljsModule.default,
        saveAs: fileSaverModule.saveAs,
      })
    );
  }
  return exportDependenciesPromise;
}

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    const chunk = bytes.subarray(index, index + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function nativeFileExists(path, directory) {
  try {
    await Filesystem.stat({ path, directory });
    return true;
  } catch {
    return false;
  }
}

async function getAvailableNativeFilename(filename) {
  const extensionIndex = filename.lastIndexOf(".");
  const baseName = extensionIndex > 0 ? filename.slice(0, extensionIndex) : filename;
  const extension = extensionIndex > 0 ? filename.slice(extensionIndex) : "";

  for (let suffix = 0; suffix < 10000; suffix += 1) {
    const candidate = suffix === 0 ? filename : `${baseName} (${suffix})${extension}`;
    const documentPath = `${APP_EXPORT_DIR}/${candidate}`;
    if (!(await nativeFileExists(documentPath, Directory.Documents))) {
      return candidate;
    }
  }

  return `${baseName} (${Date.now()})${extension}`;
}

async function saveNativeFile({ filename, data, encoding, title }) {
  await Filesystem.mkdir({
    path: APP_EXPORT_DIR,
    directory: Directory.Documents,
    recursive: true,
  }).catch(() => {});

  await Filesystem.mkdir({
    path: "exports",
    directory: Directory.Cache,
    recursive: true,
  }).catch(() => {});

  const availableFilename = await getAvailableNativeFilename(filename);
  const documentPath = `${APP_EXPORT_DIR}/${availableFilename}`;
  const sharePath = `exports/${availableFilename}`;
  const writeOptions = {
    path: documentPath,
    data,
    directory: Directory.Documents,
    recursive: true,
  };

  if (encoding) {
    writeOptions.encoding = encoding;
  }

  await Filesystem.writeFile(writeOptions);
  await Filesystem.writeFile({
    path: sharePath,
    data,
    directory: Directory.Cache,
    recursive: true,
    ...(encoding ? { encoding } : {}),
  });

  const shareFile = await Filesystem.getUri({
    path: sharePath,
    directory: Directory.Cache,
  });

  const documentFile = await Filesystem.getUri({
    path: documentPath,
    directory: Directory.Documents,
  });
  return {
    filename: availableFilename,
    documentUri: documentFile.uri || documentPath,
    openUri: shareFile.uri || sharePath,
  };
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (state.db) {
      resolve(state.db);
      return;
    }
    const request = window.indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = (event) => {
      state.db = event.target.result;
      resolve(state.db);
    };
    request.onerror = () => reject(request.error);
  });
}

async function persistRecords() {
  const db = await openDB();
  let syncSnapshot = null;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    if (recordsLoaded && teamSync) syncSnapshot = collectTeamSyncRecords();
    tx.objectStore(STORE_NAME).put({
      key: STORAGE_KEY,
      updatedAt: Date.now(),
      records: state.records,
      processRecords: state.processRecords,
      processTrash: state.processTrash,
      issueCategories: state.issueCategories,
      archiveCategories: state.archiveCategories,
      processReferenceOptions: state.processReferenceOptions,
      processRemarkOptions: state.processRemarkOptions,
      processFormats: state.processFormats,
      activeProcessFormatId: state.activeProcessFormatId,
      lastProcessOptionValues: state.lastProcessOptionValues,
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  if (syncSnapshot) {
    teamSync.reconcile(syncSnapshot).catch(() => {
      document.querySelector("#teamSyncStatus").textContent = "本地已保存，同步队列写入失败，请释放空间后重新打开 App";
    });
  }
}

async function loadRecords() {
  const db = await openDB();
  const payload = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(STORAGE_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  state.records = Array.isArray(payload?.records) ? payload.records : [];
  state.processRecords = Array.isArray(payload?.processRecords) ? payload.processRecords : [];
  const loadedProcessTrash = Array.isArray(payload?.processTrash) ? payload.processTrash : [];
  const trashExpiryCutoff = Date.now() - PROCESS_TRASH_RETENTION_MS;
  state.processTrash = loadedProcessTrash.filter((record) => !record.deletedAt || record.deletedAt > trashExpiryCutoff);
  const expiredTrashCount = loadedProcessTrash.length - state.processTrash.length;
  state.issueCategories = normalizeCategoryList(payload?.issueCategories, DEFAULT_ISSUE_CATEGORIES);
  state.archiveCategories = normalizeArchiveCategoryList(payload?.archiveCategories, [
    ...state.records,
    ...state.processRecords,
  ]);
  state.processReferenceOptions = normalizeCategoryList(payload?.processReferenceOptions, DEFAULT_PROCESS_REFERENCES);
  state.processRemarkOptions = normalizeCategoryList(payload?.processRemarkOptions, DEFAULT_PROCESS_REMARKS);
  state.processFormats = normalizeProcessFormats(payload?.processFormats);
  state.lastProcessOptionValues = payload?.lastProcessOptionValues && typeof payload.lastProcessOptionValues === "object"
    ? { ...payload.lastProcessOptionValues }
    : {};
  state.processRecords = state.processRecords.map((record) => ({
    ...record,
    formatId: getRecordFormatId(record),
    formatSnapshot: record.formatSnapshot || cloneProcessFormat(state.processFormats.find((format) => format.id === getRecordFormatId(record)) || DEFAULT_PROCESS_FORMAT),
  }));
  state.processTrash = state.processTrash.map((record) => ({
    ...record,
    formatId: getRecordFormatId(record),
    formatSnapshot: record.formatSnapshot || cloneProcessFormat(state.processFormats.find((format) => format.id === getRecordFormatId(record)) || DEFAULT_PROCESS_FORMAT),
  }));
  state.activeProcessFormatId = state.processFormats.some((format) => format.id === payload?.activeProcessFormatId)
    ? payload.activeProcessFormatId
    : state.processFormats[0].id;
  renderCategoryControls();
  renderProcessOptionControls();
  renderProcessFormatControls();
  renderTemplateHome();
  renderRecords();
  renderProcessRecords();
  if (expiredTrashCount > 0) {
    await persistRecords();
    showToast(`回收站已自动清理 ${expiredTrashCount} 条超过 7 天的记录`);
  }
  if (state.records.length) {
    showToast(`已恢复 ${state.records.length} 条本地记录`);
  }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败"));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片加载失败"));
    image.src = dataUrl;
  });
}

async function compressImage(dataUrl, maxPx = 1600, quality = 0.86) {
  const image = await loadImage(dataUrl);
  const scale = Math.min(maxPx / image.width, maxPx / image.height, 1);
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  offscreen.getContext("2d").drawImage(image, 0, 0, width, height);
  return offscreen.toDataURL("image/jpeg", quality);
}

function escapeHtml(text) {
  return text
    .split("&").join("&amp;")
    .split("<").join("&lt;")
    .split(">").join("&gt;")
    .split('"').join("&quot;")
    .split("'").join("&#39;");
}

function renderPhotoGrid() {
  photoGrid.innerHTML = "";

  state.currentImages.forEach((image, index) => {
    const item = document.createElement("article");
    item.className = "photo-item";
    item.innerHTML = `
      <img src="${image}" alt="待上传图片 ${index + 1}" />
      <div class="photo-item__actions">
        <button data-action="edit" data-index="${index}">标注</button>
        <button data-action="remove" data-index="${index}">删除</button>
      </div>
    `;
    photoGrid.append(item);
  });

  if (state.currentImages.length < MAX_IMAGES) {
    const addCard = document.createElement("button");
    addCard.className = "add-photo-card";
    addCard.innerHTML = "<strong>+</strong><span>导入本地图片</span>";
    addCard.addEventListener("click", () => localImageInput.click());
    photoGrid.append(addCard);
  }
}

function renderProcessImageGrid() {
  processImageGrid.innerHTML = "";

  state.currentProcessImages.forEach((image, index) => {
    const item = document.createElement("article");
    item.className = "photo-item";
    item.innerHTML = `
      <img src="${image}" alt="异常图片 ${index + 1}" />
      <div class="photo-item__actions">
        <button data-process-image-edit="${index}">标注</button>
        <button data-process-image-remove="${index}">删除</button>
      </div>
    `;
    processImageGrid.append(item);
  });

  {
    const addCard = document.createElement("button");
    addCard.className = "add-photo-card";
    addCard.innerHTML = "<strong>+</strong><span>导入异常图片</span>";
    addCard.addEventListener("click", () => processLocalImageInput.click());
    processImageGrid.append(addCard);
  }
}

function setAppPage(page) {
  if (state.currentPage === "trial" && page !== "trial") {
    trialPage.dispatchEvent(new Event("trial-page-leave"));
  }
  state.currentPage = ["process", "record", "trial"].includes(page) ? page : "template";
  trialPage.classList.toggle("is-active", state.currentPage === "trial");
  recordPage.classList.toggle("is-active", state.currentPage === "record");
  templatePage.classList.toggle("is-active", state.currentPage === "template");
  processPage.classList.toggle("is-active", state.currentPage === "process");
  appPageButtons.forEach((button) => {
    const active = button.dataset.appPage === state.currentPage;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function openProcessTemplate(formatId) {
  if (state.editingProcessId) {
    resetProcessComposer();
  }
  state.activeProcessFormatId = state.processFormats.some((format) => format.id === formatId)
    ? formatId
    : getActiveProcessFormat().id;
  const activeFormat = getActiveProcessFormat();
  activeTemplateTitle.textContent = activeFormat.name;
  renderProcessFormatControls();
  applyProcessFormatFeatures(activeFormat);
  renderProcessRecords();
  setProcessListView("active");
  setAppPage("process");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function setListView(view) {
  state.currentView = view === "archived" ? "archived" : "active";

  tabButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.viewTab === state.currentView);
  });

  activePanel.classList.toggle("is-active", state.currentView === "active");
  archivedPanel.classList.toggle("is-active", state.currentView === "archived");
}

function setProcessListView(view) {
  state.currentProcessView = ["archived", "trash"].includes(view) ? view : "active";
  if (state.currentProcessView === "active") {
    state.processArchivedDetailCategory = "";
  }

  processTabButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.processViewTab === state.currentProcessView);
  });

  processActivePanel.classList.toggle("is-active", state.currentProcessView === "active");
  processArchivedPanel.classList.toggle("is-active", state.currentProcessView === "archived");
  processTrashPanel.classList.toggle("is-active", state.currentProcessView === "trash");
  renderProcessRecords();
}

function updateComposerSummary() {
  const hasDraftText = Boolean(textInput.value.trim());
  const imageCount = state.currentImages.length;

  if (state.editingRecordId) {
    composerSummary.textContent = `正在修改记录${hasDraftText || imageCount ? "，保存后会覆盖原内容。" : "。"}`;
    return;
  }

  if (!hasDraftText && imageCount === 0) {
    composerSummary.textContent = "语音识别不支持时，也可以直接手动输入。";
    return;
  }

  composerSummary.textContent = `当前已填写 ${hasDraftText ? "文字" : ""}${hasDraftText && imageCount ? " + " : ""}${imageCount ? `${imageCount} 张图` : ""}`;
}

function renderRecords() {
  const activeRecords = state.records.filter((record) => !record.archivedAt);
  const archivedFilter = archivedCategoryFilter.value || "all";
  const allArchivedRecords = state.records.filter((record) => record.archivedAt);
  const archivedRecords = archivedFilter === "all"
    ? allArchivedRecords
    : allArchivedRecords.filter((record) => getArchiveCategory(record) === archivedFilter);

  recordCount.textContent = `${activeRecords.length} 条`;
  archivedCount.textContent = archivedFilter === "all"
    ? `${allArchivedRecords.length} 条`
    : `${archivedRecords.length}/${allArchivedRecords.length} 条`;
  exportBtn.disabled = activeRecords.length === 0;
  archiveAllBtn.disabled = activeRecords.length === 0 || state.archiveCategories.length === 0;

  if (!activeRecords.length) {
    recordsList.innerHTML = `<div class="empty-state">暂无记录，先添加第一条吧。</div>`;
  } else {
    recordsList.innerHTML = activeRecords
      .map((record, index) => {
        const imagesHtml = (record.images || [])
          .map((image, imageIndex) => `<img src="${image}" alt="记录 ${index + 1} 图片 ${imageIndex + 1}" />`)
          .join("");

        const timeText = record.createdAt
          ? new Date(record.createdAt).toLocaleString("zh-CN", { hour12: false })
          : "未记录时间";

        return `
          <article class="record-card">
            <div class="record-card__header">
              <div>
                <strong>第 ${index + 1} 条</strong>
                <small>${timeText}</small>
                ${renderRecordTags(record)}
              </div>
              <div class="record-card__header-actions">
                <button class="text-btn" data-edit-row="${record.id}">修改</button>
                <button class="text-btn" data-archive-row="${record.id}">保存</button>
                <button class="text-btn danger-text" data-delete-row="${record.id}">删除</button>
              </div>
            </div>
            <div class="record-card__text">${escapeHtml(record.text || "（无文字）")}</div>
            ${imagesHtml ? `<div class="record-card__images">${imagesHtml}</div>` : ""}
          </article>
        `;
      })
      .join("");
  }

  if (!archivedRecords.length) {
    archivedList.innerHTML = `<div class="empty-state">暂无存档记录。</div>`;
  } else {
    archivedList.innerHTML = archivedRecords
      .map((record, index) => {
      const imagesHtml = (record.images || [])
        .map((image, imageIndex) => `<img src="${image}" alt="记录 ${index + 1} 图片 ${imageIndex + 1}" />`)
        .join("");

      const timeText = record.createdAt
        ? new Date(record.createdAt).toLocaleString("zh-CN", { hour12: false })
        : "未记录时间";
      const archivedTimeText = record.archivedAt
        ? new Date(record.archivedAt).toLocaleString("zh-CN", { hour12: false })
        : "未记录存档时间";

      return `
        <article class="record-card">
          <div class="record-card__header">
            <div>
              <strong>第 ${index + 1} 条</strong>
              <small>${timeText}</small>
              <small>存档于 ${archivedTimeText}</small>
              ${renderRecordTags(record, { archived: true })}
            </div>
            <div class="record-card__header-actions">
              <button class="text-btn" data-edit-row="${record.id}">修改</button>
              <button class="text-btn" data-restore-row="${record.id}">恢复</button>
              <button class="text-btn danger-text" data-delete-row="${record.id}">删除</button>
            </div>
          </div>
          <div class="record-card__text">${escapeHtml(record.text || "（无文字）")}</div>
          ${imagesHtml ? `<div class="record-card__images">${imagesHtml}</div>` : ""}
        </article>
      `;
    })
    .join("");
  }
}

async function setupOfflineAsr() {
  asrInstallBtns.forEach((button) => {
    button.hidden = true;
    button.disabled = false;
  });

  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    setSpeechMode("unsupported", "离线语音仅在 Android 安装包内可用，网页预览请手动输入。");
    updateVoiceDiagnostics({ offline: "非 Android 环境" });
    return false;
  }

  try {
    const availability = await OfflineAsr.isAvailable();
    updateVoiceDiagnostics({
      offline: availability?.available
        ? `可用：${availability.engine || "offline"} / ${availability.model || ""}`
        : "不可用：模型或原生库未就绪",
      deviceInfo: [availability?.manufacturer, availability?.modelName, `SDK ${availability?.androidSdk}`, `ABI: ${availability?.abis}`].filter(Boolean).join(" | "),
      memoryInfo: availability?.freeMemoryMb != null ? `可用 ${availability.freeMemoryMb}MB / 最大 ${availability.maxMemoryMb}MB` : "",
    });
    if (availability?.available) {
      setSpeechMode("offline-native");
      voiceBtn.disabled = false;
      processVoiceBtn.disabled = false;
      processContentVoiceBtn.disabled = false;
      voiceBtn.classList.remove("is-disabled");
      processVoiceBtn.classList.remove("is-disabled");
      processContentVoiceBtn.classList.remove("is-disabled");
      voiceStatus.textContent = "正在加载离线语音模型，请稍候...";
      processVoiceStatus.textContent = "正在加载离线语音模型，请稍候...";

      if (typeof OfflineAsr.removeAllListeners === "function") {
        await OfflineAsr.removeAllListeners();
      }

      await OfflineAsr.addListener("stateChange", ({ status, listening }) => {
        setVoiceButtonRecordingState(Boolean(listening));

        if (status === "started") {
          return;
        }

        if (status === "error") {
          updateVoiceDiagnostics({ lastError: "离线识别返回 error 状态" });
          voiceStatus.textContent = "离线识别失败，可以改为手动输入。";
          processVoiceStatus.textContent = "离线识别失败，可以改为手动输入。";
        }
      });

      // Pre-warm the model in background so it's ready on first use
      try {
        await OfflineAsr.prepareModel();
        voiceStatus.textContent = `正在使用离线中文识别（${availability?.model || "sherpa-onnx"}）。`;
        processVoiceStatus.textContent = `正在使用离线中文识别（${availability?.model || "sherpa-onnx"}）。`;
      } catch (prepareError) {
        console.error("Model preload failed", prepareError);
        updateVoiceDiagnostics({
          offline: "预加载失败",
          lastError: `模型预加载失败：${getErrorMessage(prepareError)}`,
        });
        voiceStatus.textContent = "离线语音模型加载失败，可以改为手动输入。";
        processVoiceStatus.textContent = "离线语音模型加载失败，可以改为手动输入。";
        voiceBtn.classList.add("is-disabled");
        processVoiceBtn.classList.add("is-disabled");
        processContentVoiceBtn.classList.add("is-disabled");
      }

      return true;
    }
    if (availability?.needsInstall) {
      const installMessage = "请先安装独立语音模型包，安装后可离线识别。";
      setSpeechMode("unsupported", installMessage);
      voiceStatus.textContent = installMessage;
      processVoiceStatus.textContent = installMessage;
      voiceBtn.disabled = true;
      processVoiceBtn.disabled = true;
      processContentVoiceBtn.disabled = true;
      voiceBtn.classList.add("is-disabled");
      processVoiceBtn.classList.add("is-disabled");
      processContentVoiceBtn.classList.add("is-disabled");
      asrInstallBtns.forEach((button) => {
        button.hidden = false;
      });
      updateVoiceDiagnostics({ lastError: availability.reason || installMessage });
      return false;
    }
    if (availability?.reason) {
      updateVoiceDiagnostics({ lastError: availability.reason });
    }
  } catch (error) {
    console.error("Offline ASR unavailable", error);
    updateVoiceDiagnostics({
      offline: "不可用",
      lastError: `离线初始化失败：${getErrorMessage(error)}`,
    });
  }

  setSpeechMode("unsupported", "离线语音模型不可用，仍可手动输入。");
  voiceBtn.classList.add("is-disabled");
  processVoiceBtn.classList.add("is-disabled");
  processContentVoiceBtn.classList.add("is-disabled");
  return false;
}

async function installOfflineAsrModel() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    showToast("请在 Android App 中安装独立语音模型包");
    return;
  }

  asrInstallBtns.forEach((button) => {
    button.disabled = true;
  });
  try {
    const result = await OfflineAsr.pickAndInstallModel();
    if (result?.status === "cancelled") {
      return;
    }
    showToast("语音模型安装完成，正在加载");
    await setupOfflineAsr();
  } catch (error) {
    console.error("Standalone ASR model installation failed", error);
    showToast(getErrorMessage(error) || "语音模型安装失败");
    asrInstallBtns.forEach((button) => {
      button.hidden = false;
    });
  } finally {
    asrInstallBtns.forEach((button) => {
      button.disabled = false;
    });
  }
}

function renderProcessRecords() {
  const activeFormatName = getActiveProcessFormat().name;
  const allActiveRecords = getVisibleProcessRecords({ archived: false });
  const activeQuery = processSearchInput.value.trim().toLocaleLowerCase("zh-CN");
  const archivedQuery = processArchivedSearchInput.value.trim().toLocaleLowerCase("zh-CN");
  const activeRecords = filterProcessRecordsByQuery(allActiveRecords, activeQuery);
  const archivedFilter = "all";
  const allUnfilteredArchivedRecords = getVisibleProcessRecords({ archived: true });
  const allArchivedRecords = filterProcessRecordsByQuery(allUnfilteredArchivedRecords, archivedQuery);
  const trashQuery = processTrashSearchInput.value.trim().toLocaleLowerCase("zh-CN");
  const allTemplateTrashRecords = state.processTrash.filter((record) => getRecordFormatId(record) === state.activeProcessFormatId);
  const trashRecords = filterProcessRecordsByQuery(allTemplateTrashRecords, trashQuery);
  if (state.processArchivedDetailCategory && !state.archiveCategories.includes(state.processArchivedDetailCategory)) {
    state.processArchivedDetailCategory = "";
  }
  const archivedRecords = archivedFilter === "all"
    ? allArchivedRecords
    : allArchivedRecords.filter((record) => getArchiveCategory(record) === archivedFilter);
  const detailCategory = state.processArchivedDetailCategory;
  const detailArchivedRecords = detailCategory
    ? allArchivedRecords.filter((record) => getArchiveCategory(record) === detailCategory)
    : archivedRecords;
  const displayActiveRecords = [...activeRecords].reverse();
  const displayArchivedRecords = [...detailArchivedRecords].reverse();
  const displayTrashRecords = [...trashRecords].reverse();

  processCount.textContent = activeQuery
    ? `${activeRecords.length}/${allActiveRecords.length} 条`
    : `${allActiveRecords.length} 条`;
  processArchivedCount.textContent = detailCategory
    ? `${detailArchivedRecords.length}/${allUnfilteredArchivedRecords.length} 条`
    : archivedQuery
    ? `${allArchivedRecords.length}/${allUnfilteredArchivedRecords.length} 条`
    : archivedFilter === "all"
    ? `${allUnfilteredArchivedRecords.length} 条`
    : `${archivedRecords.length}/${allUnfilteredArchivedRecords.length} 条`;
  processTrashCount.textContent = trashQuery
    ? `${trashRecords.length}/${allTemplateTrashRecords.length} 条`
    : `${allTemplateTrashRecords.length} 条`;
  exportProcessBtn.hidden = state.currentProcessView !== "active";
  exportProcessBtn.disabled = activeRecords.length === 0;
  archiveAllProcessBtn.disabled = allActiveRecords.length === 0 || state.archiveCategories.length === 0;
  backProcessArchiveCategoriesBtn.hidden = !detailCategory;
  emptyProcessTrashBtn.disabled = allTemplateTrashRecords.length === 0;

  if (!activeRecords.length) {
    processList.innerHTML = `<div class="empty-state">${activeQuery ? "没有找到匹配的已记录内容。" : `暂无${escapeHtml(activeFormatName)}记录。`}</div>`;
  } else {
    processList.innerHTML = displayActiveRecords
      .map((record, index) => renderProcessRecordCard(record, index, { archived: false }))
      .join("");
  }

  if (!allArchivedRecords.length) {
    processArchivedList.innerHTML = `<div class="empty-state">${archivedQuery ? "没有找到匹配的已存档内容。" : `暂无${escapeHtml(activeFormatName)}存档记录。`}</div>`;
  } else if (!detailCategory) {
    processArchivedList.innerHTML = renderProcessArchiveCategoryCards(allArchivedRecords, archivedFilter);
  } else if (!detailArchivedRecords.length) {
    processArchivedList.innerHTML = `<div class="empty-state">暂无“${escapeHtml(detailCategory)}”分类的存档记录。</div>`;
  } else {
    processArchivedList.innerHTML = displayArchivedRecords
      .map((record, index) => renderProcessRecordCard(record, index, { archived: true }))
      .join("");
  }

  if (!trashRecords.length) {
    processTrashList.innerHTML = `<div class="empty-state">${trashQuery ? "没有找到匹配的回收站记录。" : "回收站为空。"}</div>`;
  } else {
    processTrashList.innerHTML = displayTrashRecords
      .map((record, index) => renderProcessRecordCard(record, index, { trashed: true }))
      .join("");
  }
}

function filterProcessRecordsByQuery(records, query) {
  if (!query) {
    return records;
  }
  return records.filter((record) => {
    const customText = Object.values(record.custom || {})
      .map((value) => value?.text || "")
      .join(" ");
    const searchableText = [
      record.problem,
      record.content,
      record.reference,
      record.remark,
      getArchiveCategory(record),
      customText,
      record.createdAt ? new Date(record.createdAt).toLocaleString("zh-CN", { hour12: false }) : "",
      record.archivedAt ? new Date(record.archivedAt).toLocaleString("zh-CN", { hour12: false }) : "",
      record.deletedAt ? new Date(record.deletedAt).toLocaleString("zh-CN", { hour12: false }) : "",
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase("zh-CN");
    return searchableText.includes(query);
  });
}

function renderProcessArchiveCategoryCards(records, selectedFilter = "all") {
  const counts = new Map(state.archiveCategories.map((category) => [category, 0]));
  records.forEach((record) => {
    const category = getArchiveCategory(record);
    counts.set(category, (counts.get(category) || 0) + 1);
  });
  const visibleCategories = state.archiveCategories.filter((category) =>
    selectedFilter === "all" ? (counts.get(category) || 0) > 0 : category === selectedFilter
  );
  if (!visibleCategories.length) {
    return `<div class="empty-state">暂无这个分类的存档记录。</div>`;
  }
  return `
    <div class="archive-category-grid">
      ${visibleCategories.map((category) => `
        <article class="archive-category-card">
          <button class="archive-category-card__main" type="button" data-open-process-archive-category="${escapeHtml(category)}">
            <strong>${escapeHtml(category)}</strong>
            <span>${counts.get(category) || 0} 条</span>
          </button>
          <button class="text-btn" type="button" data-restore-process-archive-category="${escapeHtml(category)}">恢复</button>
          <button class="text-btn" type="button" data-export-process-archive-category="${escapeHtml(category)}">一键分享</button>
          <button class="text-btn danger-text" type="button" data-delete-process-archive-category="${escapeHtml(category)}">删除</button>
        </article>
      `).join("")}
    </div>
  `;
}

function renderProcessRecordCard(record, index, { archived = false, trashed = false } = {}) {
  const activeFormat = record.formatSnapshot || state.processFormats.find((format) => format.id === getRecordFormatId(record)) || getActiveProcessFormat();
  const imagesHtml = (record.images || [])
    .map((image, imageIndex) => `<img src="${image}" alt="${escapeHtml(activeFormat.name)} ${index + 1} 异常图片 ${imageIndex + 1}" />`)
    .join("");
  const customFieldsHtml = getEnabledProcessFields(activeFormat)
    .filter((field) => !PROCESS_FIELD_DEFINITIONS.some((definition) => definition.key === field.key))
    .map((field) => {
      const value = record.custom?.[field.key] || {};
      if (field.type === "image") {
        const customImages = (value.images || [])
          .map((image, imageIndex) => `<img src="${image}" alt="${escapeHtml(field.displayName || field.label)} ${imageIndex + 1}" />`)
          .join("");
        return customImages
          ? `<div class="record-card__text"><strong>${escapeHtml(field.displayName || field.label)}：</strong></div><div class="record-card__images">${customImages}</div>`
          : "";
      }
      return `<div class="record-card__text"><strong>${escapeHtml(field.displayName || field.label)}：</strong>${escapeHtml(value.text || "（无）")}</div>`;
    })
    .join("");
  const timeText = record.createdAt
    ? new Date(record.createdAt).toLocaleString("zh-CN", { hour12: false })
    : "未记录时间";
  const archivedTimeText = record.archivedAt
    ? new Date(record.archivedAt).toLocaleString("zh-CN", { hour12: false })
    : "未记录存档时间";
  const deletedTimeText = record.deletedAt
    ? new Date(record.deletedAt).toLocaleString("zh-CN", { hour12: false })
    : "未记录删除时间";

  return `
    <article class="record-card">
      <div class="record-card__header">
        <div>
          <strong>第 ${index + 1} 条</strong>
          <small>${timeText}</small>
          ${archived ? `<small>存档于 ${archivedTimeText}</small>` : ""}
          ${trashed ? `<small>删除于 ${deletedTimeText}</small>` : ""}
          ${renderProcessTags(record, { archived })}
        </div>
        <div class="record-card__header-actions">
          ${trashed ? "" : `<button class="text-btn" data-edit-process="${record.id}">修改</button>`}
          ${trashed
            ? `<button class="text-btn" data-restore-trash-process="${record.id}">恢复</button>`
            : archived
              ? `<button class="text-btn" data-restore-process="${record.id}">恢复</button>`
              : `<button class="text-btn" data-archive-process="${record.id}">保存</button>`
          }
          <button class="text-btn danger-text" ${trashed ? `data-permanent-delete-process="${record.id}"` : `data-delete-process="${record.id}"`}>${trashed ? "永久删除" : "删除"}</button>
        </div>
      </div>
      ${isProcessFieldEnabled("problem", activeFormat) ? `<div class="record-card__text"><strong>${escapeHtml(activeFormat.fields.find((field) => field.key === "problem")?.label || "问题描述")}：</strong>${escapeHtml(record.problem || "（无）")}</div>` : ""}
      ${isProcessFieldEnabled("content", activeFormat) ? `<div class="record-card__text"><strong>${escapeHtml(activeFormat.fields.find((field) => field.key === "content")?.label || "工艺内容")}：</strong>${escapeHtml(record.content || "（无）")}</div>` : ""}
      ${isProcessFieldEnabled("reference", activeFormat) ? `<div class="record-card__text"><strong>${escapeHtml(activeFormat.fields.find((field) => field.key === "reference")?.label || "参考文件")}：</strong>${escapeHtml(record.reference || "（无）")}</div>` : ""}
      ${isProcessFieldEnabled("remark", activeFormat) ? `<div class="record-card__text"><strong>${escapeHtml(activeFormat.fields.find((field) => field.key === "remark")?.label || "备注")}：</strong>${escapeHtml(record.remark || "（无）")}</div>` : ""}
      ${isProcessFieldEnabled("images", activeFormat) && imagesHtml ? `<div class="record-card__images">${imagesHtml}</div>` : ""}
      ${customFieldsHtml}
    </article>
  `;
}

function getVoiceTargetControl(target) {
  if (target.startsWith("custom:")) {
    const key = target.slice("custom:".length);
    return {
      input: processComposerCard.querySelector(`[data-custom-input="${key}"]`),
      status: processVoiceStatus,
    };
  }

  if (target === "processContent") {
    return {
      input: processContentInput,
      status: processVoiceStatus,
    };
  }

  if (target === "process") {
    return {
      input: processProblemInput,
      status: processVoiceStatus,
    };
  }

  return {
    input: textInput,
    status: voiceStatus,
  };
}

async function toggleRecognition(target = "record") {
  const controls = getVoiceTargetControl(target);
  if (target === "process" && !isProcessFieldEnabled("problem")) {
    showToast("当前格式未启用问题描述模块");
    return;
  }
  if (target === "processContent" && !isProcessFieldEnabled("content")) {
    showToast("当前格式未启用工艺内容模块");
    return;
  }

  if (state.speechMode !== "offline-native") {
    controls.input?.focus();
    showToast("离线语音识别不可用，已保留手动输入");
    return;
  }

  if (!controls.input) {
    showToast("没有找到语音输入模块");
    return;
  }

  try {
    if (state.isRecognizing) {
      if (state.recognitionTarget !== target) {
        showToast("请先结束当前录音");
        return;
      }

      const result = await OfflineAsr.stop();
      const transcript = String(result?.text || "").trim();
      if (transcript) {
        controls.input.value = appendRecognizedText(state.recognitionBaseText, transcript);
        controls.input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      state.recognitionBaseText = "";
      state.recognitionTarget = null;
      setVoiceButtonRecordingState(false);
      controls.status.textContent = "离线识别完成。";
      return;
    }

    state.recognitionTarget = target;
    controls.input.focus();
    state.recognitionBaseText = controls.input.value;
    controls.status.textContent = "正在离线录音，再点一次结束并识别。";
    await OfflineAsr.start();
  } catch (error) {
    console.error(error);
    setVoiceButtonRecordingState(false);
    state.recognitionBaseText = "";
    state.recognitionTarget = null;
    updateVoiceDiagnostics({ lastError: `离线识别失败：${getErrorMessage(error)}` });
    controls.status.textContent = "离线识别失败，可以改为手动输入。";
    showToast(error.message || "离线识别失败");
  }
}

async function addImages(files) {
  const remaining = MAX_IMAGES - state.currentImages.length;
  if (remaining <= 0) {
    showToast(`最多添加 ${MAX_IMAGES} 张图片`);
    return;
  }

  const selected = Array.from(files).slice(0, remaining);
  if (!selected.length) {
    return;
  }

  const dataUrls = await Promise.all(
    selected.map(async (file) => compressImage(await fileToDataUrl(file)))
  );
  state.currentImages.push(...dataUrls);
  renderPhotoGrid();
}

async function addProcessImages(files) {
  const selected = Array.from(files);
  if (!selected.length) {
    return;
  }

  const dataUrls = await Promise.all(
    selected.map(async (file) => compressImage(await fileToDataUrl(file)))
  );
  state.currentProcessImages.push(...dataUrls);
  renderProcessImageGrid();
}

async function addCustomProcessImages(fieldKey, files) {
  const selected = Array.from(files);
  if (!selected.length) {
    return;
  }
  const dataUrls = await Promise.all(
    selected.map(async (file) => compressImage(await fileToDataUrl(file)))
  );
  const current = state.currentProcessCustom[fieldKey] || {};
  state.currentProcessCustom[fieldKey] = {
    ...current,
    images: [...(current.images || []), ...dataUrls],
  };
  renderCustomProcessModules();
}

function openGalleryFallback(target) {
  if (target?.startsWith("custom:")) {
    const fieldKey = target.slice("custom:".length);
    processComposerCard
      .querySelector(`[data-custom-image-input="${fieldKey}"]`)
      ?.click();
    return;
  }

  if (target === "process") {
    processLocalImageInput.click();
    return;
  }

  localImageInput.click();
}

async function ensureCameraPermission() {
  if (!Capacitor.isNativePlatform() || typeof Camera.checkPermissions !== "function") {
    return true;
  }

  const current = await Camera.checkPermissions().catch(() => null);
  if (current?.camera === "granted") {
    return true;
  }

  const requested = await Camera.requestPermissions({ permissions: ["camera"] }).catch((error) => {
    throw new Error(`相机权限申请失败：${getErrorMessage(error)}`);
  });
  return requested?.camera === "granted";
}

async function takeNativePhoto(target = "record") {
  if (target.startsWith("custom:")) {
    const fieldKey = target.slice("custom:".length);
    if (!Capacitor.isNativePlatform()) {
      openGalleryFallback(target);
      return;
    }
    try {
      if (!(await ensureCameraPermission())) {
        showToast("相机权限未开启，请改用导入图片");
        openGalleryFallback(target);
        return;
      }
      const photo = await Camera.getPhoto({
        quality: 80,
        width: 1600,
        height: 1600,
        allowEditing: false,
        correctOrientation: true,
        resultType: CameraResultType.Base64,
        source: CameraSource.Camera,
        saveToGallery: false,
      });
      if (photo?.base64String) {
        const dataUrl = await compressImage(`data:image/${photo.format || "jpeg"};base64,${photo.base64String}`);
        const current = state.currentProcessCustom[fieldKey] || {};
        state.currentProcessCustom[fieldKey] = { ...current, images: [...(current.images || []), dataUrl] };
        renderCustomProcessModules();
      }
    } catch (error) {
      const message = getErrorMessage(error);
      if (!isCancelError(message)) {
        showToast(`相机不可用，已切换到导入图片`);
        console.warn("Camera fallback", message);
        openGalleryFallback(target);
      }
    }
    return;
  }

  if (target === "process" && !isProcessFieldEnabled("images")) {
    showToast("当前格式未启用异常图片");
    return;
  }

  if (!Capacitor.isNativePlatform()) {
    if (target === "process") {
      processCameraInput.click();
    } else {
      cameraInput.click();
    }
    return;
  }

  try {
    if (!(await ensureCameraPermission())) {
      showToast("相机权限未开启，请改用导入图片");
      openGalleryFallback(target);
      return;
    }

    const photo = await Camera.getPhoto({
      quality: 80,
      width: 1600,
      height: 1600,
      allowEditing: false,
      correctOrientation: true,
      resultType: CameraResultType.Base64,
      source: CameraSource.Camera,
      saveToGallery: false,
      promptLabelHeader: "拍照",
      promptLabelPhoto: "拍照",
      promptLabelPicture: "拍照",
      promptLabelCancel: "取消",
    });

    if (!photo?.base64String) {
      return;
    }

    const format = photo.format || "jpeg";
    const dataUrl = await compressImage(`data:image/${format};base64,${photo.base64String}`);
    if (target === "process") {
      state.currentProcessImages.push(dataUrl);
      renderProcessImageGrid();
    } else {
      if (state.currentImages.length >= MAX_IMAGES) {
        showToast(`最多添加 ${MAX_IMAGES} 张图片`);
        return;
      }
      state.currentImages.push(dataUrl);
      renderPhotoGrid();
      updateComposerSummary();
    }
  } catch (error) {
    const message = getErrorMessage(error);
    if (isCancelError(message)) {
      return;
    }
    console.error(error);
    showToast("相机不可用，已切换到导入图片");
    openGalleryFallback(target);
  }
}

async function addRow() {
  const text = textInput.value.trim();
  if (!text && state.currentImages.length === 0) {
    showToast("请先输入内容或添加图片");
    return;
  }

  const payload = {
    text,
    category: categorySelect.value,
    isUrgent: urgentInput.checked,
    images: [...state.currentImages],
  };

  if (state.editingRecordId) {
    const editingRecordId = state.editingRecordId;
    state.records = state.records.map((record) =>
      record.id === editingRecordId
        ? { ...record, ...payload, updatedAt: Date.now() }
        : record
    );
  } else {
    state.records.push({
      id: createId(),
      ...payload,
      createdAt: Date.now(),
    });
  }

  const wasEditing = Boolean(state.editingRecordId);
  resetComposer();
  renderRecords();
  await persistRecords();
  reportUsageEvent({ eventType: wasEditing ? "修改记录" : "新增记录", templateName: "记录表" });
  showToast(wasEditing ? "记录已修改" : "已保存到本机");
}

async function archiveRecord(id) {
  const archiveCategory = await requestArchiveCategory("保存到");
  if (!archiveCategory) {
    return;
  }
  state.records = state.records.map((record) =>
    record.id === id ? { ...record, archivedAt: Date.now(), archiveCategory } : record
  );
  renderRecords();
  await persistRecords();
  showToast(`记录已保存到：${archiveCategory}`);
}

async function archiveAllRecords() {
  const activeRecords = state.records.filter((record) => !record.archivedAt);
  if (!activeRecords.length) {
    return;
  }

  const archiveCategory = await requestArchiveCategory("全部保存到");
  if (!archiveCategory) {
    return;
  }
  if (!window.confirm(`确定将全部 ${activeRecords.length} 条未保存记录保存到“${archiveCategory}”吗？`)) {
    return;
  }

  const archivedAt = Date.now();
  state.records = state.records.map((record) =>
    record.archivedAt ? record : { ...record, archivedAt, archiveCategory }
  );
  renderRecords();
  await persistRecords();
  showToast(`已保存 ${activeRecords.length} 条记录`);
}

async function restoreArchivedRecord(id) {
  state.records = state.records.map((record) =>
    record.id === id ? { ...record, archivedAt: null } : record
  );
  renderRecords();
  await persistRecords();
  showToast("记录已恢复到主列表");
}

async function deleteRow(id) {
  if (!(await confirmDeleteAction({ title: "删除这条记录？" }))) {
    return;
  }
  state.records = state.records.filter((record) => record.id !== id);
  if (state.editingRecordId === id) {
    resetComposer();
  }
  renderRecords();
  await persistRecords();
  showToast("记录已删除");
}

async function clearAllRecords() {
  const activeRecords = state.records.filter((record) => !record.archivedAt);
  if (!activeRecords.length) {
    return;
  }

  if (!(await confirmDeleteAction({
    title: "清空未保存记录？",
    detail: `将删除 ${activeRecords.length} 条未保存记录。`,
  }))) {
    return;
  }

  state.records = state.records.filter((record) => record.archivedAt);
  renderRecords();
  await persistRecords();
  showToast("已清空未存档记录");
}

function setProcessEditingMode(recordId = null) {
  state.editingProcessId = recordId;
  const isEditing = Boolean(recordId);
  addProcessRowBtn.textContent = isEditing ? "保存修改" : "添加到记录";
  cancelProcessEditBtn.hidden = !isEditing;
  processSummary.textContent = isEditing ? "正在按这条记录创建时的模板修改。" : "当前模板独立保存记录和存档。";
}

function resetProcessComposer() {
  processProblemInput.value = "";
  processContentInput.value = "";
  processReferenceInput.value = "";
  processRemarkInput.value = "";
  state.currentProcessImages = [];
  state.currentProcessCustom = {};

  state.editingProcessFormat = null;
  setProcessEditingMode(null);
  applyProcessFormatFeatures(getActiveProcessFormat());
  renderProcessImageGrid();
  renderCustomProcessModules();
}

async function addProcessRow() {
  const problem = processProblemInput.value.trim();
  const content = processContentInput.value.trim();
  const reference = processReferenceInput.value.trim();
  const remark = processRemarkInput.value.trim();
  const activeFormat = getProcessFormFormat();
  const images = isProcessFieldEnabled("images", activeFormat) ? [...state.currentProcessImages] : [];
  const custom = {};
  getEnabledProcessFields(activeFormat)
    .filter((field) => !PROCESS_FIELD_DEFINITIONS.some((definition) => definition.key === field.key))
    .forEach((field) => {
      const value = state.currentProcessCustom[field.key] || {};
      custom[field.key] = field.type === "image"
        ? { images: [...(value.images || [])] }
        : { text: String(value.text || "").trim() };
      if (field.type === "option") {
        rememberLastProcessOption(activeFormat.id, field.key, custom[field.key].text);
      }
    });

  const hasEnabledText =
    (isProcessFieldEnabled("problem", activeFormat) && problem) ||
    (isProcessFieldEnabled("content", activeFormat) && content) ||
    (isProcessFieldEnabled("reference", activeFormat) && reference) ||
    (isProcessFieldEnabled("remark", activeFormat) && remark);
  const hasCustomValue = Object.values(custom).some((value) => value.text || value.images?.length);
  if (!hasEnabledText && !images.length && !hasCustomValue) {
    showToast(`请先填写${activeFormat.name}内容或添加图片`);
    return;
  }

  const payload = {
    problem,
    content,
    reference,
    remark,
    images,
    custom,
    formatId: activeFormat.id,
    formatSnapshot: cloneProcessFormat(activeFormat),
  };

  if (state.editingProcessId) {
    const editingProcessId = state.editingProcessId;
    state.processRecords = state.processRecords.map((record) =>
      record.id === editingProcessId
        ? { ...record, ...payload, updatedAt: Date.now() }
        : record
    );
  } else {
    state.processRecords.push({
      id: createId(),
      ...payload,
      createdAt: Date.now(),
    });
  }

  rememberProcessOption("reference", reference);
  rememberProcessOption("remark", remark);
  const wasEditing = Boolean(state.editingProcessId);
  resetProcessComposer();
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  reportUsageEvent({ eventType: wasEditing ? "修改记录" : "新增记录", templateName: activeFormat.name });
  showToast(wasEditing ? `${activeFormat.name}记录已修改` : `已添加${activeFormat.name}记录`);
}

function editProcessRecord(id) {
  const record = state.processRecords.find((item) => item.id === id);
  if (!record) {
    showToast(`没有找到这条${getActiveProcessFormat().name}记录`);
    return;
  }

  processProblemInput.value = record.problem || "";
  processContentInput.value = record.content || "";
  processReferenceInput.value = record.reference || "";
  processRemarkInput.value = record.remark || "";
  processReferenceSelect.value = state.processReferenceOptions.includes(record.reference) ? record.reference : "";
  processRemarkSelect.value = state.processRemarkOptions.includes(record.remark) ? record.remark : "";
  const recordFormat = record.formatSnapshot || state.processFormats.find((format) => format.id === getRecordFormatId(record)) || getActiveProcessFormat();
  state.editingProcessFormat = cloneProcessFormat(recordFormat);
  state.activeProcessFormatId = getRecordFormatId(record);
  state.currentProcessImages = [...(record.images || [])];
  state.currentProcessCustom = JSON.parse(JSON.stringify(record.custom || {}));
  setProcessEditingMode(record.id);
  applyProcessFormatFeatures(state.editingProcessFormat);
  renderProcessImageGrid();
  renderCustomProcessModules(state.editingProcessFormat);
  setAppPage("process");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function deleteProcessRecord(id) {
  if (!window.confirm("将这条记录移入回收站吗？\n之后可以从回收站恢复。")) {
    return;
  }
  const record = state.processRecords.find((item) => item.id === id);
  if (!record) {
    return;
  }
  state.processTrash.push({ ...record, deletedAt: Date.now() });
  state.processRecords = state.processRecords.filter((item) => item.id !== id);
  if (state.editingProcessId === id) {
    resetProcessComposer();
  }
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast("记录已移入回收站");
}

async function archiveProcessRecord(id) {
  const archiveCategory = await requestArchiveCategory("保存到");
  if (!archiveCategory) {
    return;
  }
  state.processRecords = state.processRecords.map((record) =>
    record.id === id ? { ...record, archivedAt: Date.now(), archiveCategory } : record
  );
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast(`${getActiveProcessFormat().name}记录已保存到：${archiveCategory}`);
}

async function archiveAllProcessRecords() {
  const activeRecords = getVisibleProcessRecords({ archived: false });
  if (!activeRecords.length) {
    return;
  }

  const archiveCategory = await requestArchiveCategory("全部保存到");
  if (!archiveCategory) {
    return;
  }
  if (!window.confirm(`确定将全部 ${activeRecords.length} 条未保存${getActiveProcessFormat().name}记录保存到“${archiveCategory}”吗？`)) {
    return;
  }

  const archivedAt = Date.now();
  const activeIds = new Set(activeRecords.map((record) => record.id));
  state.processRecords = state.processRecords.map((record) =>
    activeIds.has(record.id) ? { ...record, archivedAt, archiveCategory } : record
  );
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast(`已保存 ${activeRecords.length} 条${getActiveProcessFormat().name}记录`);
}

async function restoreArchivedProcessRecord(id) {
  state.processRecords = state.processRecords.map((record) =>
    record.id === id ? { ...record, archivedAt: null } : record
  );
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast(`${getActiveProcessFormat().name}记录已恢复到主列表`);
}

async function restoreAllArchivedProcessRecords(categoryOverride = "") {
  const archivedFilter = categoryOverride || state.processArchivedDetailCategory || "all";
  const archivedRecords = getVisibleProcessRecords({ archived: true }).filter((record) =>
    archivedFilter === "all" ? true : getArchiveCategory(record) === archivedFilter
  );
  if (!archivedRecords.length) {
    return;
  }

  const label = archivedFilter === "all" ? "全部存档" : `“${archivedFilter}”分类`;
  if (!window.confirm(`确定恢复${label}的 ${archivedRecords.length} 条记录吗？`)) {
    return;
  }

  const restoreIds = new Set(archivedRecords.map((record) => record.id));
  state.processRecords = state.processRecords.map((record) =>
    restoreIds.has(record.id) ? { ...record, archivedAt: null } : record
  );
  if (!categoryOverride || state.processArchivedDetailCategory === categoryOverride) {
    state.processArchivedDetailCategory = "";
  }
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast(`已恢复 ${archivedRecords.length} 条存档记录`);
}

async function deleteAllArchivedProcessRecords(categoryOverride = "") {
  const archivedFilter = categoryOverride || state.processArchivedDetailCategory || "all";
  const archivedRecords = getVisibleProcessRecords({ archived: true }).filter((record) =>
    archivedFilter === "all" ? true : getArchiveCategory(record) === archivedFilter
  );
  if (!archivedRecords.length) {
    return;
  }

  const label = archivedFilter === "all" ? "全部已保存记录" : `“${archivedFilter}”分类`;
  if (!window.confirm(`将${label}的 ${archivedRecords.length} 条记录移入回收站吗？\n之后可以从回收站恢复。`)) {
    return;
  }

  const deleteIds = new Set(archivedRecords.map((record) => record.id));
  const deletedAt = Date.now();
  state.processTrash.push(...archivedRecords.map((record) => ({ ...record, deletedAt })));
  state.processRecords = state.processRecords.filter((record) => !deleteIds.has(record.id));
  if (!categoryOverride || state.processArchivedDetailCategory === categoryOverride) {
    state.processArchivedDetailCategory = "";
  }
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast(`已将 ${archivedRecords.length} 条记录移入回收站`);
}

async function clearProcessRecords() {
  const activeRecords = getVisibleProcessRecords({ archived: false });
  if (!activeRecords.length) {
    return;
  }

  if (!window.confirm(`将 ${activeRecords.length} 条未保存记录移入回收站吗？\n之后可以从回收站恢复。`)) {
    return;
  }

  const activeIds = new Set(activeRecords.map((record) => record.id));
  const deletedAt = Date.now();
  state.processTrash.push(...activeRecords.map((record) => ({ ...record, deletedAt })));
  state.processRecords = state.processRecords.filter((record) => !activeIds.has(record.id));
  resetProcessComposer();
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast("未保存记录已移入回收站");
}

async function restoreProcessTrashRecord(id) {
  const record = state.processTrash.find((item) => item.id === id);
  if (!record) {
    return;
  }
  const { deletedAt, ...restoredRecord } = record;
  state.processRecords.push(restoredRecord);
  state.processTrash = state.processTrash.filter((item) => item.id !== id);
  renderProcessRecords();
  renderTemplateHome();
  await persistRecords();
  showToast("记录已从回收站恢复");
}

async function permanentlyDeleteProcessTrashRecord(id) {
  if (!(await confirmDeleteAction({ title: "永久删除这条记录？" }))) {
    return;
  }
  state.processTrash = state.processTrash.filter((record) => record.id !== id);
  renderProcessRecords();
  await persistRecords();
  showToast("记录已永久删除");
}

async function emptyProcessTrash() {
  const trashRecords = state.processTrash.filter((record) => getRecordFormatId(record) === state.activeProcessFormatId);
  if (!trashRecords.length) {
    return;
  }
  if (!(await confirmDeleteAction({
    title: "清空回收站？",
    detail: `将永久删除当前模板的 ${trashRecords.length} 条记录。`,
  }))) {
    return;
  }
  const trashIds = new Set(trashRecords.map((record) => record.id));
  state.processTrash = state.processTrash.filter((record) => !trashIds.has(record.id));
  renderProcessRecords();
  await persistRecords();
  showToast("回收站已清空");
}

function activateInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredPrompt = event;
    installBtn.hidden = false;
  });

  installBtn.addEventListener("click", async () => {
    if (!state.deferredPrompt) {
      showToast("可在浏览器菜单里选择“添加到主屏幕”");
      return;
    }
    state.deferredPrompt.prompt();
    await state.deferredPrompt.userChoice;
    state.deferredPrompt = null;
    installBtn.hidden = true;
  });
}

function colCharToPx(width) {
  return Math.round(width * 7);
}

function rowPtToPx(height) {
  return Math.round((height * 96) / 72);
}

function pxToRowPt(height) {
  return Math.round((height * 72) / 96);
}

function getProcessImageColumns(count) {
  if (count <= 2) {
    return 1;
  }

  return count <= 4 ? 2 : 3;
}

function getProcessFieldValue(record, fieldKey, index) {
  if (fieldKey === "sequence") {
    return index + 1;
  }
  if (fieldKey === "problem") {
    return record.problem || "";
  }
  if (fieldKey === "content") {
    return record.content || "";
  }
  if (fieldKey === "reference") {
    return record.reference || "";
  }
  if (fieldKey === "remark") {
    return record.remark || "";
  }
  return record.custom?.[fieldKey]?.text || "";
}

function getProcessFieldImages(record, fieldKey) {
  if (fieldKey === "images") {
    return record.images || [];
  }
  return record.custom?.[fieldKey]?.images || [];
}

function dataUrlToBuffer(dataUrl) {
  const base64 = dataUrl.split("base64,")[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

async function getImageSize(dataUrl) {
  const image = await loadImage(dataUrl);
  return { width: image.naturalWidth, height: image.naturalHeight };
}

async function exportExcel() {
  const activeRecords = state.records.filter((record) => !record.archivedAt);
  if (!activeRecords.length) {
    return;
  }

  const exportBaseName = requestExportFilename();
  if (!exportBaseName) {
    return;
  }

  exportBtn.disabled = true;
  showToast("正在生成 Excel...");

  try {
    const { ExcelJS, saveAs } = await loadExportDependencies();
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("记录");

    COL_WIDTHS.forEach((width, index) => {
      worksheet.getColumn(index + 1).width = width;
    });

    const header = worksheet.getRow(1);
    header.values = ["问题分类", "是否紧急", "描述", "图片1", "图片2", "图片3"];
    header.height = 22;
    header.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 12 };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF15324D" },
    };
    header.alignment = { vertical: "middle", horizontal: "center" };

    for (let index = 0; index < activeRecords.length; index += 1) {
      const record = activeRecords[index];
      const rowIndex = index + 2;
      const row = worksheet.getRow(rowIndex);
      row.height = ROW_HEIGHT_PT;

      worksheet.getCell(rowIndex, 1).value = getIssueCategory(record);
      worksheet.getCell(rowIndex, 1).alignment = { vertical: "middle", horizontal: "center" };
      worksheet.getCell(rowIndex, 2).value = record.isUrgent ? "紧急" : "普通";
      worksheet.getCell(rowIndex, 2).alignment = { vertical: "middle", horizontal: "center" };

      const textCell = worksheet.getCell(rowIndex, 3);
      textCell.value = record.text || "";
      textCell.alignment = { vertical: "middle", wrapText: true };
      textCell.font = { size: 11 };

      for (let imageIndex = 0; imageIndex < Math.min(record.images.length, 3); imageIndex += 1) {
        const imageDataUrl = record.images[imageIndex];
        const extension = imageDataUrl.includes("image/png") ? "png" : "jpeg";
        const { width: imageWidth, height: imageHeight } = await getImageSize(imageDataUrl);
        const column = imageIndex + 4;
        const cellWidth = colCharToPx(COL_WIDTHS[column - 1]);
        const cellHeight = rowPtToPx(ROW_HEIGHT_PT);
        const maxWidth = cellWidth - PADDING_PX * 2;
        const maxHeight = cellHeight - PADDING_PX * 2;
        const ratio = Math.min(maxWidth / imageWidth, maxHeight / imageHeight, 1);
        const finalWidth = Math.max(1, Math.floor(imageWidth * ratio));
        const finalHeight = Math.max(1, Math.floor(imageHeight * ratio));
        const offsetX = Math.floor((cellWidth - finalWidth) / 2);
        const offsetY = Math.floor((cellHeight - finalHeight) / 2);

        const imageId = workbook.addImage({
          buffer: dataUrlToBuffer(imageDataUrl),
          extension,
        });

        worksheet.addImage(imageId, {
          tl: {
            nativeCol: column - 1,
            nativeColOff: offsetX * EMU,
            nativeRow: rowIndex - 1,
            nativeRowOff: offsetY * EMU,
          },
          ext: { width: finalWidth, height: finalHeight },
          editAs: "absolute",
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `${exportBaseName}.xlsx`;

    if (Capacitor.isNativePlatform()) {
      const fileResult = await saveNativeFile({
        filename,
        data: arrayBufferToBase64(buffer),
        title: "Excel",
      });
      const shareSupport = await Share.canShare().catch(() => ({ value: false }));
      if (shareSupport.value && fileResult?.openUri) {
        await Share.share({
          title: "分享 Excel",
          dialogTitle: "分享 Excel",
          files: [fileResult.openUri],
        });
      }
      showToast(`Excel 已保存到 ${APP_EXPORT_DIR}，并已弹出分享`);
    } else {
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(blob, filename);
    }

    showToast("Excel 已导出");
  } catch (error) {
    console.error(error);
    showToast(`导出失败：${error.message}`);
  } finally {
    exportBtn.disabled = state.records.every((record) => record.archivedAt);
  }
}

function getProcessExportRecords({ archived = false, category = "" } = {}) {
  const records = getVisibleProcessRecords({ archived });
  if (!archived || !category || category === "all") {
    return records;
  }
  return records.filter((record) => getArchiveCategory(record) === category);
}

async function exportProcessExcel({ archived = state.currentProcessView === "archived", category = "" } = {}) {
  const exportCategory = archived
    ? (category || state.processArchivedDetailCategory || "all")
    : "";
  const processExportRecords = getProcessExportRecords({ archived, category: exportCategory });
  if (!processExportRecords.length) {
    showToast(archived ? "当前存档分类暂无可导出的记录" : "暂无可导出的记录");
    return;
  }

  const activeFormat = getActiveProcessFormat();
  const isCategoryExport = archived && exportCategory !== "all";
  const categoryText = archived
    ? exportCategory === "all" ? "全部存档" : exportCategory
    : "";
  const categoryName = exportCategory
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\.xlsx$/i, "");
  const defaultName = `${activeFormat.name}${categoryText ? `_${categoryText}` : ""}_${compactDateText()}`;
  let exportBaseName = categoryName || defaultName;

  if (!isCategoryExport) {
    const input = window.prompt("请输入导出的表格文件名", defaultName);
    if (input === null) {
      return;
    }
    exportBaseName = input
      .trim()
      .replace(/[\\/:*?"<>|]/g, "_")
      .replace(/\.xlsx$/i, "") || defaultName;
  }

  exportProcessBtn.disabled = true;
  showToast(archived ? `正在生成${activeFormat.name}存档表格...` : `正在生成${activeFormat.name}表...`);

  try {
    const { ExcelJS, saveAs } = await loadExportDependencies();
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet(activeFormat.name.slice(0, 31) || "记录表");
    const enabledFields = getEnabledProcessFields(activeFormat);

    enabledFields.forEach((field, index) => {
      const definition = getProcessFieldDefinition(field);
      worksheet.getColumn(index + 1).width = definition?.width || 20;
    });

    worksheet.mergeCells(1, 1, 1, Math.max(1, enabledFields.length));
    const titleCell = worksheet.getCell("A1");
    titleCell.value = activeFormat.name;
    titleCell.font = { bold: true, size: 16 };
    titleCell.alignment = { vertical: "middle", horizontal: "center" };
    worksheet.getRow(1).height = 28;

    const header = worksheet.getRow(2);
    header.values = enabledFields.map((field) => field.label);
    header.height = 24;
    header.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 12 };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF15324D" },
    };
    header.alignment = { vertical: "middle", horizontal: "center", wrapText: true };

    for (let index = 0; index < processExportRecords.length; index += 1) {
      const record = processExportRecords[index];
      const rowIndex = index + 3;
      const row = worksheet.getRow(rowIndex);
      row.height = PROCESS_ROW_HEIGHT_PT;

      enabledFields.forEach((field, cellIndex) => {
        const cell = worksheet.getCell(rowIndex, cellIndex + 1);
        cell.value = getProcessFieldDefinition(field).type === "image" ? "" : getProcessFieldValue(record, field.key, index);
        cell.alignment = {
          vertical: "middle",
          horizontal: field.key === "sequence" ? "center" : "center",
          wrapText: true,
        };
        cell.font = { size: 11 };
      });

      const imageFieldEntries = enabledFields
        .map((field, fieldIndex) => ({ field, fieldIndex }))
        .filter(({ field }) => getProcessFieldDefinition(field).type === "image");
      for (const { field: imageField, fieldIndex: imageFieldIndex } of imageFieldEntries) {
        const images = getProcessFieldImages(record, imageField.key);
        if (!images.length) {
          continue;
        }
        const imageColumns = getProcessImageColumns(images.length);
        const imageRows = Math.ceil(images.length / imageColumns);
        const imageCellHeightPx =
          PADDING_PX * 2 +
          imageRows * PROCESS_IMAGE_SLOT_HEIGHT_PX +
          Math.max(0, imageRows - 1) * PROCESS_IMAGE_GAP_PX;
        row.height = Math.max(PROCESS_ROW_HEIGHT_PT, pxToRowPt(imageCellHeightPx));

        const imageDefinition = getProcessFieldDefinition(imageField);
        const cellWidth = colCharToPx(imageDefinition?.width || 28);
        const cellHeight = rowPtToPx(row.height);
        const slotWidth = Math.floor(
          (cellWidth - PADDING_PX * 2 - Math.max(0, imageColumns - 1) * PROCESS_IMAGE_GAP_PX) /
            imageColumns
        );
        const slotHeight = Math.floor(
          (cellHeight - PADDING_PX * 2 - Math.max(0, imageRows - 1) * PROCESS_IMAGE_GAP_PX) /
            imageRows
        );

        for (let imageIndex = 0; imageIndex < images.length; imageIndex += 1) {
          const imageDataUrl = images[imageIndex];
          const extension = imageDataUrl.includes("image/png") ? "png" : "jpeg";
          const { width: imageWidth, height: imageHeight } = await getImageSize(imageDataUrl);
          const gridCol = imageIndex % imageColumns;
          const gridRow = Math.floor(imageIndex / imageColumns);
          const maxWidth = Math.max(1, slotWidth);
          const maxHeight = Math.max(1, slotHeight);
          const ratio = Math.min(maxWidth / imageWidth, maxHeight / imageHeight, 1);
          const finalWidth = Math.max(1, Math.floor(imageWidth * ratio));
          const finalHeight = Math.max(1, Math.floor(imageHeight * ratio));
          const offsetX =
            PADDING_PX +
            gridCol * (slotWidth + PROCESS_IMAGE_GAP_PX) +
            Math.max(0, Math.floor((slotWidth - finalWidth) / 2));
          const offsetY =
            PADDING_PX +
            gridRow * (slotHeight + PROCESS_IMAGE_GAP_PX) +
            Math.max(0, Math.floor((slotHeight - finalHeight) / 2));

          const imageId = workbook.addImage({
            buffer: dataUrlToBuffer(imageDataUrl),
            extension,
          });

          worksheet.addImage(imageId, {
            tl: {
              nativeCol: imageFieldIndex,
              nativeColOff: offsetX * EMU,
              nativeRow: rowIndex - 1,
              nativeRowOff: offsetY * EMU,
            },
            ext: { width: finalWidth, height: finalHeight },
            editAs: "absolute",
          });
        }
      }
    }

    worksheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin" },
          left: { style: "thin" },
          bottom: { style: "thin" },
          right: { style: "thin" },
        };
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `${exportBaseName}.xlsx`;

    if (Capacitor.isNativePlatform()) {
      const fileResult = await saveNativeFile({
        filename,
        data: arrayBufferToBase64(buffer),
        title: `${activeFormat.name}表`,
      });
      const shareSupport = await Share.canShare().catch(() => ({ value: false }));
      if (shareSupport.value && fileResult?.openUri) {
        await Share.share({
          title: `分享${activeFormat.name}表`,
          dialogTitle: `分享${activeFormat.name}表`,
          files: [fileResult.openUri],
        });
      }
      showToast(`${activeFormat.name}表已保存到 ${APP_EXPORT_DIR}`);
    } else {
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(blob, filename);
    }

    showToast(`${activeFormat.name}表已导出`);
  } catch (error) {
    console.error(error);
    showToast(`导出失败：${error.message}`);
  } finally {
    renderProcessRecords();
  }
}

function getCanvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  const source = event.touches ? event.touches[0] : event;
  return {
    x: ((source.clientX - rect.left) / rect.width) * canvas.width,
    y: ((source.clientY - rect.top) / rect.height) * canvas.height,
  };
}

function drawStroke(stroke) {
  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (stroke.type === "pen") {
    ctx.beginPath();
    stroke.points.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        ctx.lineTo(point.x, point.y);
      }
    });
    ctx.stroke();
  }

  if (stroke.type === "circle") {
    const width = stroke.x2 - stroke.x1;
    const height = stroke.y2 - stroke.y1;
    ctx.beginPath();
    ctx.ellipse(
      stroke.x1 + width / 2,
      stroke.y1 + height / 2,
      Math.abs(width / 2),
      Math.abs(height / 2),
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  if (stroke.type === "arrow") {
    const angle = Math.atan2(stroke.y2 - stroke.y1, stroke.x2 - stroke.x1);
    const head = Math.max(16, stroke.size * 4);
    ctx.beginPath();
    ctx.moveTo(stroke.x1, stroke.y1);
    ctx.lineTo(stroke.x2, stroke.y2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(stroke.x2, stroke.y2);
    ctx.lineTo(
      stroke.x2 - head * Math.cos(angle - Math.PI / 7),
      stroke.y2 - head * Math.sin(angle - Math.PI / 7)
    );
    ctx.lineTo(
      stroke.x2 - head * Math.cos(angle + Math.PI / 7),
      stroke.y2 - head * Math.sin(angle + Math.PI / 7)
    );
    ctx.closePath();
    ctx.fill();
  }

  if (stroke.type === "text") {
    ctx.font = `bold ${stroke.size * 5 + 10}px sans-serif`;
    ctx.fillText(stroke.text, stroke.x1, stroke.y1);
  }

  ctx.restore();
}

function getStrokeBounds(stroke) {
  if (stroke.type === "pen") {
    const xs = stroke.points.map((point) => point.x);
    const ys = stroke.points.map((point) => point.y);
    return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
  }
  if (stroke.type === "text") {
    ctx.save();
    ctx.font = `bold ${stroke.size * 5 + 10}px sans-serif`;
    const width = ctx.measureText(stroke.text).width;
    ctx.restore();
    const height = stroke.size * 5 + 10;
    return { x1: stroke.x1, y1: stroke.y1 - height, x2: stroke.x1 + width, y2: stroke.y1 };
  }
  return {
    x1: Math.min(stroke.x1, stroke.x2),
    y1: Math.min(stroke.y1, stroke.y2),
    x2: Math.max(stroke.x1, stroke.x2),
    y2: Math.max(stroke.y1, stroke.y2),
  };
}

function findStrokeAtPoint(point) {
  for (let index = state.editor.strokes.length - 1; index >= 0; index -= 1) {
    const bounds = getStrokeBounds(state.editor.strokes[index]);
    const padding = Math.max(14, state.editor.strokes[index].size * 3);
    if (
      point.x >= bounds.x1 - padding &&
      point.x <= bounds.x2 + padding &&
      point.y >= bounds.y1 - padding &&
      point.y <= bounds.y2 + padding
    ) {
      return index;
    }
  }
  return -1;
}

function moveStroke(stroke, deltaX, deltaY) {
  if (stroke.type === "pen") {
    stroke.points.forEach((point) => {
      point.x += deltaX;
      point.y += deltaY;
    });
    return;
  }
  stroke.x1 += deltaX;
  stroke.y1 += deltaY;
  if (Number.isFinite(stroke.x2)) stroke.x2 += deltaX;
  if (Number.isFinite(stroke.y2)) stroke.y2 += deltaY;
}

function redrawCanvas() {
  const { baseImage, strokes } = state.editor;
  if (!baseImage) {
    return;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);
  strokes.forEach((stroke) => drawStroke(stroke));
  if (state.editor.tool === "move" && state.editor.selectedStrokeIndex >= 0) {
    const bounds = getStrokeBounds(strokes[state.editor.selectedStrokeIndex]);
    ctx.save();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(bounds.x1 - 8, bounds.y1 - 8, bounds.x2 - bounds.x1 + 16, bounds.y2 - bounds.y1 + 16);
    ctx.restore();
  }
}

function getEditorImageSource(target, index, fieldKey = "") {
  if (target === "process") {
    return state.currentProcessImages[index];
  }
  if (target === "custom") {
    return state.currentProcessCustom[fieldKey]?.images?.[index];
  }
  return state.currentImages[index];
}

function saveEditorImage(dataUrl) {
  const { target, imageIndex, fieldKey } = state.editor;
  if (target === "process") {
    state.currentProcessImages[imageIndex] = dataUrl;
    renderProcessImageGrid();
    return;
  }
  if (target === "custom") {
    const current = state.currentProcessCustom[fieldKey] || {};
    const images = [...(current.images || [])];
    images[imageIndex] = dataUrl;
    state.currentProcessCustom[fieldKey] = { ...current, images };
    renderCustomProcessModules();
    return;
  }
  state.currentImages[imageIndex] = dataUrl;
  renderPhotoGrid();
}

async function openEditor(index, target = "record", fieldKey = "") {
  state.editor.imageIndex = index;
  state.editor.target = target;
  state.editor.fieldKey = fieldKey;
  state.editor.strokes = [];
  state.editor.currentStroke = null;
  state.editor.isDrawing = false;
  state.editor.selectedStrokeIndex = -1;
  state.editor.dragLastPoint = null;
  state.editor.isDraggingStroke = false;
  const source = getEditorImageSource(target, index, fieldKey);
  if (!source) {
    showToast("没有找到要标注的图片");
    return;
  }
  const image = await loadImage(source);
  state.editor.baseImage = image;

  const maxWidth = Math.min(window.innerWidth - 36, image.width);
  const maxHeight = Math.min(window.innerHeight - 220, image.height);
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  redrawCanvas();
  editorOverlay.classList.add("show");
}

function closeEditor() {
  editorOverlay.classList.remove("show");
}

async function startDrawing(event) {
  event.preventDefault();
  if (!state.editor.baseImage) {
    return;
  }
  const point = getCanvasPoint(event);

  if (state.editor.tool === "move") {
    state.editor.selectedStrokeIndex = findStrokeAtPoint(point);
    state.editor.dragLastPoint = point;
    state.editor.isDraggingStroke = state.editor.selectedStrokeIndex >= 0;
    redrawCanvas();
    return;
  }

  if (state.editor.tool === "text") {
    const text = await requestTextInput("添加文字标注", "请输入标注文字");
    if (!text) {
      return;
    }
    state.editor.strokes.push({
      type: "text",
      color: state.editor.color,
      size: state.editor.size,
      x1: point.x,
      y1: point.y,
      text,
    });
    redrawCanvas();
    return;
  }

  state.editor.isDrawing = true;
  state.editor.currentStroke = {
    type: state.editor.tool,
    color: state.editor.color,
    size: state.editor.size,
    x1: point.x,
    y1: point.y,
    x2: point.x,
    y2: point.y,
    points: [{ x: point.x, y: point.y }],
  };
}

function moveDrawing(event) {
  event.preventDefault();
  if (state.editor.tool === "move" && state.editor.isDraggingStroke && state.editor.dragLastPoint) {
    const point = getCanvasPoint(event);
    moveStroke(
      state.editor.strokes[state.editor.selectedStrokeIndex],
      point.x - state.editor.dragLastPoint.x,
      point.y - state.editor.dragLastPoint.y
    );
    state.editor.dragLastPoint = point;
    redrawCanvas();
    return;
  }
  if (!state.editor.isDrawing || !state.editor.currentStroke) {
    return;
  }
  const point = getCanvasPoint(event);
  if (state.editor.tool === "pen") {
    state.editor.currentStroke.points.push(point);
  } else {
    state.editor.currentStroke.x2 = point.x;
    state.editor.currentStroke.y2 = point.y;
  }
  redrawCanvas();
  drawStroke(state.editor.currentStroke);
}

function endDrawing(event) {
  event.preventDefault();
  if (state.editor.tool === "move") {
    state.editor.isDraggingStroke = false;
    state.editor.dragLastPoint = null;
    redrawCanvas();
    return;
  }
  if (!state.editor.isDrawing || !state.editor.currentStroke) {
    return;
  }
  state.editor.isDrawing = false;
  state.editor.strokes.push({ ...state.editor.currentStroke });
  state.editor.currentStroke = null;
  redrawCanvas();
}

function bindEditor() {
  canvas.addEventListener("mousedown", startDrawing, { passive: false });
  canvas.addEventListener("mousemove", moveDrawing, { passive: false });
  canvas.addEventListener("mouseup", endDrawing, { passive: false });
  canvas.addEventListener("mouseleave", endDrawing, { passive: false });
  canvas.addEventListener("touchstart", startDrawing, { passive: false });
  canvas.addEventListener("touchmove", moveDrawing, { passive: false });
  canvas.addEventListener("touchend", endDrawing, { passive: false });

  document.querySelectorAll("[data-tool]").forEach((button) => {
    button.addEventListener("click", () => {
      state.editor.tool = button.dataset.tool;
      state.editor.selectedStrokeIndex = -1;
      canvas.classList.toggle("is-move-tool", state.editor.tool === "move");
      document.querySelectorAll("[data-tool]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      redrawCanvas();
    });
  });

  document.querySelectorAll("[data-color]").forEach((button) => {
    button.addEventListener("click", () => {
      state.editor.color = button.dataset.color;
      document.querySelectorAll("[data-color]").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
    });
  });

  sizeSlider.addEventListener("input", () => {
    state.editor.size = Number(sizeSlider.value);
  });

  document.querySelector("#cancelEditBtn").addEventListener("click", closeEditor);
  document.querySelector("#undoBtn").addEventListener("click", () => {
    state.editor.strokes.pop();
    state.editor.selectedStrokeIndex = -1;
    redrawCanvas();
  });
  document.querySelector("#clearCanvasBtn").addEventListener("click", () => {
    state.editor.strokes = [];
    state.editor.selectedStrokeIndex = -1;
    redrawCanvas();
  });
  document.querySelector("#saveEditBtn").addEventListener("click", () => {
    saveEditorImage(canvas.toDataURL("image/jpeg", 0.92));
    closeEditor();
    showToast("标注已保存");
  });
}

function bindEvents() {
  appPageButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setAppPage(button.dataset.appPage);
    });
  });

  templateList.addEventListener("click", (event) => {
    const openButton = event.target.closest("[data-open-template]");
    if (openButton) {
      openProcessTemplate(openButton.dataset.openTemplate);
    }
  });

  backToTemplatesBtn.addEventListener("click", () => {
    if (state.editingProcessId) {
      resetProcessComposer();
    }
    renderTemplateHome();
    setAppPage("template");
  });

  tabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setListView(button.dataset.viewTab);
    });
  });

  processTabButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setProcessListView(button.dataset.processViewTab);
    });
  });

  voiceBtn.addEventListener("click", () => toggleRecognition("record"));
  processVoiceBtn.addEventListener("click", () => toggleRecognition("process"));
  processContentVoiceBtn.addEventListener("click", () => toggleRecognition("processContent"));
  voiceDiagBtn.addEventListener("click", showVoiceDiagnostic);
  asrInstallBtns.forEach((button) => button.addEventListener("click", installOfflineAsrModel));
  processReferenceSelect.addEventListener("change", () => applyProcessOption("reference"));
  processRemarkSelect.addEventListener("change", () => applyProcessOption("remark"));
  saveReferenceOptionBtn.addEventListener("click", () => saveProcessOption("reference"));
  saveRemarkOptionBtn.addEventListener("click", () => saveProcessOption("remark"));
  deleteReferenceOptionBtn.addEventListener("click", () => deleteProcessOption("reference"));
  deleteRemarkOptionBtn.addEventListener("click", () => deleteProcessOption("remark"));
  addVoiceModuleBtn.addEventListener("click", () => addProcessModule("voice"));
  addImageModuleBtn.addEventListener("click", () => addProcessModule("image"));
  addOptionModuleBtn.addEventListener("click", () => addProcessModule("option"));
  processFormatSelect.addEventListener("change", () => {
    state.activeProcessFormatId = processFormatSelect.value;
    renderProcessFormatControls();
    renderProcessRecords();
    persistRecords();
  });
  processQuickFormatSelect.addEventListener("change", () => {
    openProcessTemplate(processQuickFormatSelect.value);
    persistRecords();
  });
  processFormatModules.addEventListener("input", () => {
    const draftFormat = collectProcessFormatFromEditor();
    applyProcessFormatFeatures(draftFormat);
  });
  processFormatModules.addEventListener("click", async (event) => {
    const deleteButton = event.target.closest("[data-delete-format-field]");
    if (deleteButton) {
      await deleteProcessModule(deleteButton.dataset.deleteFormatField);
    }
  });
  newProcessFormatBtn.addEventListener("click", createProcessFormat);
  saveProcessFormatBtn.addEventListener("click", saveProcessFormat);
  deleteProcessFormatBtn.addEventListener("click", deleteProcessFormat);
  shareProcessFormatBtn.addEventListener("click", shareProcessFormat);
  importProcessFormatBtn.addEventListener("click", () => processFormatImportInput.click());
  processFormatImportInput.addEventListener("change", (event) => importProcessFormatFile(event.target.files?.[0]));
  addPhotoBtn.addEventListener("click", () => takeNativePhoto("record"));
  addLocalImageBtn.addEventListener("click", () => localImageInput.click());
  cameraInput.addEventListener("change", async (event) => {
    await addImages(event.target.files);
    updateComposerSummary();
    event.target.value = "";
  });
  localImageInput.addEventListener("change", async (event) => {
    await addImages(event.target.files);
    updateComposerSummary();
    event.target.value = "";
  });
  textInput.addEventListener("input", updateComposerSummary);
  addIssueCategoryBtn.addEventListener("click", () => addCustomCategory("issue"));
  addArchiveCategoryBtn.addEventListener("click", () => addCustomCategory("archive"));
  addProcessArchiveCategoryBtn.addEventListener("click", () => addCustomCategory("archive"));
  cancelTextPromptBtn.addEventListener("click", () => closeTextPrompt(""));
  confirmTextPromptBtn.addEventListener("click", () => closeTextPrompt(textPromptInput.value));
  cancelCategoryPromptBtn.addEventListener("click", () => closeCategoryPrompt(""));
  categoryPromptOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category-choice]");
    if (button) {
      closeCategoryPrompt(button.dataset.categoryChoice);
    }
  });
  textPromptInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      closeTextPrompt(textPromptInput.value);
    }
    if (event.key === "Escape") {
      closeTextPrompt("");
    }
  });
  textPromptOverlay.addEventListener("click", (event) => {
    if (event.target === textPromptOverlay) {
      closeTextPrompt("");
    }
  });
  categoryPromptOverlay.addEventListener("click", (event) => {
    if (event.target === categoryPromptOverlay) {
      closeCategoryPrompt("");
    }
  });
  addRowBtn.addEventListener("click", addRow);
  cancelEditRowBtn.addEventListener("click", resetComposer);
  exportBtn.addEventListener("click", exportExcel);
  archiveAllBtn.addEventListener("click", archiveAllRecords);
  archivedCategoryFilter.addEventListener("change", renderRecords);
  clearBtn.addEventListener("click", clearAllRecords);
  processCameraBtn.addEventListener("click", () => takeNativePhoto("process"));
  processLocalImageBtn.addEventListener("click", () => processLocalImageInput.click());
  processCameraInput.addEventListener("change", async (event) => {
    await addProcessImages(event.target.files);
    event.target.value = "";
  });
  processLocalImageInput.addEventListener("change", async (event) => {
    await addProcessImages(event.target.files);
    event.target.value = "";
  });
  archiveAllProcessBtn.addEventListener("click", archiveAllProcessRecords);
  processArchivedCategoryFilter.addEventListener("change", () => {
    state.processArchivedDetailCategory = "";
    renderProcessRecords();
  });
  processSearchInput.addEventListener("input", renderProcessRecords);
  processArchivedSearchInput.addEventListener("input", renderProcessRecords);
  processTrashSearchInput.addEventListener("input", renderProcessRecords);
  backProcessArchiveCategoriesBtn.addEventListener("click", () => {
    state.processArchivedDetailCategory = "";
    renderProcessRecords();
  });
  addProcessRowBtn.addEventListener("click", addProcessRow);
  cancelProcessEditBtn.addEventListener("click", resetProcessComposer);
  exportProcessBtn.addEventListener("click", exportProcessExcel);
  clearProcessBtn.addEventListener("click", clearProcessRecords);
  emptyProcessTrashBtn.addEventListener("click", emptyProcessTrash);

  photoGrid.addEventListener("click", async (event) => {
    const target = event.target.closest("button[data-action]");
    if (!target) {
      return;
    }
    const index = Number(target.dataset.index);
    if (target.dataset.action === "remove") {
      state.currentImages.splice(index, 1);
      renderPhotoGrid();
      return;
    }
    if (target.dataset.action === "edit") {
      await openEditor(index);
    }
  });

  processImageGrid.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-process-image-edit]");
    if (editButton) {
      await openEditor(Number(editButton.dataset.processImageEdit), "process");
      return;
    }
    const removeButton = event.target.closest("[data-process-image-remove]");
    if (!removeButton) {
      return;
    }
    state.currentProcessImages.splice(Number(removeButton.dataset.processImageRemove), 1);
    renderProcessImageGrid();
  });

  processComposerCard.addEventListener("input", (event) => {
    const input = event.target.closest("[data-custom-input]");
    if (!input) {
      return;
    }
    const key = input.dataset.customInput;
    state.currentProcessCustom[key] = {
      ...(state.currentProcessCustom[key] || {}),
      text: input.value,
    };
  });

  processComposerCard.addEventListener("change", async (event) => {
    const fileInput = event.target.closest("[data-custom-image-input]");
    if (fileInput) {
      await addCustomProcessImages(fileInput.dataset.customImageInput, fileInput.files);
      fileInput.value = "";
      return;
    }
    const select = event.target.closest("[data-custom-option-select]");
    if (select) {
      const key = select.dataset.customOptionSelect;
      state.currentProcessCustom[key] = { ...(state.currentProcessCustom[key] || {}), text: select.value };
      rememberLastProcessOption(getProcessFormFormat().id, key, select.value);
      renderCustomProcessModules();
      await persistRecords();
    }
  });

  processComposerCard.addEventListener("click", async (event) => {
    const voiceButton = event.target.closest("[data-custom-voice]");
    if (voiceButton) {
      await toggleRecognition(`custom:${voiceButton.dataset.customVoice}`);
      return;
    }
    const cameraButton = event.target.closest("[data-custom-image-camera]");
    if (cameraButton) {
      await takeNativePhoto(`custom:${cameraButton.dataset.customImageCamera}`);
      return;
    }
    const importButton = event.target.closest("[data-custom-image-import]");
    if (importButton) {
      processComposerCard
        .querySelector(`[data-custom-image-input="${importButton.dataset.customImageImport}"]`)
        ?.click();
      return;
    }
    const editImageButton = event.target.closest("[data-custom-image-edit]");
    if (editImageButton) {
      await openEditor(
        Number(editImageButton.dataset.customImageIndex),
        "custom",
        editImageButton.dataset.customImageEdit
      );
      return;
    }
    const removeButton = event.target.closest("[data-custom-image-remove]");
    if (removeButton) {
      const key = removeButton.dataset.customImageRemove;
      const index = Number(removeButton.dataset.customImageIndex);
      const current = state.currentProcessCustom[key] || {};
      current.images = (current.images || []).filter((_, imageIndex) => imageIndex !== index);
      state.currentProcessCustom[key] = current;
      renderCustomProcessModules();
      return;
    }
    const saveOptionButton = event.target.closest("[data-custom-option-save]");
    if (saveOptionButton) {
      const key = saveOptionButton.dataset.customOptionSave;
      const input = processComposerCard.querySelector(`[data-custom-input="${key}"]`);
      await updateCustomFieldOption(key, input?.value, "save");
      return;
    }
    const deleteOptionButton = event.target.closest("[data-custom-option-delete]");
    if (deleteOptionButton) {
      const key = deleteOptionButton.dataset.customOptionDelete;
      const select = processComposerCard.querySelector(`[data-custom-option-select="${key}"]`);
      await updateCustomFieldOption(key, select?.value, "delete");
    }
  });

  recordsList.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-row]");
    if (editButton) {
      editRecord(editButton.dataset.editRow);
      return;
    }

    const archiveButton = event.target.closest("[data-archive-row]");
    if (archiveButton) {
      await archiveRecord(archiveButton.dataset.archiveRow);
      return;
    }

    const button = event.target.closest("[data-delete-row]");
    if (!button) {
      return;
    }
    await deleteRow(button.dataset.deleteRow);
  });

  archivedList.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-row]");
    if (editButton) {
      editRecord(editButton.dataset.editRow);
      return;
    }

    const restoreButton = event.target.closest("[data-restore-row]");
    if (restoreButton) {
      await restoreArchivedRecord(restoreButton.dataset.restoreRow);
      return;
    }

    const deleteButton = event.target.closest("[data-delete-row]");
    if (deleteButton) {
      await deleteRow(deleteButton.dataset.deleteRow);
    }
  });

  processList.addEventListener("click", async (event) => {
    const editButton = event.target.closest("[data-edit-process]");
    if (editButton) {
      editProcessRecord(editButton.dataset.editProcess);
      return;
    }

    const archiveButton = event.target.closest("[data-archive-process]");
    if (archiveButton) {
      await archiveProcessRecord(archiveButton.dataset.archiveProcess);
      return;
    }

    const deleteButton = event.target.closest("[data-delete-process]");
    if (deleteButton) {
      await deleteProcessRecord(deleteButton.dataset.deleteProcess);
    }
  });

  processArchivedList.addEventListener("click", async (event) => {
    const openCategoryButton = event.target.closest("[data-open-process-archive-category]");
    if (openCategoryButton) {
      state.processArchivedDetailCategory = openCategoryButton.dataset.openProcessArchiveCategory;
      processArchivedCategoryFilter.value = state.processArchivedDetailCategory;
      renderProcessRecords();
      return;
    }

    const restoreCategoryButton = event.target.closest("[data-restore-process-archive-category]");
    if (restoreCategoryButton) {
      await restoreAllArchivedProcessRecords(restoreCategoryButton.dataset.restoreProcessArchiveCategory);
      return;
    }

    const exportCategoryButton = event.target.closest("[data-export-process-archive-category]");
    if (exportCategoryButton) {
      await exportProcessExcel({ archived: true, category: exportCategoryButton.dataset.exportProcessArchiveCategory });
      return;
    }

    const deleteCategoryButton = event.target.closest("[data-delete-process-archive-category]");
    if (deleteCategoryButton) {
      await deleteAllArchivedProcessRecords(deleteCategoryButton.dataset.deleteProcessArchiveCategory);
      return;
    }

    const editButton = event.target.closest("[data-edit-process]");
    if (editButton) {
      editProcessRecord(editButton.dataset.editProcess);
      return;
    }

    const restoreButton = event.target.closest("[data-restore-process]");
    if (restoreButton) {
      await restoreArchivedProcessRecord(restoreButton.dataset.restoreProcess);
      return;
    }

    const deleteButton = event.target.closest("[data-delete-process]");
    if (deleteButton) {
      await deleteProcessRecord(deleteButton.dataset.deleteProcess);
    }
  });

  processTrashList.addEventListener("click", async (event) => {
    const restoreButton = event.target.closest("[data-restore-trash-process]");
    if (restoreButton) {
      await restoreProcessTrashRecord(restoreButton.dataset.restoreTrashProcess);
      return;
    }
    const deleteButton = event.target.closest("[data-permanent-delete-process]");
    if (deleteButton) {
      await permanentlyDeleteProcessTrashRecord(deleteButton.dataset.permanentDeleteProcess);
    }
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    return;
  }

  const isLocalDev = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  if (isLocalDev) {
    navigator.serviceWorker.getRegistrations()
      .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
      .then(() => caches?.keys?.())
      .then((keys = []) => Promise.all(keys.map((key) => caches.delete(key))))
      .catch((error) => console.warn("本地预览缓存清理失败", error));
    return;
  }

  navigator.serviceWorker.register("/sw.js").catch((error) => {
    console.error("Service worker 注册失败", error);
  });
}

async function bootstrap() {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.mkdir({
      path: APP_EXPORT_DIR,
      directory: Directory.Documents,
      recursive: true,
    }).catch(() => {});
  }
  state.issueCategories = normalizeCategoryList(state.issueCategories, DEFAULT_ISSUE_CATEGORIES);
  state.archiveCategories = normalizeCategoryList(state.archiveCategories, DEFAULT_ARCHIVE_CATEGORIES);
  state.processReferenceOptions = normalizeCategoryList(state.processReferenceOptions, DEFAULT_PROCESS_REFERENCES);
  state.processRemarkOptions = normalizeCategoryList(state.processRemarkOptions, DEFAULT_PROCESS_REMARKS);
  state.processFormats = normalizeProcessFormats(state.processFormats);
  state.activeProcessFormatId = state.processFormats[0].id;
  renderCategoryControls();
  renderProcessOptionControls();
  renderProcessFormatControls();
  renderPhotoGrid();
  renderProcessImageGrid();
  renderTemplateHome();
  updateComposerSummary();
  setListView("active");
  setProcessListView("active");
  setAppPage("process");
  renderRecords();
  renderProcessRecords();
  bindEvents();
  bindEditor();
  activateInstallPrompt();
  registerServiceWorker();
  await setupOfflineAsr();
  await loadRecords();
  recordsLoaded = true;
  await initializeTeamSync().catch(error => {
    console.warn("Team sync initialization unavailable", error.name);
    document.querySelector("#teamSyncStatus").textContent = "同步暂不可用，本地记录功能正常";
  });
  openProcessTemplate(state.activeProcessFormatId);
}

// Draft-only editor API: no persisted mutations occur until Save is pressed.
export async function readImportedTemplateDraft(file) {
  if (!file) throw new Error('请选择模板 JSON 文件');
  if (file.size > 2 * 1024 * 1024) throw new Error('模板文件不能超过 2 MB');
  const draft = normalizeImportedProcessFormat(JSON.parse(await file.text()));
  return {...draft, customized:true};
}

export function readTemplateDraft(id, mode = 'edit') {
  const original = state.processFormats.find(format => format.id === id) || getActiveProcessFormat();
  const draft = JSON.parse(JSON.stringify(original));
  if (mode !== 'edit') {
    draft.id = createId();
    draft.name = mode === 'copy' ? `${original.name} · 副本` : '我的新模板';
  }
  draft.customized = true;
  draft.fields.sort((a, b) => a.order - b.order);
  return draft;
}

export async function commitTemplateDraft(draft) {
  const name = String(draft.name || '').trim();
  if (!name) throw new Error('请填写模板名称');
  if (!draft.fields.length || !draft.fields.some(field => field.enabled)) throw new Error('请至少启用一个模块');
  if (draft.fields.some(field => !String(field.label || '').trim() || !String(field.displayName || field.label || '').trim())) throw new Error('请填写模块名称和 Excel 列名');
  const saved = {...draft, name, customized: true, fields: draft.fields.map((field, index) => normalizeProcessField({...field, order:index + 1}, index))};
  const previous = state.processFormats;
  const previousId = state.activeProcessFormatId;
  state.processFormats = previous.some(format => format.id === saved.id) ? previous.map(format => format.id === saved.id ? saved : format) : [...previous, saved];
  state.activeProcessFormatId = saved.id;
  try { await persistRecords(); } catch (error) { state.processFormats = previous; state.activeProcessFormatId = previousId; throw error; }
  renderProcessFormatControls();
  renderProcessRecords();
  showToast('模板已保存');
}

export async function shareTemplateById(id) {
  state.activeProcessFormatId = id;
  renderProcessFormatControls();
  await shareProcessFormat();
}

export async function deleteTemplateById(id) {
  state.activeProcessFormatId = id;
  await deleteProcessFormat();
  return !state.processFormats.some(format => format.id === id);
}

bootstrap().catch((error) => {
  console.error(error);
  showToast(`初始化失败：${error.message}`);
});

