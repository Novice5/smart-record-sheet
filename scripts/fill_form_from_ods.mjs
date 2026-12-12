#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import os from "node:os";

const require = createRequire(import.meta.url);
const WORKDIR = process.cwd();
const OUTPUT_DIR = path.join(WORKDIR, "output", "playwright");

function parseArgs(argv) {
  const args = {
    headed: true,
    dryRun: false,
    printData: false,
    loginWait: true,
    keepOpen: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    const next = argv[index + 1];
    switch (token) {
      case "--ods":
        args.ods = next;
        index += 1;
        break;
      case "--url":
        args.url = next;
        index += 1;
        break;
      case "--mapping":
        args.mapping = next;
        index += 1;
        break;
      case "--sheet":
        args.sheet = next;
        index += 1;
        break;
      case "--profile-dir":
        args.profileDir = next;
        index += 1;
        break;
      case "--python":
        args.python = next;
        index += 1;
        break;
      case "--headless":
        args.headed = false;
        break;
      case "--no-login-wait":
        args.loginWait = false;
        break;
      case "--dry-run":
        args.dryRun = true;
        break;
      case "--print-data":
        args.printData = true;
        break;
      case "--keep-open":
        args.keepOpen = true;
        break;
      default:
        if (token.startsWith("--")) {
          throw new Error(`Unknown option: ${token}`);
        }
        break;
    }
  }

  if (!args.ods) {
    throw new Error("Missing required argument: --ods <path-to-file.ods>");
  }
  return args;
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function resolvePythonBinary(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.PYTHON_BIN,
    "python",
    path.join(
      os.homedir(),
      ".cache",
      "codex-runtimes",
      "codex-primary-runtime",
      "dependencies",
      "python",
      "python.exe",
    ),
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    if (candidate !== "python" && !(await pathExists(candidate))) {
      continue;
    }
    const hasOdf = await pythonHasModule(candidate, "odf");
    if (hasOdf) {
      return candidate;
    }
  }

  throw new Error("No Python with the odf module was found. Use --python to specify one.");
}

function pythonHasModule(pythonBin, moduleName) {
  return new Promise((resolve) => {
    const child = spawn(
      pythonBin,
      ["-c", `import importlib.util; raise SystemExit(0 if importlib.util.find_spec("${moduleName}") else 1)`],
      { stdio: "ignore" },
    );
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0));
  });
}

function resolvePlaywrightPackage() {
  const candidates = [
    process.env.PLAYWRIGHT_PACKAGE_PATH,
    path.join(WORKDIR, "node_modules", "playwright"),
    path.join(
      os.homedir(),
      ".cache",
      "codex-runtimes",
      "codex-primary-runtime",
      "dependencies",
      "node",
      "node_modules",
      "playwright",
    ),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch {
      // try next location
    }
  }

  throw new Error(
    "Playwright package not found. Set PLAYWRIGHT_PACKAGE_PATH or install playwright locally.",
  );
}

function spawnJson(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `${command} exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (error) {
        reject(new Error(`Failed to parse JSON output: ${error.message}`));
      }
    });
  });
}

async function extractOdsData(args) {
  const python = await resolvePythonBinary(args.python);
  const scriptPath = path.join(WORKDIR, "scripts", "read_ods.py");
  const commandArgs = [scriptPath, path.resolve(WORKDIR, args.ods)];
  if (args.sheet) {
    commandArgs.push("--sheet", args.sheet);
  }
  return spawnJson(python, commandArgs, { cwd: WORKDIR });
}

async function loadMapping(mappingPath) {
  if (!mappingPath) {
    return {
      fields: [],
      autoFields: { enabled: true, includePatterns: ["^E\\d+$", "^M\\d+$"] },
      submit: false,
    };
  }
  const raw = (await fs.readFile(mappingPath, "utf-8")).replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function normalizeValue(value) {
  if (value == null) {
    return "";
  }
  if (typeof value === "number") {
    return String(value);
  }
  return String(value).trim();
}

function indexToColumn(index) {
  let current = index + 1;
  let result = "";
  while (current > 0) {
    const remainder = (current - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    current = Math.floor((current - 1) / 26);
  }
  return result;
}

function buildLookup(sheet) {
  const values = new Map();
  const cells = new Map();
  const rows = sheet?.rows ?? [];

  for (const [key, value] of Object.entries(sheet?.namedValues ?? {})) {
    values.set(normalizeValue(key), normalizeValue(value));
  }

  rows.forEach((row, rowIndex) => {
    row.forEach((value, colIndex) => {
      const text = normalizeValue(value);
      if (!text) {
        return;
      }
      const cellRef = `${indexToColumn(colIndex)}${rowIndex + 1}`;
      cells.set(cellRef, text);
    });
  });

  rows.forEach((row) => {
    const nonEmpty = row.map((value) => normalizeValue(value)).filter(Boolean);

    for (let index = 0; index < nonEmpty.length - 1; index += 2) {
      const key = nonEmpty[index];
      const value = nonEmpty[index + 1];
      if (!values.has(key)) {
        values.set(key, value);
      }
    }
  });

  return { values, cells };
}

function resolveValue(source, lookup) {
  if (typeof source === "string") {
    return lookup.values.get(source) ?? "";
  }
  if (source?.type === "literal") {
    return normalizeValue(source.value);
  }
  if (source?.type === "cell") {
    return lookup.cells.get(String(source.ref || "").toUpperCase()) ?? "";
  }
  if (source?.type === "first") {
    for (const key of source.keys ?? []) {
      const value = lookup.values.get(key);
      if (value) {
        return value;
      }
    }
  }
  return "";
}

function buildTasks(lookup, mapping) {
  const tasks = [];

  for (const field of mapping.fields ?? []) {
    const label = field.target?.label || field.source;
    const value = resolveValue(field.source, lookup);
    if (!value) {
      continue;
    }
    tasks.push({
      label,
      value,
      target: field.target || { strategy: "label", label },
    });
  }

  if (mapping.autoFields?.enabled !== false) {
    const patterns = (mapping.autoFields?.includePatterns ?? []).map((pattern) => new RegExp(pattern));
    const exclude = new Set(mapping.autoFields?.excludeKeys ?? []);
    for (const [key, value] of lookup.values.entries()) {
      if (!value || exclude.has(key)) {
        continue;
      }
      if (!patterns.some((pattern) => pattern.test(key))) {
        continue;
      }
      tasks.push({
        label: key,
        value,
        target: { strategy: "label", label: key },
      });
    }
  }

  const seen = new Set();
  return tasks.filter((task) => {
    const dedupeKey = `${task.target.strategy}:${task.target.selector || task.target.label}`;
    if (seen.has(dedupeKey)) {
      return false;
    }
    seen.add(dedupeKey);
    return true;
  });
}

async function ensureOutputDir() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });
}

async function promptForLogin(page) {
  process.stdout.write("请在浏览器里完成登录并打开目标页面，然后回到终端按回车继续...");
  await new Promise((resolve) => {
    process.stdin.resume();
    process.stdin.once("data", () => {
      process.stdin.pause();
      resolve();
    });
  });
  await page.waitForLoadState("domcontentloaded");
}

async function fillWithSelector(page, selector, value) {
  const locator = page.locator(selector).first();
  await locator.waitFor({ state: "visible", timeout: 10000 });
  const tagName = await locator.evaluate((node) => node.tagName.toLowerCase());

  if (tagName === "input" || tagName === "textarea") {
    await locator.fill(value);
    return true;
  }

  const isContentEditable = await locator.evaluate((node) => node.isContentEditable);
  if (isContentEditable) {
    await locator.click();
    await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
    await page.keyboard.type(value);
    return true;
  }

  return false;
}

async function fillByLabel(page, label, value) {
  const result = await page.evaluate(
    ({ labelText, nextValue }) => {
      const normalize = (text) => String(text || "").replace(/\s+/g, " ").trim();
      const isEditable = (element) => {
        if (!element) {
          return false;
        }
        const tag = element.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select") {
          return true;
        }
        return element.isContentEditable === true;
      };

      const getTextMatches = () => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const matches = [];
        while (walker.nextNode()) {
          const text = normalize(walker.currentNode.textContent);
          if (text === labelText) {
            const parent = walker.currentNode.parentElement;
            if (parent) {
              matches.push(parent);
            }
          }
        }
        return matches;
      };

      const candidates = [];
      const pushEditable = (element, score) => {
        if (isEditable(element)) {
          candidates.push({ element, score });
        }
      };

      for (const labelElement of getTextMatches()) {
        const row = labelElement.closest("tr");
        if (row) {
          const editables = Array.from(
            row.querySelectorAll("input, textarea, select, [contenteditable='true']"),
          );
          editables.forEach((element, index) => pushEditable(element, index));
        }

        let sibling = labelElement.nextElementSibling;
        let distance = 0;
        while (sibling && distance < 6) {
          if (isEditable(sibling)) {
            pushEditable(sibling, distance);
          }
          const nested = sibling.querySelector?.("input, textarea, select, [contenteditable='true']");
          if (nested) {
            pushEditable(nested, distance + 0.2);
          }
          sibling = sibling.nextElementSibling;
          distance += 1;
        }

        const nearestCell = labelElement.closest("td, th, div, label");
        if (nearestCell?.parentElement) {
          const parentEditables = Array.from(
            nearestCell.parentElement.querySelectorAll("input, textarea, select, [contenteditable='true']"),
          );
          parentEditables.forEach((element, index) => pushEditable(element, index + 0.1));
        }
      }

      candidates.sort((left, right) => left.score - right.score);
      const target = candidates[0]?.element;
      if (!target) {
        return { ok: false, reason: `没有找到标签 ${labelText} 对应的可编辑控件` };
      }

      target.scrollIntoView({ block: "center", inline: "center" });
      target.focus();
      const tag = target.tagName.toLowerCase();
      if (tag === "input" || tag === "textarea") {
        target.value = nextValue;
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, tag };
      }
      if (tag === "select") {
        const option = Array.from(target.options).find(
          (item) => normalize(item.textContent) === nextValue || item.value === nextValue,
        );
        if (option) {
          target.value = option.value;
          target.dispatchEvent(new Event("change", { bubbles: true }));
          return { ok: true, tag };
        }
        return { ok: false, reason: `下拉框未找到值 ${nextValue}` };
      }
      if (target.isContentEditable) {
        target.textContent = nextValue;
        target.dispatchEvent(new Event("input", { bubbles: true }));
        target.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, tag: "contenteditable" };
      }

      return { ok: false, reason: `标签 ${labelText} 命中了不可填写控件` };
    },
    { labelText: label, nextValue: value },
  );

  if (!result?.ok) {
    throw new Error(result?.reason || `Unable to fill label ${label}`);
  }
}

async function executeTasks(page, tasks) {
  const results = [];
  for (const task of tasks) {
    try {
      if (task.target.strategy === "selector") {
        const ok = await fillWithSelector(page, task.target.selector, task.value);
        if (!ok) {
          throw new Error(`Selector ${task.target.selector} is not editable`);
        }
      } else {
        await fillByLabel(page, task.target.label || task.label, task.value);
      }
      results.push({ ...task, status: "filled" });
    } catch (error) {
      results.push({ ...task, status: "failed", error: error.message });
    }
  }
  return results;
}

async function saveReport(payload) {
  await ensureOutputDir();
  const reportPath = path.join(OUTPUT_DIR, `fill-report-${Date.now()}.json`);
  await fs.writeFile(reportPath, JSON.stringify(payload, null, 2), "utf-8");
  return reportPath;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const odsData = await extractOdsData(args);
  const mappingPath = args.mapping ? path.resolve(WORKDIR, args.mapping) : null;
  const mapping = await loadMapping(mappingPath);
  const sheet = args.sheet
    ? odsData.sheets.find((item) => item.name === args.sheet)
    : odsData.sheets[0];

  if (!sheet) {
    throw new Error("No worksheet could be read from the ODS file.");
  }

  const lookup = buildLookup(sheet);
  const tasks = buildTasks(lookup, mapping);

  if (args.printData || args.dryRun) {
    const preview = {
      file: odsData.file,
      sheet: sheet.name,
      namedValues: Object.fromEntries(lookup.values.entries()),
      cells: Object.fromEntries(lookup.cells.entries()),
      tasks,
    };
    console.log(JSON.stringify(preview, null, 2));
    if (args.dryRun) {
      return;
    }
  }

  const finalUrl = args.url || mapping.url;
  if (!finalUrl) {
    throw new Error("Missing target URL. Pass --url or set url in the mapping file.");
  }

  const playwright = resolvePlaywrightPackage();
  const userDataDir = path.resolve(
    WORKDIR,
    args.profileDir || mapping.profileDir || path.join(".tmp", "playwright-profile"),
  );
  await fs.mkdir(userDataDir, { recursive: true });
  await ensureOutputDir();

  const context = await playwright.chromium.launchPersistentContext(userDataDir, {
    headless: !args.headed,
    channel: mapping.channel || "chrome",
    viewport: null,
  });

  const page = context.pages()[0] || (await context.newPage());
  await page.goto(finalUrl, { waitUntil: "domcontentloaded" });

  if (mapping.loginWait !== false && args.loginWait) {
    await promptForLogin(page);
  }

  const results = await executeTasks(page, tasks);
  const screenshotPath = path.join(OUTPUT_DIR, `filled-${Date.now()}.png`);
  await page.screenshot({ path: screenshotPath, fullPage: true });

  if (mapping.submit === true) {
    const submitSelector = mapping.submitSelector || "button[type='submit']";
    await page.locator(submitSelector).first().click();
  }

  const reportPath = await saveReport({
    sourceFile: odsData.file,
    sheet: sheet.name,
    url: finalUrl,
    screenshotPath,
    results,
  });

  const filled = results.filter((item) => item.status === "filled").length;
  const failed = results.filter((item) => item.status === "failed");

  console.log(`已填写 ${filled} 个字段`);
  console.log(`截图: ${screenshotPath}`);
  console.log(`报告: ${reportPath}`);

  if (failed.length > 0) {
    console.log("以下字段填写失败:");
    failed.forEach((item) => {
      console.log(`- ${item.label}: ${item.error}`);
    });
  }

  if (!args.keepOpen) {
    await context.close();
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
