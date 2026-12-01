var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// workflow-routing.ts
function workflowStepTransitions(steps, index) {
  const step = steps[index];
  if (!step) throw new Error("Workflow step is absent");
  if (step.transitions?.length) return step.transitions;
  const next = steps[index + 1];
  if (!next) return [];
  if (step.stepKind === "code" || step.stepKind === "delay") return [{ toStepId: next.id, mode: "default" }];
  return [{ toStepId: next.id, mode: step.transitionMode || "default", evaluatePrompt: step.evaluatePrompt, forceContinue: step.forceContinue }];
}
function findWorkflowEntry(steps) {
  if (!steps.length) return null;
  const incoming = new Set(steps.flatMap((step) => (step.transitions || []).map((t) => t.toStepId)));
  const candidates = steps.filter((step) => !incoming.has(step.id));
  if (!candidates.length) return steps[0];
  return candidates.sort((a, b) => (a.position?.x ?? 0) - (b.position?.x ?? 0))[0];
}
function evaluateWorkflowCondition(expression, input, outputs) {
  if (!expression || !expression.trim()) return false;
  const sandbox = {
    input: input || "",
    outputs,
    String,
    Number,
    Boolean,
    Array,
    Object,
    JSON,
    Math,
    Date,
    RegExp,
    console: { log: () => {
    } }
  };
  const source = expression.trim().startsWith("return") ? `(function(){ ${expression} })()` : `(${expression})`;
  return !!vm.runInNewContext(source, sandbox, { timeout: 500 });
}
async function resolveWorkflowTransition(steps, index, input, succeeded, transitions, outputs, host) {
  if (!transitions?.length) {
    const next = steps[index + 1];
    return { nextStepId: next?.id ?? null, reason: next ? "linear" : "end" };
  }
  for (const transition of transitions) {
    const target = steps.find((step) => step.id === transition.toStepId);
    if (!target) continue;
    if (transition.mode === "force" || transition.forceContinue) return { nextStepId: target.id, reason: "force" };
    if (transition.mode === "default") {
      if (succeeded) return { nextStepId: target.id, reason: "default" };
    } else if (transition.mode === "eval") {
      try {
        const response = await host.evaluate(transition, target, input);
        if (/\bYES\b/i.test(response) && !/\bNO\b/i.test(response)) return { nextStepId: target.id, reason: "eval:yes" };
      } catch (error) {
        host.onError("eval", error);
      }
    } else if (transition.mode === "conditional") {
      try {
        if (evaluateWorkflowCondition(transition.condition || "", input, outputs)) return { nextStepId: target.id, reason: "conditional:true" };
      } catch (error) {
        host.onError("condition", error);
      }
    }
  }
  return { nextStepId: null, reason: "no-match" };
}
var vm;
var init_workflow_routing = __esm({
  "workflow-routing.ts"() {
    vm = __toESM(require("vm"));
  }
});

// workflow-nesting.ts
function workflowClosure(root, catalog = []) {
  const found = /* @__PURE__ */ new Map();
  let visits = 0;
  const visit = (workflow, ancestors) => {
    if (++visits > MAX_PLAN_STEPS) throw new Error(`Expanded workflow exceeds ${MAX_PLAN_STEPS} invocations`);
    if (ancestors.includes(workflow.id)) throw new Error(`Workflow nesting cycle: ${[...ancestors, workflow.id].join(" -> ")}`);
    if (ancestors.length >= MAX_WORKFLOW_DEPTH) throw new Error(`Workflow nesting exceeds ${MAX_WORKFLOW_DEPTH} levels`);
    if (!workflow.id || !Array.isArray(workflow.steps) || !workflow.steps.length || workflow.steps.some((step) => !step || typeof step.id !== "string" || !step.id) || new Set(workflow.steps.map((step) => step.id)).size !== workflow.steps.length) throw new Error("Invalid workflow identity or steps");
    for (const step of workflow.steps) {
      if (step.stepKind !== "workflow") continue;
      const matches = catalog.filter((item) => item.id === step.workflowId);
      if (typeof step.workflowId !== "string" || !step.workflowId || matches.length !== 1) throw new Error(`Missing or ambiguous referenced workflow (${step.workflowId || step.id})`);
      const child = matches[0];
      visit(child, [...ancestors, workflow.id]);
      found.set(child.id, child);
    }
  };
  visit(root, []);
  return [...found.values()];
}
function workflowExecutionPlan(definition) {
  const root = definition.workflow;
  const scopes = /* @__PURE__ */ new Map(), steps = [];
  const used = new Set(root.steps.map((step) => step.id));
  const internal = (parts) => {
    let id2 = `@nested:${JSON.stringify(parts)}`;
    while (used.has(id2)) id2 = "@" + id2;
    used.add(id2);
    return id2;
  };
  const expand = (workflow, path49, returnId, enterId, inheritedBranch = false) => {
    const ids = new Map(workflow.steps.map((step) => [step.id, path49.length ? internal([...path49, step.id]) : step.id]));
    const entries = new Map(workflow.steps.map((step) => [step.id, step.stepKind === "workflow" ? internal([...path49, step.id, "enter"]) : ids.get(step.id)]));
    for (const [index, source] of workflow.steps.entries()) {
      const id2 = ids.get(source.id);
      const scope = { workflow, path: path49, localId: source.id, rootStepId: path49[0] || source.id, returnId, enterId, handoffBranch: inheritedBranch || !!workflow.handoffBranch };
      const transitions = workflowStepTransitions(workflow.steps, index).map((edge) => {
        if (!entries.has(edge.toStepId)) throw new Error("Workflow transition references a missing step");
        return { ...edge, toStepId: entries.get(edge.toStepId) };
      });
      if (source.stepKind === "workflow") {
        const child = definition.workflows?.find((item) => item.id === source.workflowId);
        if (!child) throw new Error("Referenced workflow is unavailable");
        const entryId = entries.get(source.id);
        scopes.set(entryId, { ...scope, boundary: "enter" });
        const entryStep = { id: entryId, stepKind: "workflow", transitions: [] };
        steps.push(entryStep);
        const childEntry = expand(child, [...path49, source.id], id2, entryId, scope.handoffBranch);
        entryStep.transitions = [{ toStepId: childEntry, mode: "default" }];
        scopes.set(id2, { ...scope, boundary: "return" });
      } else scopes.set(id2, scope);
      steps.push({ ...source, id: id2, transitions });
      if (steps.length > MAX_PLAN_STEPS) throw new Error(`Expanded workflow exceeds ${MAX_PLAN_STEPS} steps`);
    }
    return entries.get(findWorkflowEntry(workflow.steps).id);
  };
  const entry = expand(root, []);
  return { steps, entry, scopes };
}
function workflowStepContext(plan, stepId, state) {
  const scope = plan.scopes.get(stepId);
  let start = 0;
  if (scope.enterId) {
    for (let i = state.steps.length - 1; i >= 0; i--) if (state.steps[i].stepId === scope.enterId) {
      start = i + 1;
      break;
    }
  }
  const outputs = /* @__PURE__ */ Object.create(null);
  let previous;
  for (const item of state.steps.slice(start)) {
    const known = plan.scopes.get(item.stepId);
    if (item.status === "in_flight" || !known || known.boundary === "enter" || JSON.stringify(known.path) !== JSON.stringify(scope.path)) continue;
    outputs[known.localId] = item.output || "";
    previous = { stepId: known.localId, output: item.output || "" };
  }
  const input = previous?.output ?? (scope.enterId ? state.steps[start - 1]?.output || "" : "");
  return { scope, outputs, input, previous: previous || (scope.enterId ? { stepId: "workflow input", output: input } : void 0) };
}
function workflowPlanNext(plan, stepId, next) {
  return next || plan.scopes.get(stepId)?.returnId || null;
}
var MAX_WORKFLOW_DEPTH, MAX_PLAN_STEPS;
var init_workflow_nesting = __esm({
  "workflow-nesting.ts"() {
    init_workflow_routing();
    MAX_WORKFLOW_DEPTH = 16;
    MAX_PLAN_STEPS = 1e4;
  }
});

// cooperative-json.ts
async function run(work) {
  let deadline = import_perf_hooks.performance.now() + 4;
  for (; ; ) {
    const next = work.next();
    if (next.done) return next.value;
    if (import_perf_hooks.performance.now() >= deadline) {
      await new Promise((resolve17) => (0, import_timers.setImmediate)(resolve17));
      deadline = import_perf_hooks.performance.now() + 4;
    }
  }
}
async function parseCooperatively(text3) {
  let offset = 0, budget = CHUNK;
  const decoded = /* @__PURE__ */ new Map();
  let decodedSize = 0;
  const strings = /* @__PURE__ */ new Map();
  let stringsSize = 0;
  function decode(source) {
    const previous = decoded.get(source);
    if (previous !== void 0) return previous;
    const value2 = JSON.parse('"' + source + '"');
    const size = 2 * (source.length + value2.length);
    if (decodedSize + size <= 1024 * 1024 && decoded.size < 1024) {
      decoded.set(source, value2);
      decodedSize += size;
    }
    return value2;
  }
  function* step() {
    if (--budget <= 0) {
      budget = CHUNK;
      yield;
    }
  }
  function* whitespace() {
    while (offset < text3.length && /[\x20\t\r\n]/.test(text3[offset])) {
      offset++;
      yield* step();
    }
  }
  function* string() {
    if (text3[offset++] !== '"') throw invalid();
    const start = offset, boundaries = [];
    let chunkStart = start;
    while (offset < text3.length) {
      const char = text3.charCodeAt(offset++);
      if (char === 34) {
        const end = offset - 1, length = end - start;
        const encoded = length >= CHUNK && length <= 4 * 1024 * 1024 ? text3.slice(start, end) : void 0;
        const previous = encoded === void 0 ? void 0 : strings.get(encoded);
        if (previous !== void 0) return previous;
        const pieces = [];
        chunkStart = start;
        for (const boundary of boundaries) {
          pieces.push(decode(text3.slice(chunkStart, boundary)));
          chunkStart = boundary;
          yield;
        }
        pieces.push(decode(text3.slice(chunkStart, end)));
        const value2 = pieces.join("");
        const size = encoded === void 0 ? 0 : 2 * (encoded.length + value2.length);
        if (encoded !== void 0 && strings.size < 1024 && stringsSize + size <= 16 * 1024 * 1024) {
          strings.set(encoded, value2);
          stringsSize += size;
        }
        return value2;
      }
      if (char < 32) throw invalid();
      if (char === 92) {
        if (text3[offset] === "u") offset += 5;
        else offset++;
      }
      if (offset - chunkStart >= CHUNK) {
        boundaries.push(offset);
        chunkStart = offset;
        yield;
      }
    }
    throw invalid();
  }
  const stack = [];
  let root;
  function accept(item) {
    const parent = stack[stack.length - 1];
    if (!parent) {
      root = item;
      return;
    }
    if (parent.array) parent.result.push(item);
    else Object.defineProperty(parent.result, parent.key, { value: item, writable: true, enumerable: true, configurable: true });
    parent.state = "separator";
  }
  function* value() {
    yield* whitespace();
    const char = text3[offset];
    if (char === '"') {
      accept(yield* string());
      return;
    }
    if (char === "{" || char === "[") {
      const array = char === "[", result = array ? [] : {};
      accept(result);
      offset++;
      stack.push({ array, result, state: "first" });
      return;
    }
    const start = offset;
    while (offset < text3.length && !/[\x20\t\r\n,\]}]/.test(text3[offset])) {
      offset++;
      yield* step();
    }
    if (offset === start) throw invalid();
    accept(JSON.parse(text3.slice(start, offset)));
  }
  try {
    return await run(function* () {
      yield* value();
      while (stack.length) {
        yield* step();
        yield* whitespace();
        const frame = stack[stack.length - 1], end = frame.array ? "]" : "}";
        if (frame.state === "first" && text3[offset] === end) {
          offset++;
          stack.pop();
          continue;
        }
        if (frame.state === "separator") {
          const separator = text3[offset++];
          if (separator === end) {
            stack.pop();
            continue;
          }
          if (separator !== ",") throw invalid();
          frame.state = frame.array ? "value" : "key";
          continue;
        }
        if (!frame.array && (frame.state === "first" || frame.state === "key")) {
          frame.key = yield* string();
          yield* whitespace();
          if (text3[offset++] !== ":") throw invalid();
          frame.state = "value";
          continue;
        }
        yield* value();
      }
      yield* whitespace();
      if (offset !== text3.length) throw invalid();
      return root;
    }());
  } catch {
    throw invalid();
  }
}
function captureJsonStructure(value, space = 2) {
  const strings = [];
  const skeleton = JSON.stringify(value, (_key, item) => {
    if (import_util.types.isStringObject(item)) item = String(item);
    if (typeof item !== "string") return item;
    const index = strings.push(item) - 1;
    return `@autooc-string-${index}`;
  }, space);
  if (skeleton === void 0) throw new Error("Settings are not serializable");
  return { skeleton, strings };
}
function matchesJsonStructure(value, captured) {
  const current = captureJsonStructure(value);
  return current.skeleton === captured.skeleton && current.strings.length === captured.strings.length && current.strings.every((item, index) => item === captured.strings[index]);
}
function cloneJsonStructure(value) {
  return cloneCapturedJson(captureJsonStructure(value));
}
function cloneCapturedJson({ skeleton, strings }) {
  return JSON.parse(skeleton, (_key, item) => typeof item === "string" && /^@autooc-string-\d+$/.test(item) ? strings[Number(item.slice(15))] : item);
}
function encodeCapturedJson({ skeleton, strings }) {
  return function* () {
    const markers = /"@autooc-string-(\d+)"(?!\s*:)/g;
    let previous = 0, match;
    while (match = markers.exec(skeleton)) {
      yield skeleton.slice(previous, match.index);
      yield '"';
      const source = strings[Number(match[1])];
      for (let start = 0; start < source.length; ) {
        let end = Math.min(start + CHUNK, source.length);
        if (end < source.length && source.charCodeAt(end - 1) >= 55296 && source.charCodeAt(end - 1) <= 56319 && source.charCodeAt(end) >= 56320 && source.charCodeAt(end) <= 57343) end--;
        yield JSON.stringify(source.slice(start, end)).slice(1, -1);
        start = end;
      }
      yield '"';
      previous = markers.lastIndex;
    }
    yield skeleton.slice(previous);
  }();
}
async function consume(parts, accept) {
  await run(function* () {
    for (const part of parts) {
      accept(part);
      yield;
    }
  }());
}
async function hashJsonCooperatively(value) {
  const source = encodeCapturedJson(captureJsonStructure(value)), hash4 = (0, import_crypto3.createHash)("sha256");
  await consume(source, (part) => {
    hash4.update(part, "utf8");
  });
  return hash4.digest("hex");
}
async function hashTextCooperatively(text3) {
  const hash4 = (0, import_crypto3.createHash)("sha256");
  await consume(function* () {
    for (let start = 0; start < text3.length; ) {
      let end = Math.min(start + CHUNK, text3.length);
      if (end < text3.length && text3.charCodeAt(end - 1) >= 55296 && text3.charCodeAt(end - 1) <= 56319 && text3.charCodeAt(end) >= 56320 && text3.charCodeAt(end) <= 57343) end--;
      yield text3.slice(start, end);
      start = end;
    }
  }(), (part) => {
    hash4.update(part, "utf8");
  });
  return hash4.digest("hex");
}
var import_crypto3, import_timers, import_perf_hooks, import_util, CHUNK, invalid;
var init_cooperative_json = __esm({
  "cooperative-json.ts"() {
    import_crypto3 = require("crypto");
    import_timers = require("timers");
    import_perf_hooks = require("perf_hooks");
    import_util = require("util");
    CHUNK = 16 * 1024;
    invalid = () => new SyntaxError("Cannot read valid AutoOC configuration");
  }
});

// path-identity.ts
function physicalPath(location) {
  return process.platform === "win32" ? fs.realpathSync.native(location) : fs.realpathSync(location);
}
function samePhysicalPath(left, right) {
  return path2.relative(physicalPath(left), physicalPath(right)) === "";
}
function isWithinPhysicalPath(root, location) {
  const relative13 = path2.relative(physicalPath(root), physicalPath(location));
  return relative13 !== ".." && !relative13.startsWith(".." + path2.sep) && !path2.isAbsolute(relative13);
}
var fs, path2;
var init_path_identity = __esm({
  "path-identity.ts"() {
    fs = __toESM(require("fs"));
    path2 = __toESM(require("path"));
  }
});

// installed-workflow-location.ts
function regularDirectory(directory2) {
  const stat = fs2.lstatSync(directory2);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Installation must use regular directories");
}
function optionalStat(file) {
  try {
    return fs2.lstatSync(file);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
}
function resolveInstalledWorkflowLocation(vaultPath, installationDirectory) {
  if (!path3.isAbsolute(vaultPath)) throw new Error("Explicit absolute vault required");
  const vault = physicalPath(vaultPath);
  regularDirectory(vault);
  let relative13 = path3.join(".obsidian", "plugins", "auto-oc");
  if (installationDirectory !== void 0) {
    if (typeof installationDirectory !== "string" || !installationDirectory || installationDirectory.includes("\0") || installationDirectory.split(/[\\/]/).some((part) => part === "." || part === "..")) {
      throw new Error("Invalid installation location");
    }
    if (process.platform === "win32" && path3.isAbsolute(installationDirectory)) {
      let inspected = path3.parse(installationDirectory).root;
      for (const part of installationDirectory.slice(inspected.length).split(/[\\/]/)) {
        if (!part || part.includes(":")) throw new Error("Invalid installation component");
        inspected = path3.join(inspected, part);
        regularDirectory(inspected);
      }
      relative13 = path3.relative(vault, physicalPath(inspected));
    } else {
      relative13 = path3.isAbsolute(installationDirectory) ? path3.relative(path3.resolve(vaultPath), installationDirectory) : installationDirectory;
    }
    if (!relative13 || path3.isAbsolute(relative13) || relative13.split(/[\\/]/).some((part) => part === ".." || part.includes(":"))) {
      throw new Error("Installation must remain inside the vault");
    }
  }
  let directory2 = vault;
  for (const part of relative13.split(/[\\/]/)) {
    if (!part) throw new Error("Invalid installation component");
    directory2 = path3.join(directory2, part);
    regularDirectory(directory2);
  }
  directory2 = physicalPath(directory2);
  if (!isWithinPhysicalPath(vault, directory2)) throw new Error("Installation must remain inside the vault");
  const configurationFile = path3.join(directory2, "data.json");
  const configStat = optionalStat(configurationFile);
  if (configStat && (configStat.isSymbolicLink() || !configStat.isFile())) throw new Error("Configuration must be a regular file");
  const runtimeDirectory = path3.join(directory2, "runtime");
  const runtimeStat = optionalStat(runtimeDirectory);
  if (runtimeStat && (runtimeStat.isSymbolicLink() || !runtimeStat.isDirectory())) throw new Error("Invalid runtime directory");
  return { vault, installationDirectory: directory2, configurationFile, runtimeDirectory };
}
function ensureInstalledWorkflowRuntime(location) {
  const current = resolveInstalledWorkflowLocation(location.vault, location.installationDirectory);
  if (current.runtimeDirectory !== location.runtimeDirectory) throw new Error("Installation location changed");
  try {
    fs2.mkdirSync(current.runtimeDirectory);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  regularDirectory(current.runtimeDirectory);
}
var fs2, path3;
var init_installed_workflow_location = __esm({
  "installed-workflow-location.ts"() {
    fs2 = __toESM(require("fs"));
    path3 = __toESM(require("path"));
    init_path_identity();
  }
});

// catalog-transaction.ts
function catalogTransaction(file, operation, transaction) {
  const key = path4.join(physicalPath(path4.dirname(file)), path4.basename(file));
  if (transaction) {
    const current = owners.get(transaction);
    if (!current?.active || current.key !== key) return Promise.reject(new Error("Invalid or expired catalog transaction"));
    return operation(transaction);
  }
  const result = (tails.get(key) || Promise.resolve()).then(async () => {
    const state = { key, active: true };
    const owner = Object.freeze({});
    owners.set(owner, state);
    try {
      return await operation(owner);
    } finally {
      state.active = false;
    }
  });
  const tail = result.then(() => {
  }, () => {
  });
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return result;
}
var path4, tails, owners;
var init_catalog_transaction = __esm({
  "catalog-transaction.ts"() {
    init_path_identity();
    path4 = __toESM(require("path"));
    tails = /* @__PURE__ */ new Map();
    owners = /* @__PURE__ */ new WeakMap();
  }
});

// workspace-conflicts.ts
function independentGitWorkspaces(a, b) {
  try {
    a = physicalPath(a);
    b = physicalPath(b);
    if (samePhysicalPath(a, b)) return false;
    const git2 = (cwd, ...args) => (0, import_child_process.execFileSync)(
      "git",
      ["-c", "safe.directory=" + cwd.replace(/\\/g, "/"), ...args],
      { cwd, encoding: "utf8", windowsHide: true, timeout: 5e3, stdio: ["ignore", "pipe", "pipe"] }
    ).trim();
    const identity3 = (cwd) => ({
      root: physicalPath(git2(cwd, "rev-parse", "--show-toplevel")),
      common: physicalPath(path5.resolve(cwd, git2(cwd, "rev-parse", "--git-common-dir"))),
      gitDir: physicalPath(path5.resolve(cwd, git2(cwd, "rev-parse", "--git-dir")))
    });
    const left = identity3(a), right = identity3(b);
    if (!samePhysicalPath(a, left.root) || !samePhysicalPath(b, right.root) || !samePhysicalPath(left.common, right.common) || samePhysicalPath(left.gitDir, right.gitDir)) return false;
    const roots = git2(a, "worktree", "list", "--porcelain", "-z").split("\0").filter((field) => field.startsWith("worktree ")).map((field) => field.slice(9));
    if (![a, b].every((root) => roots.some((entry) => samePhysicalPath(entry, root)))) return false;
    const parent = isWithinPhysicalPath(a, b) ? a : isWithinPhysicalPath(b, a) ? b : void 0;
    if (parent) {
      const child = parent === a ? b : a;
      git2(parent, "check-ignore", "--quiet", "--", path5.relative(parent, child).replace(/\\/g, "/") + "/");
    }
    return true;
  } catch {
    return false;
  }
}
var path5, import_child_process;
var init_workspace_conflicts = __esm({
  "workspace-conflicts.ts"() {
    path5 = __toESM(require("path"));
    import_child_process = require("child_process");
    init_path_identity();
  }
});

// work-pages.ts
function catalogAbsolutePath(directory2, archived) {
  return path6.isAbsolute(directory2) || archived && /^[a-zA-Z]:[\\/]/.test(directory2) && !directory2.includes("\0");
}
function validateWorkPages(settings) {
  if (settings.worktreesEnabled !== void 0 && typeof settings.worktreesEnabled !== "boolean") throw new Error("Invalid worktree preference");
  if (settings.workPages !== void 0 && !Array.isArray(settings.workPages)) throw new Error("Invalid work pages; existing data has been preserved");
  if (settings.deletedWorkPages !== void 0 && !Array.isArray(settings.deletedWorkPages)) throw new Error("Invalid deleted page history; existing data has been preserved");
  for (const entry of settings.deletedWorkPages || []) {
    if (!entry || !entry.page || entry.page.archived !== true || typeof entry.deletedAt !== "string" || !Number.isFinite(Date.parse(entry.deletedAt)) || entry.page.worktreeRemoval && entry.page.worktreeRemoval.status !== "removed") throw new Error("Invalid deleted page evidence; existing data has been preserved");
  }
  const ids = /* @__PURE__ */ new Set();
  for (const page of [...settings.workPages || [], ...(settings.deletedWorkPages || []).map((entry) => entry.page)]) {
    if (!page || !/^[a-zA-Z0-9-]{1,80}$/.test(page.id) || ["main", "general"].includes(page.id) || ids.has(page.id) || typeof page.name !== "string" || !page.name.trim() || typeof page.objective !== "string" || typeof page.directory !== "string" || !catalogAbsolutePath(page.directory, page.archived === true) || !["folder", "worktree"].includes(page.kind) || !Array.isArray(page.workflowIds) || !Array.isArray(page.taskIds) || [...page.workflowIds, ...page.taskIds].some((id2) => typeof id2 !== "string" || !id2)) {
      throw new Error("Invalid work page; existing data has been preserved");
    }
    ids.add(page.id);
    if (page.requirementId !== void 0 && (typeof page.requirementId !== "string" || !page.requirementId.trim() || page.requirementId.length > 200) || page.requirementFile !== void 0 && (!page.requirementId || page.requirementFile?.path !== ".autooc/requirement.md" || !/^[a-f0-9]{64}$/.test(page.requirementFile?.sha256))) throw new Error("Invalid page requirement metadata");
    const removal = page.worktreeRemoval;
    if (removal && (removal.mode !== void 0 && removal.mode !== "discard" || removal.mode === "discard" && (!removal.proof?.discard || !/^[a-f0-9]{64}$/.test(removal.proof.discard.treeHash) || !/^[a-f0-9]{40,64}$/.test(removal.proof.discard.comparisonBase)) || removal.mode !== "discard" && removal.proof?.discard !== void 0)) throw new Error("Invalid discard evidence; existing data has been preserved");
    if (removal !== void 0 && (!removal || page.kind !== "worktree" || page.archived !== true || !["pending", "removed"].includes(removal.status) || typeof removal.token !== "string" || !/^[a-f0-9-]{36}$/.test(removal.token) || typeof removal.ownerToken !== "string" || !/^[a-f0-9-]{36}$/.test(removal.ownerToken) || typeof removal.requestedAt !== "string" || !Number.isFinite(Date.parse(removal.requestedAt)) || removal.status === "removed" && (typeof removal.completedAt !== "string" || !Number.isFinite(Date.parse(removal.completedAt))) || !removal.proof || ["directory", "repository", "commonDirectory", "gitDirectory"].some((key) => typeof removal.proof[key] !== "string" || !catalogAbsolutePath(removal.proof[key], page.archived === true)) || ["branch", "head", "directoryIdentity", "gitIdentity"].some((key) => typeof removal.proof[key] !== "string" || !removal.proof[key]) || removal.proof.directory !== page.directory || removal.proof.repository !== page.repository || removal.proof.branch !== page.branch)) {
      throw new Error("Invalid worktree removal evidence; existing data has been preserved");
    }
  }
  for (const key of ["pageRuns", "pageTerminalClaims", "worktreeNoticeDismissed"]) {
    if (settings[key] !== void 0 && !Array.isArray(settings[key])) throw new Error("Invalid " + key + "; existing data has been preserved");
  }
  if (settings.worktreeNoticeDismissed?.some((key) => typeof key !== "string" || !key)) throw new Error("Invalid worktree notice preferences");
  if (settings.pageTerminalClaims?.some((claim) => !claim || typeof claim.id !== "string" || !claim.id || typeof claim.pageId !== "string" || typeof claim.directory !== "string" || !path6.isAbsolute(claim.directory) || typeof claim.createdAt !== "string" || claim.exclusive !== void 0 && typeof claim.exclusive !== "boolean")) throw new Error("Invalid page terminal reservations; existing data has been preserved");
  if (settings.pageRuns?.some((run2) => !run2 || typeof run2.runId !== "string" || !/^[a-f0-9-]+$/.test(run2.runId) || typeof run2.pageId !== "string" || typeof run2.sourceId !== "string" || typeof run2.task !== "boolean" || typeof run2.workflowId !== "string" || typeof run2.name !== "string" || typeof run2.createdAt !== "string" || typeof run2.uncertain !== "boolean" || !Number.isSafeInteger(run2.revision) || run2.revision < 0 || !["ready", "in_flight", "completed", "failed", "abandoned"].includes(run2.phase))) throw new Error("Invalid page history; existing data has been preserved");
}
function selectWorkPage(settings, id2) {
  validateWorkPages(settings);
  const matches = (settings.workPages || []).filter((page) => page.id === id2);
  if (matches.length !== 1) throw new Error("Work page is missing or ambiguous");
  return matches[0];
}
async function registerWorkPage(settings, page, save, assertAdmission) {
  validateWorkPages(settings);
  validateWorkPages({ workPages: [page] });
  if (settings.deletedWorkPages?.some((entry) => entry.page.id === page.id)) throw new Error("Page ID belongs to deleted page history. Create a new page with a new ID.");
  if (page.kind === "worktree") {
    for (; ; ) {
      const observed = JSON.stringify(settings.workPages);
      await assertPageBranchOwnership(settings, page.repository, page.branch, page.id);
      if (observed === JSON.stringify(settings.workPages)) break;
    }
    validateWorkPages(settings);
    if (settings.deletedWorkPages?.some((entry) => entry.page.id === page.id)) throw new Error("Page ID belongs to deleted page history. Create a new page with a new ID.");
  }
  assertAdmission?.();
  const previous = settings.workPages, existing = previous?.find((item) => item.id === page.id);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(page)) throw new Error("Page ID already exists with different settings");
    return;
  }
  assertPageDirectoryAvailable(settings, page.directory);
  const next = [...previous || [], page];
  settings.workPages = next;
  try {
    await save();
  } catch (error) {
    if (settings.workPages === next) settings.workPages = previous;
    throw error;
  }
}
function pageResourcePath(directory2) {
  if (!path6.isAbsolute(directory2)) throw new Error("Page resources require a native absolute path");
  let current = path6.resolve(directory2);
  const missing = [];
  for (; ; ) {
    try {
      fs3.lstatSync(current);
      const resolved = physicalPath(current);
      if (!fs3.statSync(resolved).isDirectory()) throw new Error("Not a directory");
      return path6.join(resolved, ...missing);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      try {
        fs3.lstatSync(current);
        throw new Error("Unresolvable directory identity");
      } catch (probe) {
        if (probe.code !== "ENOENT") throw probe;
      }
      const parent = path6.dirname(current);
      if (parent === current) throw error;
      missing.unshift(path6.basename(current));
      current = parent;
    }
  }
}
function pageResourcesOverlap(left, right) {
  const within = (root, child) => {
    const rel = path6.relative(root, child);
    return rel !== ".." && !rel.startsWith(".." + path6.sep) && !path6.isAbsolute(rel);
  };
  return within(left, right) || within(right, left);
}
function assertPageDirectoryAvailable(settings, directory2, exceptId) {
  validateWorkPages(settings);
  const target = directory2 === void 0 ? void 0 : pageResourcePath(directory2);
  for (const page of settings.workPages || []) {
    if (page.id === exceptId || page.archived === true && page.worktreeRemoval?.status === "removed") continue;
    let resolved;
    try {
      if (!path6.isAbsolute(page.directory)) throw new Error("Page ownership requires a native absolute path");
      resolved = target === void 0 ? physicalPath(page.directory) : pageResourcePath(page.directory);
      if (target === void 0 && !fs3.statSync(resolved).isDirectory()) throw new Error("Not a directory");
    } catch {
      throw new PageDirectoryError("PAGE_DIRECTORY_UNAVAILABLE", page.id, page.directory, `Page "${page.name}" (${page.id}) has an unavailable folder: ${page.directory}. Review this Page before preparing another one.`);
    }
    if (target !== void 0 && pageResourcesOverlap(resolved, target) && !independentGitWorkspaces(resolved, target))
      throw new PageDirectoryError("PAGE_DIRECTORY_IN_USE", page.id, page.directory, `Page "${page.name}" (${page.id}) reserves folder ${page.directory}. Choose an independent folder, or finish the owning Page's supported lifecycle operation before reusing it.`);
  }
}
async function assertPageBranchAvailable(settings, repository, branch, exceptId) {
  validateWorkPages(settings);
  await gitIn(repository, ["check-ref-format", "--branch", branch]);
  await assertPageBranchOwnership(settings, repository, branch, exceptId);
  if ((await gitIn(repository, ["branch", "--list", branch])).trim()) throw new PageDirectoryError(
    "ENVIRONMENT_COLLISION",
    "main",
    repository,
    `Main workspace (${repository}) already contains branch ${branch}. Choose a new branch, or link its existing independent worktree instead of creating it again.`
  );
}
async function assertPageBranchOwnership(settings, repository, branch, exceptId) {
  const identity3 = async (directory2) => physicalPath(path6.resolve(directory2, await gitIn(directory2, ["rev-parse", "--git-common-dir"])));
  for (const page of settings.workPages || []) {
    if (page.id === exceptId || page.branch !== branch || !page.repository) continue;
    let same4 = path6.relative(pageResourcePath(page.repository), pageResourcePath(repository)) === "";
    if (!same4) {
      try {
        same4 = path6.relative(await identity3(page.repository), await identity3(repository)) === "";
      } catch {
        throw new PageDirectoryError("PAGE_DIRECTORY_UNAVAILABLE", page.id, page.repository, `Page "${page.name}" (${page.id}) has unverifiable repository ${page.repository} for branch ${branch}. Inspect its Git identity or choose another branch.`);
      }
    }
    if (same4) throw new PageDirectoryError(
      "PAGE_BRANCH_IN_USE",
      page.id,
      page.directory,
      `Page "${page.name}" (${page.id}) reserves branch ${branch} in ${repository}. Choose a new branch, or inspect that Page before reusing its resources.`
    );
  }
}
function assertPagePreparationTerminals(settings, scope) {
  const target = scope.creating ? path6.resolve(physicalPath(scope.repository), WORKTREE_FOLDER, path6.basename(scope.directory)) : physicalPath(scope.directory);
  if (scope.creating && path6.relative(target, scope.directory) !== "") throw new Error("Invalid new worktree directory");
  const within = (root, child) => {
    const rel = path6.relative(root, child);
    return rel !== ".." && !rel.startsWith(".." + path6.sep) && !path6.isAbsolute(rel);
  };
  for (const claim of settings.pageTerminalClaims || []) {
    let cwd;
    try {
      cwd = pageResourcePath(claim.directory);
    } catch {
      throw new PageDirectoryError("PAGE_DIRECTORY_UNAVAILABLE", claim.pageId, claim.directory, `A terminal folder is unavailable for Page ${claim.pageId}: ${claim.directory}. Review its session before preparing a Page.`);
    }
    if (scope.creating && claim.pageId === "main" && path6.relative(cwd, physicalPath(scope.repository)) === "") continue;
    if (!within(cwd, target) && !within(target, cwd)) continue;
    if (!scope.creating && independentGitWorkspaces(cwd, target)) continue;
    throw new PageDirectoryError("PAGE_TERMINAL_CONFLICT", claim.pageId, claim.directory, `A terminal reserves the selected Page folder. Owner: ${claim.pageId === "main" ? "Main workspace" : `Page ${claim.pageId}`}; resource: ${claim.directory}. Close that session and confirm its exit through Page controls before preparing this folder, or choose an independent folder.`);
  }
}
function pageExecutionId(pageId, sourceId, task = false) {
  return "@page:" + pageId + ":" + (task ? "task:" : "workflow:") + sourceId;
}
function normalizePageSelection(id2) {
  if (id2 === void 0 || id2 === "main") return void 0;
  if (typeof id2 !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(id2) || id2 === "general") throw new Error("Invalid page ID; use pages --vault to list workspaces. Overview cannot execute work.");
  return id2;
}
function summarizeWorkPages(settings, vault) {
  validateWorkPages(settings);
  return [
    { id: "main", name: "Main workspace", directory: settings.workingDirectory?.trim() || vault, kind: "main", archived: false },
    ...(settings.workPages || []).map(({ id: id2, name, directory: directory2, kind, branch, archived, worktreeRemoval, requirementId, requirementFile }) => ({ id: id2, name, directory: directory2, kind, branch, archived: !!archived, ...worktreeRemoval ? { worktreeRemoval: worktreeRemoval.status } : {}, ...requirementId ? { requirementId, requirementFile: requirementFile?.path } : {} }))
  ];
}
function directoriesOverlap(a, b) {
  return isWithinPhysicalPath(a, b) || isWithinPhysicalPath(b, a);
}
function assertNoPageTerminal(settings, directory2, scopedWorkspace = false) {
  for (const claim of settings.pageTerminalClaims || []) {
    if (!claim || typeof claim.directory !== "string") throw new Error("Invalid terminal reservation; review existing sessions");
    if (claim.exclusive) throw new Error("An exclusive page terminal reserves execution. Close its session before starting another writer.");
    if (directoriesOverlap(claim.directory, directory2) && !(scopedWorkspace && independentGitWorkspaces(claim.directory, directory2))) throw new Error("A page terminal reserves this folder. Close the session and confirm its completion in the page before starting another writer.");
  }
}
function gitIn(directory2, args) {
  if (!path6.isAbsolute(directory2)) return Promise.reject(new Error("Page Git operations require a native absolute path"));
  return new Promise((resolve17, reject) => (0, import_child_process2.execFile)(
    "git",
    ["-c", "safe.directory=" + directory2.replace(/\\/g, "/"), ...args],
    { cwd: directory2, encoding: "utf8", windowsHide: true, timeout: 3e4, maxBuffer: 4 * 1024 * 1024 },
    (error, stdout, stderr) => error ? reject(Object.assign(new Error("Git: " + String(stderr || error.message).trim()), { gitExitCode: error.code })) : resolve17(stdout.trim())
  ));
}
function regularPath(root, relative13) {
  let current = root;
  for (const part of relative13.split("/")) {
    current = path6.join(current, part);
    try {
      if (fs3.lstatSync(current).isSymbolicLink()) throw new Error("Worktree preparation cannot follow symbolic links");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
}
async function inspectWorktreePreparation(project) {
  const repository = physicalPath(await gitIn(physicalPath(project), ["rev-parse", "--show-toplevel"]));
  regularPath(repository, WORKTREE_FOLDER);
  regularPath(repository, ".gitignore");
  const ignoreFile = path6.join(repository, ".gitignore");
  if (fs3.existsSync(ignoreFile) && !fs3.statSync(ignoreFile).isFile()) throw new Error(".gitignore is not a regular file");
  if ((await gitIn(repository, ["ls-files", "--", WORKTREE_FOLDER])).length) throw new Error("The worktree folder contains tracked files. .gitignore cannot untrack them; review the location first.");
  let excluded = false;
  try {
    excluded = !!await gitIn(repository, ["check-ignore", "--no-index", "--", WORKTREE_FOLDER + "/autooc-probe"]);
  } catch (error) {
    if (error.gitExitCode !== 1) throw error;
  }
  const directory2 = path6.join(repository, WORKTREE_FOLDER);
  return { repository, ignoreFile, directory: directory2, excluded, preferenceKey: repository + "\n" + directory2 + "\n" + WORKTREE_IGNORE };
}
async function prepareWorktreeIgnore(observed, assertAdmission) {
  assertAdmission?.();
  return catalogTransaction(observed.ignoreFile, async () => {
    const current = await inspectWorktreePreparation(observed.repository);
    assertAdmission?.();
    if (current.preferenceKey !== observed.preferenceKey) throw new Error("Worktree location changed; review it again");
    if (current.excluded) return current;
    const exists2 = fs3.existsSync(current.ignoreFile);
    const before = exists2 ? fs3.readFileSync(current.ignoreFile) : Buffer.alloc(0);
    const text3 = before.toString("utf8"), newline = text3.includes("\r\n") ? "\r\n" : "\n";
    const addition = (before.length && !text3.endsWith("\n") ? newline : "") + WORKTREE_IGNORE + newline;
    const temporary = current.ignoreFile + ".autooc-" + (0, import_crypto4.randomUUID)() + ".tmp";
    const bytes = Buffer.concat([before, Buffer.from(addition, "utf8")]);
    assertAdmission?.();
    fs3.writeFileSync(temporary, bytes, { flag: "wx", mode: exists2 ? fs3.statSync(current.ignoreFile).mode : 384 });
    regularPath(current.repository, ".gitignore");
    if (exists2 !== fs3.existsSync(current.ignoreFile) || exists2 && !fs3.readFileSync(current.ignoreFile).equals(before)) {
      throw new Error(".gitignore changed during preparation; original edits and the prepared temporary file were preserved. Review and retry.");
    }
    assertAdmission?.();
    if (exists2) fs3.renameSync(temporary, current.ignoreFile);
    else {
      fs3.writeFileSync(current.ignoreFile, bytes, { flag: "wx", mode: 384 });
      fs3.unlinkSync(temporary);
    }
    const verified = await inspectWorktreePreparation(current.repository);
    if (!verified.excluded) throw new Error("Worktree folder is not effectively ignored; no worktree was created");
    return verified;
  });
}
async function createPageWorktree(prepared, pageId, branch, base, assertAdmission) {
  assertAdmission?.();
  if (!/^[a-zA-Z0-9-]{1,80}$/.test(pageId) || !branch.trim() || !base.trim()) throw new Error("A page ID, branch and base are required");
  return catalogTransaction(path6.join(prepared.repository, ".autooc-worktree-preparation"), async () => {
    const verified = await inspectWorktreePreparation(prepared.repository);
    if (!verified.excluded || verified.preferenceKey !== prepared.preferenceKey) throw new Error("Prepare the worktree location first");
    await gitIn(verified.repository, ["check-ref-format", "--branch", branch]);
    const baseCommit = await gitIn(verified.repository, ["rev-parse", "--verify", "--end-of-options", base + "^{commit}"]);
    assertAdmission?.();
    regularPath(verified.repository, WORKTREE_FOLDER);
    fs3.mkdirSync(verified.directory, { recursive: true });
    const directory2 = path6.join(verified.directory, pageId);
    if (fs3.existsSync(directory2)) throw new Error("Page folder already exists; link it instead");
    assertAdmission?.();
    await gitIn(verified.repository, ["worktree", "add", "-b", branch, "--", directory2, baseCommit]);
    return { kind: "worktree", directory: physicalPath(directory2), repository: verified.repository, branch, baseCommit };
  });
}
async function describePageFolder(directory2, worktree) {
  if (!path6.isAbsolute(directory2)) throw new Error("Choose an absolute folder path");
  const resolved = physicalPath(directory2);
  if (!fs3.statSync(resolved).isDirectory()) throw new Error("The selected path is not a folder");
  if (!worktree) return { directory: resolved, kind: "folder" };
  const top = physicalPath(await gitIn(resolved, ["rev-parse", "--show-toplevel"]));
  if (top !== resolved || !fs3.statSync(path6.join(top, ".git")).isFile()) throw new Error("Select the root of an existing linked worktree");
  const common = physicalPath(path6.resolve(top, await gitIn(top, ["rev-parse", "--git-common-dir"])));
  const branch = await gitIn(top, ["branch", "--show-current"]);
  if (!branch) throw new Error("The worktree must have an attached branch");
  const primary = (await gitIn(top, ["worktree", "list", "--porcelain", "-z"])).split("\0").find((field) => field.startsWith("worktree "));
  if (!primary) throw new Error("The worktree repository is unavailable");
  const repository = physicalPath(primary.slice(9));
  if (physicalPath(path6.resolve(repository, await gitIn(repository, ["rev-parse", "--git-common-dir"]))) !== common) throw new Error("The worktree repository changed; review it again");
  return { kind: "worktree", directory: resolved, repository, branch };
}
async function verifyWorkPageEnvironment(page) {
  if (!path6.isAbsolute(page.directory) || page.repository !== void 0 && !path6.isAbsolute(page.repository)) throw new Error("Page operations require a native absolute path");
  if (physicalPath(page.directory) !== page.directory || !fs3.statSync(page.directory).isDirectory()) throw new Error("Page folder is unavailable or changed");
  if (page.requirementFile) {
    validateWorkPages({ workPages: [page] });
    regularPath(page.directory, ".autooc/requirement.md");
    const file = path6.join(page.directory, page.requirementFile.path), stat = fs3.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16e4 || (0, import_crypto4.createHash)("sha256").update(fs3.readFileSync(file)).digest("hex") !== page.requirementFile.sha256) throw new Error("Page requirement snapshot changed; preserve its original contents before running");
  }
  if (page.kind !== "worktree") return;
  if (!page.repository || !page.branch) throw new Error("Worktree identity is incomplete");
  const top = physicalPath(await gitIn(page.directory, ["rev-parse", "--show-toplevel"]));
  if (top !== page.directory || !fs3.lstatSync(path6.join(top, ".git")).isFile()) throw new Error("Page is no longer the root of a linked worktree");
  const common = physicalPath(path6.resolve(page.directory, await gitIn(page.directory, ["rev-parse", "--git-common-dir"])));
  const expected = physicalPath(path6.resolve(page.repository, await gitIn(page.repository, ["rev-parse", "--git-common-dir"])));
  if (common !== expected || await gitIn(page.directory, ["branch", "--show-current"]) !== page.branch) throw new Error("Page repository or branch changed; review its environment before continuing");
}
function pageIdentityHash(page) {
  const identity3 = [page.id, physicalPath(page.directory), page.kind, page.repository, page.branch];
  if (page.requirementId !== void 0 || page.requirementFile !== void 0) identity3.push({ requirementId: page.requirementId, requirementFile: page.requirementFile });
  return (0, import_crypto4.createHash)("sha256").update(JSON.stringify(identity3)).digest("hex");
}
var fs3, path6, import_crypto4, import_child_process2, WORKTREE_FOLDER, WORKTREE_IGNORE, PageDirectoryError;
var init_work_pages = __esm({
  "work-pages.ts"() {
    fs3 = __toESM(require("fs"));
    path6 = __toESM(require("path"));
    import_crypto4 = require("crypto");
    import_child_process2 = require("child_process");
    init_catalog_transaction();
    init_path_identity();
    init_workspace_conflicts();
    WORKTREE_FOLDER = ".autooc/worktrees";
    WORKTREE_IGNORE = "/.autooc/worktrees/";
    PageDirectoryError = class extends Error {
      constructor(code, pageId, directory2, message) {
        super(message);
        this.code = code;
        this.pageId = pageId;
        this.directory = directory2;
      }
    };
  }
});

// execution-lease.ts
function acquireExecutionLease(runtimeDirectory) {
  const root = fs4.realpathSync(runtimeDirectory);
  if (fs4.existsSync(path7.join(root, "update-pending.json"))) throw new Error("Incomplete plugin update requires recovery before execution");
  const recovery = path7.join(root, "lease-recovery.lock");
  if (fs4.existsSync(recovery)) throw new Error("Execution lease recovery is in progress");
  const lock = path7.join(root, "execution.lock");
  const ownerPath = path7.join(lock, "owner.json");
  const token = (0, import_crypto5.randomUUID)();
  fs4.mkdirSync(lock);
  if (fs4.existsSync(recovery)) {
    fs4.rmdirSync(lock);
    throw new Error("Execution lease recovery is in progress");
  }
  try {
    const fd = fs4.openSync(ownerPath, "wx", 384);
    try {
      fs4.writeFileSync(fd, JSON.stringify({ schemaVersion: 1, token, pid: process.pid, createdAt: (/* @__PURE__ */ new Date()).toISOString() }));
      fs4.fsyncSync(fd);
    } finally {
      fs4.closeSync(fd);
    }
  } catch (error) {
    throw error;
  }
  let released = false;
  const assertOwned = () => {
    if (released) throw new Error("Execution lease already released");
    if (fs4.lstatSync(lock).isSymbolicLink() || fs4.realpathSync(lock) !== lock) throw new Error("Execution lease directory changed");
    if (fs4.lstatSync(ownerPath).isSymbolicLink()) throw new Error("Execution lease owner changed");
    const owner = JSON.parse(fs4.readFileSync(ownerPath, "utf8"));
    if (owner.token !== token || owner.pid !== process.pid || owner.schemaVersion !== 1) throw new Error("Execution lease ownership changed");
  };
  return {
    directory: root,
    token,
    assertOwned,
    release() {
      assertOwned();
      fs4.unlinkSync(ownerPath);
      fs4.rmdirSync(lock);
      released = true;
    }
  };
}
function readExecutionLeaseOwner(runtimeDirectory) {
  const root = fs4.realpathSync(runtimeDirectory), lock = path7.join(root, "execution.lock"), file = path7.join(lock, "owner.json");
  if (fs4.lstatSync(lock).isSymbolicLink() || fs4.realpathSync(lock) !== lock || fs4.lstatSync(file).isSymbolicLink()) throw new Error("Invalid execution lease paths");
  let owner;
  try {
    owner = JSON.parse(fs4.readFileSync(file, "utf8"));
  } catch {
    throw new Error("Incomplete execution lease owner; manual reconciliation required");
  }
  if (owner?.schemaVersion !== 1 || !/^[a-f0-9-]{36}$/.test(owner.token || "") || !Number.isSafeInteger(owner.pid) || owner.pid <= 0 || !Number.isFinite(Date.parse(owner.createdAt))) throw new Error("Invalid execution lease owner");
  return { schemaVersion: 1, token: owner.token, pid: owner.pid, createdAt: owner.createdAt };
}
function recoverExecutionLease(runtimeDirectory, expectedToken, assertSafe) {
  const root = fs4.realpathSync(runtimeDirectory), guard = path7.join(root, "lease-recovery.lock");
  fs4.mkdirSync(guard);
  try {
    const owner = readExecutionLeaseOwner(root);
    if (owner.token !== expectedToken) throw new Error("Execution lease recovery identity changed");
    let absent = false;
    try {
      process.kill(owner.pid, 0);
    } catch (error) {
      absent = error.code === "ESRCH";
    }
    if (!absent) throw new Error("Execution lease owner is live or cannot be verified absent");
    assertSafe?.();
    if (JSON.stringify(readExecutionLeaseOwner(root)) !== JSON.stringify(owner)) throw new Error("Execution lease changed during recovery");
    const archived = `abandoned-lease-${owner.token}`;
    if (fs4.existsSync(path7.join(root, archived))) throw new Error("Recovery archive already exists");
    fs4.renameSync(path7.join(root, "execution.lock"), path7.join(root, archived));
    return { recovered: true, archived, executionsResumed: false };
  } finally {
    fs4.rmdirSync(guard);
  }
}
var fs4, path7, import_crypto5;
var init_execution_lease = __esm({
  "execution-lease.ts"() {
    fs4 = __toESM(require("fs"));
    path7 = __toESM(require("path"));
    import_crypto5 = require("crypto");
  }
});

// page-archive-finalize.ts
var page_archive_finalize_exports = {};
__export(page_archive_finalize_exports, {
  assertCompletedArchive: () => assertCompletedArchive,
  finishArchiveReturn: () => finishArchiveReturn,
  inspectCompletedReturn: () => inspectCompletedReturn,
  sealArchiveReturn: () => sealArchiveReturn
});
function stamp(p, dir2 = false) {
  const s = fs5.lstatSync(p, { bigint: true });
  ok(fs5.realpathSync(p) === p && (dir2 ? s.isDirectory() : s.isFile() && s.nlink === BigInt(1)));
  return [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs].join(":");
}
function names(p) {
  const s = stamp(p, true), a = [], d = fs5.opendirSync(p);
  try {
    for (let e = d.readSync(); e; e = d.readSync()) {
      ok(a.length < 1024);
      a.push(e.name);
    }
  } finally {
    d.closeSync();
  }
  ok(stamp(p, true) === s);
  return a.sort();
}
function read(p, max = 2e5) {
  const s = stamp(p);
  ok(fs5.statSync(p).size <= max);
  const fd = fs5.openSync(p, fs5.constants.O_RDONLY | fs5.constants.O_NOFOLLOW);
  try {
    const t = fs5.fstatSync(fd, { bigint: true });
    ok([t.dev, t.ino, t.mode, t.nlink, t.size, t.mtimeNs, t.ctimeNs].join(":") === s);
    const b = fs5.readFileSync(fd);
    ok(b.length === Number(t.size) && stamp(p) === s);
    return b;
  } finally {
    fs5.closeSync(fd);
  }
}
function paths(vault, id2, pkg) {
  ok(process.platform === "linux" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(id2));
  const l = resolveInstalledWorkflowLocation(vault, pkg), rt = l.runtimeDirectory, key = hash(id2);
  return {
    ...l,
    id: id2,
    key,
    active: l.installationDirectory + "/page-history-archive-" + key,
    done: l.installationDirectory + "/completed-page-history-" + key,
    marker: rt + "/page-history-rotation"
  };
}
function tree(ar) {
  const rows = [], pinned = [];
  let total = 0;
  const walk = (relative13) => {
    const d = ar + relative13;
    pinned.push([d, stamp(d, true), true]);
    for (const n of names(d)) {
      const rel = relative13 + "/" + n, f = ar + rel;
      if (rel === sealName || rel === markerName) continue;
      if (rel === "/bytes") {
        walk(rel);
        continue;
      }
      const s = stamp(f);
      const b = read(f, 16 * 1024 * 1024);
      total += b.length;
      ok(total <= 96 * 1024 * 1024);
      const digest4 = hash(b);
      if (relative13 === "/bytes") ok(n === digest4);
      rows.push([rel, digest4]);
      pinned.push([f, s, false]);
    }
  };
  walk("");
  return { digest: hash(JSON.stringify(rows)), check: () => {
    for (const [f, s, d] of pinned) ok(stamp(f, d) === s);
  } };
}
function onlyClaim(l) {
  ok((0, import_util2.isDeepStrictEqual)(names(l.installationDirectory).filter((n) => n.startsWith("page-history-archive-")), [path8.basename(l.active)]));
}
function operational(l, plan, target, ownerToken) {
  const rt = l.runtimeDirectory, left = new Map(plan.rows), dirs = new Set(plan.dirs), pins = [];
  for (const n of plan.retire) ok(left.delete(n));
  left.set(path8.relative(rt, target), hash(read(target)));
  let count = 0, total = 0, checkMailbox;
  const walk = (prefix) => {
    const root = path8.resolve(rt, prefix);
    pins.push([root, stamp(root, true), true]);
    for (const n of names(root)) {
      ok(++count <= 1024);
      const rel = prefix + n, f = path8.join(rt, rel);
      if (!prefix && (n === "execution.lock" || n === "page-history-rotation")) continue;
      if (!prefix && ownerToken && n === "cli-" + ownerToken) {
        const identify = () => {
          const dir2 = fs5.lstatSync(f, { bigint: true });
          ok(dir2.isDirectory() && fs5.realpathSync(f) === f);
          const fd = fs5.openSync(f + "/host", fs5.constants.O_RDONLY | fs5.constants.O_NOFOLLOW);
          let descriptor;
          try {
            const s2 = fs5.fstatSync(fd);
            ok(s2.isFile() && s2.nlink <= 1 && s2.size > 0 && s2.size <= 8192);
            descriptor = JSON.parse(fs5.readFileSync(fd, "utf8"));
          } finally {
            fs5.closeSync(fd);
          }
          const { heartbeatAt, ...host } = descriptor;
          ok(host.owner === ownerToken && host.pid === process.pid && host.protocol === 1 && host.pageHistoryArchive === 1 && Number.isFinite(heartbeatAt));
          return [String(dir2.dev), String(dir2.ino), host];
        };
        const initial = identify();
        checkMailbox = () => ok((0, import_util2.isDeepStrictEqual)(initial, identify()));
        continue;
      }
      if (!prefix && /^abandoned-lease-[a-f0-9-]{36}$/.test(n)) {
        ok((0, import_util2.isDeepStrictEqual)(names(f), ["owner.json"]));
        const owner = JSON.parse(read(f + "/owner.json", 4096).toString());
        ok(owner.schemaVersion === 1 && n === "abandoned-lease-" + owner.token && Number.isSafeInteger(owner.pid) && owner.pid > 0 && Number.isFinite(Date.parse(owner.createdAt)));
        pins.push([f, stamp(f, true), true], [f + "/owner.json", stamp(f + "/owner.json"), false]);
        continue;
      }
      if (dirs.delete(rel)) {
        walk(rel + "/");
        continue;
      }
      const expected = left.get(rel);
      ok(expected);
      const s = stamp(f), b = read(f, 16 * 1024 * 1024);
      total += b.length;
      ok(total <= 64 * 1024 * 1024 + 2e5 && hash(b) === expected);
      left.delete(rel);
      pins.push([f, s, false]);
    }
  };
  walk("");
  ok(!left.size && !dirs.size);
  return () => {
    checkMailbox?.();
    for (const [f, s, dir2] of pins) ok(stamp(f, dir2) === s);
  };
}
async function prove(l, ar, marker, current, ownerToken) {
  current();
  onlyClaim(l);
  const history = tree(ar), plan = JSON.parse(read(ar + "/plan", 256 * 1024).toString()), qb = read(ar + "/queued"), q = JSON.parse(qb.toString());
  ok(read(marker).equals(qb) && plan.sel.requestId === l.id && plan.successor === q.requestId && plan.stablePage === q.pageId && !q.request.launch);
  const src = l.runtimeDirectory + "/" + planSource(l), dst = l.runtimeDirectory + "/page-requests/" + hash(q.requestId) + ".json";
  const inventoryCheck = operational(l, plan, dst, ownerToken);
  const files2 = [src, dst, l.configurationFile, marker], stamps = files2.map((f) => stamp(f));
  const records = readPageCreationRecords(l.runtimeDirectory), r = records.find((x) => x.requestId === q.requestId);
  if (!r?.page || !r.preparedEnvironment) throw new Error("Missing registered native continuation");
  const p = r.page, repo = q.request.repository, expectedDir = path8.join(repo, WORKTREE_FOLDER, q.pageId);
  ok(r.stage === "created" && r.registered === true && (0, import_util2.isDeepStrictEqual)(r, { ...q, stage: "created", preparedEnvironment: r.preparedEnvironment, page: p, registered: true }) && r.pageId === p.id && p.kind === "worktree" && p.repository === repo && p.directory === expectedDir && p.branch === q.request.branch && (0, import_util2.isDeepStrictEqual)(r.preparedEnvironment, { kind: "worktree", directory: expectedDir, repository: repo, branch: p.branch, baseCommit: p.baseCommit }));
  const source = records.find((x) => x.requestId === l.id);
  ok(source?.stage === "blocked" && source.registered !== true && source.pageId !== p.id);
  const catalog = JSON.parse(read(l.configurationFile, 16 * 1024 * 1024).toString());
  validateWorkPages(catalog);
  ok((0, import_util2.isDeepStrictEqual)(catalog.workPages.filter((row) => row.id === p.id || row.directory === p.directory || row.repository === repo && row.branch === p.branch), [p]));
  ok(q.request.requirementText === void 0 ? !p.requirementFile : (0, import_util2.isDeepStrictEqual)(p.requirementFile, { path: ".autooc/requirement.md", sha256: hash(q.request.requirementText) }));
  ok((0, import_util2.isDeepStrictEqual)(catalog.workPages[catalog.workPages.length - 1], p));
  const prior = { ...catalog, workPages: catalog.workPages.slice(0, -1) }, previous = [prior];
  if (!prior.workPages.length) {
    const omitted = { ...prior };
    delete omitted.workPages;
    previous.push(omitted);
  }
  ok(previous.some((c) => [JSON.stringify(c), JSON.stringify(c, null, 2)].some((text3) => [text3, text3 + "\n"].some((b) => hash(b) === plan.catalog))));
  const common = path8.resolve(repo, await gitIn(repo, ["rev-parse", "--git-common-dir"]));
  const admin = await gitIn(expectedDir, ["rev-parse", "--absolute-git-dir"]);
  const tracked = [
    expectedDir + "/.git",
    admin + "/HEAD",
    admin + "/gitdir",
    admin + "/commondir",
    admin + "/locked",
    common + "/refs/heads/" + p.branch,
    common + "/packed-refs",
    repo + "/.gitignore",
    common + "/index",
    ...p.requirementFile ? [expectedDir + "/.autooc/requirement.md"] : []
  ];
  const signature2 = (f) => exists(f) ? stamp(f) : null, gitStamps = tracked.map(signature2);
  const checkOtherWriters = () => {
    ok(!exists(l.configurationFile + ".write-lock") && !exists(path8.join(l.runtimeDirectory, "lease-recovery.lock")) && !exists(path8.join(l.runtimeDirectory, "update-pending.json")) && !exists(common + "/refs/heads/" + p.branch + ".lock"));
  };
  checkOtherWriters();
  await verifyWorkPageEnvironment(p);
  current();
  const rows = (await gitIn(repo, ["worktree", "list", "--porcelain", "-z"])).split("\0\0").map((b) => b.split("\0"));
  const linked = rows.filter((b) => b.includes("worktree " + expectedDir) || b.includes("branch refs/heads/" + p.branch));
  ok(linked.length === 1 && linked[0].includes("worktree " + expectedDir) && linked[0].includes("branch refs/heads/" + p.branch) && linked[0].includes("HEAD " + p.baseCommit) && !linked[0].some((s) => /^(?:locked|prunable)(?: |$)/.test(s)) && await gitIn(repo, ["rev-parse", "--verify", "--end-of-options", q.request.base + "^{commit}"]) === p.baseCommit && await gitIn(expectedDir, ["rev-parse", "HEAD"]) === p.baseCommit);
  const physical = (d) => {
    stamp(d, true);
    const s = fs5.statSync(d, { bigint: true });
    return [d, String(s.dev), String(s.ino)];
  };
  const refs = (await gitIn(repo, ["show-ref"])).split("\n"), newRef = p.baseCommit + " refs/heads/" + p.branch;
  ok(refs.filter((line) => line === newRef).length === 1);
  const preGit = [
    physical(repo),
    physical(common),
    refs.filter((line) => line !== newRef).join("\n"),
    rows.filter((b) => b !== linked[0]).map((b) => b.join("\0")).join("\0\0"),
    p.baseCommit,
    await gitIn(repo, ["ls-files", "--stage", "-z"])
  ];
  const ign = repo + "/.gitignore", candidates = [];
  if (exists(ign)) {
    const b = read(ign);
    candidates.push(hash(b));
    for (const nl of ["\n", "\r\n"]) {
      const suffix = Buffer.from(WORKTREE_IGNORE + nl);
      if (b.length >= suffix.length && b.subarray(b.length - suffix.length).equals(suffix)) {
        const pre = b.subarray(0, b.length - suffix.length);
        candidates.push(hash(pre));
        if (!pre.length) candidates.push(null);
        else if (pre.subarray(-nl.length).equals(Buffer.from(nl))) candidates.push(hash(pre.subarray(0, pre.length - nl.length)));
      }
    }
  } else candidates.push(null);
  ok(candidates.some((ig) => hash(JSON.stringify([...preGit, ig])) === plan.git));
  const proof = {
    schemaVersion: 1,
    sourceId: l.id,
    requestId: q.requestId,
    pageId: p.id,
    reviewHash: plan.reviewHash,
    planHash: hash(JSON.stringify(plan)),
    historyHash: history.digest,
    markerHash: hash(qb),
    receiptHash: hash(read(dst)),
    sourceHash: hash(read(src)),
    catalogHash: hash(read(l.configurationFile, 16 * 1024 * 1024)),
    git: [physical(repo), physical(common), physical(expectedDir), p.baseCommit, p.branch]
  };
  const check = () => {
    current();
    onlyClaim(l);
    checkOtherWriters();
    inventoryCheck();
    history.check();
    files2.forEach((f, i) => ok(stamp(f) === stamps[i]));
    tracked.forEach((f, i) => ok(signature2(f) === gitStamps[i]));
  };
  check();
  return { proof, check };
}
function inspectCompletedReturn(vault, sourceId, pkg) {
  const l = paths(vault, sourceId, pkg);
  ok(!exists(l.active));
  stamp(l.done, true);
  const seal = read(l.done + sealName), proof = JSON.parse(seal.toString());
  ok(proof.schemaVersion === 1 && proof.sourceId === sourceId && proof.requestId === "continue-" + l.key && /^[a-f0-9-]{36}$/.test(proof.pageId) && /^[a-f0-9]{64}$/.test(proof.reviewHash) && /^[a-f0-9]{64}$/.test(proof.planHash));
  const history = tree(l.done), plan = JSON.parse(read(l.done + "/plan", 256 * 1024).toString());
  ok(proof.markerHash === hash(read(l.done + markerName)) && proof.markerHash === hash(read(l.done + "/queued")) && history.digest === proof.historyHash && hash(JSON.stringify(plan)) === proof.planHash && plan.stablePage === proof.pageId && plan.reviewHash === proof.reviewHash && plan.sel.requestId === sourceId);
  history.check();
  ok(read(l.done + sealName).equals(seal) && !exists(l.active));
  return { status: "finalized", sourceId, pageId: proof.pageId, requestId: proof.requestId, sealHash: hash(seal), planHash: proof.planHash, reviewHash: proof.reviewHash, archivedFiles: plan.rows.length };
}
function assertCompletedArchive(runtime, name) {
  ok(/^completed-page-history-[a-f0-9]{64}$/.test(name));
  const pkg = path8.dirname(runtime), ar = path8.join(pkg, name);
  const plan = JSON.parse(read(ar + "/plan", 256 * 1024).toString());
  ok(Array.isArray(plan.locIdentity) && plan.locIdentity.length === 3 && plan.locIdentity[1]?.[0] === pkg && plan.locIdentity[2]?.[0] === runtime);
  const l = paths(plan.locIdentity[0]?.[0], plan.sel?.requestId, pkg);
  ok(l.runtimeDirectory === runtime && path8.basename(l.done) === name);
  inspectCompletedReturn(l.vault, l.id, pkg);
}
function currentOwner(l, owner) {
  if (owner) {
    ok(owner.lease.directory === l.runtimeDirectory);
    owner.lease.assertOwned();
    owner.assertCurrent();
  }
  const lease = owner?.lease ?? acquireExecutionLease(l.runtimeDirectory);
  return { check: () => {
    lease.assertOwned();
    owner?.assertCurrent();
  }, release: () => {
    if (!owner) lease.release();
  } };
}
async function sealArchiveReturn(vault, sourceId, planHash, owner) {
  ok(/^[a-f0-9]{64}$/.test(planHash));
  const l = paths(vault, sourceId, owner?.installationDirectory), lease = currentOwner(l, owner);
  try {
    const { inspectPageHistoryArchive: inspectPageHistoryArchive2 } = await Promise.resolve().then(() => (init_page_history_archive_inspection(), page_history_archive_inspection_exports));
    const inspected = await inspectPageHistoryArchive2(vault, sourceId, owner?.installationDirectory);
    ok(inspected.stage === "registration-observed" && inspected.planHash === planHash && inspected.archiveIntegrity === "verified");
    const saved = l.active + markerName, pending = exists(l.marker);
    ok(pending !== exists(saved) && !exists(l.done));
    const { proof, check: last } = await prove(l, l.active, pending ? l.marker : saved, lease.check, owner?.lease.token);
    ok(proof.planHash === planHash && proof.reviewHash === inspected.reviewHash);
    const data = JSON.stringify(proof);
    if (exists(l.active + sealName)) {
      ok(read(l.active + sealName).equals(Buffer.from(data)));
      last();
    } else {
      ok(pending);
      const tmp = l.installationDirectory + "/.return-intent-" + (0, import_crypto6.randomUUID)();
      fs5.writeFileSync(tmp, data, { flag: "wx", mode: 384 });
      sync(tmp);
      last();
      ok(!exists(l.active + sealName));
      fs5.renameSync(tmp, l.active + sealName);
      sync(l.active);
      sync(l.installationDirectory);
    }
    return { status: "sealed", sourceId, pageId: proof.pageId, sealHash: hash(data) };
  } finally {
    lease.release();
  }
}
async function finishArchiveReturn(vault, sourceId, sealHash, owner) {
  ok(/^[a-f0-9]{64}$/.test(sealHash));
  const l = paths(vault, sourceId, owner?.installationDirectory);
  const completed = (replay) => {
    const r = inspectCompletedReturn(vault, sourceId, owner?.installationDirectory);
    ok(r.sealHash === sealHash);
    sync(l.installationDirectory);
    return { ...r, replay };
  };
  if (exists(l.done)) return completed(true);
  const lease = currentOwner(l, owner);
  try {
    const active = exists(l.active);
    ok(active !== exists(l.done));
    const ar = active ? l.active : l.done;
    stamp(ar, true);
    const seal = read(ar + sealName);
    ok(hash(seal) === sealHash);
    const proof = JSON.parse(seal.toString());
    ok(proof.schemaVersion === 1 && proof.sourceId === sourceId);
    if (active) {
      for (let i = 0; i < 2; i++) {
        ok(!exists(l.done));
        const pending = exists(l.marker), saved = ar + markerName;
        ok(pending !== exists(saved));
        const { inspectPageHistoryArchive: inspectPageHistoryArchive2 } = await Promise.resolve().then(() => (init_page_history_archive_inspection(), page_history_archive_inspection_exports));
        const seen = await inspectPageHistoryArchive2(vault, sourceId, owner?.installationDirectory);
        ok(seen.stage === "registration-observed" && seen.planHash === proof.planHash && seen.reviewHash === proof.reviewHash);
        const fresh = await prove(l, ar, pending ? l.marker : saved, lease.check, owner?.lease.token);
        ok((0, import_util2.isDeepStrictEqual)(fresh.proof, proof) && read(ar + sealName).equals(seal));
        fresh.check();
        if (pending) {
          fs5.renameSync(l.marker, saved);
          sync(ar);
          sync(l.runtimeDirectory);
        } else {
          ok(!exists(l.done) && !exists(l.marker));
          fs5.renameSync(ar, l.done);
          sync(l.installationDirectory);
          break;
        }
      }
    }
    lease.check();
    return completed(!active);
  } finally {
    lease.release();
  }
}
var fs5, path8, import_crypto6, import_util2, hash, ok, exists, sync, sealName, markerName, planSource;
var init_page_archive_finalize = __esm({
  "page-archive-finalize.ts"() {
    fs5 = __toESM(require("fs"));
    path8 = __toESM(require("path"));
    import_crypto6 = require("crypto");
    import_util2 = require("util");
    init_execution_lease();
    init_installed_workflow_location();
    init_page_creation();
    init_work_pages();
    hash = (b) => (0, import_crypto6.createHash)("sha256").update(b).digest("hex");
    ok = (b) => {
      if (!b) throw new Error("Archive completion proof inconsistent; preserve both claims and inspect");
    };
    exists = (p) => {
      try {
        fs5.lstatSync(p);
        return true;
      } catch (e) {
        if (e.code === "ENOENT") return false;
        throw e;
      }
    };
    sync = (p) => {
      const fd = fs5.openSync(p, "r");
      try {
        fs5.fsyncSync(fd);
      } finally {
        fs5.closeSync(fd);
      }
    };
    sealName = "/return-intent.json";
    markerName = "/retained-rotation";
    planSource = (l) => "page-requests/" + l.key + ".json";
  }
});

// page-history-archive-inspection.ts
var page_history_archive_inspection_exports = {};
__export(page_history_archive_inspection_exports, {
  inspectPageHistoryArchive: () => inspectPageHistoryArchive
});
async function inspectPageHistoryArchive(vault, requestId2, installationDirectory) {
  if (typeof requestId2 !== "string" || !requestPattern.test(requestId2)) throw new Error("Invalid archive inspection request ID");
  const result = {
    schemaVersion: 1,
    requestId: requestId2,
    status: "inspection-required",
    archiveIntegrity: "unverified",
    authorizesCreation: false,
    recoveryAvailable: false,
    effectsVerified: false,
    nextAction: "Preserve archive, original receipts and ownership evidence. Apply/recovery remain unavailable; do not replay creation or remove internal files."
  };
  try {
    const loc = resolveInstalledWorkflowLocation(vault, installationDirectory), runtime = loc.runtimeDirectory;
    const archive = path9.join(loc.installationDirectory, "page-history-archive-" + sha(requestId2));
    const marker = path9.join(runtime, "page-history-rotation"), checks = [];
    let total = 0;
    const exists2 = (file) => {
      try {
        fs6.lstatSync(file);
        return true;
      } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
      }
    };
    const remember = (file, s) => checks.push(() => need(signature(fs6.lstatSync(file, { bigint: true })) === signature(s)));
    const directory2 = (file) => {
      const stat = fs6.lstatSync(file, { bigint: true });
      need(stat.isDirectory() && !stat.isSymbolicLink() && fs6.realpathSync(file) === file);
      remember(file, stat);
    };
    const absent = (file) => {
      need(!exists2(file));
      checks.push(() => need(!exists2(file)));
    };
    const names5 = (file) => {
      directory2(file);
      const found = [];
      const handle = fs6.opendirSync(file);
      try {
        for (let entry = handle.readSync(); entry; entry = handle.readSync()) {
          need(found.length < 520);
          found.push(entry.name);
        }
      } finally {
        handle.closeSync();
      }
      return found.sort();
    };
    const read4 = async (file, max = 16 * 1024 * 1024) => {
      directory2(path9.dirname(file));
      const before = fs6.lstatSync(file, { bigint: true });
      need(before.isFile() && !before.isSymbolicLink() && before.nlink === BigInt(1) && before.size <= BigInt(max));
      const handle = await fs6.promises.open(file, fs6.constants.O_RDONLY | (fs6.constants.O_NOFOLLOW || 0));
      try {
        need(signature(await handle.stat({ bigint: true })) === signature(before));
        const chunks = [];
        let size = 0;
        for (; ; ) {
          const buffer = Buffer.alloc(64 * 1024), { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
          if (!bytesRead) break;
          size += bytesRead;
          total += bytesRead;
          need(size <= max && total <= 160 * 1024 * 1024);
          chunks.push(buffer.subarray(0, bytesRead));
        }
        need(BigInt(size) === before.size && signature(await handle.stat({ bigint: true })) === signature(before));
        remember(file, before);
        checks[checks.length - 1]();
        return Buffer.concat(chunks, size);
      } finally {
        await handle.close();
      }
    };
    directory2(loc.vault);
    directory2(loc.installationDirectory);
    if (!exists2(archive)) {
      if (exists2(path9.join(loc.installationDirectory, "completed-page-history-" + sha(requestId2)))) {
        const { inspectCompletedReturn: inspectCompletedReturn2 } = await Promise.resolve().then(() => (init_page_archive_finalize(), page_archive_finalize_exports));
        const r = inspectCompletedReturn2(vault, requestId2, installationDirectory);
        return {
          ...result,
          status: "observed",
          stage: "finalized",
          archiveIntegrity: "verified",
          planHash: r.planHash,
          reviewHash: r.reviewHash,
          archivedFiles: r.archivedFiles,
          sealHash: r.sealHash,
          continuation: { requestId: r.requestId, pageId: r.pageId, status: "created", recordedCreated: true },
          nextAction: "Archive completion was recorded. Inspect current Page status separately; this historical receipt authorizes no work."
        };
      }
      absent(archive);
      absent(marker);
      checks.forEach((check) => check());
      return { ...result, status: "no-archive", nextAction: "No archive for this request was observed. Inspect the original Page request and current history; this does not authorize creation." };
    }
    const entries = names5(archive), plan = JSON.parse((await read4(path9.join(archive, "plan"), 256 * 1024)).toString("utf8"));
    need(plan && same2(Object.keys(plan).sort(), ["v", "sel", "reviewHash", "locIdentity", "catalog", "git", "rows", "dirs", "retire", "sourceFile", "successor", "stablePage"].sort()) && plan.v === 1);
    need(validPageHistoryReviewRequest(plan.sel) && plan.sel.requestId === requestId2 && hex(plan.reviewHash) && hex(plan.catalog) && hex(plan.git));
    const identity3 = (file) => {
      directory2(file);
      const stat = fs6.statSync(file, { bigint: true });
      return [file, String(stat.dev), String(stat.ino)];
    };
    need(same2(plan.locIdentity, [loc.vault, loc.installationDirectory, runtime].map(identity3)));
    const sourceFile = "page-requests/" + sha(requestId2) + ".json", successor = "continue-" + sha(requestId2);
    const pageId = plan.reviewHash.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
    need(plan.sourceFile === sourceFile && plan.successor === successor && plan.stablePage === pageId);
    need(Array.isArray(plan.rows) && plan.rows.length > 0 && plan.rows.length <= 512 && plan.rows.every((row) => Array.isArray(row) && row.length === 2 && typeof row[0] === "string" && evidenceName.test(row[0]) && hex(row[1])));
    const rows = new Map(plan.rows);
    need(rows.size === plan.rows.length && rows.has(sourceFile));
    need(Array.isArray(plan.dirs) && plan.dirs.length <= 512 && new Set(plan.dirs).size === plan.dirs.length && plan.dirs.every((name) => typeof name === "string" && directoryName.test(name)));
    need(Array.isArray(plan.retire) && plan.retire.length > 0 && plan.retire.length <= rows.size && new Set(plan.retire).size === plan.retire.length && plan.retire.every((name) => typeof name === "string" && rows.has(name) && !name.startsWith("page-requests/")));
    const planHash = sha(JSON.stringify(plan)), copies = path9.join(archive, "bytes"), hashes = [...new Set(rows.values())].sort();
    need(same2(names5(copies), hashes));
    let archivedSource;
    for (const hash4 of hashes) {
      const bytes = await read4(path9.join(copies, hash4));
      need(sha(bytes) === hash4);
      if (rows.get(sourceFile) === hash4) archivedSource = bytes;
    }
    const source = JSON.parse(archivedSource.toString("utf8"));
    need(source?.schemaVersion === 1 && validPageCreationRequest(source.request) && source.requestId === requestId2 && source.request.requestId === requestId2 && source.stage === "blocked" && source.request.mode === "create" && !source.request.launch && !source.page && !source.registered && !source.preparedEnvironment && !source.launchRunId && !source.launchPhase && !source.registrationOnly && !source.recoveryHistory);
    need(source.requestHash === queuedPageReceipt(source.request, source.owner, []).requestHash);
    need(sha(await read4(path9.join(runtime, sourceFile), 2e5)) === rows.get(sourceFile));
    const queuedBytes = await read4(path9.join(archive, "queued"), 2e5), queued = JSON.parse(queuedBytes.toString("utf8"));
    const expected = queuedPageReceipt({ ...source.request, requestId: successor }, queued.owner, [], pageId);
    expected.createdAt = queued.createdAt;
    need(same2(queued, expected) && Number.isFinite(Date.parse(queued.createdAt)));
    const owner = JSON.parse((await read4(path9.join(archive, "owner"), 4096)).toString("utf8"));
    need(owner?.schemaVersion === 1 && typeof owner.token === "string" && /^[a-f0-9-]{36}$/.test(owner.token) && owner.token === queued.owner && Number.isSafeInteger(owner.pid) && owner.pid > 0 && Number.isFinite(Date.parse(owner.createdAt)));
    need(plan.retire.every((name) => !name.startsWith("plugin-observation-") || name === `plugin-observation-${owner.token}.proof`));
    const sealed = entries.includes("return-intent.json"), moved = entries.includes("retained-rotation");
    need(!moved || sealed && !exists2(marker));
    if (sealed) {
      const proof = JSON.parse((await read4(path9.join(archive, "return-intent.json"), 8192)).toString("utf8"));
      need(proof.schemaVersion === 1 && proof.sourceId === requestId2 && proof.requestId === successor && proof.pageId === pageId && proof.planHash === planHash && proof.reviewHash === plan.reviewHash && proof.markerHash === sha(queuedBytes) && proof.sourceHash === rows.get(sourceFile));
    }
    const allowed = /* @__PURE__ */ new Set(["plan", "bytes", "queued", "owner", "return-intent.json", "retained-rotation", ...plan.retire.map((_, i) => "step-" + i)]);
    need(entries.every((name) => allowed.has(name)));
    let retired = 0, unmarked = false, presentAfterMissing = false;
    for (const [i, name] of plan.retire.entries()) {
      const step = path9.join(archive, "step-" + i), file = path9.join(runtime, name);
      if (exists2(step)) {
        need(!unmarked && (await read4(step, 64)).toString() === sha(JSON.stringify([planHash, i, name, rows.get(name)])));
      } else {
        absent(step);
        unmarked = true;
        need(exists2(file));
      }
      if (exists2(file)) {
        need(sha(await read4(file)) === rows.get(name));
        presentAfterMissing = true;
      } else {
        absent(file);
        need(!unmarked && !presentAfterMissing);
        retired++;
      }
    }
    const target = path9.join(runtime, "page-requests", sha(successor) + ".json");
    let stage = "prepared";
    let continuation;
    if (exists2(marker) || moved) {
      need((await read4(moved ? path9.join(archive, "retained-rotation") : marker, 2e5)).equals(queuedBytes));
      stage = retired === plan.retire.length ? "retired" : "retiring";
      if (exists2(target)) {
        need(retired === plan.retire.length);
        const native = JSON.parse((await read4(target, 2e5)).toString("utf8"));
        if (native.stage === "created") {
          need(native.registered === true && native.preparedEnvironment && native.page?.id === pageId && same2(native, { ...queued, stage: "created", preparedEnvironment: native.preparedEnvironment, page: native.page, registered: true }));
          continuation = { requestId: successor, pageId, status: "created", recordedCreated: true };
          stage = "registration-observed";
        } else {
          need(!sealed && same2(native, queued));
          continuation = { requestId: successor, pageId, status: "queued", recordedCreated: false };
          stage = "reservation-observed";
        }
      } else {
        need(!sealed);
        absent(target);
      }
    } else {
      need(!sealed);
      absent(marker);
      if (exists2(target)) {
        need(retired === plan.retire.length);
        const native = JSON.parse((await read4(target, 2e5)).toString("utf8"));
        need(native?.schemaVersion === 1 && same2(native.request, queued.request) && native.requestHash === queued.requestHash && native.requestId === successor && native.pageId === pageId && ["queued", "preparing", "environment", "created", "launching", "completed", "blocked", "needs-review"].includes(native.stage));
        continuation = { requestId: successor, pageId, status: native.stage, recordedCreated: native.registered === true };
        stage = "continuation-observed";
      } else {
        absent(target);
        need(retired === 0 && !entries.some((name) => name.startsWith("step-")));
      }
    }
    checks.forEach((check) => check());
    return {
      ...result,
      status: "observed",
      stage,
      archiveIntegrity: "verified",
      planHash,
      reviewHash: plan.reviewHash,
      archivedFiles: rows.size,
      retiredFiles: retired,
      continuation
    };
  } catch {
    return result;
  }
}
var fs6, path9, import_crypto7, sha, same2, need, hex, requestPattern, evidenceName, directoryName, signature;
var init_page_history_archive_inspection = __esm({
  "page-history-archive-inspection.ts"() {
    fs6 = __toESM(require("fs"));
    path9 = __toESM(require("path"));
    import_crypto7 = require("crypto");
    init_installed_workflow_location();
    init_page_history_review();
    init_page_creation();
    sha = (value) => (0, import_crypto7.createHash)("sha256").update(value).digest("hex");
    same2 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    need = (value) => {
      if (!value) throw new Error("Unverified archive evidence");
    };
    hex = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
    requestPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
    evidenceName = /^(?:[a-f0-9-]{36}(?:\.stop)?\.json|disposition-[a-f0-9-]{36}-\d+\.snapshot|plugin-observation-[a-f0-9-]{36}\.proof|timings\/timing-[a-f0-9-]{36}\.json|page-requests\/[a-f0-9]{64}\.json)$/;
    directoryName = /^(?:timings|page-requests|cli-[a-f0-9-]{36})$/;
    signature = (s) => [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs].map(String).join(":");
  }
});

// page-archive-permit.ts
var page_archive_permit_exports = {};
__export(page_archive_permit_exports, {
  acquireArchivePagePermit: () => acquireArchivePagePermit,
  assertArchivePageRegistration: () => assertArchivePageRegistration,
  verifyArchivePagePermit: () => verifyArchivePagePermit
});
function read2(file, max = 2e5) {
  const before = stamp2(file), stat = fs7.lstatSync(file);
  if (!stat.isFile() || stat.size > max) fail();
  const fd = fs7.openSync(file, fs7.constants.O_RDONLY | (fs7.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs7.fstatSync(fd, { bigint: true });
    if ([opened.dev, opened.ino, opened.mode, opened.nlink, opened.size, opened.mtimeNs, opened.ctimeNs].join(":") !== before) fail();
    const bytes = fs7.readFileSync(fd);
    if (bytes.length !== stat.size || stamp2(file) !== before) fail();
    return bytes;
  } finally {
    fs7.closeSync(fd);
  }
}
function names2(directory2) {
  const before = stamp2(directory2), handle = fs7.opendirSync(directory2), result = [];
  try {
    for (let entry = handle.readSync(); entry; entry = handle.readSync()) {
      if (result.length >= 520) fail();
      result.push(entry.name);
    }
  } finally {
    handle.closeSync();
  }
  if (stamp2(directory2) !== before) fail();
  return result.sort();
}
async function acquireArchivePagePermit(vault, lease, sourceId, planHash, reviewHash2, current) {
  current();
  lease.assertOwned();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(sourceId) || !/^[a-f0-9]{64}$/.test(planHash) || !/^[a-f0-9]{64}$/.test(reviewHash2)) fail();
  const runtime = lease.directory, pkg = path10.dirname(runtime), sibling = "page-history-archive-" + sha2(sourceId);
  const archive = path10.join(pkg, sibling), marker = path10.join(runtime, "page-history-rotation");
  const files2 = [
    archive,
    ...names2(archive).map((n) => path10.join(archive, n)),
    ...names2(path10.join(archive, "bytes")).map((n) => path10.join(archive, "bytes", n)),
    path10.join(runtime, "page-requests", sha2(sourceId) + ".json"),
    marker
  ];
  const stamps = files2.map(stamp2);
  const catalogFile = path10.join(pkg, "data.json"), catalogStamp = stamp2(catalogFile);
  const catalogBytes = read2(catalogFile, 16 * 1024 * 1024), catalog = JSON.parse(catalogBytes.toString("utf8"));
  const { inspectPageHistoryArchive: inspectPageHistoryArchive2 } = await Promise.resolve().then(() => (init_page_history_archive_inspection(), page_history_archive_inspection_exports));
  const seen = await inspectPageHistoryArchive2(vault, sourceId, pkg);
  current();
  lease.assertOwned();
  if (seen.status !== "observed" || seen.stage !== "reservation-observed" || seen.planHash !== planHash || seen.reviewHash !== reviewHash2 || seen.continuation?.status !== "queued" || seen.continuation.recordedCreated) fail();
  const plan = JSON.parse(read2(path10.join(archive, "plan"), 256 * 1024).toString("utf8"));
  if (sha2(catalogBytes) !== plan.catalog || stamp2(catalogFile) !== catalogStamp) fail();
  const queuedText = read2(path10.join(archive, "queued")).toString("utf8"), queued = JSON.parse(queuedText);
  if (queued.owner !== lease.token || read2(marker).toString("utf8") !== queuedText) fail();
  const { requestId: requestId2, pageId } = seen.continuation, target = path10.join(runtime, "page-requests", sha2(requestId2) + ".json");
  const repository = fs7.realpathSync(queued.request.repository), directory2 = path10.join(repository, WORKTREE_FOLDER, pageId);
  const params = JSON.stringify(queued.request), permit = Object.freeze({
    runtime,
    sibling,
    requestId: requestId2,
    pageId,
    repository,
    directory: directory2,
    branch: queued.request.branch
  });
  let publishedCatalog;
  const check = () => {
    lease.assertOwned();
    if (files2.some((file, i) => stamp2(file) !== stamps[i])) fail();
    const record2 = JSON.parse(read2(target).toString("utf8"));
    if (record2.requestId !== requestId2 || record2.pageId !== pageId || record2.requestHash !== queued.requestHash || JSON.stringify(record2.request) !== params || record2.owner !== lease.token || record2.request.launch || !Array.isArray(record2.waitForRuns) || record2.waitForRuns.length || !["queued", "preparing", "environment", "created", "blocked", "needs-review"].includes(record2.stage)) fail();
    const intent = record2.preparedEnvironment, page = record2.page, request = queued.request;
    if (intent && (intent.kind !== "worktree" || intent.directory !== directory2 || intent.repository !== repository || intent.branch !== permit.branch || !/^[a-f0-9]{40,64}$/.test(intent.baseCommit))) fail();
    if (["preparing", "environment", "created"].includes(record2.stage) && !intent) fail();
    if (["environment", "created"].includes(record2.stage) && !page) fail();
    if (page) {
      if (!intent || page.id !== pageId || page.kind !== "worktree" || page.directory !== directory2 || page.repository !== repository || page.branch !== permit.branch || page.baseCommit !== intent.baseCommit || page.name !== request.name || page.objective !== request.objective || page.requirementId !== request.requirementId || !Array.isArray(page.workflowIds) || page.workflowIds.length || !Array.isArray(page.taskIds) || page.taskIds.length || Object.keys(page).some((key) => ![
        "id",
        "name",
        "objective",
        "kind",
        "directory",
        "repository",
        "branch",
        "baseCommit",
        "workflowIds",
        "taskIds",
        "requirementId",
        "requirementFile"
      ].includes(key))) fail();
      if (page.requirementFile && (request.requirementText === void 0 || page.requirementFile.path !== ".autooc/requirement.md" || page.requirementFile.sha256 !== sha2(request.requirementText))) fail();
    }
    const now = stamp2(catalogFile);
    if (now !== catalogStamp) {
      const approved = publishedCatalog;
      if (!approved) return fail();
      if (JSON.stringify(page) !== approved.page) fail();
      if (now !== approved.stamp) {
        if (sha2(read2(catalogFile, 16 * 1024 * 1024)) !== approved.hash) fail();
        approved.stamp = now;
      }
    }
  };
  const registration = (file, previous, next) => {
    check();
    if (file !== catalogFile || !previous || !next || JSON.stringify(previous) !== JSON.stringify(catalog)) fail();
    const record2 = JSON.parse(read2(target).toString("utf8")), pages = previous.workPages || [], page = next.workPages?.[pages.length];
    if (record2.stage !== "environment" || record2.registered || !record2.page || !page || page.id !== pageId || pages.some((p) => p.id === pageId) || JSON.stringify(page) !== JSON.stringify(record2.page) || JSON.stringify({ ...previous, workPages: [...pages, page] }) !== JSON.stringify(next)) fail();
    const approved = { hash: sha2(JSON.stringify(next, null, 2)), page: JSON.stringify(page) };
    if (publishedCatalog && (publishedCatalog.hash !== approved.hash || publishedCatalog.page !== approved.page)) fail();
    publishedCatalog ??= approved;
  };
  check();
  permits.set(permit, { check, registration });
  return { permit, release: () => {
    permits.delete(permit);
  } };
}
function verifyArchivePagePermit(runtime, permit) {
  const state = permits.get(permit);
  if (!state || runtime !== permit.runtime) fail();
  state.check();
}
function assertArchivePageRegistration(permit, file, previous, next) {
  const state = permits.get(permit);
  if (!state) fail();
  state.registration(file, previous, next);
}
var fs7, path10, import_crypto8, permits, sha2, fail, stamp2;
var init_page_archive_permit = __esm({
  "page-archive-permit.ts"() {
    fs7 = __toESM(require("fs"));
    path10 = __toESM(require("path"));
    import_crypto8 = require("crypto");
    init_work_pages();
    permits = /* @__PURE__ */ new WeakMap();
    sha2 = (bytes) => (0, import_crypto8.createHash)("sha256").update(bytes).digest("hex");
    fail = () => {
      throw new Error("Scoped continuation evidence changed");
    };
    stamp2 = (file) => {
      const stat = fs7.lstatSync(file, { bigint: true });
      if (stat.isSymbolicLink() || fs7.realpathSync(file) !== file || !stat.isDirectory() && (!stat.isFile() || stat.nlink !== BigInt(1))) fail();
      return [stat.dev, stat.ino, stat.mode, stat.nlink, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
    };
  }
});

// page-history-barrier.ts
function assertNoPageHistoryRotation(runtime, permit) {
  if (permit) verifyArchivePagePermit(runtime, permit);
  let blocked = false;
  try {
    fs8.lstatSync(path11.join(runtime, "page-history-rotation"));
    blocked = !permit;
  } catch (error) {
    if (error.code !== "ENOENT") blocked = true;
  }
  if (!blocked) {
    let directory2;
    try {
      directory2 = fs8.opendirSync(path11.dirname(runtime));
      let count = 0;
      for (let entry = directory2.readSync(); entry; entry = directory2.readSync()) {
        if (++count > 1024) {
          blocked = true;
          break;
        }
        if (entry.name.startsWith("page-history-archive-") && entry.name !== permit?.sibling) {
          blocked = true;
          break;
        }
        if (entry.name.startsWith("completed-page-history-")) assertCompletedArchive(runtime, entry.name);
      }
    } catch (error) {
      if (error.code !== "ENOENT") blocked = true;
    } finally {
      directory2?.closeSync();
    }
  }
  if (!blocked) return;
  throw Object.assign(new Error("Page history rotation requires inspection and recovery before starting or changing work"), {
    code: "PAGE_HISTORY_ROTATION_PENDING"
  });
}
var fs8, path11;
var init_page_history_barrier = __esm({
  "page-history-barrier.ts"() {
    fs8 = __toESM(require("fs"));
    path11 = __toESM(require("path"));
    init_page_archive_permit();
    init_page_archive_finalize();
  }
});

// execution-failure.ts
function markExecutionFailure(error, stage) {
  if (error && (typeof error === "object" || typeof error === "function") && !stages.has(error)) stages.set(error, stage);
}
async function withFailureStage(stage, operation) {
  try {
    return await operation();
  } catch (error) {
    markExecutionFailure(error, stage);
    throw error;
  }
}
function describeExecutionFailure(error) {
  const result = { stage: "execution", name: "Error", reason: "unclassified", frames: [] };
  try {
    if (!error || typeof error !== "object") return result;
    result.stage = stages.get(error) || "execution";
    const value = error;
    const name = value.name;
    if (typeof name === "string" && names3.includes(name)) result.name = name;
    const code = value.code;
    if (typeof code === "string" && codes.includes(code)) result.code = code;
    const message = value.message;
    if (typeof message === "string" && Object.prototype.hasOwnProperty.call(reasons, message)) result.reason = reasons[message];
    const stack = value.stack;
    if (typeof stack === "string") for (const line of stack.slice(0, 16384).split("\n").slice(1)) {
      const match = line.match(/[\\/](main\.(?:js|ts)|autooc-(?:runtime|cli)\.cjs|settings-writer\.ts|workflow-catalog-progress\.ts|cli-plugin-requests\.ts|workflow-session\.ts|installed-workflow-host\.ts):(\d+):(\d+)\)?$/);
      if (match && result.frames.length < 8) result.frames.push({ file: match[1], line: Number(match[2]), column: Number(match[3]) });
    }
  } catch {
  }
  return result;
}
function readExecutionFailure(value) {
  if (!value || !failureStages.includes(value.stage) || !names3.includes(value.name) || !["unclassified", ...Object.values(reasons)].includes(value.reason)) return void 0;
  return {
    stage: value.stage,
    name: value.name,
    reason: value.reason,
    ...codes.includes(value.code) ? { code: value.code } : {},
    frames: Array.isArray(value.frames) ? value.frames.slice(0, 8).filter((f) => f && sourceFiles.includes(f.file) && Number.isSafeInteger(f.line) && f.line > 0 && Number.isSafeInteger(f.column) && f.column > 0).map((f) => ({ file: f.file, line: f.line, column: f.column })) : []
  };
}
var failureStages, stages, names3, codes, reasons, sourceFiles;
var init_execution_failure = __esm({
  "execution-failure.ts"() {
    failureStages = ["execution", "catalog-validation", "catalog-read", "catalog-projection", "catalog-save", "task-history", "host-publication", "host-adoption", "host-render", "receipt-publication"];
    stages = /* @__PURE__ */ new WeakMap();
    names3 = ["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AbortError"];
    codes = ["EACCES", "EPERM", "EBUSY", "EIO", "ENOSPC", "ENOENT", "EEXIST", "EMFILE", "EINVAL", "ETIMEDOUT", "EPIPE"];
    reasons = {
      "Catalog progress does not match the durable checkpoint": "checkpoint_mismatch",
      "Progress identity or definition mismatch": "definition_mismatch",
      "Stale progress cannot replace current execution": "stale_progress",
      "AutoOC confirmed catalog changed externally; reload before saving": "confirmed_catalog_changed",
      "AutoOC configuration changed externally; reload before saving": "catalog_changed",
      "AutoOC configuration changed during preparation; reload before saving": "catalog_changed_during_preparation",
      "AutoOC configuration changed during replacement; reload before saving": "catalog_changed_during_replacement",
      "Configuration changed while reading": "catalog_changed_during_read",
      "Configuration identity changed while reading": "catalog_identity_changed",
      "Settings write lock ownership changed": "settings_lock_changed",
      "Settings intent ownership changed": "settings_intent_owner_changed",
      "Settings write evidence retained for recovery": "settings_recovery_required",
      "Catalog has no confirmed version": "catalog_version_missing",
      "AutoOC settings changed while loading; reload before saving": "settings_changed_during_load",
      "AutoOC settings changed during recovery; reload before saving": "settings_changed_during_recovery",
      "AutoOC settings changed during execution; local edits preserved; reload before continuing": "settings_changed_during_execution",
      "Confirmed catalog progress identity mismatch": "host_progress_identity_mismatch",
      "CLI receipt identity changed": "receipt_identity_changed",
      "CLI publication temporary identity changed": "receipt_temporary_changed"
    };
    sourceFiles = ["main.js", "main.ts", "autooc-runtime.cjs", "autooc-cli.cjs", "settings-writer.ts", "workflow-catalog-progress.ts", "cli-plugin-requests.ts", "workflow-session.ts", "installed-workflow-host.ts"];
  }
});

// execution-timing.ts
function safeFile(file) {
  try {
    const stat = fs9.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 524288) throw new Error("Unsafe timing file");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
function publish(context) {
  if (context.failed || !fs9.existsSync(context.runtime) || !context.value.requestId && !context.value.runId) return;
  context.value.updatedAt = Date.now();
  context.pending = JSON.stringify(context.value);
  if (context.writing) return;
  context.writing = true;
  context.tail = (async () => {
    while (context.pending !== void 0) {
      const bytes = context.pending;
      context.pending = void 0;
      const root = fs9.realpathSync(context.runtime), stat = fs9.lstatSync(context.runtime);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe timing directory");
      const directory2 = path12.join(root, "timings");
      try {
        fs9.mkdirSync(directory2, { mode: 448 });
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      const directoryStat = fs9.lstatSync(directory2);
      if (!directoryStat.isDirectory() || directoryStat.isSymbolicLink() || fs9.realpathSync(directory2) !== directory2) throw new Error("Unsafe timing directory");
      const file = path12.join(directory2, "timing-" + context.value.attemptId + ".json"), temp = file + "." + (0, import_crypto9.randomUUID)() + ".tmp";
      safeFile(file);
      try {
        await fs9.promises.writeFile(temp, bytes, { flag: "wx", mode: 384 });
        safeFile(file);
        await fs9.promises.rename(temp, file);
      } finally {
        try {
          await fs9.promises.unlink(temp);
        } catch {
        }
      }
    }
  })().catch(() => {
    context.failed = true;
  }).finally(() => {
    context.writing = false;
    if (context.pending !== void 0 && !context.failed) publish(context);
  });
}
function startPhaseTiming(phase, stepId, context) {
  if (!context) return () => {
  };
  const metric = context.value.phases[phase] ||= { count: 0, totalMs: 0, maxMs: 0, active: 0 };
  let span;
  if (stepId && stepId.length <= 256) {
    if (context.value.spans.length < 256) {
      span = { phase, stepId, index: context.value.spans.length, startedAt: Date.now(), active: true };
      context.value.spans.push(span);
    } else context.value.droppedSpans++;
  }
  const started = import_perf_hooks2.performance.now();
  let ended = false;
  metric.active++;
  publish(context);
  return () => {
    if (ended) return;
    ended = true;
    const elapsed = Math.max(0, import_perf_hooks2.performance.now() - started);
    metric.active--;
    metric.count++;
    metric.totalMs += elapsed;
    metric.maxMs = Math.max(metric.maxMs, elapsed);
    if (span) {
      span.durationMs = elapsed;
      span.active = false;
    }
    publish(context);
  };
}
function bindTimingRun(runId2, context) {
  if (!context) return;
  if (!idPattern.test(runId2) || context.value.runId && context.value.runId !== runId2) {
    context.failed = true;
    return;
  }
  context.value.runId = runId2;
  publish(context);
}
async function withExecutionTiming(runtime, identity3, operation, existing) {
  runtime = fs9.existsSync(runtime) ? fs9.realpathSync(runtime) : path12.resolve(runtime);
  if (existing?.runtime === runtime) return operation(existing);
  const now = Date.now(), value = { schemaVersion: 1, attemptId: (0, import_crypto9.randomUUID)(), requestId: identity3.requestId, runId: identity3.runId, startedAt: now, updatedAt: now, finished: false, phases: {}, spans: [], droppedSpans: 0 };
  if (identity3.queueMs !== void 0 && Number.isFinite(identity3.queueMs) && identity3.queueMs >= 0) value.phases.queue = { count: 1, totalMs: identity3.queueMs, maxMs: identity3.queueMs, active: 0 };
  const context = { runtime, value, tail: Promise.resolve(), failed: false, writing: false };
  publish(context);
  try {
    return await operation(context);
  } catch (error) {
    value.failure = describeExecutionFailure(error);
    throw error;
  } finally {
    value.finished = true;
    publish(context);
    while (context.writing || context.pending !== void 0 && !context.failed) await context.tail;
  }
}
function readExecutionTimings(runtime, selector) {
  if (!selector.requestId && !selector.runId) return [];
  if (!fs9.existsSync(runtime)) return [];
  if (!fs9.lstatSync(runtime).isDirectory() || fs9.lstatSync(runtime).isSymbolicLink()) throw new Error("Unsafe timing directory");
  const directory2 = path12.join(fs9.realpathSync(runtime), "timings");
  if (!fs9.existsSync(directory2)) return [];
  const stat = fs9.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs9.realpathSync(directory2) !== directory2) throw new Error("Unsafe timing directory");
  const result = [];
  for (const name of fs9.readdirSync(directory2)) {
    if (!/^timing-[a-f0-9-]{36}\.json$/.test(name)) continue;
    const file = path12.join(directory2, name);
    safeFile(file);
    let value;
    try {
      value = JSON.parse(fs9.readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    if (value?.schemaVersion !== 1 || name !== "timing-" + value.attemptId + ".json" || typeof value.finished !== "boolean" || !Number.isFinite(value.startedAt) || !Number.isFinite(value.updatedAt) || value.requestId !== void 0 && !idPattern.test(value.requestId) || value.runId !== void 0 && !idPattern.test(value.runId)) continue;
    if (selector.requestId ? value.requestId !== selector.requestId : value.runId !== selector.runId) continue;
    const metrics = {};
    for (const phase of phases) {
      const metric = value.phases?.[phase];
      if (metric && [metric.count, metric.totalMs, metric.maxMs, metric.active].every((n) => Number.isFinite(n) && n >= 0)) metrics[phase] = { count: metric.count, totalMs: metric.totalMs, maxMs: metric.maxMs, active: metric.active };
    }
    const spans = Array.isArray(value.spans) ? value.spans.slice(0, 256).filter((s) => s && phases.includes(s.phase) && typeof s.stepId === "string" && s.stepId.length <= 256 && Number.isSafeInteger(s.index) && s.index >= 0 && Number.isFinite(s.startedAt) && typeof s.active === "boolean" && (s.durationMs === void 0 || Number.isFinite(s.durationMs) && s.durationMs >= 0)).map((s) => ({ phase: s.phase, stepId: s.stepId, index: s.index, startedAt: s.startedAt, active: s.active, ...s.durationMs === void 0 ? {} : { durationMs: s.durationMs } })) : [];
    const failure = readExecutionFailure(value.failure);
    result.push({ schemaVersion: 1, attemptId: value.attemptId, requestId: value.requestId, runId: value.runId, startedAt: value.startedAt, updatedAt: value.updatedAt, finished: value.finished, phases: metrics, spans, droppedSpans: Number.isSafeInteger(value.droppedSpans) && value.droppedSpans >= 0 ? value.droppedSpans : 0, ...failure ? { failure } : {} });
  }
  return result.sort((a, b) => a.startedAt - b.startedAt);
}
var fs9, path12, import_crypto9, import_perf_hooks2, phases, idPattern;
var init_execution_timing = __esm({
  "execution-timing.ts"() {
    fs9 = __toESM(require("fs"));
    path12 = __toESM(require("path"));
    import_crypto9 = require("crypto");
    import_perf_hooks2 = require("perf_hooks");
    init_execution_failure();
    phases = ["queue", "settingsQueue", "settingsSave", "code", "provider", "evaluation"];
    idPattern = /^[a-zA-Z0-9-]{1,256}$/;
  }
});

// settings-writer.ts
async function settingsProcessStart(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try {
    if (process.platform === "linux") {
      const text3 = await fs10.promises.readFile(`/proc/${pid}/stat`, "utf8");
      const ticks = text3.slice(text3.lastIndexOf(")") + 2).split(" ")[19];
      const boot = (await fs10.promises.readFile("/proc/sys/kernel/random/boot_id", "utf8")).trim();
      return /^\d+$/.test(ticks) ? `linux:${boot}:${ticks}` : null;
    }
    const systemRoot = process.env.SystemRoot || "C:\\Windows";
    if (process.platform === "win32" && !path13.isAbsolute(systemRoot)) return null;
    const executable2 = process.platform === "win32" ? path13.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe") : "/bin/ps";
    const args = process.platform === "win32" ? ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks.ToString()`] : ["-p", String(pid), "-o", "lstart="];
    if (process.platform !== "win32" && process.platform !== "darwin") return null;
    const value = await new Promise((resolve17, reject) => (0, import_child_process3.execFile)(
      executable2,
      args,
      { windowsHide: true, timeout: 5e3, maxBuffer: 4096 },
      (error, stdout) => error ? reject(error) : resolve17(stdout.trim())
    ));
    if (process.platform === "win32") return /^\d{15,20}$/.test(value) ? `windows:${value}` : null;
    return /^[A-Za-z]{3} [A-Za-z]{3}\s+\d{1,2} \d{2}:\d{2}:\d{2} \d{4}$/.test(value) ? `darwin:${value}` : null;
  } catch {
    return null;
  }
}
function ownProcessStart() {
  const host = process;
  return host[processStartKey] ||= settingsProcessStart(process.pid);
}
function parseSettingsWriteLock(text3) {
  if (uuid.test(text3)) return { token: text3, legacy: true };
  let value;
  try {
    value = JSON.parse(text3);
  } catch {
    throw new Error("Incomplete settings write lock identity");
  }
  if (value?.schemaVersion !== 1 || !uuid.test(value.token) || !uuid.test(value.transactionId) || !Number.isSafeInteger(value.pid) || value.pid <= 0 || typeof value.directoryIdentity !== "string" || !/^[0-9]+:[0-9]+:[0-9.]+$/.test(value.directoryIdentity) || !(value.processStart === null || typeof value.processStart === "string" && /^(?:linux:[a-f0-9-]{36}:\d+|windows:\d{15,20}|darwin:[A-Za-z]{3} [A-Za-z]{3}\s+\d{1,2} \d{2}:\d{2}:\d{2} \d{4})$/.test(value.processStart))) {
    throw new Error("Incomplete settings write lock identity");
  }
  return {
    schemaVersion: 1,
    token: value.token,
    transactionId: value.transactionId,
    pid: value.pid,
    processStart: value.processStart,
    directoryIdentity: value.directoryIdentity
  };
}
function settingsWriteLockToken(file) {
  const stat = fs10.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 16384) throw new Error("Unsafe settings write lock");
  return parseSettingsWriteLock(fs10.readFileSync(file, "utf8")).token;
}
function assertNoSettingsRecovery(directory2, permit) {
  assertNoPageHistoryRotation(path13.join(directory2, "runtime"), permit);
  try {
    fs10.lstatSync(path13.join(directory2, "runtime", "lease-recovery.lock"));
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  throw new Error("Settings recovery guard requires reconciliation");
}
function settingsDirectoryIdentity(directory2) {
  const stat = fs10.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe settings directory");
  return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
}
function regularIntentText(file) {
  const stat = fs10.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 16384) throw new Error("Unsafe settings write intent");
  return fs10.readFileSync(file, "utf8");
}
async function beginSettingsWriteIntent(file, token, originalHash) {
  if (path13.basename(file) !== "data.json") return;
  const directory2 = path13.dirname(file), runtime = path13.join(directory2, "runtime"), ownerFile = path13.join(runtime, "execution.lock", "owner.json");
  let ownerText;
  try {
    ownerText = regularIntentText(ownerFile);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  const owner = JSON.parse(ownerText);
  const ownerDirectoryIdentity = settingsDirectoryIdentity(path13.dirname(ownerFile));
  let ownerStat = fs10.lstatSync(ownerFile);
  if (owner?.schemaVersion !== 1 || owner.pid !== process.pid || !/^[a-f0-9-]{36}$/.test(owner.token || "") || !Number.isFinite(Date.parse(owner.createdAt))) throw new Error("Settings writer does not own the execution lease");
  const leaseOwner = { schemaVersion: 1, token: owner.token, pid: owner.pid, createdAt: owner.createdAt };
  const intent = { schemaVersion: 1, token, directoryIdentity: settingsDirectoryIdentity(directory2), runtimeIdentity: settingsDirectoryIdentity(runtime), owner: leaseOwner, originalHash };
  const intentFile = file + ".write-intent", updateFile = intentFile + "." + token + ".tmp";
  let published;
  const assertOwned = () => {
    const currentOwnerStat = fs10.lstatSync(ownerFile);
    if (currentOwnerStat.dev !== ownerStat.dev || currentOwnerStat.ino !== ownerStat.ino || currentOwnerStat.size !== ownerStat.size || currentOwnerStat.mtimeMs !== ownerStat.mtimeMs || currentOwnerStat.ctimeMs !== ownerStat.ctimeMs || settingsDirectoryIdentity(path13.dirname(ownerFile)) !== ownerDirectoryIdentity || regularIntentText(ownerFile) !== ownerText || settingsWriteLockToken(file + ".write-lock") !== token || settingsDirectoryIdentity(directory2) !== intent.directoryIdentity || settingsDirectoryIdentity(runtime) !== intent.runtimeIdentity) throw new Error("Settings intent ownership changed");
    if (published !== void 0 && regularIntentText(intentFile) !== published) throw new Error("Settings write intent changed");
  };
  const replaceMetadata = async (from, to) => {
    for (let attempt = 0; ; attempt++) {
      assertOwned();
      try {
        await fs10.promises.rename(from, to);
        return;
      } catch (error) {
        if (process.platform !== "win32" || !["EPERM", "EBUSY", "EACCES"].includes(error.code || "") || attempt >= 4) throw error;
        await new Promise((resolve17) => setTimeout(resolve17, 50 * (attempt + 1)));
      }
    }
  };
  const publishOwnerAnchor = async (hash4) => {
    assertOwned();
    const next = JSON.parse(ownerText);
    if (hash4) next.settingsWriteIntent = { token, sha256: hash4 };
    else delete next.settingsWriteIntent;
    const nextText = JSON.stringify(next), temporary = path13.join(path13.dirname(ownerFile), "owner.settings-intent." + token + ".tmp");
    const handle = await fs10.promises.open(temporary, "wx", 384);
    try {
      await handle.writeFile(nextText, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    assertOwned();
    await replaceMetadata(temporary, ownerFile);
    ownerText = nextText;
    ownerStat = fs10.lstatSync(ownerFile);
  };
  const publish2 = async (initial = false) => {
    assertOwned();
    const text3 = JSON.stringify(intent), target = initial ? intentFile : updateFile;
    const handle = await fs10.promises.open(target, "wx", 384);
    try {
      await handle.writeFile(text3, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    assertOwned();
    if (!initial) await replaceMetadata(updateFile, intentFile);
    published = text3;
    await publishOwnerAnchor((0, import_crypto10.createHash)("sha256").update(text3, "utf8").digest("hex"));
  };
  await publish2(true);
  return {
    async prepared(temporary, preparedHash) {
      intent.temporary = path13.basename(temporary);
      if (preparedHash) intent.preparedHash = preparedHash;
      await publish2();
    },
    async finish() {
      assertOwned();
      const current = await settingsFingerprint(file);
      if (current !== intent.originalHash && current !== intent.preparedHash || fs10.existsSync(updateFile) || intent.temporary && fs10.existsSync(path13.join(directory2, intent.temporary))) throw new Error("Settings write evidence retained for recovery");
      assertOwned();
      await publishOwnerAnchor();
      await fs10.promises.unlink(intentFile);
    }
  };
}
function ioBudget() {
  let started = import_perf_hooks3.performance.now();
  return () => {
    if (import_perf_hooks3.performance.now() - started < 4) return;
    return new Promise((resolve17) => (0, import_timers2.setImmediate)(() => {
      started = import_perf_hooks3.performance.now();
      resolve17();
    }));
  };
}
function sameSettingsFile(before, after) {
  return after.isFile() && before.dev === after.dev && before.ino === after.ino && before.size === after.size && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs;
}
async function settingsFingerprint(file) {
  let handle;
  let inspected = false;
  try {
    const stat = await fs10.promises.lstat(file);
    inspected = true;
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Configuration must be a regular file");
    handle = await fs10.promises.open(file, "r");
    const opened = await handle.stat();
    if (!sameSettingsFile(stat, opened)) throw new Error("Configuration identity changed while reading");
    const buffer = Buffer.allocUnsafe(256 * 1024), hash4 = (0, import_crypto10.createHash)("sha256"), budget = ioBudget();
    let total = 0;
    for (; ; ) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) {
        const after = await handle.stat();
        const current = await fs10.promises.lstat(file);
        if (total !== opened.size || !sameSettingsFile(opened, after) || current.isSymbolicLink() || !sameSettingsFile(opened, current)) throw new Error("Configuration changed while reading");
        return hash4.digest("hex");
      }
      total += bytesRead;
      if (total > opened.size) throw new Error("Configuration changed while reading");
      hash4.update(buffer.subarray(0, bytesRead));
      const pause = budget();
      if (pause) await pause;
    }
  } catch (error) {
    if (error.code === "ENOENT") {
      if (!inspected) return null;
      throw new Error("Configuration changed while reading");
    }
    throw error;
  } finally {
    await handle?.close();
  }
}
async function readSettingsTextAsync(file) {
  let inspected = false;
  try {
    const stat = await fs10.promises.lstat(file);
    inspected = true;
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Configuration must be a regular file");
    const handle = await fs10.promises.open(file, "r");
    try {
      const opened = await handle.stat();
      if (!sameSettingsFile(stat, opened)) throw new Error("Configuration identity changed while reading");
      let bytes = Buffer.allocUnsafe(opened.size);
      const budget = ioBudget();
      for (let offset = 0; offset < bytes.length; ) {
        const { bytesRead } = await handle.read(bytes, offset, Math.min(256 * 1024, bytes.length - offset), null);
        if (!bytesRead) throw new Error("Configuration changed while reading");
        offset += bytesRead;
        const pause = budget();
        if (pause) await pause;
      }
      const after = await handle.stat();
      const afterRead = await fs10.promises.lstat(file);
      if (!sameSettingsFile(opened, after) || afterRead.isSymbolicLink() || !sameSettingsFile(opened, afterRead)) throw new Error("Configuration changed while reading");
      if (bytes.length <= 256 * 1024) return bytes.toString("utf8");
      const isAscii = require("buffer").isAscii;
      let ascii = true;
      for (let offset = 0; offset < bytes.length; offset += 256 * 1024) {
        const slice = bytes.subarray(offset, offset + 256 * 1024);
        if (isAscii ? !isAscii(slice) : slice.some((byte) => byte > 127)) {
          ascii = false;
          break;
        }
        await new Promise((resolve17) => (0, import_timers2.setImmediate)(resolve17));
      }
      if (ascii) {
        const final2 = await handle.stat();
        const current2 = await fs10.promises.lstat(file);
        if (!sameSettingsFile(opened, final2) || current2.isSymbolicLink() || !sameSettingsFile(opened, current2)) throw new Error("Configuration changed while reading");
        return bytes.toString("utf8");
      }
      const decoder = new import_string_decoder.StringDecoder("utf8"), parts = [];
      for (let offset = 0; offset < bytes.length; offset += 256 * 1024) {
        parts.push(decoder.write(bytes.subarray(offset, offset + 256 * 1024)));
        await new Promise((resolve17) => (0, import_timers2.setImmediate)(resolve17));
      }
      parts.push(decoder.end());
      bytes = void 0;
      const final = await handle.stat();
      const current = await fs10.promises.lstat(file);
      if (!sameSettingsFile(opened, final) || current.isSymbolicLink() || !sameSettingsFile(opened, current)) throw new Error("Configuration changed while reading");
      return parts.join("");
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error.code === "ENOENT") {
      if (!inspected) return null;
      throw new Error("Configuration changed while reading");
    }
    throw error;
  }
}
function readSettingsText(file) {
  try {
    const stat = fs10.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Configuration must be a regular file");
    try {
      return fs10.readFileSync(file, "utf8");
    } catch {
      throw new Error("Cannot read valid AutoOC configuration");
    }
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}
function parseSettings(text3) {
  if (text3 === null) return null;
  try {
    return JSON.parse(text3);
  } catch {
    throw new Error("Cannot read valid AutoOC configuration");
  }
}
async function atomicSettingsWrite(file, data, io = fs10.promises, beforeReplace, timing) {
  const finished = startPhaseTiming("settingsSave", void 0, timing);
  try {
    const text3 = JSON.stringify(data, null, 2);
    if (text3 === void 0) throw new Error("Settings are not serializable");
    await atomicSettingsTextWrite(file, text3, io, beforeReplace);
  } finally {
    finished();
  }
}
async function atomicSettingsTextWrite(file, text3, io = fs10.promises, beforeReplace, prepared) {
  const temp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
  await io.mkdir(path13.dirname(file), { recursive: true });
  let handle;
  const hash4 = (0, import_crypto10.createHash)("sha256");
  try {
    await prepared?.(temp);
    handle = await io.open(temp, "wx", 384);
    const parts = typeof text3 === "string" ? [text3] : text3;
    let batch = [], size = 0;
    const flush = async () => {
      const part = batch.join("");
      batch = [];
      size = 0;
      hash4.update(part, "utf8");
      await handle.writeFile(part, "utf8");
    };
    for (const part of parts) for (let start = 0; start < part.length; ) {
      let end = Math.min(start + 64 * 1024, part.length);
      if (end < part.length && part.charCodeAt(end - 1) >= 55296 && part.charCodeAt(end - 1) <= 56319 && part.charCodeAt(end) >= 56320 && part.charCodeAt(end) <= 57343) end--;
      const chunk = part.slice(start, end);
      batch.push(chunk);
      size += chunk.length;
      start = end;
      if (size >= 64 * 1024) await flush();
    }
    if (size) await flush();
    await handle.sync();
    await handle.close();
    handle = void 0;
    await prepared?.(temp, hash4.copy().digest("hex"));
    const baseline = beforeReplace ? void 0 : await io.readFile(file).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    for (let attempt = 0; ; attempt++) {
      await beforeReplace?.();
      try {
        await io.rename(temp, file);
        break;
      } catch (error) {
        if (process.platform !== "win32" || !["EPERM", "EBUSY"].includes(error.code || "") || attempt >= 4) throw error;
        await new Promise((resolve17) => setTimeout(resolve17, 50 * (attempt + 1)));
        if (beforeReplace) continue;
        const current = await io.readFile(file).catch((readError) => {
          if (readError.code === "ENOENT") return null;
          throw readError;
        });
        if (baseline == null ? current !== null : current === null || !baseline.equals(current)) {
          throw new Error("AutoOC configuration changed during replacement; reload before saving");
        }
      }
    }
    return hash4.digest("hex");
  } finally {
    if (handle) await handle.close().catch(() => {
    });
    await io.unlink(temp).catch(() => {
    });
  }
}
var fs10, path13, import_crypto10, import_string_decoder, import_perf_hooks3, import_timers2, import_child_process3, uuid, processStartKey, SettingsWriter;
var init_settings_writer = __esm({
  "settings-writer.ts"() {
    fs10 = __toESM(require("fs"));
    init_page_history_barrier();
    path13 = __toESM(require("path"));
    import_crypto10 = require("crypto");
    import_string_decoder = require("string_decoder");
    import_perf_hooks3 = require("perf_hooks");
    import_timers2 = require("timers");
    import_child_process3 = require("child_process");
    init_execution_timing();
    init_cooperative_json();
    uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    processStartKey = Symbol.for("autooc.settings.process-start.v1");
    SettingsWriter = class _SettingsWriter {
      constructor() {
        this.tail = Promise.resolve();
        this.observed = /* @__PURE__ */ new Map();
        this.cached = /* @__PURE__ */ new Map();
        this.pending = 0;
        this.transactions = /* @__PURE__ */ new Set();
      }
      // Register host transactions synchronously, before their queued I/O begins.
      // Updates/unload must see these saves even while another session publishes.
      trackTransaction(operation) {
        this.transactions.add(operation);
        void operation.then(() => this.transactions.delete(operation), () => this.transactions.delete(operation));
        return operation;
      }
      async drain() {
        while (this.transactions.size) await Promise.all([...this.transactions]);
        await this.tail;
        if (this.writeFailure) throw this.writeFailure;
      }
      get hasPendingWrites() {
        return this.pending > 0 || this.transactions.size > 0;
      }
      fork() {
        const fork = new _SettingsWriter();
        for (const [file, version2] of this.observed) fork.observed.set(file, { ...version2 });
        for (const [file, value] of this.cached) fork.cached.set(file, cloneJsonStructure(value));
        return fork;
      }
      confirmedVersion(file) {
        const version2 = this.observed.get(path13.resolve(file));
        if (!version2) throw new Error("Catalog has no confirmed version");
        return { ...version2 };
      }
      adoptConfirmed(file, version2, accept) {
        this.pending++;
        const operation = this.tail.then(async () => {
          if (!version2.textHash || !/^[a-f0-9]{64}$/.test(version2.textHash) || version2.valueHash !== version2.textHash || await settingsFingerprint(file) !== version2.textHash) {
            throw new Error("AutoOC confirmed catalog changed externally; reload before saving");
          }
          if (!accept()) throw new Error("AutoOC settings changed while loading; reload before saving");
          this.observed.set(path13.resolve(file), { ...version2 });
          this.cached.delete(path13.resolve(file));
        });
        const tracked = operation.finally(() => {
          this.pending--;
        });
        this.tail = tracked.then(() => {
        }, () => {
        });
        return tracked;
      }
      async assertUnchanged(file) {
        const observed = this.observed.get(path13.resolve(file));
        if (!observed || await settingsFingerprint(file) !== observed.textHash) {
          throw new Error("AutoOC configuration changed during preflight; reload before execution");
        }
      }
      // Read exactly the version against which subsequent writes are compared.
      // A missing file is distinct from an existing empty/null configuration.
      load(file) {
        const text3 = readSettingsText(file);
        const value = parseSettings(text3);
        const hash4 = (source) => (0, import_crypto10.createHash)("sha256").update(source, "utf8").digest("hex");
        this.observed.set(path13.resolve(file), {
          textHash: text3 === null ? null : hash4(text3),
          valueHash: text3 === null ? null : hash4(JSON.stringify(value, null, 2))
        });
        this.cached.set(path13.resolve(file), cloneJsonStructure(value));
        return value;
      }
      // Share the write queue: a late load cannot change the baseline of an
      // in-flight save. The caller may reject publication after a local edit.
      loadAsync(file, accept = () => true) {
        this.pending++;
        const operation = this.tail.then(async () => {
          file = path13.resolve(file);
          const observed = this.observed.get(file);
          if (observed && this.cached.has(file) && await settingsFingerprint(file) === observed.textHash) {
            if (!accept()) throw new Error("AutoOC settings changed while loading; reload before saving");
            return cloneJsonStructure(this.cached.get(file));
          }
          let text3 = await readSettingsTextAsync(file);
          const value = text3 === null ? null : await parseCooperatively(text3);
          const missing = text3 === null, textHash = missing ? null : await hashTextCooperatively(text3);
          text3 = null;
          const version2 = { textHash, valueHash: missing ? null : await hashJsonCooperatively(value) };
          if (!accept()) throw new Error("AutoOC settings changed while loading; reload before saving");
          this.observed.set(file, version2);
          this.cached.set(file, cloneJsonStructure(value));
          return value;
        });
        const tracked = operation.finally(() => {
          this.pending--;
        });
        this.tail = tracked.then(() => {
        }, () => {
        });
        return tracked;
      }
      save(file, snapshot, validate, timing, permit) {
        const queued = startPhaseTiming("settingsQueue", void 0, timing);
        let saved;
        this.pending++;
        const operation = this.tail.then(async () => {
          queued();
          saved = startPhaseTiming("settingsSave", void 0, timing);
          file = path13.resolve(file);
          await fs10.promises.mkdir(path13.dirname(file), { recursive: true });
          assertNoSettingsRecovery(path13.dirname(file), permit);
          const processStart = await ownProcessStart();
          assertNoSettingsRecovery(path13.dirname(file), permit);
          const lock = file + ".write-lock";
          const token = (0, import_crypto10.randomUUID)();
          const lockText = JSON.stringify({
            schemaVersion: 1,
            token,
            transactionId: (0, import_crypto10.randomUUID)(),
            pid: process.pid,
            processStart,
            directoryIdentity: settingsDirectoryIdentity(path13.dirname(file))
          });
          const descriptor = fs10.openSync(lock, "wx", 384);
          let lockStat;
          let intent;
          try {
            lockStat = fs10.fstatSync(descriptor);
            fs10.writeFileSync(descriptor, lockText);
            await new Promise((resolve17, reject) => fs10.fsync(descriptor, (error) => error ? reject(error) : resolve17()));
          } finally {
            fs10.closeSync(descriptor);
          }
          try {
            assertNoSettingsRecovery(path13.dirname(file), permit);
            const observed = this.observed.get(file), currentHash = await settingsFingerprint(file);
            if (!observed || observed.textHash !== currentHash) {
              const current = await readSettingsTextAsync(file);
              const currentValue = current === null ? null : await parseCooperatively(current);
              if (observed && (observed.textHash === null || current === null || observed.valueHash !== await hashJsonCooperatively(currentValue))) {
                throw new Error("AutoOC configuration changed externally; reload before saving");
              }
            }
            validate?.();
            const proposed = permit ? captureJsonStructure(snapshot()) : void 0;
            let validateScoped;
            if (permit) {
              const { assertArchivePageRegistration: assertArchivePageRegistration2 } = await Promise.resolve().then(() => (init_page_archive_permit(), page_archive_permit_exports));
              validateScoped = () => assertArchivePageRegistration2(permit, file, this.cached.get(file), cloneCapturedJson(proposed));
              validateScoped();
            }
            intent = await beginSettingsWriteIntent(file, token, currentHash);
            const captured = proposed ?? captureJsonStructure(snapshot());
            if (fs10.lstatSync(lock).isSymbolicLink() || fs10.readFileSync(lock, "utf8") !== lockText) {
              throw new Error("Settings write lock ownership changed");
            }
            if (await settingsFingerprint(file) !== currentHash) {
              throw new Error("AutoOC configuration changed during preparation; reload before saving");
            }
            const nextHash = await atomicSettingsTextWrite(file, encodeCapturedJson(captured), fs10.promises, async () => {
              validate?.();
              if (await settingsFingerprint(file) !== currentHash) {
                throw new Error("AutoOC configuration changed during replacement; reload before saving");
              }
              assertNoSettingsRecovery(path13.dirname(file), permit);
              validateScoped?.();
              if (fs10.lstatSync(lock).isSymbolicLink() || fs10.readFileSync(lock, "utf8") !== lockText) {
                throw new Error("Settings write lock ownership changed");
              }
              validate?.();
            }, intent?.prepared);
            this.observed.set(file, { textHash: nextHash, valueHash: nextHash });
            this.cached.set(file, cloneCapturedJson(captured));
          } finally {
            try {
              await intent?.finish();
            } finally {
              const currentLock = fs10.lstatSync(lock);
              if (currentLock.isSymbolicLink() || currentLock.dev !== lockStat.dev || currentLock.ino !== lockStat.ino || currentLock.birthtimeMs !== lockStat.birthtimeMs || fs10.readFileSync(lock, "utf8") !== lockText) {
                throw new Error("Settings write lock ownership changed");
              }
              fs10.unlinkSync(lock);
            }
          }
        });
        const tracked = operation.finally(() => {
          this.pending--;
        });
        void tracked.then(() => saved?.(), () => saved?.());
        this.tail = tracked.catch((error) => {
          this.writeFailure = error;
        });
        return tracked;
      }
    };
  }
});

// execution-journal.ts
function checkpointUncertainties(state) {
  return state.steps.flatMap((step, index) => [
    ...step.status === "in_flight" ? [`${index}:in_flight`] : [],
    ...step.approval ? [`${index}:approval`] : [],
    ...step.result?.cancelled ? [`${index}:cancelled`] : [],
    ...(step.evaluations || []).filter((e) => e.status !== "completed").map((e) => `${index}:evaluation:${e.key}`)
  ]);
}
function directoryIdentity(directory2) {
  const stat = fs11.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe disposition directory");
  return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
}
function dispositionLocation(location) {
  const vault = physicalPath(location.vault), installationDirectory = physicalPath(location.installationDirectory), runtimeDirectory = physicalPath(location.runtimeDirectory);
  if (path14.relative(installationDirectory, runtimeDirectory) !== "runtime" || path14.relative(vault, installationDirectory).split(path14.sep).includes("..")) throw new Error("Disposition location mismatch");
  let current = vault;
  for (const part of path14.relative(vault, runtimeDirectory).split(path14.sep)) {
    current = path14.join(current, part);
    directoryIdentity(current);
  }
  return { vault, installationDirectory, runtimeDirectory, vaultIdentity: directoryIdentity(vault), installationIdentity: directoryIdentity(installationDirectory), runtimeIdentity: directoryIdentity(runtimeDirectory) };
}
function historicalAbsolutePath(value) {
  if (typeof value !== "string" || !value || /[\0-\x1f]/.test(value)) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return path14.posix.isAbsolute(value);
  if (/^[a-z]:[\\/]/i.test(value)) return true;
  return /^(?:\\\\|\/\/)[^\\/?*:<>|]+[\\/][^\\/?*:<>|]+(?:[\\/]|$)/.test(value) && !/^(?:\\\\|\/\/)[?.][\\/]/.test(value);
}
function historicalDispositionLocation(d) {
  if (![d.vault, d.installationDirectory, d.runtimeDirectory].every(historicalAbsolutePath)) return false;
  const syntax = d.vault.startsWith("/") && !d.vault.startsWith("//") ? path14.posix : path14.win32;
  const relative13 = syntax.relative(d.vault, d.installationDirectory);
  return !syntax.isAbsolute(relative13) && !relative13.split(syntax.sep).includes("..") && syntax.relative(d.installationDirectory, d.runtimeDirectory) === "runtime";
}
function assertDispositionApplicable(directory2, state) {
  const d = state.disposition;
  if (!d) return;
  if (physicalPath(directory2) !== d.runtimeDirectory) throw new Error("Disposition installation identity changed");
  const location = dispositionLocation(d);
  if (Object.entries(location).some(([key, value]) => d[key] !== value)) throw new Error("Disposition installation identity changed");
}
function validateExecutionCheckpoint(value) {
  if (value?.historyPolicy !== void 0) {
    const policy = value.historyPolicy;
    if (!policy || policy.schemaVersion !== 1 || typeof policy.retainResolvedExecutions !== "boolean" || !["vault", "installationDirectory", "runtimeDirectory"].every((key) => historicalAbsolutePath(policy[key])) || !["vaultIdentity", "installationIdentity", "runtimeIdentity"].every((key) => typeof policy[key] === "string" && policy[key])) {
      throw new Error("Invalid execution history policy");
    }
  }
  const validDate = (date) => date === void 0 || typeof date === "string" && Number.isFinite(Date.parse(date));
  if (!value || value.schemaVersion !== 1 || !/^[a-zA-Z0-9-]+$/.test(value.runId || "") || typeof value.workflowId !== "string" || !value.workflowId || !/^[a-f0-9]{64}$/.test(value.definitionHash || "") || !Number.isSafeInteger(value.revision) || value.revision < 0 || !["ready", "in_flight", "completed", "failed", "abandoned"].includes(value.phase) || !(value.nextStepId === null || typeof value.nextStepId === "string" && value.nextStepId.length > 0) || !Array.isArray(value.steps) || !validDate(value.createdAt)) throw new Error("Invalid execution checkpoint");
  for (const [index, step] of value.steps.entries()) {
    if (step?.branch && (!historicalAbsolutePath(step.branch.directory) || typeof step.branch.name !== "string" || !step.branch.name)) throw new Error("Invalid branch checkpoint");
    if (step?.result && (typeof step.result.succeeded !== "boolean" || typeof step.result.output !== "string" || step.result.cancelled !== void 0 && (typeof step.result.cancelled !== "boolean" || step.result.cancelled && step.result.succeeded))) throw new Error("Invalid observed result");
    if (step?.evaluations !== void 0 && (!step.result || !Array.isArray(step.evaluations) || new Set(step.evaluations.map((e) => e.key)).size !== step.evaluations.length || step.evaluations.some((e) => typeof e.key !== "string" || !["in_flight", "completed"].includes(e.status) || e.status === "completed" && typeof e.output !== "string"))) throw new Error("Invalid evaluation checkpoint");
    if (step?.approval && (step.status !== "in_flight" || !/^[a-f0-9-]+$/.test(step.approval.token) || !/^[a-f0-9-]+$/.test(step.approval.ownerToken) || !["string", "number"].includes(typeof step.approval.requestId) || !["command", "file-change", "permissions"].includes(step.approval.kind) || typeof step.approval.summary !== "string")) throw new Error("Invalid approval checkpoint");
    if (!validDate(step?.startedAt)) throw new Error("Invalid step timestamp");
    if (!validDate(step?.finishedAt) || step?.finishedAt !== void 0 && (step.status === "in_flight" || !step.startedAt || Date.parse(step.finishedAt) < Date.parse(step.startedAt))) throw new Error("Invalid step finish timestamp");
    if (step?.codexThreadId !== void 0 && (typeof step.codexThreadId !== "string" || !step.codexThreadId.trim())) throw new Error("Invalid Codex identity");
    if (step?.codexTurnId !== void 0 && (!step.codexThreadId || typeof step.codexTurnId !== "string" || !step.codexTurnId.trim())) throw new Error("Invalid Codex turn identity");
    if (!step || typeof step.stepId !== "string" || !step.stepId || !["in_flight", "completed", "failed"].includes(step.status) || step.status !== "in_flight" && typeof step.output !== "string" || step.status === "in_flight" && (index !== value.steps.length - 1 || step.output !== void 0))
      throw new Error("Invalid step checkpoint");
  }
  const last = value.steps[value.steps.length - 1];
  if (value.disposition !== void 0) {
    const d = value.disposition;
    if (!["failed", "completed"].includes(value.phase) || typeof d.at !== "string" || !validDate(d.at) || typeof d.reason !== "string" || !d.reason.trim() || d.reason.length > 1e3 || d.outcome !== "unknown" || d.acknowledgedUnknownEffects !== true || d.previousRevision !== value.revision - 1 || d.snapshot !== `disposition-${value.runId}-${d.previousRevision}.snapshot` || !/^[a-f0-9]{64}$/.test(d.snapshotHash || "") || d.runId !== value.runId || d.workflowId !== value.workflowId || d.definitionHash !== value.definitionHash || !historicalDispositionLocation(d) || !["vaultIdentity", "installationIdentity", "runtimeIdentity"].every((key) => typeof d[key] === "string" && d[key]) || !checkpointUncertainties(value).length || JSON.stringify(d.causes) !== JSON.stringify(checkpointUncertainties(value))) throw new Error("Invalid terminal disposition");
  }
  const abandoned = value.phase === "abandoned", decision = value.abandonment;
  if (abandoned ? !decision || typeof decision.at !== "string" || !validDate(decision.at) || typeof decision.reason !== "string" || !decision.reason.trim() || decision.reason.length > 1e3 || decision.outcome !== "unknown" || decision.acknowledgedUnknownEffects !== true || !["ready", "in_flight"].includes(decision.previousPhase) || typeof decision.previousNextStepId !== "string" || !decision.previousNextStepId || !Number.isSafeInteger(decision.previousRevision) || decision.previousRevision !== value.revision - 1 || decision.snapshot !== `abandonment-${value.runId}-${decision.previousRevision}.snapshot` || decision.previousPhase === "in_flight" !== (last?.status === "in_flight") || decision.previousPhase === "in_flight" && decision.previousNextStepId !== last?.stepId : decision !== void 0) throw new Error("Invalid abandonment decision");
  if (!abandoned && value.phase === "in_flight" !== (last?.status === "in_flight") || value.phase === "in_flight" && value.nextStepId !== last.stepId || ["ready", "in_flight"].includes(value.phase) && value.nextStepId === null || ["completed", "failed", "abandoned"].includes(value.phase) && value.nextStepId !== null)
    throw new Error("Inconsistent execution checkpoint");
}
function assertCheckpointSnapshot(state, kind, prior) {
  validateExecutionCheckpoint(prior);
  const { [kind]: decision, ...expected } = state;
  if (!decision) throw new Error("Missing checkpoint decision");
  expected.revision = decision.previousRevision;
  if (kind === "abandonment") {
    expected.phase = state.abandonment.previousPhase;
    expected.nextStepId = state.abandonment.previousNextStepId;
  }
  const matches = kind === "abandonment" ? (0, import_util3.isDeepStrictEqual)(prior, expected) : matchesJsonStructure(prior, captureJsonStructure(expected));
  if (!matches) throw new Error(`${kind} snapshot does not match checkpoint`);
}
function readExecutionCheckpoint(directory2, runId2) {
  if (!/^[a-zA-Z0-9-]+$/.test(runId2)) throw new Error("Invalid execution identity");
  const file = path14.join(directory2, runId2 + ".json");
  const stat = fs11.lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink !== 1) throw new Error("Execution checkpoint must be a regular file");
  let state;
  try {
    state = JSON.parse(fs11.readFileSync(file, "utf8"));
  } catch {
    throw new Error("Cannot read valid execution checkpoint");
  }
  validateExecutionCheckpoint(state);
  if (state.runId !== runId2) throw new Error("Execution identity changed");
  if (state.abandonment) {
    const d = state.abandonment, snapshot = path14.join(directory2, d.snapshot);
    let prior;
    try {
      const stat2 = fs11.lstatSync(snapshot);
      if (!stat2.isFile() || stat2.isSymbolicLink() || stat2.nlink !== 1) throw new Error("Unsafe abandonment snapshot");
      prior = JSON.parse(fs11.readFileSync(snapshot, "utf8"));
      validateExecutionCheckpoint(prior);
    } catch {
      throw new Error("Missing, unsafe or invalid abandonment snapshot");
    }
    assertCheckpointSnapshot(state, "abandonment", prior);
  }
  if (state.disposition) {
    const d = state.disposition;
    const snapshot = path14.join(directory2, d.snapshot), stat2 = fs11.lstatSync(snapshot);
    if (!stat2.isFile() || stat2.isSymbolicLink() || stat2.nlink !== 1) throw new Error("Unsafe disposition snapshot");
    const original = fs11.readFileSync(snapshot);
    if ((0, import_crypto11.createHash)("sha256").update(original).digest("hex") !== d.snapshotHash) throw new Error("Disposition snapshot changed");
    assertCheckpointSnapshot(state, "disposition", JSON.parse(original.toString("utf8")));
  }
  return state;
}
var fs11, path14, import_crypto11, import_util3, writes, ExecutionJournal;
var init_execution_journal = __esm({
  "execution-journal.ts"() {
    fs11 = __toESM(require("fs"));
    init_page_history_barrier();
    path14 = __toESM(require("path"));
    import_crypto11 = require("crypto");
    init_path_identity();
    import_util3 = require("util");
    init_settings_writer();
    init_cooperative_json();
    writes = /* @__PURE__ */ new Map();
    ExecutionJournal = class _ExecutionJournal {
      constructor(lease, file, state, timing) {
        this.lease = lease;
        this.file = file;
        this.state = state;
        this.timing = timing;
      }
      static async create(lease, workflowId, definitionHash, entryStep, timing, historyPolicy) {
        lease.assertOwned();
        assertNoPageHistoryRotation(lease.directory);
        const state = { schemaVersion: 1, runId: (0, import_crypto11.randomUUID)(), workflowId, definitionHash, revision: 0, createdAt: (/* @__PURE__ */ new Date()).toISOString(), phase: "ready", nextStepId: entryStep, steps: [] };
        if (historyPolicy) state.historyPolicy = { ...historyPolicy };
        validateExecutionCheckpoint(state);
        const file = path14.join(lease.directory, state.runId + ".json");
        if (fs11.existsSync(file)) throw new Error("Execution identity already exists");
        await atomicSettingsWrite(file, state, fs11.promises, async () => {
          lease.assertOwned();
          assertNoPageHistoryRotation(lease.directory);
        }, timing);
        lease.assertOwned();
        return new _ExecutionJournal(lease, file, state, timing);
      }
      static open(lease, runId2, definitionHash, timing) {
        lease.assertOwned();
        assertNoPageHistoryRotation(lease.directory);
        if (!/^[a-zA-Z0-9-]+$/.test(runId2)) throw new Error("Invalid execution identity");
        const file = path14.join(lease.directory, runId2 + ".json");
        if (fs11.lstatSync(file).isSymbolicLink()) throw new Error("Execution checkpoint cannot be a link");
        const state = readExecutionCheckpoint(lease.directory, runId2);
        assertDispositionApplicable(lease.directory, state);
        if (state.runId !== runId2 || state.definitionHash !== definitionHash) throw new Error("Execution identity or definition changed");
        return new _ExecutionJournal(lease, file, state, timing);
      }
      snapshot() {
        return JSON.parse(JSON.stringify(this.state));
      }
      disposeTerminal(expectedRevision, reason, acknowledgedUnknownEffects, location) {
        return this.update((state, original) => {
          if (state.revision !== expectedRevision) throw new Error("Execution revision changed; inspect again");
          if (state.disposition) throw new Error("Terminal execution already disposed");
          if (!["failed", "completed"].includes(state.phase) || !checkpointUncertainties(state).length) throw new Error("No terminal uncertainty to dispose");
          if (acknowledgedUnknownEffects !== true) throw new Error("Explicit acknowledgement of unknown effects is required");
          if (typeof reason !== "string" || !reason.trim() || reason.length > 1e3) throw new Error("A concise disposition reason is required");
          const identity3 = dispositionLocation(location);
          if (identity3.runtimeDirectory !== physicalPath(this.lease.directory)) throw new Error("Disposition lease identity mismatch");
          const snapshot = `disposition-${state.runId}-${state.revision}.snapshot`, file = path14.join(this.lease.directory, snapshot);
          if (fs11.existsSync(file)) {
            const stat = fs11.lstatSync(file);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || fs11.readFileSync(file, "utf8") !== original) throw new Error("Disposition snapshot changed");
          } else {
            const fd = fs11.openSync(file, "wx", 384);
            try {
              fs11.writeFileSync(fd, original);
              fs11.fsyncSync(fd);
            } finally {
              fs11.closeSync(fd);
            }
          }
          this.lease.assertOwned();
          state.disposition = {
            ...identity3,
            at: (/* @__PURE__ */ new Date()).toISOString(),
            reason: reason.trim(),
            outcome: "unknown",
            acknowledgedUnknownEffects: true,
            previousRevision: state.revision,
            snapshot,
            snapshotHash: (0, import_crypto11.createHash)("sha256").update(original).digest("hex"),
            workflowId: state.workflowId,
            runId: state.runId,
            definitionHash: state.definitionHash,
            causes: checkpointUncertainties(state)
          };
        });
      }
      abandon(expectedRevision, reason, acknowledgedUnknownEffects) {
        return this.update((state) => {
          if (state.revision !== expectedRevision) throw new Error("Execution revision changed; inspect again");
          if (!["ready", "in_flight"].includes(state.phase)) throw new Error("Execution is already terminal");
          if (acknowledgedUnknownEffects !== true) throw new Error("Explicit acknowledgement of unknown effects is required");
          if (typeof reason !== "string" || !reason.trim() || reason.length > 1e3) throw new Error("A concise abandonment reason is required");
          const snapshot = `abandonment-${state.runId}-${state.revision}.snapshot`, file = path14.join(this.lease.directory, snapshot);
          const original = JSON.stringify(state);
          if (fs11.existsSync(file)) {
            const stat = fs11.lstatSync(file);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || fs11.readFileSync(file, "utf8") !== original) throw new Error("Abandonment snapshot changed");
          } else {
            const fd = fs11.openSync(file, "wx", 384);
            try {
              fs11.writeFileSync(fd, original);
              fs11.fsyncSync(fd);
            } finally {
              fs11.closeSync(fd);
            }
          }
          state.abandonment = {
            at: (/* @__PURE__ */ new Date()).toISOString(),
            reason: reason.trim(),
            outcome: "unknown",
            acknowledgedUnknownEffects: true,
            previousPhase: state.phase,
            previousNextStepId: state.nextStepId,
            previousRevision: state.revision,
            snapshot
          };
          state.phase = "abandoned";
          state.nextStepId = null;
        });
      }
      update(change) {
        const operation = (writes.get(this.file) || Promise.resolve()).then(async () => {
          this.lease.assertOwned();
          assertNoPageHistoryRotation(this.lease.directory);
          if (fs11.lstatSync(this.file).isSymbolicLink()) throw new Error("Execution checkpoint cannot be a link");
          const previous = fs11.readFileSync(this.file, "utf8");
          if (JSON.stringify(JSON.parse(previous)) !== JSON.stringify(this.state)) throw new Error("Execution checkpoint changed");
          const next = this.snapshot();
          if (next.disposition) throw new Error("Terminal execution already disposed; historical evidence is immutable");
          change(next, previous);
          next.revision++;
          validateExecutionCheckpoint(next);
          await atomicSettingsWrite(this.file, next, fs11.promises, async () => {
            this.lease.assertOwned();
            assertNoPageHistoryRotation(this.lease.directory);
            const stat = fs11.lstatSync(this.file);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || fs11.readFileSync(this.file, "utf8") !== previous) throw new Error("Execution checkpoint changed before publication");
            if (next.disposition) {
              const d = next.disposition;
              if (Object.entries(dispositionLocation(d)).some(([key, value]) => d[key] !== value)) throw new Error("Disposition identity changed");
              const snapshot = path14.join(this.lease.directory, d.snapshot), stat2 = fs11.lstatSync(snapshot);
              if (!stat2.isFile() || stat2.isSymbolicLink() || stat2.nlink !== 1 || fs11.readFileSync(snapshot, "utf8") !== previous) throw new Error("Disposition snapshot changed before publication");
            }
          }, this.timing);
          this.lease.assertOwned();
          this.state = next;
        });
        const settled = operation.catch(() => {
        });
        writes.set(this.file, settled);
        void settled.then(() => {
          if (writes.get(this.file) === settled) writes.delete(this.file);
        });
        return operation;
      }
      reopenPublicationFailure(expected) {
        return this.update((state, original) => {
          const failed = state.steps[state.steps.length - 1];
          const hash4 = (0, import_crypto11.createHash)("sha256").update(original).digest("hex");
          if (state.phase !== "failed" || state.revision !== expected.revision || state.definitionHash !== expected.definitionHash || hash4 !== expected.journalHash || failed?.status !== "failed" || failed.output !== "[progress publication failed before step effects]" || Object.keys(failed).some((key) => !["stepId", "status", "startedAt", "finishedAt", "output"].includes(key)))
            throw new Error("Publication failure evidence changed or step effects cannot be excluded");
          const archive = path14.join(this.lease.directory, `publication-${state.runId}-${state.revision}-${hash4}.snapshot`);
          if (!fs11.existsSync(archive)) {
            const fd = fs11.openSync(archive, "wx", 384);
            try {
              fs11.writeFileSync(fd, original);
              fs11.fsyncSync(fd);
            } finally {
              fs11.closeSync(fd);
            }
          }
          const stat = fs11.lstatSync(archive);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || fs11.readFileSync(archive, "utf8") !== original)
            throw new Error("Historical publication snapshot differs");
          state.steps.pop();
          state.phase = "ready";
          state.nextStepId = failed.stepId;
        });
      }
      begin(stepId) {
        return this.update((state) => {
          if (state.phase !== "ready" || state.nextStepId !== stepId) throw new Error("Step is not ready; reconcile any interrupted execution first");
          state.phase = "in_flight";
          state.steps.push({ stepId, status: "in_flight", startedAt: (/* @__PURE__ */ new Date()).toISOString() });
        });
      }
      recordCodexThread(stepId, threadId, turnId, expectedStepIndex) {
        return this.update((state) => {
          if (expectedStepIndex !== void 0 && expectedStepIndex !== state.steps.length - 1) throw new Error("Codex step occurrence changed");
          const step = state.steps[state.steps.length - 1];
          if (state.phase !== "in_flight" || step?.stepId !== stepId) throw new Error("No matching step in flight");
          if (step.codexThreadId && step.codexThreadId !== threadId) throw new Error("Codex execution identity changed");
          step.codexThreadId = threadId;
          if (turnId !== void 0) {
            if (step.codexTurnId && step.codexTurnId !== turnId) throw new Error("Codex turn identity changed");
            step.codexTurnId = turnId;
          }
        });
      }
      finish(stepId, succeeded, redactedOutput, nextStepId) {
        return this.update((state) => {
          const step = state.steps[state.steps.length - 1];
          if (state.phase !== "in_flight" || step?.stepId !== stepId) throw new Error("No matching step in flight");
          step.status = succeeded ? "completed" : "failed";
          step.output = redactedOutput;
          if (step.startedAt) step.finishedAt = new Date(Math.max(Date.now(), Date.parse(step.startedAt))).toISOString();
          delete step.approval;
          state.nextStepId = nextStepId;
          state.phase = nextStepId !== null ? "ready" : succeeded ? "completed" : "failed";
        });
      }
      recordBranch(branch) {
        return this.update((state) => {
          this.current(state).branch = branch;
        });
      }
      recordResult(result) {
        return this.update((state) => {
          const step = this.current(state);
          if (step.result) throw new Error("Result already observed");
          step.result = result;
          delete step.approval;
        });
      }
      recordEvaluation(key, output) {
        return this.update((state) => {
          const step = this.current(state);
          if (!step.result) throw new Error("Observe task result before evaluation");
          const entries = step.evaluations ||= [], entry = entries.find((e) => e.key === key);
          if (output === void 0) {
            if (entry) throw new Error("Evaluation already started");
            entries.push({ key, status: "in_flight" });
          } else {
            if (!entry || entry.status !== "in_flight") throw new Error("Evaluation is not in flight");
            entry.status = "completed";
            entry.output = output;
          }
        });
      }
      recordApproval(approval) {
        return this.update((state) => {
          const step = this.current(state);
          if (approval && step.approval) throw new Error("Approval already pending");
          step.approval = approval;
        });
      }
      current(state) {
        const step = state.steps[state.steps.length - 1];
        if (state.phase !== "in_flight" || step?.status !== "in_flight") throw new Error("No step in flight");
        return step;
      }
    };
  }
});

// page-creation.ts
function validPageCreationRequest(value) {
  if (!ownKeys(value, ["requestId", "name", "objective", "requirementId", "requirementText", "mode", "repository", "branch", "base", "directory", "allowGitignoreUpdate", "launch"]) || typeof value.requestId !== "string" || !requestId.test(value.requestId) || !text(value.name, 200) || !["create", "link", "folder"].includes(value.mode) || value.objective !== void 0 && !text(value.objective, 16e3, true) || value.requirementId !== void 0 && !text(value.requirementId, 200) || value.requirementText !== void 0 && (!text(value.requirementText, 4e4) || !value.requirementId) || value.allowGitignoreUpdate !== void 0 && typeof value.allowGitignoreUpdate !== "boolean") return false;
  const absolute = (v) => text(v, 4096) && path15.isAbsolute(v) && !/[\r\n]/.test(v);
  if (value.mode === "create") {
    if (!absolute(value.repository) || !text(value.branch, 240) || !text(value.base, 240) || value.directory !== void 0 || /[\r\n]/.test(value.branch + value.base) || value.branch.startsWith("-") || value.base.startsWith("-")) return false;
  } else if (!absolute(value.directory) || value.repository !== void 0 || value.branch !== void 0 || value.base !== void 0 || value.allowGitignoreUpdate === true) return false;
  if (value.launch !== void 0 && (!ownKeys(value.launch, ["workflowId", "taskId"]) || !(text(value.launch.workflowId, 256) && value.launch.taskId === void 0 || text(value.launch.taskId, 256) && value.launch.workflowId === void 0))) return false;
  if (value.launch && /[\r\n]/.test(value.launch.workflowId || value.launch.taskId)) return false;
  return Buffer.byteLength(JSON.stringify(value), "utf8") <= 6e4;
}
function readPageCreationRequest(file) {
  if (!path15.isAbsolute(file)) throw new Error("Page request requires an absolute JSON file");
  const value = readJSON(file, 6e4);
  if (!validPageCreationRequest(value)) throw new Error("Invalid page creation request; inspect help for supported fields");
  return value;
}
function readJSON(file, max = 2e5) {
  const stat = fs12.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > max) throw new Error("Unsafe page request file");
  try {
    return JSON.parse(fs12.readFileSync(file, "utf8"));
  } catch {
    throw new Error("Invalid page request JSON");
  }
}
function directory(runtime, create = false) {
  const target = path15.join(runtime, "page-requests");
  if (create && !fs12.existsSync(target)) fs12.mkdirSync(target, { mode: 448 });
  if (fs12.existsSync(target)) {
    const stat = fs12.lstatSync(target);
    if (stat.isSymbolicLink() || !stat.isDirectory() || physicalPath(target) !== target) throw new Error("Unsafe page request directory");
  }
  return target;
}
function fileFor(runtime, id2, create = false) {
  if (!requestId.test(id2)) throw new Error("Invalid page request ID");
  return path15.join(directory(runtime, create), hash2(id2) + ".json");
}
function readRecord(file) {
  return validateRecord(readJSON(file));
}
function validateRecord(value) {
  if (value?.schemaVersion !== 1 || !validPageCreationRequest(value.request) || value.requestId !== value.request.requestId || value.requestHash !== hash2(JSON.stringify(normalize(value.request))) || !/^[a-f0-9-]{36}$/.test(value.pageId) || !/^[a-f0-9-]{36}$/.test(value.owner) || !Array.isArray(value.waitForRuns) || value.waitForRuns.some((id2) => !text(id2, 256) || !/^[a-f0-9-]+$/.test(id2)) || !["queued", "preparing", "environment", "created", "launching", "completed", "blocked", "needs-review"].includes(value.stage)) throw new Error("Invalid durable page request; evidence preserved");
  if (value.page) {
    validateWorkPages({ workPages: [value.page] });
    if (value.page.id !== value.pageId) throw new Error("Page request identity changed");
  }
  if (value.registrationOnly !== void 0 && typeof value.registrationOnly !== "boolean" || value.recoveryHistory !== void 0 && (!Array.isArray(value.recoveryHistory) || value.recoveryHistory.some((item) => !item || !Number.isFinite(Date.parse(item.at)) || !["preparing", "needs-review", "environment"].includes(item.stage)))) throw new Error("Invalid page recovery evidence");
  if (value.preparedEnvironment) {
    const intent = value.preparedEnvironment;
    if (value.request.mode !== "create" || intent.kind !== "worktree" || typeof intent.directory !== "string" || !path15.isAbsolute(intent.directory) || typeof intent.repository !== "string" || !path15.isAbsolute(intent.repository) || intent.branch !== value.request.branch || !/^[a-f0-9]{40,64}$/.test(intent.baseCommit)) throw new Error("Invalid page environment intent");
  }
  return value;
}
function readPageCreationRecords(runtime) {
  const folder = directory(runtime);
  if (!fs12.existsSync(folder)) return [];
  return fs12.readdirSync(folder).map((name) => {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) throw new Error("Unreconciled page request evidence");
    const record2 = readRecord(path15.join(folder, name));
    if (name !== hash2(record2.requestId) + ".json") throw new Error("Page request identity changed");
    return record2;
  });
}
function normalize(value) {
  return {
    requestId: value.requestId,
    name: value.name.trim(),
    objective: value.objective || "",
    requirementId: value.requirementId,
    requirementText: value.requirementText,
    mode: value.mode,
    repository: value.repository,
    branch: value.branch,
    base: value.base,
    directory: value.directory,
    allowGitignoreUpdate: value.allowGitignoreUpdate === true,
    launch: value.launch ? { workflowId: value.launch.workflowId, taskId: value.launch.taskId } : void 0
  };
}
function queuedPageReceipt(value, owner, waitForRuns, pageId = (0, import_crypto12.randomUUID)()) {
  if (!validPageCreationRequest(value)) throw new Error("Invalid page creation request");
  const request = normalize(value);
  return {
    schemaVersion: 1,
    requestId: request.requestId,
    requestHash: hash2(JSON.stringify(request)),
    pageId,
    owner,
    request,
    stage: "queued",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    waitForRuns
  };
}
function summary(record2) {
  return {
    requestId: record2.requestId,
    pageId: record2.pageId,
    status: record2.stage,
    created: record2.registered === true,
    requirementId: record2.request.requirementId,
    directory: record2.page?.directory,
    branch: record2.page?.branch,
    baseCommit: record2.page?.baseCommit,
    requirementFile: record2.page?.requirementFile?.path,
    errorCode: record2.errorCode,
    diagnostic: record2.diagnostic,
    errorMessage: record2.errorMessage,
    launchRunId: record2.launchRunId,
    launchPhase: record2.launchPhase,
    waitForRuns: record2.waitForRuns
  };
}
function inspectPageCreation(runtime, id2) {
  return summary(readRecord(fileFor(runtime, id2)));
}
function readPageRecoveryRequest(runtime, id2) {
  return readRecord(fileFor(runtime, id2)).request;
}
function createPageCreationService(host) {
  host.lease.assertOwned();
  if (physicalPath(host.lease.directory) !== physicalPath(host.location.runtimeDirectory)) throw new Error("Page creation lease belongs to another installation");
  const pending = /* @__PURE__ */ new Set();
  let active, activeFile, closed = false;
  const controller = new AbortController();
  const assertOpen = () => {
    if (closed) throw new Error("Page creation host is closed");
    host.assertOpen();
    host.lease.assertOwned();
  };
  const assertMutation = (record2) => {
    host.lease.assertOwned();
    const permit = record2 && host.continuationPermit?.(record2.pageId);
    if (permit && permit.requestId !== record2.requestId) throw new Error("Continuation request changed");
    assertNoPageHistoryRotation(host.lease.directory, permit);
  };
  const save = async (file, record2) => {
    assertMutation(record2);
    directory(host.lease.directory);
    await atomicSettingsWrite(file, record2, fs12.promises, async () => assertMutation(record2));
  };
  async function acceptArchiveReservation(sourceId, value, pageId, markerHash, current) {
    assertOpen();
    if (!requestId.test(sourceId) || !validPageCreationRequest(value) || value.requestId !== "continue-" + hash2(sourceId) || !/^[a-f0-9]{64}$/.test(markerHash)) throw new Error("Invalid archive reservation identity");
    const root = host.lease.directory, marker = path15.join(root, "page-history-rotation"), file = fileFor(root, value.requestId);
    const sourceFile = fileFor(root, sourceId);
    const signature2 = (s) => [s.dev, s.ino, s.mode, s.nlink, s.size, s.mtimeNs, s.ctimeNs].map(String).join(":");
    const read4 = (target) => {
      directory(root);
      if (physicalPath(root) !== root) throw new Error("Unsafe archive reservation directory");
      const before = fs12.lstatSync(target, { bigint: true });
      if (!before.isFile() || before.isSymbolicLink() || before.nlink !== BigInt(1) || before.size > BigInt(2e5)) throw new Error("Unsafe archive reservation file");
      const fd = fs12.openSync(target, fs12.constants.O_RDONLY | (fs12.constants.O_NOFOLLOW || 0));
      try {
        if (signature2(fs12.fstatSync(fd, { bigint: true })) !== signature2(before)) throw new Error("Archive reservation changed");
        const bytes = fs12.readFileSync(fd);
        if (BigInt(bytes.length) !== before.size || signature2(fs12.fstatSync(fd, { bigint: true })) !== signature2(before) || signature2(fs12.lstatSync(target, { bigint: true })) !== signature2(before)) throw new Error("Archive reservation changed");
        return bytes.toString("utf8");
      } finally {
        fs12.closeSync(fd);
      }
    };
    const parse2 = (text3) => {
      try {
        return validateRecord(JSON.parse(text3));
      } catch {
        throw new Error("Invalid archive reservation record");
      }
    };
    const exists2 = (target) => {
      try {
        fs12.lstatSync(target);
        return true;
      } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
      }
    };
    return catalogTransaction(file, async () => {
      assertOpen();
      current();
      const markerText = read4(marker), sourceText = read4(sourceFile), record2 = parse2(markerText), source = parse2(sourceText);
      const expected = queuedPageReceipt(value, host.lease.token, [], pageId);
      expected.createdAt = record2.createdAt;
      if (hash2(markerText) !== markerHash || JSON.stringify(record2) !== JSON.stringify(expected) || !Number.isFinite(Date.parse(record2.createdAt)) || source.requestId !== sourceId || source.stage !== "blocked" || source.request.mode !== "create" || source.request.launch || source.page || source.registered || source.preparedEnvironment || source.launchRunId || source.launchPhase || source.registrationOnly || source.recoveryHistory || record2.requestHash !== queuedPageReceipt({ ...source.request, requestId: value.requestId }, host.lease.token, [], pageId).requestHash || value.launch) throw new Error("Archive reservation does not match the retained source");
      const check = () => {
        assertOpen();
        current();
        if (!host.busy() || host.activeRuns().length || pending.size || activeFile || read4(marker) !== markerText || read4(sourceFile) !== sourceText)
          throw new Error("Archive reservation is not exclusive or changed");
      };
      check();
      const entries = fs12.opendirSync(directory(root));
      try {
        let count = 0;
        for (let entry = entries.readSync(); entry; entry = entries.readSync()) if (++count > 512) throw new Error("Archive reservation inventory exceeds its limit");
      } finally {
        entries.closeSync();
      }
      const records = readPageCreationRecords(root);
      if (records.some((r) => r.requestId !== value.requestId && ["queued", "preparing", "environment", "created", "launching", "needs-review"].includes(r.stage)))
        throw new Error("Other Page work requires inspection before archive acceptance");
      if (exists2(file)) {
        if (JSON.stringify(parse2(read4(file))) !== JSON.stringify(expected)) throw new Error("Existing archive reservation conflicts");
      } else {
        await atomicSettingsWrite(file, expected, fs12.promises, async () => {
          check();
          if (exists2(file)) throw new Error("Archive reservation appeared before publication");
        });
      }
      if (process.platform !== "win32") {
        const fd = fs12.openSync(directory(root), "r");
        try {
          fs12.fsyncSync(fd);
        } finally {
          fs12.closeSync(fd);
        }
      }
      check();
      if (JSON.stringify(parse2(read4(file))) !== JSON.stringify(expected)) throw new Error("Native archive reservation changed after publication");
      return summary(expected);
    });
  }
  async function adoptAccepted(value, pageId, current) {
    assertOpen();
    if (!validPageCreationRequest(value)) throw new Error("Invalid accepted continuation");
    const file = fileFor(host.lease.directory, value.requestId);
    await catalogTransaction(file, async () => {
      assertOpen();
      current();
      const record2 = readRecord(file), permit = host.continuationPermit?.(pageId);
      if (!permit || permit.requestId !== value.requestId || record2.pageId !== pageId || record2.requestHash !== hash2(JSON.stringify(normalize(value))) || record2.owner !== host.lease.token || record2.stage !== "queued" || record2.registered || record2.preparedEnvironment || record2.page || record2.launchRunId || record2.launchPhase || record2.registrationOnly || record2.recoveryHistory || record2.waitForRuns.length || record2.request.launch || !host.busy() || host.activeRuns().length || pending.size || activeFile) throw new Error("No exclusive matching queued acceptance");
      assertMutation(record2);
      current();
      pending.add(file);
    });
  }
  async function submit(value, recover = false, expectedPageId) {
    assertMutation();
    assertOpen();
    if (!validPageCreationRequest(value)) throw new Error("Invalid page creation request");
    const request = normalize(value), requestHash = hash2(JSON.stringify(request));
    const file = fileFor(host.lease.directory, request.requestId, true);
    if (activeFile === file) {
      const current = readRecord(file);
      if (current.requestHash !== requestHash) throw new Error("Page request ID already used with different parameters");
      return summary(current);
    }
    return catalogTransaction(file, async () => {
      assertMutation();
      assertOpen();
      if (fs12.existsSync(file)) {
        const previous = readRecord(file);
        if (expectedPageId && previous.pageId !== expectedPageId) throw new Error("Continuation identity changed");
        if (previous.requestHash !== requestHash) throw new Error("Page request ID already used with different parameters");
        if (recover) {
          if (previous.registered && ["created", "completed"].includes(previous.stage)) return summary(previous);
          if (request.mode !== "create" || previous.registered || previous.launchRunId || previous.launchPhase || !["preparing", "needs-review", "environment"].includes(previous.stage)) throw new Error("Only an unregistered worktree creation can be recovered; inspect its retained evidence");
          previous.recoveryHistory = [...previous.recoveryHistory || [], { at: (/* @__PURE__ */ new Date()).toISOString(), stage: previous.stage, errorCode: previous.errorCode }];
          previous.registrationOnly = true;
          previous.owner = host.lease.token;
          previous.stage = "needs-review";
          await save(file, previous);
          pending.add(file);
          return summary(previous);
        }
        if (previous.owner !== host.lease.token && ["preparing", "launching"].includes(previous.stage)) {
          previous.stage = "needs-review";
          previous.errorCode = "OPERATION_OUTCOME_UNCERTAIN";
          await save(file, previous);
        }
        if (["queued", "environment", "created"].includes(previous.stage) && !(previous.stage === "created" && !request.launch)) {
          previous.owner = host.lease.token;
          await save(file, previous);
          pending.add(file);
        }
        return summary(previous);
      }
      if (recover || expectedPageId) throw new Error("No reserved page request exists to recover");
      const waitForRuns = host.activeRuns();
      for (const id2 of waitForRuns) readExecutionCheckpoint(host.lease.directory, id2);
      const record2 = queuedPageReceipt(request, host.lease.token, waitForRuns);
      await save(file, record2);
      pending.add(file);
      return summary(record2);
    });
  }
  async function perform(file) {
    const record2 = readRecord(file), request = record2.request;
    assertMutation(record2);
    if (record2.owner !== host.lease.token) throw new Error("Page request belongs to another owner");
    for (const id2 of record2.waitForRuns) {
      const parent = readExecutionCheckpoint(host.lease.directory, id2);
      if (parent.phase !== "completed" || checkpointUncertainties(parent).length) {
        record2.stage = "blocked";
        record2.errorCode = "PARENT_NOT_COMPLETED";
        await save(file, record2);
        pending.delete(file);
        return;
      }
    }
    let release;
    try {
      const preparedScope = request.mode === "create" ? await inspectWorktreePreparation(request.repository) : void 0;
      const scope = preparedScope ? { directory: path15.join(preparedScope.directory, record2.pageId), repository: preparedScope.repository, branch: request.branch, creating: !record2.registrationOnly, pageId: record2.pageId } : { directory: request.directory, pageId: record2.pageId };
      assertOpen();
      release = host.reserve(scope);
      let config = await host.catalog();
      validateWorkPages(config);
      const assertCurrent = () => {
        assertMutation(record2);
        assertOpen();
        host.assertPreparationCurrent(scope);
      };
      assertCurrent();
      assertPagePreparationTerminals(config, scope);
      assertPageDirectoryAvailable(config, scope.directory, record2.pageId);
      if (request.mode !== "folder" && config.worktreesEnabled !== true) throw new PageCreationError("WORKTREES_DISABLED");
      if (request.launch && !record2.registrationOnly) {
        const entries = request.launch.taskId ? config.tasks : config.workflows;
        const id2 = request.launch.taskId || request.launch.workflowId;
        if (!Array.isArray(entries) || entries.filter((item) => item.id === id2).length !== 1 || entries.find((item) => item.id === id2).disabled) throw new PageCreationError("LAUNCH_UNAVAILABLE");
      }
      if (record2.stage === "needs-review" && record2.registrationOnly) {
        const preparation = await inspectWorktreePreparation(request.repository);
        const directory2 = path15.join(preparation.directory, record2.pageId);
        const environment = await describePageFolder(directory2, true);
        if (environment.directory !== directory2 || environment.repository !== preparation.repository || environment.branch !== request.branch) throw new PageCreationError("RECOVERY_ENVIRONMENT_MISMATCH");
        const entries = (await gitIn(preparation.repository, ["worktree", "list", "--porcelain", "-z"])).split("\0\0").map((block) => block.split("\0"));
        const matches = entries.filter((fields2) => fields2.includes("worktree " + directory2.replace(/\\/g, "/")) || fields2.includes("worktree " + directory2));
        if (matches.length !== 1 || !matches[0].includes("branch refs/heads/" + request.branch) || matches[0].some((field) => /^(locked|prunable)( |$)/.test(field))) throw new PageCreationError("RECOVERY_REGISTRATION_MISMATCH");
        assertPageDirectoryAvailable(config, directory2, record2.pageId);
        const page = record2.page || {
          id: record2.pageId,
          name: request.name,
          objective: request.objective || "",
          ...environment,
          workflowIds: [],
          taskIds: [],
          ...request.requirementId ? { requirementId: request.requirementId } : {}
        };
        if (page.directory !== directory2 || page.repository !== environment.repository || page.branch !== request.branch) throw new PageCreationError("RECOVERY_ENVIRONMENT_MISMATCH");
        if (record2.preparedEnvironment) {
          const intent = record2.preparedEnvironment;
          if (intent.directory !== directory2 || intent.repository !== environment.repository || intent.branch !== request.branch || intent.kind !== "worktree") throw new PageCreationError("RECOVERY_ENVIRONMENT_MISMATCH");
          page.baseCommit = intent.baseCommit;
        }
        await verifyWorkPageEnvironment(page);
        record2.page = page;
        record2.stage = "environment";
        await save(file, record2);
      }
      if (record2.stage === "queued") {
        let preparation;
        let environment;
        if (request.mode === "create") {
          preparation = await inspectWorktreePreparation(request.repository);
          await assertPageBranchAvailable(config, preparation.repository, request.branch, record2.pageId);
          const base = await gitIn(preparation.repository, ["rev-parse", "--verify", "--end-of-options", request.base + "^{commit}"]);
          if ((await gitIn(preparation.repository, ["branch", "--list", request.branch])).trim() || fs12.existsSync(path15.join(preparation.directory, record2.pageId))) throw new PageCreationError("ENVIRONMENT_COLLISION");
          if (!preparation.excluded && !request.allowGitignoreUpdate && !config.worktreeNoticeDismissed?.includes(preparation.preferenceKey)) throw new PageCreationError("GITIGNORE_APPROVAL_REQUIRED");
          record2.preparedEnvironment = { kind: "worktree", directory: path15.join(preparation.directory, record2.pageId), repository: preparation.repository, branch: request.branch, baseCommit: base };
          record2.stage = "preparing";
          await save(file, record2);
          assertOpen();
          if (!preparation.excluded) preparation = await prepareWorktreeIgnore(preparation, assertCurrent);
          assertPageDirectoryAvailable(config, path15.join(preparation.directory, record2.pageId), record2.pageId);
          environment = await createPageWorktree(preparation, record2.pageId, request.branch, base, assertCurrent);
        } else {
          environment = await describePageFolder(request.directory, request.mode === "link");
          record2.stage = "preparing";
          await save(file, record2);
        }
        record2.page = {
          id: record2.pageId,
          name: request.name,
          objective: request.objective || "",
          ...environment,
          workflowIds: [],
          taskIds: [],
          ...request.requirementId ? { requirementId: request.requirementId } : {}
        };
        record2.stage = "environment";
        await save(file, record2);
        assertPageDirectoryAvailable(config, environment.directory, record2.pageId);
      }
      if (record2.stage === "environment") {
        assertPageDirectoryAvailable(config, record2.page.directory, record2.pageId);
        assertOpen();
        await verifyWorkPageEnvironment(record2.page);
        assertCurrent();
        if (request.requirementText !== void 0) {
          const relative13 = ".autooc/requirement.md", folder = path15.join(record2.page.directory, ".autooc"), target = path15.join(record2.page.directory, relative13);
          if (!fs12.existsSync(folder)) fs12.mkdirSync(folder);
          if (fs12.lstatSync(folder).isSymbolicLink() || !fs12.statSync(folder).isDirectory()) throw new PageCreationError("UNSAFE_REQUIREMENT_PATH");
          const digest4 = hash2(request.requirementText);
          if (fs12.existsSync(target)) {
            const stat = fs12.lstatSync(target);
            if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 16e4 || hash2(fs12.readFileSync(target, "utf8")) !== digest4) throw new PageCreationError("REQUIREMENT_FILE_CONFLICT");
          } else {
            const fd = fs12.openSync(target, "wx", 384);
            try {
              fs12.writeFileSync(fd, request.requirementText);
              fs12.fsyncSync(fd);
            } finally {
              fs12.closeSync(fd);
            }
          }
          record2.page.requirementFile = { path: relative13, sha256: digest4 };
          await save(file, record2);
        }
        await verifyWorkPageEnvironment(record2.page);
        assertCurrent();
        await host.register(record2.page);
        record2.registered = true;
        record2.stage = "created";
        record2.errorCode = void 0;
        record2.diagnostic = void 0;
        record2.errorMessage = void 0;
        await save(file, record2);
      }
      release();
      release = void 0;
      if (request.launch && !record2.registrationOnly && record2.stage === "created") {
        assertOpen();
        record2.stage = "launching";
        await save(file, record2);
        const workflowId = pageExecutionId(record2.pageId, request.launch.taskId || request.launch.workflowId, !!request.launch.taskId);
        const state = await host.launch(request.launch, record2.pageId, controller.signal, async (state2) => {
          if (state2.workflowId !== workflowId || record2.launchRunId && record2.launchRunId !== state2.runId) throw new Error("Page launch identity changed");
          record2.launchRunId = state2.runId;
          record2.launchPhase = state2.phase;
          await save(file, record2);
        });
        if (state.workflowId !== workflowId || record2.launchRunId !== state.runId) throw new Error("Page launch was not durably observed");
        record2.launchPhase = state.phase;
        record2.stage = ["completed", "failed"].includes(state.phase) && !checkpointUncertainties(state).length ? "completed" : "needs-review";
        if (record2.stage === "needs-review") record2.errorCode = "LAUNCH_NOT_TERMINAL";
        await save(file, record2);
      }
      pending.delete(file);
    } catch (error) {
      record2.errorCode = error instanceof PageCreationError || error instanceof PageDirectoryError || error instanceof PageHistoryError ? error.code : "PAGE_OPERATION_FAILED";
      record2.diagnostic = error instanceof PageDirectoryError ? { pageId: error.pageId, directory: error.directory } : void 0;
      record2.errorMessage = error instanceof PageHistoryError ? new PageHistoryError(error.code).message : error instanceof PageDirectoryError ? error.message : void 0;
      if (record2.stage === "queued") record2.stage = "blocked";
      else if (record2.stage !== "environment" && record2.stage !== "created") record2.stage = "needs-review";
      await save(file, record2);
      pending.delete(file);
    } finally {
      release?.();
    }
  }
  async function poll() {
    if (closed || active || !pending.size || host.busy()) return;
    assertOpen();
    const file = pending.values().next().value;
    activeFile = file;
    active = Promise.resolve().then(() => catalogTransaction(file, () => perform(file))).finally(() => {
      active = void 0;
      activeFile = void 0;
    });
    void active.catch(() => {
    });
  }
  let failure;
  async function checkedPoll() {
    if (failure) throw failure;
    await poll();
    if (active) void active.catch((error) => {
      failure = error;
    });
  }
  return {
    submit,
    acceptArchiveReservation,
    adoptAccepted,
    poll: checkedPoll,
    get hasPendingWork() {
      return !!active || !!failure;
    },
    close() {
      closed = true;
      controller.abort();
    },
    async drain() {
      await active;
      if (failure) throw failure;
    },
    async flush() {
      while (!closed && pending.size && !host.busy()) {
        await checkedPoll();
        await active;
        if (failure) throw failure;
      }
    }
  };
}
var fs12, path15, import_crypto12, PageHistoryError, requestId, hash2, ownKeys, text, PageCreationError, pageCreationHelp;
var init_page_creation = __esm({
  "page-creation.ts"() {
    fs12 = __toESM(require("fs"));
    init_page_history_barrier();
    path15 = __toESM(require("path"));
    import_crypto12 = require("crypto");
    init_execution_journal();
    init_settings_writer();
    init_catalog_transaction();
    init_path_identity();
    init_work_pages();
    PageHistoryError = class extends Error {
      constructor(code) {
        super({
          PAGE_HISTORY_IDENTITY_UNPROVEN: "Historical Page independence could not be verified. Inspect the retained Page/run mapping and local resource identity; do not delete or rewrite history.",
          PAGE_HISTORY_DEPENDENCY: "Historical work has a referenced binding or unresolved dependency. Reconcile that work in its owning installation; a new request does not release it.",
          PAGE_HISTORY_RESOURCE_CONFLICT: "Historical work reserves a related folder or branch. Choose independent resources; do not reuse or release the historical reservation.",
          PAGE_HISTORY_EVIDENCE_INVALID: "Historical execution evidence is missing, unsafe or inconsistent. Preserve the journals and snapshots and inspect their integrity before retrying."
        }[code]);
        this.code = code;
      }
    };
    requestId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
    hash2 = (text3) => (0, import_crypto12.createHash)("sha256").update(text3).digest("hex");
    ownKeys = (value, keys3) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => keys3.includes(key));
    text = (value, max, empty = false) => typeof value === "string" && value.length <= max && !value.includes("\0") && (empty || !!value.trim());
    PageCreationError = class extends Error {
      constructor(code) {
        super(code);
        this.code = code;
      }
    };
    pageCreationHelp = {
      archiveReturn: "Linux foreground, already registered Page only: prepare-page-return --vault ROOT --request-id ORIGINAL --plan-sha256 HASH verifies the reviewed append and Git identity, then returns sealHash. finalize-page-archive --vault ROOT --request-id ORIGINAL --seal-sha256 HASH commits or inspects that exact completion. Neither command creates a Page, launches a task, or recovers a dead lease.",
      archiveInspection: "inspect-page-archive --vault ROOT --request-id ORIGINAL_ID. Read-only bounded byte/provenance observation, available with blocked startup or retained ownership. Reports prepared/retiring/retired/reservation-observed/continuation-observed. reservation-observed is only an exact queued native receipt under the retained marker, not dispatch authority. Never verifies Git/registration effects or grants recovery authority. inspection-required (exit 2) preserves incomplete, unsafe or changing evidence. No lease acquisition, migration, mailbox or replay.",
      archive: "Linux: plan-page-archive --vault ROOT --request FILE ({requestId,selectedRunIds,reviewHash}); add planHash and use apply-page-archive with the same arguments to archive reviewed history and continue once. Repeating a finalized decision observes the same Page. After an uncertain response inspect-page-archive first; recover-page-archive can finalize a registered continuation. Earlier stages may return PAGE_HISTORY_ARCHIVE_UNAVAILABLE; preserve the archive and do not resubmit or remove markers.",
      historyReview: "review-page-history --vault <absolute path> --request <absolute JSON>. JSON: {requestId,selectedRunIds:[runId,...]}. Read-only review under the actual loaded or foreground owner; binds absent-definition closure, original pre-Git refusal and settings. applyAvailable:false: no archive, continuation or creation is implemented by this command; unknown effects stay unknown.",
      history: "inspect-page-history --vault <absolute path> --request-id <original ID>. Read-only persisted-state assessment of all bounded runs, separate from the original receipt. complete:false means proof or inventory is unavailable. Never authorizes archival, creation or bypass; no current-owner activity proof is claimed.",
      recover: "recover-page-request --vault <absolute path> --request-id <original request ID>. Explicitly verify and register an existing worktree using its reserved pageId. Preserves request/history, never creates Git resources or launches work. Requires pageCreationRecovery:1 on the loaded owner.",
      create: "create-page --vault <absolute path> --request <absolute JSON file>",
      inspect: "inspect-page-request --vault <absolute path> --request-id <stable ID>",
      fields: "requestId, name, objective?, requirementId?, requirementText?, mode: create|link|folder; create requires repository/branch/base, others require directory; allowGitignoreUpdate defaults false; optional launch object selecting exactly one existing workflowId or taskId.",
      behavior: "With an active owner returns a durable queued receipt and reserved pageId; inspect until created before using --page. Optional launch runs once after current runs complete successfully and resources are idle. Without an owner runs in the foreground. No work is replayed after restart: inspect and resubmit the identical request only for queued/environment/created states. needs-review requires inspecting retained effects, never a new request as retry.",
      requirement: "Explicit requirementText is snapshotted at .autooc/requirement.md in the page and hash-checked before running; Code can read it with explicit vault permission. No implicit copy of uncommitted files.",
      preparation: `Worktrees must already be enabled. New worktrees live in ${WORKTREE_FOLDER}/<pageId>; adding ${WORKTREE_IGNORE} to .gitignore requires explicit request consent or that project's saved preference. Approval errors require a reviewed new request; no branch, staging or commit is changed implicitly.`
    };
  }
});

// page-history-evidence.ts
async function observePageHistoryEvidence(runtime, assertCurrent, visit) {
  const checkpoint = async () => {
    assertCurrent();
    await new Promise((resolve17) => (0, import_timers3.setImmediate)(resolve17));
    assertCurrent();
  };
  const directory2 = async (file) => {
    assertCurrent();
    const stat = await fs13.promises.lstat(file, { bigint: true });
    if (!stat.isDirectory() || stat.isSymbolicLink() || await fs13.promises.realpath(file) !== file) throw invalid2();
    assertCurrent();
    return stat;
  };
  let entries = 0, files2 = 0, bytes = 0;
  const rows = [], contentRows = [], buffer = Buffer.alloc(CHUNK2);
  const observe = async (parent, nested = false) => {
    const parentBefore = await directory2(parent), names5 = [];
    const stream = await fs13.promises.opendir(parent);
    for await (const entry of stream) {
      if (++entries > MAX_ENTRIES) throw invalid2();
      names5.push(entry.name);
      await checkpoint();
    }
    names5.sort();
    rows.push([path16.relative(runtime, parent), names5]);
    if (visit) {
      const assertUnchanged = () => {
        assertCurrent();
        const current = fs13.lstatSync(parent, { bigint: true });
        if (!current.isDirectory() || current.isSymbolicLink() || stamp3(current) !== stamp3(parentBefore) || fs13.realpathSync(parent) !== parent) throw invalid2();
      };
      await visit(path16.relative(runtime, parent), null, "", assertUnchanged);
      await checkpoint();
      assertUnchanged();
    }
    for (const name of names5) {
      await checkpoint();
      if (stamp3(await directory2(parent)) !== stamp3(parentBefore)) throw invalid2();
      const file = path16.join(parent, name);
      if (!nested && ["page-definitions", "page-requests"].includes(name)) {
        await observe(file, true);
        continue;
      }
      if (!nested && !name.endsWith(".json") && !name.endsWith(".snapshot")) continue;
      const before = await fs13.promises.lstat(file, { bigint: true });
      if (!before.isFile() || before.isSymbolicLink() || before.nlink !== BigInt(1) || before.size > BigInt(MAX_FILE) || before.size > BigInt(MAX_BYTES2 - bytes)) throw invalid2();
      const handle = await fs13.promises.open(file, fs13.constants.O_RDONLY | (fs13.constants.O_NOFOLLOW || 0));
      try {
        const opened = await handle.stat({ bigint: true });
        if (!opened.isFile() || opened.nlink !== BigInt(1) || stamp3(opened) !== stamp3(before)) throw invalid2();
        const hash4 = (0, import_crypto13.createHash)("sha256"), chunks = [];
        let size = 0;
        while (size < Number(before.size)) {
          await checkpoint();
          const read4 = await handle.read(buffer, 0, Math.min(CHUNK2, Number(before.size) - size), size);
          if (!read4.bytesRead) throw invalid2();
          hash4.update(buffer.subarray(0, read4.bytesRead));
          if (visit) chunks.push(Buffer.from(buffer.subarray(0, read4.bytesRead)));
          size += read4.bytesRead;
        }
        await checkpoint();
        const after = await handle.stat({ bigint: true }), current = await fs13.promises.lstat(file, { bigint: true });
        if (current.isSymbolicLink() || current.nlink !== BigInt(1) || after.nlink !== BigInt(1) || stamp3(after) !== stamp3(before) || stamp3(current) !== stamp3(before)) throw invalid2();
        const relative13 = path16.relative(runtime, file), fileHash = hash4.digest("hex");
        rows.push([relative13, size, fileHash]);
        contentRows.push([relative13, size, fileHash]);
        files2++;
        bytes += size;
        if (visit) {
          const assertUnchanged = () => {
            assertCurrent();
            const current2 = fs13.lstatSync(file, { bigint: true }), parentCurrent = fs13.lstatSync(parent, { bigint: true });
            if (!current2.isFile() || current2.isSymbolicLink() || current2.nlink !== BigInt(1) || stamp3(current2) !== stamp3(before) || !parentCurrent.isDirectory() || parentCurrent.isSymbolicLink() || stamp3(parentCurrent) !== stamp3(parentBefore) || fs13.realpathSync(parent) !== parent) throw invalid2();
          };
          await visit(relative13, Buffer.concat(chunks, size), fileHash, assertUnchanged);
          await checkpoint();
          assertUnchanged();
        }
      } finally {
        await handle.close();
      }
    }
    if (stamp3(await directory2(parent)) !== stamp3(parentBefore)) throw invalid2();
  };
  assertCurrent();
  await observe(runtime);
  await checkpoint();
  return {
    hash: (0, import_crypto13.createHash)("sha256").update(JSON.stringify(rows)).digest("hex"),
    contentHash: (0, import_crypto13.createHash)("sha256").update(JSON.stringify(contentRows)).digest("hex"),
    files: files2,
    bytes
  };
}
var fs13, path16, import_crypto13, import_timers3, invalid2, CHUNK2, MAX_ENTRIES, MAX_FILE, MAX_BYTES2, stamp3;
var init_page_history_evidence = __esm({
  "page-history-evidence.ts"() {
    fs13 = __toESM(require("fs"));
    path16 = __toESM(require("path"));
    import_crypto13 = require("crypto");
    import_timers3 = require("timers");
    invalid2 = () => new Error("Cannot inventory retained Page evidence; preserve originals and repeat inspection");
    CHUNK2 = 64 * 1024;
    MAX_ENTRIES = 512;
    MAX_FILE = 16 * 1024 * 1024;
    MAX_BYTES2 = 64 * 1024 * 1024;
    stamp3 = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
  }
});

// opencode-profile.ts
function isOpenCodeTask(kind) {
  return !kind || kind === "opencode" || kind === "opencode2";
}
function openCodeRunArgs(major, model, agent, forceModel = false) {
  if (major === 2) return [
    "run",
    "--standalone",
    "--print-logs",
    "--log-level",
    "info",
    "--auto",
    "--model",
    model,
    ...forceModel ? [] : ["--agent", agent]
  ];
  return [
    "run",
    "--print-logs",
    "--log-level",
    "INFO",
    "--auto",
    "-m",
    model,
    ...forceModel ? [] : ["--agent", agent],
    "--dangerously-skip-permissions"
  ];
}
function openCodeInteractiveArgs(major, model, agent, prompt) {
  return [
    ...major === 2 ? ["mini", "--standalone"] : [],
    "-m",
    model,
    ...agent ? ["--agent", agent] : [],
    "--prompt",
    prompt
  ];
}
var OPENCODE2_DEFAULTS;
var init_opencode_profile = __esm({
  "opencode-profile.ts"() {
    OPENCODE2_DEFAULTS = Object.freeze({
      opencode2Path: "opencode",
      defaultOpencode2Model: "",
      defaultOpencode2Agent: "build"
    });
  }
});

// execution-defaults.ts
function effectiveExecutionSettings(settings, includeOpenCode2 = false) {
  const effective = Object.fromEntries(Object.entries(EXECUTION_DEFAULTS).map(([key, value]) => [key, settings[key] === void 0 ? value : settings[key]]));
  if (includeOpenCode2) Object.assign(effective, Object.fromEntries(Object.entries(OPENCODE2_DEFAULTS).map(([key, value]) => [key, settings[key] === void 0 ? value : settings[key]])));
  return effective;
}
var EXECUTION_DEFAULTS;
var init_execution_defaults = __esm({
  "execution-defaults.ts"() {
    init_opencode_profile();
    EXECUTION_DEFAULTS = Object.freeze({
      opencodePath: "opencode",
      codexPath: "codex",
      copilotPath: "copilot",
      defaultCopilotModel: "",
      defaultAiEngine: "opencode",
      defaultModel: "",
      defaultCodexModel: "",
      defaultCodexReasoningEffort: "medium",
      defaultAgent: "build",
      workingDirectory: "",
      cmdTemplate: '{opencode} run --model {model} -- "{prompt}"',
      taskTimeoutSeconds: 7200,
      defaultInteractiveTerminal: false,
      linuxTerminal: ""
    });
  }
});

// execution-concurrency-settings.ts
function validateConcurrency(item) {
  if (item.concurrency !== void 0 && !["exclusive", "independent", "parallel"].includes(item.concurrency)) {
    throw new Error("Invalid concurrency policy");
  }
}
function concurrencySettings(settings) {
  const defaultConcurrency = settings.defaultConcurrency === void 0 ? "parallel" : settings.defaultConcurrency;
  validateConcurrency({ concurrency: defaultConcurrency });
  const maxConcurrentExecutions = settings.maxConcurrentExecutions === void 0 ? 0 : settings.maxConcurrentExecutions;
  if (!Number.isSafeInteger(maxConcurrentExecutions) || maxConcurrentExecutions < 0) {
    throw new Error("Maximum simultaneous runs must be a whole number of zero or more");
  }
  return { defaultConcurrency, maxConcurrentExecutions };
}
var init_execution_concurrency_settings = __esm({
  "execution-concurrency-settings.ts"() {
  }
});

// workflow-definition.ts
function withoutRuntime(value) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => !runtimeFields.has(key)));
}
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== void 0).map((key) => [key, canonical(value[key])]));
  return value;
}
function freeze(value) {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
function definitionPayload(workflow, tasks, settings) {
  if (!workflow.id || !workflow.steps.length || new Set(workflow.steps.map((s) => s.id)).size !== workflow.steps.length) throw new Error("Invalid workflow identity or steps");
  const children = workflow.steps.some((s) => s.stepKind === "workflow") ? workflowClosure(workflow, settings.workflows || []) : [];
  const refs = [...new Set([workflow, ...children].flatMap((w) => w.steps).filter((s) => s.stepKind === "task" || !s.stepKind && s.taskId).map((s) => s.taskId))];
  const selected = refs.map((id2) => {
    const matches = tasks.filter((t) => t.id === id2);
    if (!id2 || matches.length !== 1) throw new Error("Missing or ambiguous referenced task");
    return withoutRuntime(matches[0]);
  });
  const usesOpenCode2 = selected.some((task) => task.taskKind === "opencode2" || task.taskKind === "cli" && task.cliProvider === "opencode2") || settings.defaultAiEngine === "opencode2";
  const effectiveSettings = effectiveExecutionSettings(settings, usesOpenCode2);
  if (selected.some((task) => task.taskKind === "cli" && task.cliProvider === "claude")) effectiveSettings.claudePath = settings.claudePath || "claude";
  const clean2 = (w) => ({ ...withoutRuntime(w), steps: w.steps.map((s) => withoutRuntime(s)) });
  return canonical({ workflow: clean2(workflow), ...children.length ? { workflows: children.map(clean2) } : {}, tasks: selected, settings: effectiveSettings });
}
function withAvailability(payload, workflow, tasks, catalog = []) {
  return {
    ...payload,
    ...payload.workflows ? { workflows: payload.workflows.map((child) => withAvailability({ workflow: child, tasks: [] }, catalog.find((w) => w.id === child.id), [], []).workflow) } : {},
    workflow: {
      ...payload.workflow,
      ...workflow.disabled !== void 0 ? { disabled: workflow.disabled } : {},
      steps: payload.workflow.steps.map((step) => {
        const source = workflow.steps.find((item) => item.id === step.id);
        return { ...step, ...source?.disabled !== void 0 ? { disabled: source.disabled } : {} };
      })
    },
    tasks: payload.tasks.map((task) => {
      const source = tasks.find((item) => item.id === task.id);
      return { ...task, ...source?.disabled !== void 0 ? { disabled: source.disabled } : {} };
    })
  };
}
function prepareWorkflowDefinition(workflow, tasks, settings) {
  const payload = definitionPayload(workflow, tasks, settings);
  const digest4 = (0, import_crypto14.createHash)("sha256");
  for (const part of encodeCapturedJson(captureJsonStructure(payload, 0))) digest4.update(part, "utf8");
  const hash4 = digest4.digest("hex");
  return freeze({ ...withAvailability(payload, workflow, tasks, settings.workflows), hash: hash4, admissionSettings: concurrencySettings(settings) });
}
async function prepareWorkflowDefinitionAsync(workflow, tasks, settings) {
  const payload = freeze(definitionPayload(workflow, tasks, settings));
  const availablePayload = freeze(withAvailability(payload, workflow, tasks, settings.workflows));
  const admissionSettings = Object.freeze(concurrencySettings(settings));
  const captured = captureJsonStructure(payload, 0), digest4 = (0, import_crypto14.createHash)("sha256");
  await new Promise((resolve17) => (0, import_timers4.setImmediate)(resolve17));
  let deadline = import_perf_hooks4.performance.now() + 4;
  for (const part of encodeCapturedJson(captured)) {
    digest4.update(part, "utf8");
    if (import_perf_hooks4.performance.now() >= deadline) {
      await new Promise((resolve17) => (0, import_timers4.setImmediate)(resolve17));
      deadline = import_perf_hooks4.performance.now() + 4;
    }
  }
  return Object.freeze({ ...availablePayload, hash: digest4.digest("hex"), admissionSettings });
}
var import_crypto14, import_timers4, import_perf_hooks4, runtimeFields;
var init_workflow_definition = __esm({
  "workflow-definition.ts"() {
    import_crypto14 = require("crypto");
    init_execution_defaults();
    init_cooperative_json();
    import_timers4 = require("timers");
    import_perf_hooks4 = require("perf_hooks");
    init_execution_concurrency_settings();
    init_workflow_nesting();
    runtimeFields = /* @__PURE__ */ new Set(["disabled", "codeExecution", "status", "lastRun", "output", "createdAt", "currentStep", "lastCodexThreadId", "lastCodexTurnId", "pendingCodexApproval", "runtimeExecution", "legacyExecution"]);
  }
});

// workflow-stop.ts
function validateStopRequest(value, runId2) {
  if (value?.schemaVersion !== 1 || value.runId !== runId2 || typeof value.requestId !== "string" || !/^[a-f0-9-]+$/.test(value.requestId)) throw new Error("Invalid stop request identity");
  return value.requestId;
}
function readStopRequest(directory2, runId2) {
  if (!/^[a-zA-Z0-9-]+$/.test(runId2)) throw new Error("Invalid execution identity");
  const file = path17.join(directory2, runId2 + ".stop.json");
  try {
    const stat = fs14.lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Invalid stop request file");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  let value;
  try {
    value = JSON.parse(fs14.readFileSync(file, "utf8"));
  } catch {
    throw new Error("Invalid stop request");
  }
  return validateStopRequest(value, runId2);
}
async function requestWorkflowStop(directory2, runId2) {
  assertNoPageHistoryRotation(directory2);
  const stat = fs14.lstatSync(directory2);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Invalid runtime directory");
  const state = readExecutionCheckpoint(directory2, runId2);
  if (["completed", "failed", "abandoned"].includes(state.phase)) return { runId: runId2, requested: false, phase: state.phase };
  readStopRequest(directory2, runId2);
  const requestId2 = (0, import_crypto15.randomUUID)();
  await atomicSettingsWrite(
    path17.join(directory2, runId2 + ".stop.json"),
    { schemaVersion: 1, runId: runId2, requestId: requestId2 },
    fs14.promises,
    async () => assertNoPageHistoryRotation(directory2)
  );
  return { runId: runId2, requestId: requestId2, requested: true, phase: state.phase };
}
var fs14, path17, import_crypto15;
var init_workflow_stop = __esm({
  "workflow-stop.ts"() {
    fs14 = __toESM(require("fs"));
    path17 = __toESM(require("path"));
    init_page_history_barrier();
    import_crypto15 = require("crypto");
    init_execution_journal();
    init_settings_writer();
  }
});

// page-history-semantics.ts
async function observePageHistoryRotationEvidence(runtime, selectedRunIds, assertCurrent, catalog) {
  let ownerFailed = false, ownerError;
  const check = () => {
    try {
      assertCurrent();
    } catch (error) {
      ownerFailed = true;
      ownerError = error;
      throw error;
    }
  };
  try {
    check();
    if (!Array.isArray(selectedRunIds) || !selectedRunIds.length) throw invalid3();
    if (!catalog || !Array.isArray(catalog.workflows) || !Array.isArray(catalog.tasks)) throw invalid3();
    if (catalog.workflows.length > 128 || catalog.tasks.length > 512) refuseRotation("ROTATION_INVENTORY_INCOMPLETE");
    const captured = captureJsonStructure(catalog), retained = cloneCapturedJson(captured);
    const identities = /* @__PURE__ */ new Set();
    for (const workflow of retained.workflows) {
      if (!workflow || typeof workflow.id !== "string" || !workflow.id || !Array.isArray(workflow.steps)) throw invalid3();
      if (identities.has(workflow.id)) refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
      identities.add(workflow.id);
    }
    const taskIdentities = /* @__PURE__ */ new Set();
    for (const task of retained.tasks) {
      if (!task || typeof task.id !== "string" || !task.id) throw invalid3();
      if (taskIdentities.has(task.id)) refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
      taskIdentities.add(task.id);
    }
    const current = () => {
      check();
      if (!matchesJsonStructure(catalog, captured)) throw invalid3();
    };
    const result = await observeSemantics(runtime, selectedRunIds, current, retained, true);
    const streams = /* @__PURE__ */ new Map();
    for (const id2 of selectedRunIds) {
      const state = result.states.get(id2);
      if (!state?.disposition || state.disposition.runtimeDirectory === runtime || state.abandonment || state.workflowId.startsWith("@")) throw invalid3();
      if (streams.has(state.workflowId) && streams.get(state.workflowId) !== state.definitionHash)
        refuseRotation("ROTATION_STREAM_CHANGED");
      streams.set(state.workflowId, state.definitionHash);
    }
    const closure = [...result.states.values()].filter((state) => streams.has(state.workflowId) || [...streams.values()].includes(state.definitionHash));
    const known = (value, keys3) => {
      if (Object.keys(value).some((key) => !keys3.includes(key))) throw invalid3();
    };
    for (const state of closure) {
      if (streams.get(state.workflowId) !== state.definitionHash) refuseRotation("ROTATION_STREAM_CHANGED");
      known(state, [
        "schemaVersion",
        "runId",
        "workflowId",
        "definitionHash",
        "revision",
        "createdAt",
        "historyPolicy",
        "phase",
        "disposition",
        "abandonment",
        "nextStepId",
        "steps"
      ]);
      if (state.historyPolicy) known(state.historyPolicy, [
        "schemaVersion",
        "retainResolvedExecutions",
        "vault",
        "installationDirectory",
        "runtimeDirectory",
        "vaultIdentity",
        "installationIdentity",
        "runtimeIdentity"
      ]);
      if (state.disposition) known(state.disposition, [
        "at",
        "reason",
        "outcome",
        "acknowledgedUnknownEffects",
        "previousRevision",
        "snapshot",
        "snapshotHash",
        "vault",
        "installationDirectory",
        "runtimeDirectory",
        "vaultIdentity",
        "installationIdentity",
        "runtimeIdentity",
        "workflowId",
        "runId",
        "definitionHash",
        "causes"
      ]);
      for (const step of state.steps) {
        known(step, [
          "stepId",
          "status",
          "output",
          "startedAt",
          "finishedAt",
          "codexThreadId",
          "codexTurnId",
          "branch",
          "result",
          "evaluations",
          "approval"
        ]);
        if (step.result) known(step.result, ["succeeded", "output", "cancelled"]);
        if (step.branch) known(step.branch, ["directory", "name"]);
        if (step.approval) known(step.approval, ["token", "ownerToken", "requestId", "kind", "summary"]);
        for (const evaluation of step.evaluations || []) known(evaluation, ["key", "status", "output"]);
      }
      if (!selectedRunIds.includes(state.runId) && (state.phase !== "completed" || state.disposition || state.abandonment || checkpointUncertainties(state).length))
        refuseRotation("ROTATION_SUCCESSOR_UNRESOLVED");
    }
    const prepared = /* @__PURE__ */ new Map();
    for (const workflow of retained.workflows) {
      current();
      const definition = await prepareWorkflowDefinitionAsync(workflow, retained.tasks, retained);
      current();
      prepared.set(workflow.id, definition.hash);
    }
    for (const [identity3, hash4] of streams) {
      if (prepared.has(identity3)) refuseRotation(prepared.get(identity3) === hash4 ? "ROTATION_DEFINITION_PRESENT" : "ROTATION_DEFINITION_CHANGED");
      if ([...prepared.values()].includes(hash4)) refuseRotation("ROTATION_DEFINITION_AMBIGUOUS");
    }
    if (closure.some((state) => result.runs.find((run2) => run2.runId === state.runId).frozenDefinitionVerified))
      refuseRotation("ROTATION_DEFINITION_PRESENT");
    const closureRunIds = closure.map((state) => state.runId).sort();
    const runs = result.runs.map((run2) => ({ ...run2, ...closureRunIds.includes(run2.runId) ? { definitionAvailability: "absent" } : {} }));
    const assertUnchanged = () => {
      current();
      result.assertUnchanged();
    };
    assertUnchanged();
    return {
      ...result,
      runs,
      closureRunIds,
      assertUnchanged,
      hash: (0, import_crypto16.createHash)("sha256").update(JSON.stringify(["absent-main-rotation-v1", result.hash, closureRunIds, runs])).digest("hex")
    };
  } catch (error) {
    if (ownerFailed) throw ownerError;
    if (error instanceof RotationEvidenceError) throw error;
    return refuseRotation("ROTATION_EVIDENCE_INVALID");
  }
}
async function observePageHistorySemantics(runtime, selectedRunIds, assertCurrent, catalog) {
  return observeSemantics(runtime, selectedRunIds, assertCurrent, catalog, false);
}
async function observeSemantics(runtime, selectedRunIds, assertCurrent, catalog, rotation) {
  let ownerError, ownerFailed = false;
  const check = () => {
    try {
      assertCurrent();
    } catch (error) {
      ownerFailed = true;
      ownerError = error;
      throw error;
    }
  };
  const checked = async (operation) => {
    check();
    const result = await operation();
    check();
    return result;
  };
  try {
    check();
    if (!Array.isArray(selectedRunIds) || selectedRunIds.length > 128 || selectedRunIds.some((id2) => typeof id2 !== "string" || !runPattern.test(id2)) || new Set(selectedRunIds).size !== selectedRunIds.length) throw invalid3();
    const selected = new Set(selectedRunIds);
    const captured = catalog === void 0 ? void 0 : captureJsonStructure(catalog);
    const retainedCatalog = captured ? cloneCapturedJson(captured) : void 0;
    const catalogHash = retainedCatalog === void 0 ? void 0 : await checked(() => hashJsonCooperatively(retainedCatalog));
    const assertCatalog = () => {
      if (captured && !matchesJsonStructure(catalog, captured)) throw invalid3();
    };
    const assertions = [];
    const states = /* @__PURE__ */ new Map(), snapshots = /* @__PURE__ */ new Map();
    const stops = /* @__PURE__ */ new Set();
    const definitions = /* @__PURE__ */ new Map();
    const evidence = await checked(() => observePageHistoryEvidence(runtime, check, async (relative13, bytes, hash5, assertUnchanged2) => {
      assertions.push(assertUnchanged2);
      if (bytes === null) return;
      const parts = relative13.split(path18.sep);
      if (parts[0] === "page-requests") return;
      const value = await checked(() => parseCooperatively(new import_util4.TextDecoder("utf-8", { fatal: true }).decode(bytes)));
      if (parts.length === 1) {
        if (relative13.endsWith(".stop.json")) {
          const id3 = relative13.slice(0, -10);
          if (!runPattern.test(id3) || !value || Object.keys(value).some((key) => !["schemaVersion", "runId", "requestId"].includes(key))) throw invalid3();
          validateStopRequest(value, id3);
          stops.add(id3);
          return;
        }
        validateExecutionCheckpoint(value);
        if (!runPattern.test(value.runId)) throw invalid3();
        if (relative13.endsWith(".snapshot")) {
          snapshots.set(relative13, { value, hash: hash5 });
          return;
        }
        if (relative13 !== value.runId + ".json" || states.size >= 128) throw invalid3();
        states.set(value.runId, value);
        return;
      }
      if (parts.length !== 2 || parts[0] !== "page-definitions" || !parts[1].endsWith(".json")) throw invalid3();
      const id2 = parts[1].slice(0, -5), saved = value?.definition;
      if (!runPattern.test(id2) || !saved || !Array.isArray(saved.tasks) || !saved.settings) throw invalid3();
      const definition = await checked(() => prepareWorkflowDefinitionAsync(saved.workflow, saved.tasks, { ...saved.settings, workflows: saved.workflows }));
      if (saved.hash !== definition.hash) throw invalid3();
      definitions.set(id2, {
        hash: definition.hash,
        workflowId: definition.workflow.id,
        pageId: value.pageId,
        sourceId: value.sourceId,
        task: value.task,
        pageIdentity: value.pageIdentity,
        workPage: definition.workflow.workPage
      });
    }));
    const usedSnapshots = /* @__PURE__ */ new Set(), runs = [];
    for (const [id2, state] of [...states].sort(([a], [b]) => a.localeCompare(b))) {
      await checked(() => new Promise((resolve17) => (0, import_timers5.setImmediate)(resolve17)));
      for (const kind of ["abandonment", "disposition"]) {
        const decision = state[kind];
        if (!decision) continue;
        const snapshot = snapshots.get(decision.snapshot);
        if (!snapshot || usedSnapshots.has(decision.snapshot) || kind === "disposition" && snapshot.hash !== state.disposition.snapshotHash) throw invalid3();
        assertCheckpointSnapshot(state, kind, snapshot.value);
        usedSnapshots.add(decision.snapshot);
      }
      const frozen = definitions.get(id2);
      let definitionProof = frozen ? "frozen" : "unverified";
      if (selected.has(id2) && !frozen && !rotation) {
        if (!state.disposition || state.disposition.runtimeDirectory === runtime || state.workflowId.startsWith("@") || !retainedCatalog || !Array.isArray(retainedCatalog.workflows) || !Array.isArray(retainedCatalog.tasks)) throw invalid3();
        const matches = retainedCatalog.workflows.filter((workflow2) => workflow2.id === state.workflowId);
        if (matches.length !== 1) throw invalid3();
        const definition = await checked(() => prepareWorkflowDefinitionAsync(matches[0], retainedCatalog.tasks, retainedCatalog));
        const workflow = definition.workflow, step = workflow.steps[0];
        if (definition.hash !== state.definitionHash || definition.tasks.length || definition.workflows?.length || Object.keys(workflow).some((key) => !["id", "name", "description", "scheduleType", "steps", "disabled"].includes(key)) || workflow.scheduleType !== void 0 && workflow.scheduleType !== "manual" || workflow.steps.length !== 1 || !step || step.stepKind !== "delay" || Object.keys(step).some((key) => !["id", "stepKind", "delayValue", "delayUnit", "disabled"].includes(key)) || !Number.isFinite(step.delayValue) || step.delayValue < 0 || !["seconds", "minutes", "hours"].includes(step.delayUnit)) throw invalid3();
        definitionProof = "catalog_hash";
      }
      if (frozen) {
        if (frozen.hash !== state.definitionHash || frozen.workflowId !== state.workflowId) throw invalid3();
        const match = /^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
        if (match ? frozen.pageId !== match[1] || frozen.sourceId !== match[3] || frozen.task !== (match[2] === "task") || frozen.workPage?.id !== match[1] || frozen.pageIdentity !== frozen.workPage?.identity : [frozen.pageId, frozen.sourceId, frozen.task, frozen.pageIdentity, frozen.workPage].some((value) => value !== void 0)) throw invalid3();
      }
      const unknown = !!state.disposition || !!state.abandonment;
      const classification = state.disposition && state.disposition.runtimeDirectory !== runtime ? "foreign_unknown" : unknown ? "local_unknown" : ["ready", "in_flight"].includes(state.phase) || checkpointUncertainties(state).length ? "unresolved" : "resolved";
      runs.push({ runId: id2, selected: selected.has(id2), definitionHash: state.definitionHash, frozenDefinitionVerified: !!frozen, definitionProof, classification });
    }
    if (usedSnapshots.size !== snapshots.size || [...definitions.keys()].some((id2) => !states.has(id2)) || [...stops].some((id2) => !states.has(id2)) || [...selected].some((id2) => !states.has(id2))) throw invalid3();
    const final = await checked(() => observePageHistoryEvidence(runtime, check));
    if (final.hash !== evidence.hash) throw invalid3();
    const assertUnchanged = () => {
      check();
      assertCatalog();
      for (const assert of assertions) assert();
      check();
    };
    assertUnchanged();
    const hash4 = (0, import_crypto16.createHash)("sha256").update(JSON.stringify([evidence.hash, [...selected].sort(), runs, catalogHash])).digest("hex");
    check();
    return { authorizesCreation: false, hash: hash4, evidenceHash: evidence.hash, contentHash: evidence.contentHash, ...catalogHash ? { catalogHash } : {}, runs, states, assertUnchanged };
  } catch {
    if (ownerFailed) throw ownerError;
    throw invalid3();
  }
}
var path18, import_crypto16, import_util4, import_timers5, invalid3, runPattern, RotationEvidenceError, refuseRotation;
var init_page_history_semantics = __esm({
  "page-history-semantics.ts"() {
    path18 = __toESM(require("path"));
    import_crypto16 = require("crypto");
    import_util4 = require("util");
    import_timers5 = require("timers");
    init_page_history_evidence();
    init_cooperative_json();
    init_execution_journal();
    init_workflow_definition();
    init_workflow_stop();
    invalid3 = () => new Error("Cannot validate retained Page history; preserve originals and inspect evidence");
    runPattern = /^[a-zA-Z0-9-]{1,80}$/;
    RotationEvidenceError = class extends Error {
      constructor(reason) {
        super("Cannot validate retained Page history; preserve originals and inspect evidence");
        this.reason = reason;
      }
    };
    refuseRotation = (reason) => {
      throw new RotationEvidenceError(reason);
    };
  }
});

// page-history-source.ts
function directoryIdentity2(directory2) {
  const stat = fs15.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink() || physicalPath(directory2) !== directory2) deny("SOURCE_EVIDENCE_INVALID");
  return digest(JSON.stringify([directory2, stat.dev, stat.ino]));
}
function receiptSnapshot(runtime) {
  directoryIdentity2(runtime);
  const directory2 = path19.join(runtime, "page-requests");
  directoryIdentity2(directory2);
  const names5 = fs15.readdirSync(directory2).sort();
  let total = 0;
  if (names5.length > 512) deny("SOURCE_EVIDENCE_INVALID");
  const files2 = /* @__PURE__ */ new Map();
  const rows = names5.map((name) => {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) deny("SOURCE_EVIDENCE_INVALID");
    const file = path19.join(directory2, name), stat = fs15.lstatSync(file);
    total += stat.size;
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 2e5 || total > 16 * 1024 * 1024) deny("SOURCE_EVIDENCE_INVALID");
    const hash4 = digest(fs15.readFileSync(file));
    files2.set(name, hash4);
    return [name, hash4];
  });
  return { hash: digest(JSON.stringify(rows)), files: files2 };
}
async function inspectPageHistorySource(vault, requestId2, options = {}) {
  try {
    const assertCurrent = () => {
      try {
        options.assertCurrent?.();
      } catch {
        deny("SOURCE_OWNER_CHANGED");
      }
    };
    const checked = async (action) => {
      assertCurrent();
      const result = await action();
      assertCurrent();
      return result;
    };
    const probe = (directory2, args) => checked(() => gitIn(directory2, args));
    const observeEvidence = (runtime2) => checked(() => observePageHistoryEvidence(runtime2, assertCurrent));
    assertCurrent();
    const location = resolveInstalledWorkflowLocation(vault, options.installationDirectory), runtime = location.runtimeDirectory;
    const installationHash = digest(JSON.stringify([directoryIdentity2(location.vault), directoryIdentity2(location.installationDirectory), directoryIdentity2(runtime)]));
    const pending = () => [".write-lock", ".write-intent"].some((suffix) => present(location.configurationFile + suffix)) || fs15.readdirSync(location.installationDirectory).some((name) => name.startsWith("data.json.") && name.endsWith(".tmp")) || fs15.readdirSync(runtime).some((name) => name.endsWith(".tmp") || name.endsWith(".write-lock") || ["update-pending.json", "lease-recovery.lock"].includes(name));
    if (pending()) deny("SOURCE_PENDING_WRITE");
    const evidence = await observeEvidence(runtime);
    const receipts = receiptSnapshot(runtime), receiptsHash = receipts.hash, records = readPageCreationRecords(runtime);
    const record2 = records.find((item) => item.requestId === requestId2);
    if (!record2 || record2.stage !== "blocked" || record2.errorCode !== "PAGE_HISTORY_IDENTITY_UNPROVEN" || record2.request.mode !== "create" || record2.page !== void 0 || record2.registered !== void 0 && record2.registered !== false || record2.preparedEnvironment !== void 0 || record2.launchRunId !== void 0 || record2.launchPhase !== void 0 || record2.registrationOnly !== void 0 || record2.recoveryHistory !== void 0 || record2.diagnostic !== void 0) deny("SOURCE_NOT_PRE_GIT");
    const source = record2, request = source.request;
    const semantics = await checked(() => observePageHistorySemantics(runtime, [], assertCurrent)), journalsHash = semantics.hash;
    for (const state of semantics.states.values()) {
      if (state.workflowId.startsWith("@page:" + source.pageId + ":")) deny("SOURCE_EFFECT_PRESENT");
    }
    for (const id2 of source.waitForRuns) {
      const parent = semantics.states.get(id2);
      if (!parent) deny("SOURCE_EVIDENCE_INVALID");
      if (parent.phase !== "completed" || checkpointUncertainties(parent).length) deny("SOURCE_DEPENDENCY");
    }
    const configStat = fs15.lstatSync(location.configurationFile);
    if (configStat.nlink !== 1 || configStat.size > 64 * 1024 * 1024) deny("SOURCE_EVIDENCE_INVALID");
    const text3 = await checked(() => readSettingsTextAsync(location.configurationFile));
    if (text3 === null) deny("SOURCE_EVIDENCE_INVALID");
    const settings = await checked(() => parseCooperatively(text3));
    validateWorkPages(settings);
    const catalogHash = await checked(() => hashTextCooperatively(text3));
    const pages = [...settings.workPages || [], ...(settings.deletedWorkPages || []).map((entry) => entry.page)];
    if (pages.some((page) => page.id === source.pageId) || settings.pageRuns?.some((row) => row.pageId === source.pageId)) deny("SOURCE_EFFECT_PRESENT");
    const observeGit = async () => {
      try {
        const repository = physicalPath(request.repository);
        if (physicalPath(await probe(repository, ["rev-parse", "--show-toplevel"])) !== repository) deny("SOURCE_GIT_UNAVAILABLE");
        const common = physicalPath(path19.resolve(repository, await probe(repository, ["rev-parse", "--git-common-dir"])));
        const repositoryHash = digest(JSON.stringify([directoryIdentity2(repository), directoryIdentity2(common)]));
        await probe(repository, ["check-ref-format", "--branch", request.branch]);
        const baseCommit = await probe(repository, ["rev-parse", "--verify", "--end-of-options", request.base + "^{commit}"]);
        if (!/^[a-f0-9]{40,64}$/.test(baseCommit)) deny("SOURCE_GIT_UNAVAILABLE");
        const refs = await probe(repository, ["for-each-ref", "--format=%(refname)%00%(objectname)"]);
        const worktrees = await probe(repository, ["worktree", "list", "--porcelain", "-z"]);
        if (refs.split("\n").some((line) => line.split("\0")[0] === "refs/heads/" + request.branch) || worktrees.split("\0").some((field) => field === "branch refs/heads/" + request.branch)) deny("SOURCE_EFFECT_PRESENT");
        let destination = repository;
        for (const part of [...WORKTREE_FOLDER.split("/"), source.pageId]) {
          destination = path19.join(destination, part);
          if (present(destination)) {
            if (part === source.pageId) deny("SOURCE_EFFECT_PRESENT");
            directoryIdentity2(destination);
          }
        }
        return { repository, repositoryHash, baseCommit, gitHash: digest(JSON.stringify([repositoryHash, baseCommit, refs, worktrees])) };
      } catch (error) {
        if (error instanceof SourceBlocked) throw error;
        return deny("SOURCE_GIT_UNAVAILABLE");
      }
    };
    const git2 = await observeGit();
    for (const other of records) {
      if (other.requestId === source.requestId) continue;
      if (other.pageId === source.pageId || request.requirementId && other.request.requirementId === request.requirementId) deny("SOURCE_RECEIPT_CONFLICT");
      if (other.request.mode === "create" && other.request.branch === request.branch) {
        try {
          const repository = physicalPath(other.request.repository);
          const common = physicalPath(path19.resolve(repository, await probe(repository, ["rev-parse", "--git-common-dir"])));
          const identity3 = digest(JSON.stringify([directoryIdentity2(git2.repository), directoryIdentity2(common)]));
          if (identity3 === git2.repositoryHash) deny("SOURCE_RECEIPT_CONFLICT");
        } catch (error) {
          if (error instanceof SourceBlocked) throw error;
          deny("SOURCE_EVIDENCE_INVALID");
        }
      }
    }
    const finalCatalogHash = await checked(() => settingsFingerprint(location.configurationFile));
    const finalGit = await observeGit();
    const finalEvidence = await observeEvidence(runtime);
    if (pending()) deny("SOURCE_PENDING_WRITE");
    const finalConfig = fs15.lstatSync(location.configurationFile);
    if (!finalConfig.isFile() || finalConfig.isSymbolicLink() || finalConfig.nlink !== 1 || finalConfig.size > 64 * 1024 * 1024) deny("SOURCE_EVIDENCE_INVALID");
    const currentCatalogHash = await checked(() => settingsFingerprint(location.configurationFile));
    if (pending()) deny("SOURCE_PENDING_WRITE");
    try {
      semantics.assertUnchanged();
    } catch (error) {
      if (error instanceof SourceBlocked) throw error;
      deny("SOURCE_OBSERVATION_CHANGED");
    }
    if (finalCatalogHash !== catalogHash || currentCatalogHash !== catalogHash || receiptSnapshot(runtime).hash !== receiptsHash || finalEvidence.hash !== semantics.evidenceHash || finalEvidence.hash !== evidence.hash || finalGit.gitHash !== git2.gitHash || installationHash !== digest(JSON.stringify([directoryIdentity2(location.vault), directoryIdentity2(location.installationDirectory), directoryIdentity2(runtime)])))
      deny("SOURCE_OBSERVATION_CHANGED");
    assertCurrent();
    return { schemaVersion: 1, status: "verified_pre_git", authorizesCreation: false, proof: {
      requestId: source.requestId,
      requestHash: source.requestHash,
      pageId: source.pageId,
      ...request.requirementId ? { requirementId: request.requirementId } : {},
      ...request.requirementText !== void 0 ? { requirementTextHash: digest(request.requirementText) } : {},
      installationHash,
      repositoryHash: git2.repositoryHash,
      catalogHash,
      receiptsHash,
      receiptHash: receipts.files.get(digest(source.requestId) + ".json"),
      gitHash: git2.gitHash,
      baseCommit: git2.baseCommit,
      journalsHash,
      evidenceHash: evidence.hash
    } };
  } catch (error) {
    const reason = error instanceof SourceBlocked ? error.reason : "SOURCE_EVIDENCE_INVALID";
    return { schemaVersion: 1, status: "blocked", authorizesCreation: false, reason, nextAction: actions[reason] };
  }
}
var fs15, path19, import_crypto17, actions, digest, SourceBlocked, deny, present;
var init_page_history_source = __esm({
  "page-history-source.ts"() {
    fs15 = __toESM(require("fs"));
    path19 = __toESM(require("path"));
    import_crypto17 = require("crypto");
    init_installed_workflow_location();
    init_page_creation();
    init_path_identity();
    init_settings_writer();
    init_work_pages();
    init_execution_journal();
    init_page_history_evidence();
    init_page_history_semantics();
    init_cooperative_json();
    actions = {
      SOURCE_NOT_PRE_GIT: "Inspect the original request through its existing inspection/recovery route; do not replay it.",
      SOURCE_EFFECT_PRESENT: "Inspect retained Page and Git effects before any continuation; do not remove them.",
      SOURCE_RECEIPT_CONFLICT: "Inspect the conflicting retained creation request; a new ID cannot replace it.",
      SOURCE_PENDING_WRITE: "Use the supported interrupted-write or update inspection procedure before retrying.",
      SOURCE_EVIDENCE_INVALID: "Preserve the source evidence and inspect its integrity before any continuation.",
      SOURCE_GIT_UNAVAILABLE: "Restore verifiable access to the original local repository before review.",
      SOURCE_DEPENDENCY: "Inspect the original parent execution; continuation requires verified successful parents.",
      SOURCE_OBSERVATION_CHANGED: "Repeat read-only inspection after the source stops changing; do not apply this observation.",
      SOURCE_OWNER_CHANGED: "Repeat review under the current idle owner; this observation cannot authorize continuation."
    };
    digest = (value) => (0, import_crypto17.createHash)("sha256").update(value).digest("hex");
    SourceBlocked = class extends Error {
      constructor(reason) {
        super(reason);
        this.reason = reason;
      }
    };
    deny = (reason) => {
      throw new SourceBlocked(reason);
    };
    present = (file) => {
      try {
        fs15.lstatSync(file);
        return true;
      } catch (error) {
        if (error.code === "ENOENT") return false;
        throw error;
      }
    };
  }
});

// workflow-progress.ts
function validateProgressBinding(workflow, checkpoint, expectedRunId) {
  validateExecutionCheckpoint(checkpoint);
  if (checkpoint.runId !== expectedRunId || checkpoint.workflowId !== workflow.id) throw new Error("Progress identity or definition mismatch");
  const previous = workflow.runtimeExecution;
  if (previous && (previous.runId !== checkpoint.runId || !Number.isSafeInteger(previous.revision) || previous.revision < 0 || previous.revision > checkpoint.revision)) throw new Error("Stale progress cannot replace current execution");
  if (previous && (previous.workflowId !== void 0 && previous.workflowId !== checkpoint.workflowId || previous.definitionHash !== void 0 && previous.definitionHash !== checkpoint.definitionHash)) throw new Error("Progress binding identity mismatch");
}
function projectWorkflowProgress(workflow, tasks, settings, checkpoint, expectedRunId, activelyExecuting = false) {
  validateProgressBinding(workflow, checkpoint, expectedRunId);
  const definition = prepareWorkflowDefinition(workflow, tasks, settings);
  if (checkpoint.definitionHash !== definition.hash) throw new Error("Progress identity or definition mismatch");
  return projectPreparedProgress(workflow, checkpoint, activelyExecuting, definition.workflows);
}
function projectPreparedProgress(workflow, checkpoint, activelyExecuting = false, workflows = []) {
  const plan = workflowExecutionPlan({ workflow, workflows: workflowClosure(workflow, workflows) });
  const last = /* @__PURE__ */ new Map();
  for (const step of checkpoint.steps) {
    const scope = plan.scopes.get(step.stepId);
    if (!scope) throw new Error("Progress contains an unknown step");
    const internal = scope.path.length > 0 || scope.boundary === "enter";
    last.set(scope.rootStepId, internal ? { ...step, status: checkpoint.phase === "failed" ? "failed" : "in_flight", output: checkpoint.phase === "failed" ? step.output : "" } : step);
  }
  if (checkpoint.nextStepId && !plan.scopes.has(checkpoint.nextStepId)) throw new Error("Progress next step is absent");
  const targetId = checkpoint.nextStepId || checkpoint.steps[checkpoint.steps.length - 1]?.stepId;
  const target = plan.scopes.get(targetId)?.rootStepId;
  return {
    ...workflow,
    ...checkpoint.createdAt ? { lastRun: checkpoint.createdAt } : {},
    status: checkpoint.phase === "abandoned" ? "abandoned" : checkpoint.phase === "completed" ? "completed" : checkpoint.phase === "failed" ? "failed" : activelyExecuting ? "running" : "pending",
    currentStep: Math.max(0, workflow.steps.findIndex((step) => step.id === target)),
    runtimeExecution: { runId: checkpoint.runId, definitionHash: checkpoint.definitionHash, revision: checkpoint.revision, phase: checkpoint.phase, abandonment: checkpoint.abandonment, disposition: checkpoint.disposition, terminalUncertainty: checkpointUncertainties(checkpoint).length > 0, requiresReconciliation: checkpoint.phase === "in_flight" && !activelyExecuting },
    steps: workflow.steps.map((step) => {
      const observed = last.get(step.id);
      return { ...step, ...observed?.startedAt ? { lastRun: observed.startedAt } : {}, status: observed?.status === "in_flight" ? checkpoint.phase === "abandoned" ? "abandoned" : activelyExecuting ? "running" : "pending" : observed?.status || "pending", output: observed?.output || "" };
    })
  };
}
var init_workflow_progress = __esm({
  "workflow-progress.ts"() {
    init_execution_journal();
    init_workflow_definition();
    init_cooperative_json();
    init_workflow_nesting();
  }
});

// page-history-assessment.ts
function pageHistoryCheck(check, status, reason) {
  return { check, status, reason, nextAction: pageHistoryActions[reason] };
}
function validPageHistoryAssessment(value) {
  const semantics = {
    EVIDENCE_INVALID: [["evidence", "independence"], "blocked"],
    PAGE_IDENTITY_MISSING: [["page_identity"], "blocked"],
    PAGE_MAPPING_MISSING: [["page_mapping"], "blocked"],
    PAGE_MAPPING_INCONSISTENT: [["page_mapping"], "blocked"],
    INDEPENDENCE_UNPROVEN: [["independence"], "blocked"],
    DEPENDENCY_PRESENT: [["independence"], "blocked"],
    RESOURCE_CONFLICT: [["independence"], "blocked"],
    PROOF_UNAVAILABLE: [["independence"], "unavailable"],
    PROOF_VERIFIED: [["evidence", "independence"], "verified"],
    LOCAL_HISTORY: [["independence"], "not_applicable"],
    INVENTORY_INCOMPLETE: [["inventory"], "unavailable"],
    PENDING_WRITE: [["inventory"], "unavailable"]
  };
  const check = (item) => keys(item, ["check", "status", "reason", "nextAction"]) && Object.prototype.hasOwnProperty.call(pageHistoryActions, item.reason) && semantics[item.reason][0].includes(item.check) && semantics[item.reason][1] === item.status && item.nextAction === pageHistoryActions[item.reason];
  return keys(value, ["schemaVersion", "complete", "runs", "checks"]) && value.schemaVersion === 1 && typeof value.complete === "boolean" && Array.isArray(value.checks) && value.checks.length <= 4 && value.checks.every(check) && value.checks.every((item) => item.check === "inventory") && new Set(value.checks.map((item) => item.reason)).size === value.checks.length && Array.isArray(value.runs) && value.runs.length <= PAGE_HISTORY_RUN_LIMIT && value.runs.every((run2, index) => keys(run2, ["runId", "checks"]) && typeof run2.runId === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(run2.runId) && (index === 0 || value.runs[index - 1].runId < run2.runId) && Array.isArray(run2.checks) && run2.checks.length >= 1 && run2.checks.length <= 4 && run2.checks.every(check) && run2.checks.every((item) => item.check !== "inventory") && new Set(run2.checks.map((item) => item.check)).size === run2.checks.length) && (!value.complete || ![...value.checks, ...value.runs.flatMap((run2) => run2.checks)].some((item) => item.status === "unavailable" || item.reason === "EVIDENCE_INVALID"));
}
var PAGE_HISTORY_RUN_LIMIT, pageHistoryActions, keys;
var init_page_history_assessment = __esm({
  "page-history-assessment.ts"() {
    PAGE_HISTORY_RUN_LIMIT = 64;
    pageHistoryActions = {
      EVIDENCE_INVALID: "Preserve the evidence and inspect its integrity before any retry.",
      PAGE_IDENTITY_MISSING: "Preserve this unattributed run; missing Page identity is not independence.",
      PAGE_MAPPING_MISSING: "Preserve the original mapping evidence; do not fabricate a Page/run mapping.",
      PAGE_MAPPING_INCONSISTENT: "Inspect the inconsistent retained Page/run mapping; do not rewrite historical attribution.",
      INDEPENDENCE_UNPROVEN: "Inspect retained identity and resource evidence; do not bypass admission.",
      DEPENDENCY_PRESENT: "Inspect the retained dependency in its owning installation; do not release it.",
      RESOURCE_CONFLICT: "Choose independent resources; preserve the historical reservation.",
      PROOF_UNAVAILABLE: "Resolve the preceding evidence or identity checks before assessing independence.",
      PROOF_VERIFIED: "Retain the evidence; creation still requires all current owner and admission checks.",
      LOCAL_HISTORY: "Use normal execution inspection; this assessment grants no local recovery authority.",
      INVENTORY_INCOMPLETE: "Inspect the incomplete inventory before any history operation.",
      PENDING_WRITE: "Use the supported interrupted-write or update inspection procedure before retrying."
    };
    keys = (value, allowed) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => allowed.includes(key));
  }
});

// execution-idle.ts
function assertIdleJournals(runtime) {
  return assertJournals(runtime);
}
function inspectPageCreationHistory(runtime, settings, scope) {
  const result = { schemaVersion: 1, complete: true, runs: [], checks: [] };
  const incomplete = (reason) => {
    result.complete = false;
    if (!result.checks.some((check) => check.reason === reason)) result.checks.push(pageHistoryCheck("inventory", "unavailable", reason));
  };
  let names5;
  try {
    validateWorkPages(settings);
    const stat = fs16.lstatSync(runtime);
    if (!stat.isDirectory() || stat.isSymbolicLink() || pageResourcePath(runtime) !== path20.resolve(runtime)) throw new Error();
    names5 = fs16.readdirSync(runtime).sort();
  } catch {
    incomplete("INVENTORY_INCOMPLETE");
    return result;
  }
  if (names5.some((name) => name.endsWith(".tmp") || name.endsWith(".write-lock") || name === "update-pending.json")) incomplete("PENDING_WRITE");
  const journals = names5.filter((name) => /^[a-zA-Z0-9-]+\.json$/.test(name) && name !== "update-pending.json");
  if (journals.length > PAGE_HISTORY_RUN_LIMIT) incomplete("INVENTORY_INCOMPLETE");
  for (const name of journals.slice(0, PAGE_HISTORY_RUN_LIMIT)) {
    const runId2 = name.slice(0, -5), checks = [];
    if (runId2.length > 80) {
      incomplete("INVENTORY_INCOMPLETE");
      continue;
    }
    result.runs.push({ runId: runId2, checks });
    let state;
    try {
      if (fs16.lstatSync(path20.join(runtime, name)).size > 16 * 1024 * 1024) throw new Error();
      state = readExecutionCheckpoint(runtime, runId2);
    } catch {
      checks.push(pageHistoryCheck("evidence", "blocked", "EVIDENCE_INVALID"));
      result.complete = false;
      continue;
    }
    try {
      assertDispositionApplicable(runtime, state);
      checks.push(pageHistoryCheck("independence", "not_applicable", "LOCAL_HISTORY"));
      continue;
    } catch {
    }
    checks.push(pageHistoryCheck("evidence", "verified", "PROOF_VERIFIED"));
    const match = /^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
    const identity3 = !!match && match[1] !== "main" && match[1] !== scope.pageId;
    if (!identity3) checks.push(pageHistoryCheck("page_identity", "blocked", "PAGE_IDENTITY_MISSING"));
    const rows = settings.pageRuns?.filter((row) => row.runId === runId2) || [];
    const pages = match ? settings.workPages?.filter((page) => page.id === match[1]) || [] : [];
    const mapping = identity3 && pages.length === 1 && rows.length === 1 && rows[0].pageId === pages[0].id && rows[0].workflowId === state.workflowId && rows[0].sourceId === match[3] && rows[0].task === (match[2] === "task") && rows[0].revision === state.revision && rows[0].phase === state.phase;
    if (!mapping) checks.push(pageHistoryCheck(
      "page_mapping",
      "blocked",
      rows.length > 0 ? "PAGE_MAPPING_INCONSISTENT" : "PAGE_MAPPING_MISSING"
    ));
    if (!identity3 || !mapping) {
      checks.push(pageHistoryCheck("independence", "unavailable", "PROOF_UNAVAILABLE"));
      result.complete = false;
      continue;
    }
    try {
      assertForeignPageIndependent(runtime, state, settings, scope);
      checks.push(pageHistoryCheck("independence", "verified", "PROOF_VERIFIED"));
    } catch (error) {
      const reason = error instanceof PageHistoryError ? {
        PAGE_HISTORY_IDENTITY_UNPROVEN: "INDEPENDENCE_UNPROVEN",
        PAGE_HISTORY_DEPENDENCY: "DEPENDENCY_PRESENT",
        PAGE_HISTORY_RESOURCE_CONFLICT: "RESOURCE_CONFLICT",
        PAGE_HISTORY_EVIDENCE_INVALID: "EVIDENCE_INVALID"
      }[error.code] : "EVIDENCE_INVALID";
      checks.push(pageHistoryCheck("independence", "blocked", reason));
      if (reason === "EVIDENCE_INVALID") result.complete = false;
    }
  }
  return result;
}
function assertJournals(runtime, independent, foreign, permit) {
  assertNoPageHistoryRotation(runtime, permit);
  if (fs16.existsSync(path20.join(runtime, "update-pending.json"))) throw new Error("Incomplete plugin update requires recovery before execution");
  const checkpoints = /* @__PURE__ */ new Map();
  for (const name of fs16.readdirSync(runtime)) {
    if (name.endsWith(".tmp") || name.endsWith(".write-lock")) throw new Error("Unfinished execution write requires reconciliation");
    if (!/^[a-zA-Z0-9-]+\.json$/.test(name)) continue;
    let state;
    try {
      state = readExecutionCheckpoint(runtime, name.slice(0, -5));
    } catch (error) {
      if (foreign) throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");
      throw error;
    }
    try {
      assertDispositionApplicable(runtime, state);
    } catch (error) {
      if (!foreign) throw error;
      foreign(state);
      checkpoints.set(state.runId, state);
      continue;
    }
    if (state.phase === "abandoned" || state.disposition) {
      checkpoints.set(state.runId, state);
      continue;
    }
    if (!["completed", "failed"].includes(state.phase) || state.steps.some((step) => step.status === "in_flight" || step.approval || step.result?.cancelled || step.evaluations?.some((item) => item.status !== "completed"))) {
      if (!independent?.(state)) throw new Error("Unfinished execution or uncertain effect requires reconciliation");
    }
    checkpoints.set(state.runId, state);
  }
  return checkpoints;
}
function assertForeignPageIndependent(runtime, state, settings, scope) {
  const deny3 = () => {
    throw new PageHistoryError("PAGE_HISTORY_IDENTITY_UNPROVEN");
  };
  const match = /^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
  if (!scope.creating || !scope.repository || !scope.branch || !scope.pageId || !scope.vault || !match || match[1] === "main" || match[1] === scope.pageId) deny3();
  if (settings.workPages?.some((page2) => page2.id === scope.pageId) || settings.deletedWorkPages?.some((entry) => entry.page.id === scope.pageId)) deny3();
  const pages = settings.workPages?.filter((page2) => page2.id === match[1]) || [];
  const rows = settings.pageRuns?.filter((row2) => row2.runId === state.runId) || [];
  const page = pages[0], row = rows[0];
  if (pages.length !== 1 || rows.length !== 1 || row.pageId !== page.id || row.workflowId !== state.workflowId || row.sourceId !== match[3] || row.task !== (match[2] === "task") || row.revision !== state.revision || row.phase !== state.phase || page.kind !== "worktree" || !path20.isAbsolute(page.directory) || !page.repository || !path20.isAbsolute(page.repository) || !page.branch) deny3();
  const catalog = settings;
  const refers = (value) => !!value && typeof value === "object" && (value.runtimeExecution?.runId === state.runId || Array.isArray(value.steps) && value.steps.some(refers));
  if ([...catalog.tasks || [], ...catalog.workflows || []].some(refers) || page.worktreeRemoval?.status === "pending" || state.steps.some((step) => step.branch || step.approval || step.evaluations?.some((item) => item.status !== "completed"))) throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
  let requests;
  try {
    requests = readPageCreationRecords(runtime);
  } catch {
    throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");
  }
  const resolved = (record2) => record2.stage === "completed" || record2.stage === "blocked" && !record2.page && !record2.preparedEnvironment && !record2.registered && !record2.launchRunId || record2.stage === "created" && record2.registered === true && !record2.request.launch;
  if (requests.some((record2) => !resolved(record2) && (record2.waitForRuns.includes(state.runId) || record2.pageId !== scope.pageId)))
    throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
  let resource, repository, target, currentRepository;
  try {
    resource = pageResourcePath(page.directory);
    repository = pageResourcePath(page.repository);
    target = pageResourcePath(scope.directory);
    currentRepository = pageResourcePath(scope.repository);
  } catch {
    return deny3();
  }
  if (repository !== currentRepository || resource !== pageResourcePath(path20.join(repository, WORKTREE_FOLDER, page.id)) || target !== pageResourcePath(path20.join(currentRepository, WORKTREE_FOLDER, scope.pageId))) deny3();
  if (pageResourcesOverlap(resource, target) || page.branch === scope.branch)
    throw new PageHistoryError("PAGE_HISTORY_RESOURCE_CONFLICT");
  let snapshot, definition;
  try {
    const directory2 = path20.join(runtime, "page-definitions"), file = path20.join(directory2, state.runId + ".json");
    const parent = fs16.lstatSync(directory2), stat = fs16.lstatSync(file);
    if (!parent.isDirectory() || parent.isSymbolicLink() || !stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 16 * 1024 * 1024) throw new Error();
    snapshot = JSON.parse(fs16.readFileSync(file, "utf8"));
    const saved = snapshot.definition;
    definition = prepareWorkflowDefinition(saved.workflow, saved.tasks, { ...saved.settings, workflows: saved.workflows });
    if (saved.hash !== state.definitionHash || definition.hash !== state.definitionHash || snapshot.pageId !== page.id || snapshot.sourceId !== row.sourceId || snapshot.task !== row.task || definition.workflow.id !== state.workflowId || definition.workflow.workPage?.id !== page.id || snapshot.pageIdentity !== definition.workflow.workPage?.identity) throw new Error();
  } catch {
    throw new PageHistoryError("PAGE_HISTORY_EVIDENCE_INVALID");
  }
  const d = state.disposition, syntax = /^[a-zA-Z]:[\\/]|^\\\\/.test(d.vault) ? path20.win32 : path20.posix;
  const historical = definition.workflow.workPage.directory;
  const relative13 = typeof historical === "string" ? syntax.relative(d.vault, historical) : "..";
  if (!relative13 || syntax.isAbsolute(relative13) || relative13.split(syntax.sep).includes("..") || pageResourcePath(path20.join(scope.vault, ...relative13.split(syntax.sep))) !== resource) deny3();
  const repositoryRelative = path20.relative(scope.vault, currentRepository);
  if (path20.isAbsolute(repositoryRelative) || repositoryRelative.split(path20.sep).includes("..")) deny3();
  const historicalRepository = syntax.join(d.vault, ...repositoryRelative.split(path20.sep));
  if (syntax.normalize(historical) !== syntax.join(historicalRepository, WORKTREE_FOLDER, page.id)) deny3();
  const identity3 = [page.id, historical, page.kind, historicalRepository, page.branch];
  if (page.requirementId !== void 0 || page.requirementFile !== void 0)
    identity3.push({ requirementId: page.requirementId, requirementFile: page.requirementFile });
  if ((0, import_crypto18.createHash)("sha256").update(JSON.stringify(identity3)).digest("hex") !== snapshot.pageIdentity) deny3();
  const inside = (directory2) => {
    if (typeof directory2 !== "string" || !syntax.isAbsolute(directory2)) return false;
    const rel = syntax.relative(historical, directory2);
    return !syntax.isAbsolute(rel) && !rel.split(syntax.sep).includes("..");
  };
  const workflows = [definition.workflow, ...definition.workflows || []];
  const prefix = `@page:${page.id}:workflow:`;
  if (!inside(definition.settings.workingDirectory) || [...workflows, ...workflows.flatMap((item) => item.steps), ...definition.tasks].some((item) => item.branch || item.createBranch || item.handoffBranch || item.concurrency === "exclusive" || item.workingDirectory !== void 0 && !inside(item.workingDirectory)) || workflows.some((item) => item !== definition.workflow && !item.id.startsWith(prefix)) || definition.tasks.some((item) => !item.id.startsWith(prefix) || item.interactiveTerminal || item.taskKind === "cli") || workflows.some((item) => item.steps.some((step) => step.branch || step.createBranch)))
    throw new PageHistoryError("PAGE_HISTORY_DEPENDENCY");
}
function assertPageCreationIdle(runtime, settings, scope, permit) {
  if (permit && (scope.pageId !== permit.pageId || scope.directory !== permit.directory || scope.repository !== permit.repository || scope.branch !== permit.branch || scope.creating !== true))
    throw new Error("Continuation Page resource identity changed");
  assertNoPageHistoryRotation(runtime, permit);
  validateWorkPages(settings);
  const target = pageResourcePath(scope.directory);
  const checkpoints = assertJournals(runtime, (state) => {
    const match = /^@page:([a-zA-Z0-9-]{1,80}):(workflow|task):(.+)$/.exec(state.workflowId);
    if (!match) return false;
    const page = settings.workPages?.find((page2) => page2.id === match[1]);
    const history = settings.pageRuns?.filter((row) => row.runId === state.runId) || [];
    if (!page || history.some((row) => row.pageId !== page.id || row.workflowId !== state.workflowId) || state.steps.some((step) => step.branch)) return false;
    let resource;
    try {
      resource = pageResourcePath(page.directory);
    } catch {
      throw new PageDirectoryError("PAGE_DIRECTORY_UNAVAILABLE", page.id, page.directory, `Page "${page.name}" (${page.id}) has an unverifiable resource: ${page.directory}. Inspect its folder identity before preparing a Page.`);
    }
    if (pageResourcesOverlap(resource, target)) throw new PageDirectoryError("PAGE_EXECUTION_CONFLICT", page.id, page.directory, `Page "${page.name}" (${page.id}) has unfinished work in ${page.directory}. Wait for its execution or inspect its retained outcome; choose an independent folder for another Page.`);
    return true;
  }, (state) => assertForeignPageIndependent(runtime, state, settings, scope), permit);
  assertPageDirectoryAvailable(settings, scope.directory, scope.pageId);
  assertIdleCatalog(settings, checkpoints);
}
function assertIdleCatalog(settings, checkpoints) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid execution configuration");
  for (const kind of ["tasks", "workflows"]) {
    const entries = settings[kind] ?? [];
    if (!Array.isArray(entries)) throw new Error("Invalid execution catalog");
    for (const entry of entries) {
      if (!entry || typeof entry.id !== "string") throw new Error("Invalid execution entry");
      if (entry.status === "running" || entry.pendingCodexApproval) throw new Error("Active execution requires reconciliation");
      const legacy = entry.legacyExecution;
      if (legacy && (legacy.stopState || (kind === "tasks" ? !Number.isFinite(Date.parse(legacy.finishedAt)) || !["pending", "completed", "failed"].includes(entry.status) : entry.status !== "completed" || !Array.isArray(entry.steps) || entry.steps.some((step) => step.status === "running")))) {
        throw new Error("Legacy execution outcome is unconfirmed");
      }
      const binding = entry.runtimeExecution;
      if (!binding) continue;
      const checkpoint = checkpoints.get(binding.runId);
      if (!checkpoint) throw new Error("Execution binding requires reconciliation");
      validateProgressBinding({ id: kind === "workflows" ? entry.id : binding.workflowId, runtimeExecution: binding }, checkpoint, binding.runId);
      if (checkpoint.abandonment) {
        const d = checkpoint.abandonment;
        if (kind === "tasks" && checkpoint.workflowId.startsWith("@task:") && checkpoint.workflowId !== `@task:${entry.id}`) throw new Error("Abandonment standalone task identity mismatch");
        const prior = binding.revision === d.previousRevision && binding.phase === d.previousPhase;
        const projected = binding.revision === checkpoint.revision && binding.phase === "abandoned" && !binding.requiresReconciliation;
        if (binding.definitionHash !== checkpoint.definitionHash || !prior && !projected) throw new Error("Abandonment binding phase, hash or revision mismatch");
        if (kind === "tasks" || binding.stepId !== void 0 || binding.stepIndex !== void 0) {
          const index = binding.stepIndex;
          const unstartedTask = kind === "tasks" && checkpoint.workflowId === `@task:${entry.id}` && checkpoint.steps.length === 0 && d.previousPhase === "ready" && binding.stepId === "task" && d.previousNextStepId === "task" && (index === void 0 || index === -1);
          if (!unstartedTask && (typeof binding.stepId !== "string" || !checkpoint.steps.some((step) => step.stepId === binding.stepId) || index !== void 0 && (!Number.isSafeInteger(index) || index < 0 || checkpoint.steps[index]?.stepId !== binding.stepId))) {
            throw new Error("Abandonment binding step or index mismatch");
          }
        }
      } else if (binding.requiresReconciliation && !checkpoint.disposition) throw new Error("Execution binding requires reconciliation");
      if (kind === "tasks" && checkpoint.workflowId !== `@task:${entry.id}` && !checkpoint.steps.some((step) => step.stepId === binding.stepId)) {
        throw new Error("Bound task step is absent from its journal");
      }
    }
  }
}
var fs16, path20, import_crypto18;
var init_execution_idle = __esm({
  "execution-idle.ts"() {
    fs16 = __toESM(require("fs"));
    init_page_history_barrier();
    path20 = __toESM(require("path"));
    import_crypto18 = require("crypto");
    init_execution_journal();
    init_workflow_progress();
    init_cooperative_json();
    init_settings_writer();
    init_workflow_definition();
    init_page_creation();
    init_page_history_assessment();
    init_page_creation();
    init_work_pages();
  }
});

// page-history-review.ts
function validPageHistoryReviewRequest(value) {
  return !!(keys2(value, ["requestId", "selectedRunIds"]) && typeof value.requestId === "string" && id.test(value.requestId) && Array.isArray(value.selectedRunIds) && value.selectedRunIds.length > 0 && value.selectedRunIds.length <= 128 && value.selectedRunIds.every((item) => typeof item === "string" && runId.test(item)) && new Set(value.selectedRunIds).size === value.selectedRunIds.length);
}
function validPageHistoryReviewResult(value, request) {
  if (!value || value.schemaVersion !== 1 || value.authorizesCreation !== false || value.applyAvailable !== false || value.sourceRequestId !== request.requestId) return false;
  if (value.status === "blocked") return keys2(value, ["schemaVersion", "authorizesCreation", "applyAvailable", "sourceRequestId", "status", "reason", "nextAction"]) && reasons2.includes(value.reason) && value.nextAction === nextAction;
  return value.status === "reviewed" && keys2(value, [
    "schemaVersion",
    "authorizesCreation",
    "applyAvailable",
    "sourceRequestId",
    "status",
    "reviewHash",
    "pageId",
    "selectedRunIds",
    "closureRunIds",
    "sourceHash",
    "settingsHash",
    "evidenceHash",
    "operationalHash",
    "unknownEffectsPreserved"
  ]) && value.unknownEffectsPreserved === true && /^[a-f0-9-]{36}$/.test(value.pageId) && ["reviewHash", "sourceHash", "settingsHash", "evidenceHash", "operationalHash"].every((key) => typeof value[key] === "string" && sha3.test(value[key])) && JSON.stringify(value.selectedRunIds) === JSON.stringify([...request.selectedRunIds].sort()) && Array.isArray(value.closureRunIds) && value.closureRunIds.length <= 512 && value.closureRunIds.every((item) => typeof item === "string" && runId.test(item)) && JSON.stringify(value.closureRunIds) === JSON.stringify([...new Set(value.closureRunIds)].sort()) && value.selectedRunIds.every((item) => value.closureRunIds.includes(item));
}
async function reviewPageHistory(owner, request) {
  const base = { schemaVersion: 1, authorizesCreation: false, applyAvailable: false, sourceRequestId: request?.requestId };
  try {
    if (!validPageHistoryReviewRequest(request)) deny2("ROTATION_REQUEST_INVALID");
    const captured = captureJsonStructure(owner.settings), settings = cloneCapturedJson(captured);
    const persisted = [];
    const check = () => {
      try {
        owner.assertCurrent();
      } catch {
        deny2("ROTATION_OWNER_CHANGED");
      }
      if (!matchesJsonStructure(owner.settings, captured)) deny2("ROTATION_OBSERVATION_CHANGED");
      for (const { file, stat } of persisted) {
        const now = fs17.lstatSync(file);
        if (now.dev !== stat.dev || now.ino !== stat.ino || now.mode !== stat.mode || now.nlink !== stat.nlink || now.size !== stat.size || now.mtimeMs !== stat.mtimeMs || now.ctimeMs !== stat.ctimeMs)
          deny2("ROTATION_OBSERVATION_CHANGED");
      }
    };
    check();
    const location = resolveInstalledWorkflowLocation(owner.vault, owner.installationDirectory), runtime = location.runtimeDirectory;
    for (const file of [location.installationDirectory, location.configurationFile]) {
      const stat = fs17.lstatSync(file);
      if (stat.isSymbolicLink() || (file === location.configurationFile ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory()))
        deny2("ROTATION_EVIDENCE_INVALID");
      persisted.push({ file, stat });
    }
    const source = await inspectPageHistorySource(location.vault, request.requestId, { installationDirectory: location.installationDirectory, assertCurrent: check });
    check();
    if (source.status !== "verified_pre_git") throw new ReviewBlocked("ROTATION_SOURCE_UNVERIFIED");
    const selected = [...request.selectedRunIds].sort();
    const evidence = await observePageHistoryRotationEvidence(runtime, selected, check, settings);
    check();
    const closure = new Set(evidence.closureRunIds);
    const references = (value) => {
      const strings = captureJsonStructure(value).strings;
      if (strings.some((text3) => [...closure].some((identity3) => text3.includes(identity3)))) deny2("ROTATION_LOCAL_REFERENCE");
    };
    references(settings);
    validateWorkPages(settings);
    if (settings.pageTerminalClaims?.length) deny2("ROTATION_LOCAL_ACTIVITY");
    for (const state of evidence.states.values()) {
      if (state.steps.some((step) => step.branch || step.approval)) deny2("ROTATION_RESOURCE_CONFLICT");
      if (!closure.has(state.runId)) {
        if (state.phase !== "completed" || state.disposition || state.abandonment || checkpointUncertainties(state).length) deny2("ROTATION_LOCAL_ACTIVITY");
        references(state);
      }
    }
    try {
      assertIdleCatalog(settings, evidence.states);
    } catch {
      deny2("ROTATION_LOCAL_ACTIVITY");
    }
    const records = readPageCreationRecords(runtime), original = records.find((record2) => record2.requestId === request.requestId);
    for (const record2 of records) references(record2);
    const directory2 = path21.join(original.request.repository, WORKTREE_FOLDER, original.pageId);
    const resources2 = { ...settings, workPages: [...settings.workPages || [], ...(settings.deletedWorkPages || []).map((entry) => entry.page)] };
    try {
      assertPageDirectoryAvailable(resources2, directory2);
      await assertPageBranchAvailable(resources2, original.request.repository, original.request.branch);
    } catch {
      deny2("ROTATION_RESOURCE_CONFLICT");
    }
    check();
    const operational2 = await observeOperational(runtime, owner.ownerToken, evidence.states, check);
    const settingsHash = await hashJsonCooperatively(settings);
    check();
    const finalSource = await inspectPageHistorySource(location.vault, request.requestId, { installationDirectory: location.installationDirectory, assertCurrent: check });
    check();
    if (finalSource.status !== "verified_pre_git" || JSON.stringify(finalSource.proof) !== JSON.stringify(source.proof) || source.proof.evidenceHash !== evidence.evidenceHash) deny2("ROTATION_OBSERVATION_CHANGED");
    const finalOperational = await observeOperational(runtime, owner.ownerToken, evidence.states, check);
    if (finalOperational.hash !== operational2.hash) deny2("ROTATION_OBSERVATION_CHANGED");
    operational2.assertUnchanged();
    finalOperational.assertUnchanged();
    evidence.assertUnchanged();
    check();
    const { journalsHash: _journals, evidenceHash: _evidence, ...stableSource } = source.proof;
    const sourceHash = await hashJsonCooperatively(stableSource);
    const evidenceHash = await hashJsonCooperatively([evidence.contentHash, evidence.runs, evidence.catalogHash]);
    const binding = {
      sourceHash,
      settingsHash,
      evidenceHash,
      operationalHash: operational2.hash,
      selectedRunIds: selected,
      closureRunIds: evidence.closureRunIds,
      pageId: source.proof.pageId
    };
    const reviewHash2 = await hashJsonCooperatively(binding);
    operational2.assertUnchanged();
    finalOperational.assertUnchanged();
    evidence.assertUnchanged();
    check();
    return { ...base, status: "reviewed", ...binding, reviewHash: reviewHash2, unknownEffectsPreserved: true };
  } catch (error) {
    const reason = error instanceof ReviewBlocked ? error.reason : reasons2.includes(error?.reason) ? error.reason : "ROTATION_EVIDENCE_INVALID";
    return { ...base, status: "blocked", reason, nextAction };
  }
}
async function observeOperational(runtime, ownerToken, states, check) {
  const rows = [], observed = [];
  let entries = 0, total = 0;
  const remember = async (file, directory2 = false) => {
    check();
    const stat = await fs17.promises.lstat(file);
    if (stat.isSymbolicLink() || (directory2 ? !stat.isDirectory() || await fs17.promises.realpath(file) !== file : !stat.isFile() || stat.nlink !== 1 || stat.size > 524288)) deny2("ROTATION_INVENTORY_INCOMPLETE");
    observed.push({ file, stat });
    check();
    return stat;
  };
  const names5 = async (directory2) => {
    await remember(directory2, true);
    const result = [], handle = await fs17.promises.opendir(directory2);
    try {
      for (; ; ) {
        const entry = await handle.read();
        if (!entry) break;
        if (++entries > 1024) deny2("ROTATION_INVENTORY_INCOMPLETE");
        result.push(entry.name);
        check();
      }
    } finally {
      await handle.close();
    }
    return result.sort();
  };
  const json = async (file) => {
    const stat = await remember(file);
    total += stat.size;
    if (total > 8 * 1024 * 1024) deny2("ROTATION_INVENTORY_INCOMPLETE");
    const handle = await fs17.promises.open(file, fs17.constants.O_RDONLY | (fs17.constants.O_NOFOLLOW || 0));
    let bytes;
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size || opened.mtimeMs !== stat.mtimeMs || opened.ctimeMs !== stat.ctimeMs)
        deny2("ROTATION_OBSERVATION_CHANGED");
      bytes = Buffer.alloc(stat.size);
      let offset = 0;
      while (offset < bytes.length) {
        check();
        const read4 = await handle.read(bytes, offset, Math.min(65536, bytes.length - offset), offset);
        if (!read4.bytesRead) deny2("ROTATION_OBSERVATION_CHANGED");
        offset += read4.bytesRead;
      }
    } finally {
      await handle.close();
    }
    check();
    const hash4 = (0, import_crypto19.createHash)("sha256").update(bytes).digest("hex");
    rows.push([path21.relative(runtime, file), hash4]);
    try {
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      return deny2("ROTATION_INVENTORY_INCOMPLETE");
    }
  };
  for (const name of await names5(runtime)) {
    const file = path21.join(runtime, name);
    if (name === "execution.lock") continue;
    if (name === "page-requests" || name === "page-definitions" || /^[a-zA-Z0-9-]+(?:\.stop)?\.json$/.test(name) || /^(disposition|abandonment)-[a-zA-Z0-9-]+\.snapshot$/.test(name)) continue;
    if (/^plugin-observation-[a-f0-9-]{36}\.proof$/.test(name)) {
      const proof = await json(file);
      if (!keys2(proof, ["schemaVersion", "token", "journalHash"]) || proof.schemaVersion !== 1 || name !== `plugin-observation-${proof.token}.proof` || !sha3.test(proof.journalHash)) deny2("ROTATION_INVENTORY_INCOMPLETE");
    } else if (name === "timings") {
      for (const child of await names5(file)) {
        if (!/^timing-[a-f0-9-]{36}\.json$/.test(child)) deny2("ROTATION_INVENTORY_INCOMPLETE");
        const timing = await json(path21.join(file, child));
        if (timing.schemaVersion !== 1 || child !== `timing-${timing.attemptId}.json` || timing.finished !== true || !Number.isFinite(timing.startedAt) || !Number.isFinite(timing.updatedAt) || timing.runId !== void 0 && !states.has(timing.runId) || !timing.phases || typeof timing.phases !== "object" || !Array.isArray(timing.spans) || Object.values(timing.phases).some((metric) => !metric || metric.active !== 0) || timing.spans.some((span) => !span || span.active !== false)) deny2("ROTATION_LOCAL_ACTIVITY");
      }
    } else if (/^cli-[a-f0-9-]{36}$/.test(name)) {
      if (name === `cli-${ownerToken}`) continue;
      if ((await names5(file)).length) deny2("ROTATION_INVENTORY_INCOMPLETE");
    } else deny2("ROTATION_INVENTORY_INCOMPLETE");
  }
  const assertUnchanged = () => {
    check();
    for (const { file, stat } of observed) {
      const now = fs17.lstatSync(file);
      if (now.dev !== stat.dev || now.ino !== stat.ino || now.mode !== stat.mode || now.nlink !== stat.nlink || now.size !== stat.size || now.mtimeMs !== stat.mtimeMs || now.ctimeMs !== stat.ctimeMs) deny2("ROTATION_OBSERVATION_CHANGED");
    }
  };
  assertUnchanged();
  return { hash: await hashJsonCooperatively(rows), assertUnchanged };
}
var path21, fs17, import_crypto19, id, runId, sha3, reasons2, nextAction, ReviewBlocked, deny2, keys2;
var init_page_history_review = __esm({
  "page-history-review.ts"() {
    path21 = __toESM(require("path"));
    fs17 = __toESM(require("fs"));
    import_crypto19 = require("crypto");
    init_cooperative_json();
    init_installed_workflow_location();
    init_page_history_source();
    init_page_history_semantics();
    init_page_creation();
    init_execution_idle();
    init_execution_journal();
    init_work_pages();
    id = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
    runId = /^[a-zA-Z0-9-]{1,256}$/;
    sha3 = /^[a-f0-9]{64}$/;
    reasons2 = [
      "ROTATION_REQUEST_INVALID",
      "ROTATION_OWNER_CHANGED",
      "ROTATION_SOURCE_UNVERIFIED",
      "ROTATION_EVIDENCE_INVALID",
      "ROTATION_LOCAL_REFERENCE",
      "ROTATION_LOCAL_ACTIVITY",
      "ROTATION_RESOURCE_CONFLICT",
      "ROTATION_INVENTORY_INCOMPLETE",
      "ROTATION_OBSERVATION_CHANGED",
      "ROTATION_DEFINITION_AMBIGUOUS",
      "ROTATION_DEFINITION_CHANGED",
      "ROTATION_DEFINITION_PRESENT",
      "ROTATION_STREAM_CHANGED",
      "ROTATION_SUCCESSOR_UNRESOLVED"
    ];
    nextAction = "Preserve the original request and history. Resolve the reported local condition, then repeat owner-managed review; no rotation or creation is authorized.";
    ReviewBlocked = class extends Error {
      constructor(reason) {
        super(reason);
        this.reason = reason;
      }
    };
    deny2 = (reason) => {
      throw new ReviewBlocked(reason);
    };
    keys2 = (value, allowed) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => allowed.includes(key));
  }
});

// task-edit.ts
var import_crypto2 = require("crypto");

// workflow-edit.ts
var import_crypto = require("crypto");
var WORKFLOW_EDIT_MAX_CHANGES_BYTES = 2 * 1024 * 1024;
var WORKFLOW_EDIT_MAX_REQUEST_BYTES = WORKFLOW_EDIT_MAX_CHANGES_BYTES + 16 * 1024;
var WORKFLOW_EDIT_MAX_PATCH_BYTES = 3 * 1024 * 1024;
function workflowEditSizeError(value) {
  if (value?.changes === void 0) return void 0;
  const bytes = Buffer.byteLength(JSON.stringify(value.changes), "utf8");
  return bytes > WORKFLOW_EDIT_MAX_CHANGES_BYTES ? `Workflow edit changes size ${bytes} exceeds maximum ${WORKFLOW_EDIT_MAX_CHANGES_BYTES} UTF-8 bytes` : void 0;
}
var object = (value) => value && typeof value === "object" && !Array.isArray(value);
var only = (value, keys3) => object(value) && Object.keys(value).every((key) => keys3.includes(key));
function validWorkflowEdit(value) {
  if (!object(value) || value.command !== "edit-workflow" || typeof value.workflowId !== "string" || !value.workflowId.length || value.workflowId.length > 256 || /[\0\r\n]/.test(value.workflowId) || typeof value.expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(value.expectedHash) || value.taskId !== void 0 || value.runId !== void 0) return false;
  const c = value.changes;
  if (!only(c, ["name", "description", "stepChanges"]) || !Object.keys(c).length) return false;
  if (["name", "description"].some((key) => c[key] !== void 0 && typeof c[key] !== "string")) return false;
  if (c.name !== void 0 && !c.name.trim()) return false;
  if (c.stepChanges !== void 0) {
    if (!Array.isArray(c.stepChanges) || !c.stepChanges.length || c.stepChanges.length > 1e3) return false;
    const ids = /* @__PURE__ */ new Set();
    for (const step of c.stepChanges) {
      if (!only(step, ["id", "name", "code", "evaluatePrompt"]) || typeof step.id !== "string" || !step.id || ids.has(step.id) || Object.keys(step).length < 2) return false;
      if (["name", "code", "evaluatePrompt"].some((key) => step[key] !== void 0 && typeof step[key] !== "string")) return false;
      ids.add(step.id);
    }
  }
  return !workflowEditSizeError(value);
}
function workflowEditDefinition(workflow) {
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    steps: (workflow.steps || []).map((step) => ({ id: step.id, name: step.name, code: step.code, evaluatePrompt: step.evaluatePrompt }))
  };
}
function workflowEditHash(workflow) {
  return (0, import_crypto.createHash)("sha256").update(JSON.stringify(workflowEditDefinition(workflow))).digest("hex");
}

// task-edit.ts
function validTaskEdit(value) {
  if (!value || value.command !== "edit-task" || typeof value.taskId !== "string" || !value.taskId.length || value.taskId.length > 256 || /[\0\r\n]/.test(value.taskId) || typeof value.expectedHash !== "string" || !/^[a-f0-9]{64}$/.test(value.expectedHash) || ["workflowId", "runId", "stepId", "pageId"].some((key) => value[key] !== void 0)) return false;
  const c = value.changes;
  return !!c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).length > 0 && Object.keys(c).every((key) => ["name", "prompt"].includes(key) && typeof c[key] === "string") && (c.name === void 0 || !!c.name.trim()) && !workflowEditSizeError(value);
}
function taskEditDefinition(task) {
  return { id: task.id, name: task.name, prompt: task.prompt };
}
function taskEditHash(task) {
  return (0, import_crypto2.createHash)("sha256").update(JSON.stringify(taskEditDefinition(task))).digest("hex");
}

// workflow-sharing-service.ts
var path = __toESM(require("path"));

// workflow-sharing.ts
init_workflow_nesting();
init_workflow_routing();
var MAX_BYTES = 16 * 1024 * 1024;
var TASK_FIELDS = "name area taskKind cliProvider prompt code codeLang codeInputVar codeOutputVar codeAllowVault codeAllowFiles codeAllowTerminal copilotAllowAllTools requiresAutoOCSecrets useRalphLoop interactiveTerminal concurrency".split(" ");
var WORKFLOW_FIELDS = "name area description handoffBranch handoffOutput concurrency requiresAutoOCSecrets".split(" ");
var STEP_FIELDS = "id name area stepKind taskId workflowId transitionMode evaluatePrompt forceContinue delayValue delayUnit code codeLang codeInputVar codeOutputVar codeAllowVault codeAllowFiles codeAllowTerminal requiresAutoOCSecrets disabled position".split(" ");
var EDGE_FIELDS = "toStepId mode evaluatePrompt condition conditionLang forceContinue".split(" ");
var RIGHTS = "codeAllowVault codeAllowFiles codeAllowTerminal copilotAllowAllTools requiresAutoOCSecrets handoffBranch interactiveTerminal".split(" ");

// workflow-sharing-service.ts
var fields = { status: [], connect: ["directory", "projectName", "allowPush"], publish: ["bundleId", "workflowIds", "taskIds", "name", "note", "expectedParent"], review: ["bundleId", "revision", "hash", "mapping"], apply: ["bundleId", "revision", "hash", "mapping", "reviewHash", "replaceLocal", "acceptPermissions"], distribute: ["bundleId", "revision", "hash", "targets", "replaceLocal"] };
var isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function validSharingCommand(v) {
  const r = v?.request, allowed = fields[r?.action];
  if (v?.command !== "share-workflows" || !isObject(r) || !allowed || Object.keys(r).some((k) => k !== "action" && !allowed.includes(k)) || ["workflowId", "taskId", "pageId", "stepId", "runId"].some((k) => v[k] !== void 0)) return false;
  if (Buffer.byteLength(JSON.stringify(r)) > 48e3) return false;
  if (r.action === "status") return true;
  if (r.action === "connect") return typeof r.directory === "string" && path.isAbsolute(r.directory) && typeof r.projectName === "string" && r.projectName.trim().length > 0 && r.projectName.length <= 200 && typeof r.allowPush === "boolean";
  const hash4 = (s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s), id2 = (s) => typeof s === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
  if (r.action === "publish") return (r.bundleId === void 0 || id2(r.bundleId)) && (r.expectedParent === null || hash4(r.expectedParent)) && typeof r.name === "string" && !!r.name.trim() && r.name.length <= 200 && typeof r.note === "string" && !!r.note.trim() && r.note.length <= 2e3 && [r.workflowIds, r.taskIds].every((a) => Array.isArray(a) && a.length <= 1e3 && a.every((s) => typeof s === "string" && !!s && s.length <= 256));
  if (!id2(r.bundleId) || !Number.isSafeInteger(r.revision) || r.revision < 1 || !hash4(r.hash)) return false;
  if (r.action === "distribute") return typeof r.replaceLocal === "boolean" && Array.isArray(r.targets) && r.targets.length > 0 && r.targets.length <= 100 && new Set(r.targets.map((t) => t.projectId)).size === r.targets.length && r.targets.every((t) => isObject(t) && Object.keys(t).every((k) => ["projectId", "localHash"].includes(k)) && id2(t.projectId) && hash4(t.localHash));
  if (r.mapping !== void 0 && (!isObject(r.mapping) || Object.keys(r.mapping).length > 1e3 || !Object.entries(r.mapping).every(([k, val]) => /^(task|workflow):[a-f0-9-]{36}$/.test(k) && typeof val === "string" && val.length > 0 && val.length <= 256))) return false;
  return r.action === "review" || hash4(r.reviewHash) && typeof r.replaceLocal === "boolean" && typeof r.acceptPermissions === "boolean";
}

// page-archive-contract.ts
init_page_history_review();
var import_crypto20 = require("crypto");
function validArchiveDecision(action, q) {
  return ["plan-page-archive", "apply-page-archive", "recover-page-archive"].includes(action) && q && typeof q === "object" && Object.keys(q).every((k) => ["requestId", "selectedRunIds", "reviewHash", ...action === "plan-page-archive" ? [] : ["planHash"]].includes(k)) && validPageHistoryReviewRequest({ requestId: q.requestId, selectedRunIds: q.selectedRunIds }) && typeof q.reviewHash === "string" && /^[a-f0-9]{64}$/.test(q.reviewHash) && (action === "plan-page-archive" || typeof q.planHash === "string" && /^[a-f0-9]{64}$/.test(q.planHash));
}
function validArchiveResult(cmd, r) {
  if (cmd.action === "plan-page-archive") return r?.status === "planned" && r.requestId === cmd.request.requestId && r.reviewHash === cmd.request.reviewHash && /^[a-f0-9]{64}$/.test(r.planHash) && r.unknownEffectsPreserved === true;
  return r?.requestId === "continue-" + (0, import_crypto20.createHash)("sha256").update(cmd.request.requestId).digest("hex") && r.pageId === cmd.request.reviewHash.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") && typeof r.created === "boolean";
}

// execution-presentation.ts
function executionPresentation(workflow, taskId) {
  if (workflow.name !== void 0 && typeof workflow.name !== "string" || taskId !== void 0 && workflow.id !== `@task:${taskId}`) {
    throw new Error("Invalid execution presentation identity");
  }
  const presentation = {
    ...typeof workflow.name === "string" ? { workflowName: workflow.name } : {},
    executionKind: taskId === void 0 ? "workflow" : "task",
    ...workflow.isolatedCodeStep !== void 0 ? { stepId: workflow.isolatedCodeStep } : {}
  };
  presentationFields(presentation);
  return presentation;
}
function presentationFields(value) {
  if (value.workflowName === void 0 && value.executionKind === void 0 && value.stepId === void 0) return {};
  if (value.workflowName !== void 0 && typeof value.workflowName !== "string" || !["workflow", "task"].includes(value.executionKind)) {
    throw new Error("Invalid execution presentation metadata");
  }
  if (value.stepId !== void 0 && (value.executionKind !== "workflow" || typeof value.stepId !== "string" || !value.stepId || value.stepId.length > 256 || /[\0\r\n]/.test(value.stepId))) throw new Error("Invalid code step presentation identity");
  return {
    ...value.workflowName !== void 0 ? { workflowName: value.workflowName } : {},
    executionKind: value.executionKind,
    ...value.stepId !== void 0 ? { stepId: value.stepId } : {}
  };
}

// cli-plugin-requests.ts
var fs20 = __toESM(require("fs"));
var path24 = __toESM(require("path"));
var import_crypto21 = require("crypto");
var import_perf_hooks5 = require("perf_hooks");
var import_timers6 = require("timers");
init_execution_lease();
init_execution_journal();

// execution-coordinator.ts
init_page_history_barrier();
var fs18 = __toESM(require("fs"));
var path22 = __toESM(require("path"));
var import_child_process4 = require("child_process");
init_path_identity();
init_execution_journal();
init_execution_concurrency_settings();
init_workspace_conflicts();
init_execution_concurrency_settings();
var admissionDiagnostics = /* @__PURE__ */ new Set([
  "A shared workflow is already executing",
  "A shared workflow is already executing; definition is already starting",
  "A shared workflow is already executing; definition or referenced task is reserved",
  "Execution outcome requires continuation or reconciliation; reservation retained",
  "Exclusive execution must finish before shared execution",
  "Execution resource is occupied (workspace or Git repository)",
  "Page history observation is in progress; wait before starting execution",
  "Page history rotation requires inspection and recovery before starting or changing work",
  "Concurrent execution limit reached (2)",
  "Catalog has unresolved running activity; verify its owner before execution"
]);
function executionAdmissionDiagnostic(error) {
  if (error?.name === "DisabledExecutionError") return "Selected task, workflow or step is disabled. Inspect list/status and enable it in AutoOC before running.";
  const message = error?.message;
  return typeof message === "string" && (admissionDiagnostics.has(message) || /^Concurrent execution limit reached \([1-9][0-9]{0,15}\)$/.test(message)) ? message : void 0;
}
function resources(definition, vault, workspace) {
  const { workflow, tasks, settings } = definition;
  const workflows = [workflow, ...definition.workflows || []];
  for (const item of [...workflows, ...tasks]) validateConcurrency(item);
  const standalone = workflow.id.startsWith("@task:");
  const policy = (standalone ? tasks[0]?.concurrency : workflow.concurrency) ?? concurrencySettings(definition.admissionSettings || {}).defaultConcurrency;
  const result = { exclusive: policy === "exclusive" || workflows.some((w) => !!w.handoffBranch || w.concurrency === "exclusive"), sharedWorkspace: policy === "parallel" && !workflows.some((w) => w.concurrency === "independent"), tasks: new Set(tasks.map((t) => t.id)), workflows: new Set(workflows.map((w) => w.id)), directories: [], repositories: /* @__PURE__ */ new Set() };
  if (workspace) {
    result.workspace = workspace;
    result.sharedWorkspace = false;
    result.directories.push(physicalPath(workspace.directory));
  }
  for (const item of [...workflows.flatMap((w) => w.steps).filter((s) => s.stepKind === "code"), ...tasks]) {
    if (item.branch || workflow.handoffBranch) result.exclusive = true;
    if (item.interactiveTerminal || item.taskKind === void 0 && item.stepKind !== "code" && settings.defaultInteractiveTerminal) result.exclusive = true;
    if (item.stepKind === "code" || item.taskKind === "code") {
      if (!workspace && (item.codeAllowVault || item.codeAllowFiles || item.codeAllowTerminal)) result.directories.push(physicalPath(vault));
      if (!workspace && !result.sharedWorkspace && (item.codeAllowVault || item.codeAllowFiles || item.codeAllowTerminal)) result.exclusive = true;
      continue;
    }
    const directory2 = physicalPath(item.workingDirectory || settings.workingDirectory || vault);
    result.directories.push(directory2);
    let parent = directory2, gitRoot;
    for (; ; ) {
      if (fs18.existsSync(path22.join(parent, ".git"))) {
        gitRoot = parent;
        break;
      }
      const next = path22.dirname(parent);
      if (next === parent) break;
      parent = next;
    }
    if (gitRoot) {
      const common = (0, import_child_process4.execFileSync)("git", ["-c", `safe.directory=${gitRoot.replace(/\\/g, "/")}`, "rev-parse", "--git-common-dir"], { cwd: gitRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true }).trim();
      result.repositories.add(physicalPath(path22.resolve(gitRoot, common)));
    }
  }
  if (!workspace && workflows.some((w) => w.steps.some((s) => s.transitionMode === "eval" || s.transitions?.some((t) => t.mode === "eval")))) {
    result.directories.push(physicalPath(vault));
    if (!result.sharedWorkspace) result.exclusive = true;
  }
  return result;
}
function canShareWorkspace(a, b) {
  return !a.exclusive && !b.exclusive && a.sharedWorkspace && b.sharedWorkspace;
}
var coordinators = /* @__PURE__ */ new WeakMap();
function executionCoordinator(lease) {
  let value = coordinators.get(lease);
  if (!value) {
    value = new ExecutionCoordinator(lease);
    coordinators.set(lease, value);
  }
  return value;
}
var ExecutionAdmission = class {
  constructor(coordinator, definition, resources2, vault) {
    this.coordinator = coordinator;
    this.definition = definition;
    this.resources = resources2;
    this.vault = vault;
    this.advancing = true;
    this.confirmedTerminal = false;
  }
  assertOwned(lease, definition) {
    this.coordinator.assertOwned(this, lease);
    if (this.definition.hash !== definition.hash) throw new Error("Admission definition changed");
    const current = resources(definition, this.vault, this.resources.workspace);
    if (JSON.stringify(current.directories) !== JSON.stringify(this.resources.directories) || JSON.stringify([...current.repositories]) !== JSON.stringify([...this.resources.repositories])) throw new Error("Execution resource identity changed; reservation retained");
  }
  bind(checkpoint) {
    this.assertOwned(this.coordinator.lease, this.definition);
    if (checkpoint.workflowId !== this.definition.workflow.id || checkpoint.definitionHash !== this.definition.hash || this.runId && this.runId !== checkpoint.runId) throw new Error("Admission checkpoint identity changed");
    this.runId = checkpoint.runId;
  }
  knows(runId2) {
    return this.coordinator.knows(runId2);
  }
  permitsPending(checkpoint) {
    return this.coordinator.permitsPending(this, checkpoint);
  }
  confirm(checkpoint) {
    this.bind(checkpoint);
    this.confirmedTerminal = ["completed", "failed", "abandoned"].includes(checkpoint.phase) && !checkpointUncertainties(checkpoint).length;
  }
  finish() {
    this.coordinator.finish(this);
  }
};
var ExecutionCoordinator = class {
  constructor(lease) {
    this.lease = lease;
    this.sessions = /* @__PURE__ */ new Set();
  }
  /** Internal observation only: no historical claim is released or classified here. */
  reserveHistoryObservation() {
    this.lease.assertOwned();
    if (this.historyObservation) throw new Error("Page history observation is already reserved");
    if (this.sessions.size) throw new Error("Execution reservation prevents Page history observation");
    const token = Symbol();
    this.historyObservation = token;
    return {
      assertCurrent: () => {
        this.lease.assertOwned();
        if (this.historyObservation !== token || this.sessions.size) throw new Error("Page history observation reservation changed");
      },
      release: () => {
        if (this.historyObservation === token) this.historyObservation = void 0;
      }
    };
  }
  assertOwned(session, lease) {
    lease.assertOwned();
    assertNoPageHistoryRotation(lease.directory);
    if (lease !== this.lease || !this.sessions.has(session) || !session.advancing) throw new Error("Execution admission is not owned");
  }
  knows(runId2) {
    return [...this.sessions].some((s) => s.runId === runId2 && s.advancing);
  }
  permitsPending(admission, checkpoint) {
    this.assertOwned(admission, this.lease);
    const known = [...this.sessions].find((s) => s.runId === checkpoint.runId && s.definition.workflow.id === checkpoint.workflowId && s.definition.hash === checkpoint.definitionHash);
    if (!known) return false;
    if (known.advancing) return true;
    return canShareWorkspace(admission.resources, known.resources) && ![...admission.resources.workflows].some((id2) => known.resources.workflows.has(id2)) && ![...admission.resources.tasks].some((id2) => known.resources.tasks.has(id2));
  }
  admit(definition, vault, resumeRunId, workspace) {
    this.lease.assertOwned();
    assertNoPageHistoryRotation(this.lease.directory);
    if (this.historyObservation) throw new Error("Page history observation is in progress; wait before starting execution");
    const requested = resources(definition, vault, workspace);
    for (const session2 of this.sessions) {
      if (session2.advancing || !session2.runId) continue;
      try {
        const state = readExecutionCheckpoint(this.lease.directory, session2.runId);
        assertDispositionApplicable(this.lease.directory, state);
        if (state.workflowId === session2.definition.workflow.id && state.definitionHash === session2.definition.hash && (state.disposition || state.phase === "abandoned")) this.sessions.delete(session2);
      } catch {
      }
    }
    const previous = [...this.sessions].find((s) => s.runId === resumeRunId && !!resumeRunId);
    if (previous && !previous.advancing && previous.definition.hash === definition.hash) {
      previous.advancing = true;
      previous.confirmedTerminal = false;
      return previous;
    }
    for (const current of this.sessions) {
      if ([...requested.workflows].some((id2) => current.resources.workflows.has(id2)) || [...requested.tasks].some((id2) => current.resources.tasks.has(id2))) throw new Error("A shared workflow is already executing; definition or referenced task is reserved");
      if (!current.advancing && !canShareWorkspace(requested, current.resources)) throw new Error("Execution outcome requires continuation or reconciliation; reservation retained");
      if (requested.exclusive || current.resources.exclusive) throw new Error("Exclusive execution must finish before shared execution");
      const overlaps = requested.directories.some((a) => current.resources.directories.some((b) => isWithinPhysicalPath(a, b) || isWithinPhysicalPath(b, a)));
      const sharesRepository = [...requested.repositories].some((a) => [...current.resources.repositories].some((b) => samePhysicalPath(a, b)));
      const separateWorktrees = (overlaps || sharesRepository) && requested.workspace && current.resources.workspace && independentGitWorkspaces(requested.workspace.directory, current.resources.workspace.directory);
      if (!canShareWorkspace(requested, current.resources) && !separateWorktrees && (overlaps || sharesRepository)) throw new Error("Execution resource is occupied (workspace or Git repository)");
    }
    const limit = concurrencySettings(definition.admissionSettings || {}).maxConcurrentExecutions;
    if (limit > 0 && this.sessions.size >= limit) throw new Error(`Concurrent execution limit reached (${limit})`);
    const session = new ExecutionAdmission(this, definition, requested, vault);
    this.sessions.add(session);
    return session;
  }
  finish(session) {
    session.advancing = false;
    if (!session.runId || session.confirmedTerminal) this.sessions.delete(session);
  }
};

// cli-plugin-requests.ts
init_execution_concurrency_settings();
init_work_pages();
init_execution_timing();
init_page_creation();

// page-management.ts
var fs19 = __toESM(require("fs"));
var path23 = __toESM(require("path"));
init_work_pages();

// finish-work.ts
init_work_pages();
init_path_identity();

// page-management.ts
var kinds = ["merge", "finish", "discard", "delete"];
var actionKinds = { "merge-start": "merge", "merge-complete": "merge", "merge-abort": "merge", archive: "finish", "remove-worktree": "finish", discard: "discard", delete: "delete" };
var object2 = (value) => !!value && typeof value === "object" && !Array.isArray(value);
var text2 = (value, max = 8192) => typeof value === "string" && value.length > 0 && value.length <= max && !/[\0\r\n]/.test(value);
function validPageManagementCommand(value) {
  if (!object2(value) || !["review-page", "page-action"].includes(value.command) || !object2(value.request) || ["workflowId", "taskId", "stepId", "pageId", "runId"].some((key) => value[key] !== void 0)) return false;
  const r = value.request;
  try {
    if (!text2(r.pageId, 256) || normalizePageSelection(r.pageId) !== r.pageId) return false;
  } catch {
    return false;
  }
  if (r.targetDirectory !== void 0 && (!text2(r.targetDirectory) || !path23.isAbsolute(r.targetDirectory))) return false;
  if (value.command === "review-page") return kinds.includes(r.kind) && Object.keys(r).every((key) => ["pageId", "kind", ...r.kind === "merge" ? ["targetDirectory"] : []].includes(key));
  if (typeof r.action !== "string" || !Object.prototype.hasOwnProperty.call(actionKinds, r.action) || typeof r.reviewHash !== "string" || !/^[a-f0-9]{64}$/.test(r.reviewHash)) return false;
  const extra = r.action.startsWith("merge-") ? ["targetDirectory", ...r.action === "merge-abort" ? ["confirmLoss"] : []] : r.action === "remove-worktree" ? ["sessionsClosed"] : r.action === "discard" ? ["sessionsClosed", "confirmLoss", "branchName"] : r.action === "delete" ? ["confirmDelete"] : [];
  if (!Object.keys(r).every((key) => ["pageId", "action", "reviewHash", ...extra].includes(key))) return false;
  return (!r.action.startsWith("merge-") || text2(r.targetDirectory) && path23.isAbsolute(r.targetDirectory)) && (r.action !== "merge-abort" && r.action !== "discard" || r.confirmLoss === true) && (r.action !== "remove-worktree" && r.action !== "discard" || r.sessionsClosed === true) && (r.action !== "discard" || text2(r.branchName, 1024)) && (r.action !== "delete" || r.confirmDelete === true);
}
var pageManagementHelp = {
  capability: "pageManagement:1 on the CLI and loaded Obsidian owner; no standalone fallback",
  review: "review-page --vault ROOT --page PAGE_ID --kind merge|finish|discard|delete [--target ABSOLUTE_DIRECTORY (merge only)]",
  action: "page-action --vault ROOT --request ABSOLUTE_JSON_FILE",
  request: "{pageId, action, reviewHash}; actions: merge-start, merge-complete, merge-abort, archive, remove-worktree, discard, delete. Merge actions require targetDirectory from the review; merge-abort requires confirmLoss:true; remove-worktree requires sessionsClosed:true; discard requires branchName, confirmLoss:true and sessionsClosed:true; delete requires confirmDelete:true. No force or terminal bypass.",
  recovery: "Keep the returned mailbox requestId. On timeout or failure, inspect-request/follow --vault ROOT --request-id ID --include-output true, then review current state; never resubmit an uncertain mutation. Review hashes bind the Page, Git state, target and observed sessions. Read-only reviews can run during active work; mutations retain the UI guards."
};
function parsePageManagementArgs(command, args) {
  const allowed = command === "review-page" ? ["--vault", "--page", "--kind", "--target"] : ["--vault", "--request"];
  const values = /* @__PURE__ */ new Map();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i], value = args[i + 1];
    if (!allowed.includes(key) || values.has(key) || !value || value.startsWith("--")) throw new Error("Invalid page management options; use help");
    values.set(key, value);
  }
  const vault = values.get("--vault") || "";
  if (!path23.isAbsolute(vault)) throw new Error("An absolute --vault is required");
  let request;
  if (command === "review-page") request = { pageId: values.get("--page"), kind: values.get("--kind"), ...values.has("--target") ? { targetDirectory: values.get("--target") } : {} };
  else {
    const file = values.get("--request");
    if (!file || !path23.isAbsolute(file)) throw new Error("An absolute --request JSON file is required");
    const stat = fs19.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 32768) throw new Error("Page action request must be a regular JSON file of at most 32768 bytes");
    request = JSON.parse(fs19.readFileSync(file, "utf8"));
  }
  const parsed = { command, request };
  if (!validPageManagementCommand(parsed)) throw new Error("Invalid page request or missing explicit confirmation; use help");
  return { vault, command: parsed };
}
var PageManagementError = class extends Error {
};

// cli-plugin-requests.ts
init_execution_failure();
init_page_history_review();
function executionSummary(state, presentation = state) {
  const { runId: runId2, workflowId, phase, revision, nextStepId } = state;
  return {
    runId: runId2,
    workflowId,
    phase,
    revision,
    nextStepId,
    ...presentationFields(presentation),
    ...state.historyMaintenance ? { historyMaintenance: state.historyMaintenance } : {}
  };
}
var uuid2 = /^[a-f0-9-]{36}$/;
function regularDirectory2(directory2) {
  const stat = fs20.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink() || fs20.realpathSync(directory2) !== directory2) throw new Error("Unsafe CLI request directory");
}
function read3(file) {
  const stat = fs20.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe CLI request file");
  const fileMax = file.endsWith(".request") ? WORKFLOW_EDIT_MAX_REQUEST_BYTES : file.endsWith(".receipt") ? 16 * 1024 * 1024 : 65536;
  if (stat.size > fileMax) throw Object.assign(new Error(`CLI request size ${stat.size} exceeds maximum ${fileMax} UTF-8 bytes`), { code: "CLI_SIZE" });
  const bytes = fs20.readFileSync(file);
  const value = JSON.parse(bytes.toString("utf8"));
  const max = file.endsWith(".request") && (value?.command === "edit-workflow" || value?.command === "edit-task") ? WORKFLOW_EDIT_MAX_REQUEST_BYTES : file.endsWith(".receipt") && value?.sharingResult ? 16 * 1024 * 1024 : 65536;
  if (bytes.length > max) throw Object.assign(new Error(`CLI request size ${bytes.length} exceeds maximum ${max} UTF-8 bytes`), { code: "CLI_SIZE" });
  return value;
}
function write(file, value) {
  const fd = fs20.openSync(file, "wx", 384);
  try {
    fs20.writeFileSync(fd, JSON.stringify(value));
    fs20.fsyncSync(fd);
  } finally {
    fs20.closeSync(fd);
  }
}
async function replace(file, value, check, asyncFlush = true) {
  const temp = file + "." + (0, import_crypto21.randomUUID)() + ".tmp";
  check();
  const deadline = import_perf_hooks5.performance.now() + 2e3;
  let lastError;
  const bytes = JSON.stringify(value);
  let owned;
  const sameTemporary = () => {
    if (!owned || !fs20.existsSync(temp)) return false;
    const current = fs20.lstatSync(temp);
    return current.isFile() && !current.isSymbolicLink() && current.nlink === 1 && current.dev === owned.dev && current.ino === owned.ino;
  };
  try {
    const fd = fs20.openSync(temp, "wx", 384);
    try {
      owned = fs20.fstatSync(fd);
      fs20.writeFileSync(fd, bytes);
      if (asyncFlush) await new Promise((resolve17, reject) => fs20.fsync(fd, (error) => error ? reject(error) : resolve17()));
      else fs20.fsyncSync(fd);
    } finally {
      fs20.closeSync(fd);
    }
    for (let attempt = 0; ; attempt++) {
      if (attempt > 0 && import_perf_hooks5.performance.now() >= deadline) throw lastError;
      if (!sameTemporary() || fs20.readFileSync(temp, "utf8") !== bytes) throw new Error("CLI publication temporary identity changed");
      check();
      if (fs20.existsSync(file)) read3(file);
      try {
        fs20.renameSync(temp, file);
        return;
      } catch (error) {
        lastError = error;
        if (!["EPERM", "EACCES", "EBUSY"].includes(error.code || "") || attempt >= 12 || import_perf_hooks5.performance.now() >= deadline) throw error;
        await new Promise((resolve17) => (0, import_timers6.setTimeout)(resolve17, Math.min(20 * (attempt + 1), 100)));
      }
    }
  } finally {
    if (sameTemporary() && fs20.statSync(temp).size === Buffer.byteLength(bytes) && fs20.readFileSync(temp, "utf8") === bytes) fs20.unlinkSync(temp);
  }
}
function validCommand(value) {
  if (value?.command === "page-history-archive") return validArchiveDecision(value.action, value.request) && Object.keys(value).every((k) => ["command", "action", "request", "protocol", "owner", "id", "submittedAt", "expiresAt"].includes(k));
  if (value?.command === "review-page-history") return validPageHistoryReviewRequest(value.request) && Object.keys(value).every((key) => ["command", "request", "protocol", "owner", "id", "submittedAt", "expiresAt"].includes(key));
  if (value?.command === "share-workflows") return validSharingCommand(value);
  if (value?.command === "review-page" || value?.command === "page-action") return validPageManagementCommand(value);
  if (value?.command === "create-page") return (value.recover === void 0 || typeof value.recover === "boolean") && validPageCreationRequest(value.request) && ["workflowId", "taskId", "stepId", "pageId", "runId"].every((key) => value[key] === void 0);
  if (value?.command === "edit-task") return validTaskEdit(value);
  if (value?.command === "edit-workflow") return value.pageId === void 0 && validWorkflowEdit(value);
  try {
    if (value?.pageId !== void 0 && (normalizePageSelection(value.pageId) !== value.pageId || value.stepId !== void 0)) return false;
  } catch {
    return false;
  }
  const id2 = (v) => typeof v === "string" && v.length > 0 && v.length <= 256 && !/[\0\r\n]/.test(v);
  return value && ["run", "resume", "reconcile"].includes(value.command) && (id2(value.workflowId) && value.taskId === void 0 || id2(value.taskId) && value.workflowId === void 0) && (value.stepId === void 0 || id2(value.stepId) && id2(value.workflowId) && value.taskId === void 0) && (value.command === "run" ? value.runId === void 0 : typeof value.runId === "string" && value.runId.length <= 256 && /^[a-zA-Z0-9-]+$/.test(value.runId));
}
function createPluginRequestHost(lease, execute, edit, getConcurrency = () => ({}), capabilities = {}) {
  lease.assertOwned();
  const root = fs20.realpathSync(lease.directory), directory2 = path24.join(root, "cli-" + lease.token);
  fs20.mkdirSync(directory2, { mode: 448 });
  regularDirectory2(directory2);
  const descriptor = path24.join(directory2, "host");
  let heartbeatAt = Date.now();
  let publishedLimit = concurrencySettings(getConcurrency()).maxConcurrentExecutions;
  const hostDescriptor = () => ({ protocol: 1, owner: lease.token, pid: process.pid, heartbeatAt, requestInspection: 1, phaseTimings: 1, taskEditing: capabilities.editTask ? 1 : 0, workflowEditing: !!edit, ...edit || capabilities.editTask ? { workflowEditMaxChangesBytes: WORKFLOW_EDIT_MAX_CHANGES_BYTES } : {}, concurrentExecutions: publishedLimit, sharedWorkspaceConcurrency: true, codeStepSelection: true, nestedWorkflows: 1, ...capabilities.archive ? { pageHistoryArchive: 1 } : {}, ...capabilities.reviewHistory ? { pageHistoryReview: 1 } : {}, ...capabilities.pageSelection ? { pageSelection: 1 } : {}, ...capabilities.pages ? { pageCreation: 1, pageCreationRecovery: 1 } : {}, ...capabilities.managePage ? { pageManagement: 1 } : {}, ...capabilities.sharing ? { workflowSharing: 1 } : {} });
  write(descriptor, hostDescriptor());
  let closed = false;
  let failure, polling, pagePolling;
  const active = /* @__PURE__ */ new Map();
  const seen = /* @__PURE__ */ new Set();
  const check = () => {
    regularDirectory2(directory2);
    lease.assertOwned();
  };
  const checkDescriptor = () => {
    check();
    const previous = read3(descriptor);
    if (previous.protocol !== 1 || previous.owner !== lease.token || previous.pid !== process.pid) throw new Error("CLI host identity changed");
  };
  const receipt = (id2, value) => {
    const file = path24.join(directory2, id2 + ".receipt");
    return replace(file, { protocol: 1, owner: lease.token, id: id2, ...value }, () => {
      check();
      if (fs20.existsSync(file)) {
        const previous = read3(file);
        if (previous.protocol !== 1 || previous.owner !== lease.token || previous.id !== id2) throw new Error("CLI receipt identity changed");
      }
    });
  };
  const close = () => {
    if (closed) return;
    closed = true;
    for (const execution of active.values()) execution.controller.abort();
    capabilities.pages?.close();
    check();
    if (fs20.existsSync(descriptor)) {
      checkDescriptor();
      fs20.unlinkSync(descriptor);
    }
  };
  const fail2 = () => {
    failure ||= new Error("CLI receipt publication failed; inspect status and receipt; do not launch again");
    try {
      close();
    } catch {
    }
  };
  const pollOnce = async () => {
    if (closed) return;
    check();
    const nextLimit = concurrencySettings(getConcurrency()).maxConcurrentExecutions;
    if (Date.now() - heartbeatAt >= 1e3 || publishedLimit !== nextLimit) {
      heartbeatAt = Date.now();
      publishedLimit = nextLimit;
      try {
        await replace(descriptor, hostDescriptor(), () => {
          checkDescriptor();
          if (closed) throw new Error("CLI host is closed");
        });
      } catch (error) {
        if (closed) return;
        throw error;
      }
    }
    if (closed) return;
    for (const execution of active.values()) if (fs20.existsSync(path24.join(directory2, execution.id + ".cancel"))) {
      read3(path24.join(directory2, execution.id + ".cancel"));
      execution.controller.abort();
    }
    for (const name of fs20.readdirSync(directory2)) {
      if (!name.endsWith(".request")) continue;
      const id2 = name.slice(0, -8);
      if (!uuid2.test(id2)) continue;
      if (seen.has(id2) || fs20.existsSync(path24.join(directory2, id2 + ".receipt"))) continue;
      seen.add(id2);
      let request;
      try {
        request = read3(path24.join(directory2, name));
      } catch (error) {
        await receipt(id2, { status: "rejected", error: error?.code === "CLI_SIZE" ? error.message : "Invalid CLI request" });
        continue;
      }
      if (request?.command === "edit-workflow" || request?.command === "edit-task") {
        const error = workflowEditSizeError(request);
        if (error) {
          await receipt(id2, { status: "rejected", error });
          continue;
        }
      }
      if (!request || request.protocol !== 1 || request.owner !== lease.token || request.id !== id2 || !validCommand(request) || !Number.isFinite(request.expiresAt) || request.expiresAt < Date.now() || request.expiresAt > Date.now() + 6e4 || fs20.existsSync(path24.join(directory2, id2 + ".cancel"))) {
        await receipt(id2, { status: "rejected", error: "Expired, cancelled or invalid CLI request" });
        continue;
      }
      if (closed) return;
      const archival = request.command === "page-history-archive", historyReview = request.command === "review-page-history" || archival;
      if (archival && !capabilities.archive) {
        await receipt(id2, { status: "rejected", error: "History archive unavailable" });
        continue;
      }
      if (historyReview && !capabilities.reviewHistory) {
        await receipt(id2, { status: "rejected", error: "Loaded AutoOC does not support history review" });
        continue;
      }
      if (historyReview && active.size || [...active.values()].some((entry) => entry.definition === "history-review")) {
        await receipt(id2, { status: "rejected", error: "History review requires the exclusive current owner; wait for pending CLI work" });
        continue;
      }
      const sharing = request.command === "share-workflows";
      const pageManagement = request.command === "review-page" || request.command === "page-action", reading = request.command === "review-page" || sharing;
      if (sharing && !capabilities.sharing) {
        await receipt(id2, { status: "rejected", error: "Loaded AutoOC does not support shared workflows; reload a compatible plugin" });
        continue;
      }
      if (pageManagement && !capabilities.managePage) {
        await receipt(id2, { status: "rejected", error: "Loaded AutoOC does not support page management; reload a compatible plugin" });
        continue;
      }
      if (request.command === "create-page" && !capabilities.pages) {
        await receipt(id2, { status: "rejected", error: "Loaded AutoOC does not support page creation" });
        continue;
      }
      if (request.pageId && !capabilities.pageSelection) {
        await receipt(id2, { status: "rejected", error: "Loaded AutoOC does not support page selection; reload the updated plugin." });
        continue;
      }
      const definition = historyReview ? "history-review" : JSON.stringify(pageManagement ? [request.command, request.request.pageId, request.request.kind || request.request.action] : request.command === "create-page" ? ["create-page", request.request.requestId] : [request.pageId || "main", request.taskId ? "task" : "workflow", request.taskId || request.workflowId]);
      const duplicate = [...active.values()].some((e) => e.definition === definition);
      const limit = concurrencySettings(getConcurrency()).maxConcurrentExecutions;
      const executing = [...active.values()].filter((e) => !e.reading);
      const editing = request.command === "edit-workflow" || request.command === "edit-task" || request.command === "page-action";
      const busy = duplicate && request.command !== "create-page" ? "AutoOC is already executing this CLI definition" : reading ? void 0 : request.command !== "create-page" && limit > 0 && executing.length >= limit ? `Concurrent execution limit reached (${limit})` : executing.some((e) => e.editing) || editing && executing.length ? "Catalog and page mutations require exclusive execution" : void 0;
      if (busy) {
        await receipt(id2, { status: "rejected", error: busy });
        continue;
      }
      const execution = { id: id2, controller: new AbortController(), editing, reading, definition, done: void 0 };
      active.set(id2, execution);
      let checkpoint;
      const receivedAt = Date.now();
      const submittedAt = Number.isFinite(request.submittedAt) && request.submittedAt <= receivedAt && request.submittedAt >= request.expiresAt - 6e4 ? request.submittedAt : request.expiresAt - 3e4;
      const timing = { submittedAt, receivedAt, queueMs: Math.max(0, receivedAt - submittedAt) };
      const publish2 = (value) => receipt(id2, { timing, ...value, updatedAt: Date.now() });
      const accepted = publish2({ status: "accepted" });
      execution.done = (async () => {
        let publications = Promise.resolve();
        let acceptingProgress = true;
        try {
          await accepted;
          if (closed) throw new Error("CLI host closed before execution");
          if (Date.now() >= request.expiresAt || fs20.existsSync(path24.join(directory2, id2 + ".cancel"))) {
            await publish2({ status: "rejected", error: "Expired or cancelled before execution" });
            return;
          }
          if (archival) {
            const result = await capabilities.archive(request);
            if (!validArchiveResult(request, result)) throw new Error("Invalid archive result");
            await publish2({ status: "completed", archiveResult: result });
            return;
          }
          if (historyReview) {
            const result = await capabilities.reviewHistory(request.request);
            if (!validPageHistoryReviewResult(result, request.request)) throw new Error("Invalid history review result");
            await publish2({ status: "completed", historyReviewResult: result });
            return;
          }
          if (request.command === "create-page") {
            const result = await capabilities.pages.submit(request.request, request.recover);
            await publish2({ status: "completed", pageResult: result });
            return;
          }
          if (pageManagement) {
            const result = await capabilities.managePage(request);
            if (!validPageManagementResult(result, request)) throw new Error("Invalid page management result");
            await publish2({ status: "completed", pageManagementResult: result });
            return;
          }
          if (sharing) {
            const result = await capabilities.sharing(request.request);
            await publish2({ status: "completed", sharingResult: result });
            return;
          }
          if (request.command === "edit-workflow" || request.command === "edit-task") {
            const handler = request.command === "edit-task" ? capabilities.editTask : edit;
            if (!handler) throw new Error("Definition editing unsupported");
            const result = await handler(request);
            await publish2({ status: "completed", editResult: result });
            return;
          }
          await withExecutionTiming(root, { requestId: id2, runId: request.runId, queueMs: timing.queueMs }, async (context) => {
            const result = await execute(request, execution.controller.signal, (state, presentation) => {
              if (!acceptingProgress) return Promise.resolve();
              const next = executionSummary(state, presentation);
              checkpoint = next;
              bindTimingRun(next.runId, context);
              publications = publications.then(() => withFailureStage("receipt-publication", () => publish2({ status: "running", checkpoint: next })));
              void publications.catch(() => {
              });
              return publications;
            }, context);
            acceptingProgress = false;
            await publications;
            await withFailureStage("receipt-publication", () => publish2({ status: "completed", checkpoint: executionSummary(result) }));
          });
        } catch (error) {
          acceptingProgress = false;
          await publications.catch(() => {
          });
          const archiveError = archival && error instanceof Error && ["Preparation pending: explicit recovery required", "Stale or blocked native review", "Stale archive plan", "Preparation evidence mismatch", "Preparation preimage mismatch", "Archive identity mismatch", "Git or catalog changed"].includes(error.message) ? error.message : void 0;
          try {
            await publish2({ status: "failed", checkpoint, error: archiveError || (pageManagement && error instanceof PageManagementError ? error.message : request.command === "edit-workflow" || request.command === "edit-task" ? "Workflow edit failed; keep Obsidian open and inspect this request" : executionAdmissionDiagnostic(error) || "Plugin execution or receipt publication failed; inspect the recorded request and run; do not launch again") });
          } catch {
            fail2();
          }
        } finally {
          if (active.get(id2) === execution) active.delete(id2);
        }
      })();
      await accepted.catch(() => {
      });
    }
    if (!closed && capabilities.pages && !pagePolling) {
      pagePolling = capabilities.pages.poll().catch(() => {
        fail2();
      }).finally(() => {
        pagePolling = void 0;
      });
    }
  };
  const poll = () => {
    if (failure) return Promise.reject(failure);
    if (polling) return polling;
    polling = pollOnce().catch(() => {
      fail2();
      throw failure;
    }).finally(() => {
      polling = void 0;
    });
    return polling;
  };
  return { directory: directory2, poll, close, get hasPendingWork() {
    return !!polling || !!pagePolling || active.size > 0 || !!failure || !!capabilities.pages?.hasPendingWork;
  }, async drain() {
    await polling;
    await pagePolling;
    await Promise.all([...active.values()].map((e) => e.done));
    await capabilities.pages?.drain();
    if (failure) throw failure;
  } };
}
async function requestPluginExecution(runtime, command, signal, onProgress, onSubmitted) {
  return requestPluginCommand(runtime, command, signal, onProgress, onSubmitted);
}
async function requestPluginWorkflowEdit(runtime, command) {
  const result = await requestPluginCommand(runtime, command);
  if (!result) throw new Error("Enable AutoOC in Obsidian to edit workflows through its owner; do not edit data.json directly");
  return result;
}
async function requestPluginTaskEdit(runtime, command) {
  const result = await requestPluginCommand(runtime, command);
  if (!result) throw new Error("Enable AutoOC in Obsidian to edit tasks through its owner; do not edit data.json directly");
  return result;
}
async function requestPluginSharing(runtime, request, onSubmitted) {
  let requestId2 = "";
  const result = await requestPluginCommand(runtime, { command: "share-workflows", request }, void 0, void 0, (id2) => {
    requestId2 = id2;
    onSubmitted?.(id2);
  });
  if (!result) throw new Error("Open a compatible AutoOC plugin to manage shared workflows; no standalone catalog writes");
  return { ...result, requestId: requestId2 };
}
async function requestPluginPageCreation(runtime, request, recover = false) {
  return requestPluginCommand(runtime, { command: "create-page", request, ...recover ? { recover: true } : {} });
}
async function requestPluginPageHistoryReview(runtime, request) {
  return requestPluginCommand(runtime, { command: "review-page-history", request });
}
function validPageManagementResult(result, command) {
  return result?.command === command.command && result.pageId === command.request.pageId && (command.command === "review-page" ? result.kind === command.request.kind && /^[a-f0-9]{64}$/.test(result.reviewHash) && !!result.review && result.applied === void 0 : result.action === command.request.action && result.applied === true);
}
async function requestPluginPageManagement(runtime, command, onSubmitted, signal) {
  let requestId2 = "";
  const result = await requestPluginCommand(runtime, command, signal, void 0, (id2) => {
    requestId2 = id2;
    onSubmitted?.(id2);
  });
  if (!result) throw new Error("Enable a compatible AutoOC in Obsidian to review or manage Pages through its owner; no standalone fallback");
  return { ...result, requestId: requestId2 };
}
function requestPluginArchive(runtime, cmd) {
  return requestPluginCommand(runtime, cmd);
}
async function requestPluginCommand(runtime, command, signal, onProgress, onSubmitted) {
  if (!fs20.existsSync(path24.join(runtime, "execution.lock"))) return void 0;
  const root = fs20.realpathSync(runtime);
  regularDirectory2(root);
  const owner = readExecutionLeaseOwner(root), directory2 = path24.join(root, "cli-" + owner.token);
  if (!fs20.existsSync(directory2)) throw new Error("AutoOC execution is reserved; the owner does not support CLI requests. Inspect status before retrying");
  const waitDeadline = import_perf_hooks5.performance.now() + 24 * 60 * 60 * 1e3;
  const check = () => {
    regularDirectory2(directory2);
    const current = readExecutionLeaseOwner(root);
    if (current.token !== owner.token || current.pid !== owner.pid) throw new Error("CLI request owner changed");
    const host = read3(path24.join(directory2, "host"));
    if (host.protocol !== 1 || host.owner !== owner.token || host.pid !== owner.pid) throw new Error("Invalid CLI request host");
    if (command.command === "review-page-history" && host.pageHistoryReview !== 1) throw new Error("Loaded AutoOC does not support history review; reload a compatible plugin");
    if (command.command === "page-history-archive" && host.pageHistoryArchive !== 1) throw new Error("Loaded owner does not support history archive");
    if (command.command === "share-workflows" && host.workflowSharing !== 1) throw new Error("Loaded AutoOC does not support shared workflows; reload a compatible plugin before submission");
    if ((command.command === "review-page" || command.command === "page-action") && host.pageManagement !== 1) throw new Error("Loaded AutoOC does not support page management; reload a compatible plugin before submission");
    if (command.command === "create-page" && command.recover && host.pageCreationRecovery !== 1) throw new Error("Loaded AutoOC does not support page recovery; reload a compatible plugin");
    if (command.command === "create-page" && host.pageCreation !== 1) throw new Error("Loaded AutoOC does not support page creation; reload a compatible plugin");
    if (command.command === "edit-task" && host.taskEditing !== 1) throw new Error("Loaded AutoOC does not support task editing; reload a compatible plugin before submission");
    if (command.command === "edit-workflow" && host.workflowEditing !== true) throw new Error("Loaded AutoOC does not support workflow editing; reload the updated plugin once, keeping Obsidian open");
    if (command.command === "edit-workflow" || command.command === "edit-task") {
      const bytes2 = Buffer.byteLength(JSON.stringify(command.changes), "utf8");
      const max2 = Number.isSafeInteger(host.workflowEditMaxChangesBytes) ? host.workflowEditMaxChangesBytes : 58e3;
      if (bytes2 > max2) throw new Error(`Loaded AutoOC edit limit is ${max2} UTF-8 bytes; requested ${bytes2}. Reload a compatible updated plugin before submission`);
    }
    if ("stepId" in command && command.stepId !== void 0 && host.codeStepSelection !== true) throw new Error("Loaded AutoOC does not support code step selection; reload the updated plugin before running this step");
    if ("pageId" in command && command.pageId !== void 0 && host.pageSelection !== 1) throw new Error("Loaded AutoOC does not support page selection; reload the updated plugin before running this page");
    if (host.heartbeatAt !== void 0) {
      if (!Number.isFinite(host.heartbeatAt) || host.heartbeatAt > Date.now() + 6e4 || Date.now() - host.heartbeatAt > 3e4)
        throw new Error("CLI host heartbeat expired; terminal publication is uncertain");
    }
    process.kill(owner.pid, 0);
  };
  check();
  if (signal?.aborted) throw new Error("CLI request cancelled before submission");
  const id2 = (0, import_crypto21.randomUUID)(), submittedAt = Date.now(), expiresAt = submittedAt + 3e4;
  const file = path24.join(directory2, id2 + ".request"), resultFile = path24.join(directory2, id2 + ".receipt");
  if (command.command === "edit-workflow" || command.command === "edit-task") {
    const error = workflowEditSizeError(command);
    if (error) throw new Error(error);
  }
  if (!validCommand(command)) throw new Error("Invalid CLI command");
  const payload = { protocol: 1, owner: owner.token, id: id2, submittedAt, expiresAt, ...command };
  const bytes = Buffer.byteLength(JSON.stringify(command.command === "edit-workflow" || command.command === "edit-task" ? payload : command), "utf8");
  const max = command.command === "edit-workflow" || command.command === "edit-task" ? WORKFLOW_EDIT_MAX_REQUEST_BYTES : 6e4;
  if (bytes > max) throw new Error(`CLI request size ${bytes} exceeds maximum ${max} UTF-8 bytes`);
  try {
    await replace(file, payload, check, false);
  } catch {
    throw new PluginRequestError("CLI submission outcome is uncertain; inspect this requestId; do not launch again", id2);
  }
  onSubmitted?.(id2);
  let observedPresentation;
  let accepted = false, lastProgress = "", runId2 = "runId" in command ? command.runId : void 0;
  let outcome = "unknown";
  for (; ; ) {
    try {
      regularDirectory2(directory2);
      if (fs20.existsSync(resultFile)) {
        const result = read3(resultFile);
        if (result.protocol !== 1 || result.owner !== owner.token || result.id !== id2) throw new Error("CLI receipt identity changed");
        if (!["accepted", "running", "completed", "rejected", "failed"].includes(result.status)) throw new Error("Invalid CLI receipt status");
        if (result.status === "rejected") outcome = "not-accepted";
        const checkpoint = result.checkpoint;
        if (command.command === "page-history-archive") {
          if (result.status === "completed") {
            if (!validArchiveResult(command, result.archiveResult)) throw new Error("Invalid archive receipt");
            return result.archiveResult;
          }
          if (result.status === "failed" || result.status === "rejected") throw new Error(result.error);
        }
        if (command.command === "review-page-history") {
          if (result.status === "completed") {
            if (!validPageHistoryReviewResult(result.historyReviewResult, command.request)) throw new Error("Invalid history review receipt");
            return result.historyReviewResult;
          }
          if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        }
        if (command.command === "share-workflows") {
          if (result.status === "completed") {
            if (result.sharingResult?.action !== command.request.action) throw new Error("Invalid shared workflow receipt");
            return result.sharingResult;
          }
          if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        }
        if (command.command === "review-page" || command.command === "page-action") {
          if (result.status === "completed") {
            if (!validPageManagementResult(result.pageManagementResult, command)) throw new Error("Invalid page management receipt");
            return result.pageManagementResult;
          }
          if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        }
        if (command.command === "create-page") {
          if (result.status === "completed") {
            if (result.pageResult?.requestId !== command.request.requestId || !/^[a-f0-9-]{36}$/.test(result.pageResult?.pageId) || typeof result.pageResult?.created !== "boolean") throw new Error("Invalid page creation receipt");
            return result.pageResult;
          }
          if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        }
        if (command.command === "edit-workflow" || command.command === "edit-task") {
          if (result.status === "completed") {
            if ((command.command === "edit-task" ? result.editResult?.taskId !== command.taskId : result.editResult?.workflowId !== command.workflowId) || !/^[a-f0-9]{64}$/.test(result.editResult?.definitionHash)) throw new Error("Invalid workflow edit receipt");
            return result.editResult;
          }
          if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        }
        const expectedWorkflowId = "pageId" in command && command.pageId ? pageExecutionId(command.pageId, command.taskId || command.workflowId, !!command.taskId) : command.taskId ? "@task:" + command.taskId : command.workflowId;
        if (checkpoint && (typeof checkpoint.runId !== "string" || !/^[a-zA-Z0-9-]+$/.test(checkpoint.runId) || checkpoint.workflowId !== expectedWorkflowId || "runId" in command && command.runId && checkpoint.runId !== command.runId || !Number.isSafeInteger(checkpoint.revision) || checkpoint.revision < 0 || !["ready", "in_flight", "completed", "failed", "abandoned"].includes(checkpoint.phase) || !(checkpoint.nextStepId === null || typeof checkpoint.nextStepId === "string"))) throw new Error("Invalid CLI receipt checkpoint");
        if (checkpoint) {
          if (runId2 && checkpoint.runId !== runId2) throw new Error("CLI receipt run identity changed");
          const metadata = presentationFields(checkpoint);
          const serializedMetadata = JSON.stringify(metadata);
          if (observedPresentation !== void 0 && serializedMetadata !== observedPresentation) throw new Error("CLI receipt presentation changed");
          observedPresentation = serializedMetadata;
          if (metadata.executionKind !== void 0 && metadata.executionKind !== (command.taskId ? "task" : "workflow")) throw new Error("CLI receipt execution kind mismatch");
          if (metadata.stepId !== ("stepId" in command ? command.stepId : void 0)) throw new Error("CLI receipt code step identity mismatch");
        }
        if (result.checkpoint) {
          runId2 = result.checkpoint.runId;
          const serialized = JSON.stringify(result.checkpoint);
          if (serialized !== lastProgress) {
            lastProgress = serialized;
            onProgress?.(executionSummary(result.checkpoint));
          }
        }
        if (result.status === "completed") {
          if (!checkpoint) throw new Error("Missing CLI result checkpoint");
          return executionSummary(checkpoint);
        }
        if (result.status === "rejected" || result.status === "failed") throw new Error(result.error);
        accepted = true;
      }
      if (signal?.aborted) {
        write(path24.join(directory2, id2 + ".cancel"), { id: id2 });
        throw new Error(command.command === "review-page" || command.command === "page-action" ? "CLI wait interrupted; an accepted Page operation may continue. Inspect its receipt before acting again" : "CLI wait interrupted; cooperative cancellation requested");
      }
      check();
      if (import_perf_hooks5.performance.now() >= waitDeadline) throw new Error("CLI wait deadline reached; execution outcome is uncertain");
      if (!accepted && Date.now() > expiresAt) throw new Error("CLI request expired before acceptance");
    } catch (error) {
      const reason = error instanceof Error && !error.code ? error.message : "CLI request host is unavailable";
      throw new PluginRequestError(`${reason}. Request ${id2}${runId2 ? `, run ${runId2}` : ""}; inspect status and receipt using inspect-request or follow with this identity; do not launch again`, id2, runId2, outcome);
    }
    await new Promise((resolve17) => (0, import_timers6.setTimeout)(resolve17, 100));
  }
}
var PluginRequestError = class extends Error {
  constructor(message, requestId2, runId2, state = "unknown") {
    super(message);
    this.requestId = requestId2;
    this.runId = runId2;
    this.state = state;
    this.name = "PluginRequestError";
  }
};
function availableHost(root, directory2, owner) {
  try {
    const lease = readExecutionLeaseOwner(root), host = read3(path24.join(directory2, "host"));
    if (lease.token !== owner || host.protocol !== 1 || host.owner !== owner || host.pid !== lease.pid || !Number.isFinite(host.heartbeatAt) || host.heartbeatAt > Date.now() + 6e4 || Date.now() - host.heartbeatAt > 3e4) return false;
    process.kill(lease.pid, 0);
    return true;
  } catch {
    return false;
  }
}
function inspectPluginRequest(runtime, selector) {
  if (!!selector.requestId === !!selector.runId || selector.requestId !== void 0 && !uuid2.test(selector.requestId) || selector.runId !== void 0 && !/^[a-zA-Z0-9-]{1,256}$/.test(selector.runId)) throw new Error("Select exactly one valid requestId or runId");
  const unknown = { state: "unknown", acceptance: "unknown", hostAvailable: false, ...selector.requestId ? { requestId: selector.requestId } : { runId: selector.runId } };
  if (!fs20.existsSync(runtime)) return unknown;
  const root = fs20.realpathSync(runtime);
  regularDirectory2(root);
  const matches = [];
  for (const name of fs20.readdirSync(root)) {
    if (!name.startsWith("cli-") || !uuid2.test(name.slice(4))) continue;
    const directory2 = path24.join(root, name), owner = name.slice(4);
    regularDirectory2(directory2);
    const names5 = selector.requestId ? [selector.requestId + ".request"] : fs20.readdirSync(directory2).filter((n) => n.endsWith(".receipt") && uuid2.test(n.slice(0, -8))).map((n) => n.slice(0, -8) + ".request");
    for (const file of names5) {
      const id2 = file.slice(0, -8), requestPath = path24.join(directory2, file), receiptPath = path24.join(directory2, id2 + ".receipt");
      if (!fs20.existsSync(requestPath)) {
        if (selector.requestId && fs20.existsSync(receiptPath)) throw new Error("CLI receipt has no matching request");
        continue;
      }
      const request = read3(requestPath), receipt = fs20.existsSync(receiptPath) ? read3(receiptPath) : void 0;
      if (request?.protocol !== 1 || request.owner !== owner || request.id !== id2 || !validCommand(request) || !Number.isFinite(request.expiresAt)) throw new Error("Invalid CLI request identity");
      if (receipt && (receipt.protocol !== 1 || receipt.owner !== owner || receipt.id !== id2 || !["accepted", "running", "completed", "rejected", "failed"].includes(receipt.status))) throw new Error("Invalid CLI receipt identity");
      const checkpoint = receipt?.checkpoint;
      if (checkpoint) {
        const workflowId = request.pageId ? pageExecutionId(request.pageId, request.taskId || request.workflowId, !!request.taskId) : request.taskId ? "@task:" + request.taskId : request.workflowId;
        if (typeof checkpoint.runId !== "string" || !/^[a-zA-Z0-9-]{1,256}$/.test(checkpoint.runId) || checkpoint.workflowId !== workflowId || request.runId && checkpoint.runId !== request.runId || !Number.isSafeInteger(checkpoint.revision) || checkpoint.revision < 0 || !["ready", "in_flight", "completed", "failed", "abandoned"].includes(checkpoint.phase) || !(checkpoint.nextStepId === null || typeof checkpoint.nextStepId === "string")) throw new Error("Invalid CLI receipt checkpoint");
        const presentation = presentationFields(checkpoint);
        if (presentation.executionKind !== void 0 && presentation.executionKind !== (request.taskId ? "task" : "workflow") || presentation.stepId !== request.stepId) throw new Error("CLI receipt presentation mismatch");
      }
      if (selector.requestId || (checkpoint?.runId || request.runId) === selector.runId) matches.push({ directory: directory2, owner, id: id2, request, receipt });
    }
  }
  if (selector.requestId && matches.length > 1) throw new Error("Ambiguous CLI request identity");
  matches.sort((a, b) => (b.request.submittedAt ?? b.request.expiresAt ?? 0) - (a.request.submittedAt ?? a.request.expiresAt ?? 0));
  const selected = matches[0];
  let result = { ...unknown };
  if (selected) {
    const { directory: directory2, owner, id: id2, request, receipt } = selected;
    result.requestId = id2;
    result.runId = receipt?.checkpoint?.runId || request.runId;
    if (selector.runId) result.requestIds = matches.map((m) => m.id);
    result.hostAvailable = availableHost(root, directory2, owner);
    result.receiptStatus = receipt?.status;
    result.acceptance = !receipt ? "pending" : receipt.status === "rejected" ? "rejected" : "accepted";
    result.state = receipt?.status === "rejected" ? "not-accepted" : receipt?.status === "completed" ? "finished" : receipt && receipt.status !== "failed" && result.hostAvailable ? "running" : "unknown";
    if (receipt?.checkpoint) result.checkpoint = executionSummary(receipt.checkpoint);
    if (request.command === "share-workflows" && receipt?.status === "completed") {
      if (receipt.sharingResult?.action !== request.request.action) throw new Error("Invalid shared workflow receipt");
      result.resultAvailable = true;
      if (selector.includeOutput) result.result = receipt.sharingResult;
    }
    if (request.command === "review-page" || request.command === "page-action") {
      if (receipt?.status === "completed") {
        if (!validPageManagementResult(receipt.pageManagementResult, request)) throw new Error("Invalid page management receipt");
        const value = receipt.pageManagementResult;
        result.resultAvailable = true;
        result.pageManagement = selector.includeOutput ? value : { command: value.command, pageId: value.pageId, kind: value.kind, action: value.action, applied: value.applied, reviewHash: value.reviewHash };
      }
      if ((receipt?.status === "failed" || receipt?.status === "rejected") && typeof receipt.error === "string") result.error = receipt.error.slice(0, 4e3);
    }
    const timing = receipt?.timing;
    if (timing && [timing.submittedAt, timing.receivedAt, timing.queueMs].every((n) => Number.isFinite(n) && n >= 0)) result.timing = { submittedAt: timing.submittedAt, receivedAt: timing.receivedAt, queueMs: timing.queueMs };
  }
  if (result.runId && fs20.existsSync(path24.join(root, result.runId + ".json"))) {
    const state = readExecutionCheckpoint(root, result.runId);
    if (result.checkpoint && (state.workflowId !== result.checkpoint.workflowId || state.revision < result.checkpoint.revision)) throw new Error("CLI receipt and journal disagree");
    result.checkpoint = executionSummary(state, result.checkpoint);
    const terminal = ["completed", "failed"].includes(state.phase) && checkpointUncertainties(state).length === 0;
    result.resultAvailable = terminal;
    if (terminal && (selector.runId || result.acceptance !== "rejected")) result.state = "finished";
    else if (!(selector.requestId && result.acceptance === "rejected") && (checkpointUncertainties(state).length > 0 || !result.hostAvailable || state.phase === "abandoned")) result.state = "unknown";
    if (selector.includeOutput && terminal) result.result = { phase: state.phase, steps: state.steps.map((s) => ({ stepId: s.stepId, output: s.result?.output ?? s.output, succeeded: s.result?.succeeded })) };
  }
  try {
    result.diagnostics = readExecutionTimings(root, selector);
  } catch {
    result.diagnosticsUnavailable = true;
  }
  return result;
}
async function followPluginRequest(runtime, selector, options = {}) {
  const timeout = options.timeoutMs ?? 3e4;
  if (!Number.isSafeInteger(timeout) || timeout < 0 || timeout > 864e5) throw new Error("Follow timeout must be between 0 and 86400000 ms");
  const deadline = import_perf_hooks5.performance.now() + timeout;
  let previous = "";
  for (; ; ) {
    const result = inspectPluginRequest(runtime, selector), serialized = JSON.stringify(result);
    if (serialized !== previous) {
      previous = serialized;
      options.onProgress?.(result);
    }
    if (["finished", "not-accepted"].includes(result.state)) return result;
    if (options.signal?.aborted) return { ...result, interrupted: true };
    if (import_perf_hooks5.performance.now() >= deadline) return { ...result, waitTimedOut: true };
    await new Promise((resolve17) => (0, import_timers6.setTimeout)(resolve17, Math.min(200, Math.max(1, deadline - import_perf_hooks5.performance.now()))));
  }
}

// autooc-cli.ts
var fs47 = __toESM(require("fs"));
var path48 = __toESM(require("path"));
init_execution_journal();

// execution-abandonment.ts
init_installed_workflow_location();
init_execution_lease();
init_path_identity();
init_execution_journal();
var fs21 = __toESM(require("fs"));
function inspectTerminalExecution(options) {
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const identity3 = dispositionLocation(location), state = readExecutionCheckpoint(location.runtimeDirectory, options.runId);
  return {
    ...identity3,
    runId: state.runId,
    workflowId: state.workflowId,
    definitionHash: state.definitionHash,
    revision: state.revision,
    phase: state.phase,
    causes: checkpointUncertainties(state),
    disposition: state.disposition
  };
}
async function disposeTerminalExecution(options) {
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const lease = options.lease || acquireExecutionLease(location.runtimeDirectory);
  try {
    lease.assertOwned();
    if (!samePhysicalPath(lease.directory, location.runtimeDirectory)) throw new Error("Disposition lease identity mismatch");
    const observed = inspectTerminalExecution(options);
    for (const key of ["vault", "installationDirectory", "runtimeDirectory", "vaultIdentity", "installationIdentity", "runtimeIdentity", "workflowId", "runId", "definitionHash"]) {
      if (observed[key] !== options[key]) throw new Error("Disposition observed identity changed; inspect again");
    }
    if (observed.revision !== options.revision || JSON.stringify(observed.causes) !== JSON.stringify(options.causes)) throw new Error("Execution revision or uncertainty changed; inspect again");
    const assertQuiescent = () => {
      lease.assertOwned();
      const current = dispositionLocation(resolveInstalledWorkflowLocation(options.vault, options.installationDirectory));
      if (Object.entries(current).some(([key, value]) => options[key] !== value)) throw new Error("Disposition installation identity changed");
      if (fs21.existsSync(location.configurationFile + ".write-lock") || fs21.readdirSync(location.installationDirectory).some((name) => name.startsWith("data.json.") && name.endsWith(".tmp")) || fs21.readdirSync(location.runtimeDirectory).some((name) => name.endsWith(".tmp") || name.endsWith(".write-lock"))) throw new Error("Unfinished write requires reconciliation");
      const config = JSON.parse(fs21.readFileSync(location.configurationFile, "utf8"));
      if (["tasks", "workflows"].some((kind) => !Array.isArray(config[kind]) || config[kind].some((entry) => entry.status === "running" || entry.pendingCodexApproval))) throw new Error("Active execution requires reconciliation");
      for (const name of fs21.readdirSync(location.runtimeDirectory)) {
        if (!/^[a-zA-Z0-9-]+\.json$/.test(name)) continue;
        const state = readExecutionCheckpoint(location.runtimeDirectory, name.slice(0, -5));
        if (["ready", "in_flight"].includes(state.phase)) throw new Error("Active or unfinished execution requires reconciliation");
      }
    };
    assertQuiescent();
    const journal = ExecutionJournal.open(lease, options.runId, options.definitionHash);
    await journal.disposeTerminal(options.revision, options.reason, options.acknowledgedUnknownEffects, location);
    assertQuiescent();
    return readExecutionCheckpoint(location.runtimeDirectory, options.runId);
  } finally {
    if (!options.lease) lease.release();
  }
}
async function abandonInstalledExecution(options) {
  if (!Number.isSafeInteger(options.revision) || options.revision < 0) throw new Error("Exact observed revision is required");
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const lease = options.lease || acquireExecutionLease(location.runtimeDirectory);
  try {
    lease.assertOwned();
    if (!samePhysicalPath(lease.directory, location.runtimeDirectory)) throw new Error("Lease belongs to another installation runtime");
    const state = readExecutionCheckpoint(location.runtimeDirectory, options.runId);
    if (state.workflowId !== options.workflowId) throw new Error("Execution belongs to another workflow or task");
    const journal = ExecutionJournal.open(lease, state.runId, state.definitionHash);
    await journal.abandon(options.revision, options.reason, options.acknowledgedUnknownEffects);
    return journal.snapshot();
  } finally {
    if (!options.lease) lease.release();
  }
}

// catalog-availability.ts
init_workflow_nesting();
function taskDisabledReason(task) {
  return task?.disabled === true ? `Task "${task.name || task.id}" is disabled. Enable it before running.` : void 0;
}
function workflowDisabledReason(workflow, tasks, workflows = []) {
  if (workflow.steps?.some((step) => step.stepKind === "workflow")) {
    try {
      for (const child of workflowClosure(workflow, workflows)) {
        const reason = workflowDisabledReason({ ...child, steps: child.steps.filter((step) => step.stepKind !== "workflow") }, tasks);
        if (reason) return reason;
      }
    } catch {
    }
  }
  if (workflow.disabled === true) return `Workflow "${workflow.name || workflow.id}" is disabled. Enable it before running.`;
  for (const step of workflow.steps || []) {
    if (step.disabled === true) return `Step "${step.name || step.id}" is disabled. Enable it before running.`;
    if (step.stepKind && step.stepKind !== "task") continue;
    const reason = taskDisabledReason(tasks.find((task) => task.id === step.taskId));
    if (reason) return reason;
  }
  return void 0;
}
function assertWorkflowEnabled(workflow, tasks, workflows = []) {
  const reason = workflowDisabledReason(workflow, tasks, workflows);
  if (reason) throw Object.assign(new Error(reason), { name: "DisabledExecutionError" });
}

// installed-workflow-host.ts
init_page_history_barrier();

// execution-history.ts
var fs22 = __toESM(require("fs"));
function historyDirectoryIdentity(directory2) {
  const stat = fs22.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe execution history directory");
  return `${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
}
function captureExecutionHistoryPolicy(catalog, location) {
  return {
    schemaVersion: 1,
    retainResolvedExecutions: resolveExecutionHistoryRetention(catalog),
    vault: location.vault,
    installationDirectory: location.installationDirectory,
    runtimeDirectory: location.runtimeDirectory,
    vaultIdentity: historyDirectoryIdentity(location.vault),
    installationIdentity: historyDirectoryIdentity(location.installationDirectory),
    runtimeIdentity: historyDirectoryIdentity(location.runtimeDirectory)
  };
}
function resolveExecutionHistoryRetention(catalog) {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) throw new Error("Invalid AutoOC history configuration");
  const value = catalog.retainResolvedExecutions;
  if (Object.prototype.hasOwnProperty.call(catalog, "retainResolvedExecutions")) {
    if (typeof value !== "boolean") throw new Error("Invalid resolved execution retention preference");
    return value;
  }
  return true;
}

// execution-history-cleanup.ts
var fs24 = __toESM(require("fs"));
var path26 = __toESM(require("path"));
var import_crypto22 = require("crypto");
init_installed_workflow_location();
init_path_identity();
init_execution_journal();
init_settings_writer();

// checkpoint-observation.ts
var path25 = __toESM(require("path"));
var fs23 = __toESM(require("fs"));
init_execution_journal();
init_settings_writer();
init_cooperative_json();
async function observeCheckpoint(directory2, runId2) {
  if (!/^[a-zA-Z0-9-]+$/.test(runId2)) throw new Error("Invalid execution identity");
  const evidence = [];
  const assertCurrent = () => {
    for (const { file, stat } of evidence) {
      const current = fs23.lstatSync(file);
      if (!current.isFile() || current.isSymbolicLink() || current.nlink !== 1 || current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size || current.mtimeMs !== stat.mtimeMs || current.ctimeMs !== stat.ctimeMs) throw new Error("Execution checkpoint or snapshot changed during observation");
    }
  };
  const read4 = async (file) => {
    const stat = fs23.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe execution checkpoint or snapshot");
    const text4 = await readSettingsTextAsync(file);
    if (text4 === null) throw new Error("Execution checkpoint or snapshot is absent");
    const hash4 = await hashTextCooperatively(text4);
    evidence.push({ file, stat, hash: hash4 });
    assertCurrent();
    return { text: text4, hash: hash4 };
  };
  const { text: text3 } = await read4(path25.join(directory2, runId2 + ".json"));
  let checkpoint;
  try {
    checkpoint = await parseCooperatively(text3);
  } catch {
    throw new Error("Cannot read valid execution checkpoint");
  }
  validateExecutionCheckpoint(checkpoint);
  if (checkpoint.runId !== runId2) throw new Error("Execution identity changed");
  for (const kind of ["abandonment", "disposition"]) {
    const decision = checkpoint[kind];
    if (!decision) continue;
    const snapshot = path25.join(directory2, decision.snapshot), original = await read4(snapshot);
    if (kind === "disposition" && (original.hash !== checkpoint.disposition.snapshotHash || await settingsFingerprint(snapshot) !== original.hash)) throw new Error("Disposition snapshot changed");
    const prior = await parseCooperatively(original.text);
    assertCheckpointSnapshot(checkpoint, kind, prior);
  }
  assertCurrent();
  return { checkpoint, text: text3, assertCurrent, async assertUnchanged() {
    for (const { file, hash: hash4 } of evidence) {
      if (await settingsFingerprint(file) !== hash4) throw new Error("Execution checkpoint or snapshot changed during observation");
    }
    assertCurrent();
  } };
}

// execution-history-cleanup.ts
init_catalog_transaction();
init_work_pages();
init_workflow_definition();
var digest2 = (bytes) => (0, import_crypto22.createHash)("sha256").update(bytes).digest("hex");
function tree2(runtime) {
  const files2 = /* @__PURE__ */ new Map();
  const directories = /* @__PURE__ */ new Map();
  const visit = (relative13) => {
    const full = path26.join(runtime, relative13), st = fs24.lstatSync(full);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error("History inventory requires regular runtime directories");
    const names5 = fs24.readdirSync(full).sort();
    directories.set(relative13, JSON.stringify([st.dev, st.ino, names5]));
    for (const name of names5) {
      const entry = path26.join(relative13, name);
      if (entry === "execution.lock") continue;
      const file = path26.join(runtime, entry), stat = fs24.lstatSync(file);
      if (stat.isSymbolicLink()) throw new Error("History inventory preserves linked evidence; inspect unsafe paths");
      if (stat.isDirectory()) {
        visit(entry);
        continue;
      }
      if (!stat.isFile() || stat.nlink !== 1) throw new Error("History inventory preserves non-regular or shared evidence");
      const bytes = fs24.readFileSync(file);
      files2.set(entry, { bytes, identity: JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, digest2(bytes)]) });
    }
  };
  visit("");
  return { files: files2, directories };
}
function sameTree(before, after) {
  return JSON.stringify([...before.directories]) === JSON.stringify([...after.directories]) && JSON.stringify([...before.files].map(([p, v]) => [p, v.identity])) === JSON.stringify([...after.files].map(([p, v]) => [p, v.identity]));
}
async function inventory(selection, writer) {
  const location = resolveInstalledWorkflowLocation(selection.vault, selection.installationDirectory);
  const catalog = await writer.loadAsync(location.configurationFile);
  resolveExecutionHistoryRetention(catalog);
  if (!Array.isArray(catalog.tasks) || !Array.isArray(catalog.workflows)) throw new Error("Invalid history catalog");
  validateWorkPages(catalog);
  assertNoSettingsRecovery(location.installationDirectory);
  const entries = tree2(location.runtimeDirectory), states = /* @__PURE__ */ new Map(), skipped = [];
  for (const name of entries.files.keys()) {
    if (!/^[a-zA-Z0-9-]+\.json$/.test(name)) continue;
    const runId2 = name.slice(0, -5);
    try {
      states.set(runId2, readExecutionCheckpoint(location.runtimeDirectory, runId2));
    } catch {
      skipped.push({ runId: runId2, reason: "Unknown or invalid journal; inspect preserved evidence" });
    }
  }
  const references = /* @__PURE__ */ new Set();
  const referenceText = (text3, except) => {
    for (const id2 of states.keys()) if (id2 !== except && text3.includes(id2)) references.add(id2);
  };
  const { pageRuns, ...required } = catalog;
  referenceText(JSON.stringify(required));
  const timingFiles = /* @__PURE__ */ new Map();
  for (const [name, entry] of entries.files) {
    const text3 = entry.bytes.toString("utf8");
    if (states.has(name.slice(0, -5)) && name === name.slice(0, -5) + ".json") {
      referenceText(text3, name.slice(0, -5));
      continue;
    }
    if (name.startsWith("timings" + path26.sep)) {
      let value;
      try {
        value = JSON.parse(text3);
      } catch {
      }
      if (value?.schemaVersion === 1 && value.finished === true && states.has(value.runId) && /^timing-[a-f0-9-]{36}\.json$/.test(path26.basename(name))) {
        timingFiles.set(value.runId, [...timingFiles.get(value.runId) || [], name]);
        continue;
      }
    }
    const definition = /^page-definitions[\\/]([a-zA-Z0-9-]+)\.json$/.exec(name);
    referenceText(text3, definition?.[1]);
  }
  const eligible = [];
  const { retainResolvedExecutions: _retention, ...localIdentity } = captureExecutionHistoryPolicy(catalog, location);
  const localRuns = new Set([...states].filter(([, state]) => state.historyPolicy && Object.entries(localIdentity).every(([key, value]) => state.historyPolicy[key] === value)).map(([id2]) => id2));
  for (const [runId2, state] of states) {
    let reason = "";
    const policy = state.historyPolicy, rows = (pageRuns || []).filter((row) => row.runId === runId2);
    if (!policy || !localRuns.has(runId2)) reason = "Missing or foreign installation policy; evidence preserved";
    else if (!["completed", "failed"].includes(state.phase) || state.abandonment || state.disposition || checkpointUncertainties(state).length) reason = "Pending, uncertain or recovery-dependent execution";
    else if (references.has(runId2)) reason = "Required catalog, request, receipt or recovery reference";
    else if (!state.createdAt || [...states.values()].some((other) => other.workflowId === state.workflowId && !other.createdAt) || ![...states.values()].some((other) => localRuns.has(other.runId) && other.workflowId === state.workflowId && other.createdAt && Date.parse(other.createdAt) > Date.parse(state.createdAt))) reason = "Current/latest output for this execution stream";
    else if (selection.mode === "automatic" && policy.retainResolvedExecutions) reason = "Run was admitted with history retention enabled";
    else if (rows.length > 1 || rows.some((row) => row.workflowId !== state.workflowId || row.phase !== state.phase || row.revision !== state.revision || row.uncertain)) reason = "Page history identity, revision or state needs inspection";
    else if (rows.some((row) => [...catalog.workPages || [], ...(catalog.deletedWorkPages || []).map((entry) => entry.page)].some((page) => page.id === row.pageId && page.worktreeRemoval?.status === "pending"))) reason = "Page removal/recovery review still depends on this history";
    const files2 = [runId2 + ".json", ...timingFiles.get(runId2) || []], definition = path26.join("page-definitions", runId2 + ".json");
    if (!reason && state.workflowId.startsWith("@page:")) {
      try {
        const snapshot = JSON.parse(entries.files.get(definition).bytes.toString("utf8")), row = rows[0];
        if (!row || snapshot.pageId !== row.pageId || snapshot.sourceId !== row.sourceId || snapshot.task !== row.task || pageExecutionId(row.pageId, row.sourceId, row.task) !== state.workflowId || prepareWorkflowDefinition(snapshot.definition.workflow, snapshot.definition.tasks, { ...snapshot.definition.settings, workflows: snapshot.definition.workflows }).hash !== state.definitionHash) throw new Error("mismatch");
        files2.push(definition);
      } catch {
        reason = "Page definition or historical row cannot be verified";
      }
    } else if (!reason && entries.files.has(definition)) reason = "Unexpected Page definition; evidence preserved";
    if (reason) skipped.push({ runId: runId2, reason });
    else eligible.push({ runId: runId2, files: files2 });
  }
  await writer.assertUnchanged(location.configurationFile);
  return { location, catalog, entries, eligible, skipped };
}
function reviewHash(value) {
  return digest2(Buffer.from(JSON.stringify([
    value.location,
    value.catalog,
    [...value.entries.directories],
    [...value.entries.files].map(([name, file]) => [name, file.identity])
  ])));
}
async function deleteExecutionHistory(options) {
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const assertOwner = (saving = false) => {
    options.lease.assertOwned();
    const current = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
    if (physicalPath(options.lease.directory) !== current.runtimeDirectory || JSON.stringify(current) !== JSON.stringify(location)) throw new Error("History cleanup owner or installation changed");
    assertNoSettingsRecovery(location.installationDirectory);
    if (fs24.readdirSync(location.runtimeDirectory).some((name) => name === "update-pending.json" || name.endsWith(".tmp") || name.endsWith(".write-lock"))) throw new Error("Unfinished runtime write or update requires inspection before history cleanup");
    if (!saving && fs24.readdirSync(location.installationDirectory).some((name) => name.startsWith("data.json."))) throw new Error("Settings write evidence requires inspection before history cleanup");
  };
  assertOwner();
  const writer = options.writer || new SettingsWriter();
  return catalogTransaction(location.configurationFile, async (transaction) => {
    assertOwner();
    let observed = await inventory(options, writer);
    if (options.expectedReviewHash !== void 0 && options.expectedReviewHash !== reviewHash(observed)) throw new Error("History review changed; reopen Delete previous history before confirming");
    const initial = observed, result = { deleted: [], skipped: observed.skipped, failed: [] };
    for (const original of initial.eligible) {
      const candidate = observed.eligible.find((row) => row.runId === original.runId);
      if (!candidate) {
        result.skipped.push({ runId: original.runId, reason: "Eligibility changed during cleanup; inspect again" });
        continue;
      }
      if (candidate.files.some((file) => observed.entries.files.get(file)?.identity !== initial.entries.files.get(file)?.identity)) {
        result.skipped.push({ runId: candidate.runId, reason: "Evidence changed during cleanup; inspect again" });
        continue;
      }
      try {
        const checkpoint = await observeCheckpoint(location.runtimeDirectory, candidate.runId);
        await checkpoint.assertUnchanged();
        await writer.assertUnchanged(location.configurationFile);
        assertOwner();
        if (!sameTree(observed.entries, tree2(location.runtimeDirectory))) throw new Error("History evidence or references changed; inspect again");
        const rows = observed.catalog.pageRuns || [];
        if (rows.some((row) => row.runId === candidate.runId)) {
          const next = { ...observed.catalog, pageRuns: rows.filter((row) => row.runId !== candidate.runId) };
          await writer.save(location.configurationFile, () => next, () => {
            assertOwner(true);
            checkpoint.assertCurrent();
            if (!sameTree(observed.entries, tree2(location.runtimeDirectory))) throw new Error("History evidence changed before catalog save");
          });
          observed.catalog = next;
          await options.onCommitted?.(next, writer.confirmedVersion(location.configurationFile), transaction);
        }
        await writer.assertUnchanged(location.configurationFile);
        assertOwner();
        checkpoint.assertCurrent();
        if (!sameTree(observed.entries, tree2(location.runtimeDirectory))) throw new Error("History evidence changed before deletion");
        const expected = { files: new Map(observed.entries.files), directories: new Map(observed.entries.directories) };
        for (const name of [...candidate.files].reverse()) {
          assertOwner();
          const catalogStat = fs24.lstatSync(location.configurationFile);
          if (!catalogStat.isFile() || catalogStat.isSymbolicLink() || catalogStat.nlink !== 1 || digest2(fs24.readFileSync(location.configurationFile)) !== writer.confirmedVersion(location.configurationFile).textHash) throw new Error("History catalog changed immediately before deletion");
          if (!sameTree(expected, tree2(location.runtimeDirectory))) throw new Error("History references changed immediately before deletion");
          fs24.unlinkSync(path26.join(location.runtimeDirectory, name));
          expected.files.delete(name);
          const parent = path26.dirname(name) === "." ? "" : path26.dirname(name), identity3 = JSON.parse(expected.directories.get(parent));
          identity3[2] = identity3[2].filter((entry) => entry !== path26.basename(name));
          expected.directories.set(parent, JSON.stringify(identity3));
        }
        result.deleted.push(candidate.runId);
        observed = await inventory(options, writer);
      } catch (error) {
        result.failed.push({ runId: candidate.runId, reason: String(error) });
        break;
      }
    }
    return result;
  });
}
async function maintainExecutionHistory(options, current) {
  if (!["completed", "failed"].includes(current.phase) || current.abandonment || current.disposition || checkpointUncertainties(current).length) return;
  try {
    const result = await deleteExecutionHistory(options);
    return result.deleted.length || result.failed.length ? result : void 0;
  } catch (error) {
    return { deleted: [], skipped: [], failed: [{ runId: current.runId, reason: String(error) }] };
  }
}

// workflow-code-step.ts
init_execution_journal();
init_workflow_progress();
function selectCodeStep(workflow, stepId, historical = false) {
  const matches = workflow.steps.filter((step2) => step2.id === stepId);
  if (matches.length !== 1 || !historical && matches[0].stepKind !== "code") throw new Error("Missing or ambiguous code step");
  const step = matches[0];
  return {
    id: workflow.id,
    name: `${workflow.name} \xB7 ${step.name || step.id}`,
    concurrency: workflow.concurrency,
    disabled: workflow.disabled,
    requiresAutoOCSecrets: workflow.requiresAutoOCSecrets,
    isolatedCodeStep: stepId,
    runtimeExecution: step.codeExecution?.runtimeExecution,
    steps: [{ ...step, transitions: [], transitionMode: void 0, evaluatePrompt: void 0, forceContinue: void 0 }]
  };
}
function codeStepDisplay(step) {
  const solo = step.codeExecution;
  return solo && (!step.lastRun || solo.lastRun >= step.lastRun) ? { status: solo.status, output: solo.output || "", lastRun: solo.lastRun } : { status: step.status || "pending", output: step.output || "", lastRun: step.lastRun };
}
function readCodeStepCheckpoint(runtime, workflow, stepId) {
  const selected = selectCodeStep(workflow, stepId), binding = selected.runtimeExecution;
  if (!binding) return void 0;
  const checkpoint = readExecutionCheckpoint(runtime, binding.runId);
  validateProgressBinding(selected, checkpoint, binding.runId);
  if (checkpoint.steps.some((step) => step.stepId !== stepId)) throw new Error("Isolated execution contains another step");
  return checkpoint;
}

// installed-workflow-host.ts
init_catalog_transaction();
init_path_identity();

// page-workflow.ts
var fs37 = __toESM(require("fs"));
init_page_history_barrier();
var path39 = __toESM(require("path"));
init_workflow_definition();
init_workflow_nesting();

// standalone-task.ts
init_workflow_progress();
init_cooperative_json();
function standaloneTaskWorkflow(taskId) {
  if (!taskId) throw new Error("Explicit task identity required");
  return { id: `@task:${taskId}`, name: "Standalone task", steps: [{ id: "task", stepKind: "task", taskId }] };
}

// page-workflow.ts
init_path_identity();
init_work_pages();
init_settings_writer();
init_catalog_transaction();
init_installed_workflow_location();
init_execution_lease();

// code-workflow-host.ts
init_catalog_transaction();

// retired-dependency.ts
init_workflow_nesting();
function autoOCDependencyError(item) {
  if (item.requiresAutoOCSecrets === void 0 || item.requiresAutoOCSecrets === false) return;
  const identity3 = typeof item.id === "string" ? item.id : "definition";
  return typeof item.requiresAutoOCSecrets !== "boolean" ? `Invalid AutoOC secrets dependency declaration (${identity3}); requiresAutoOCSecrets must be boolean` : `AutoOC Secrets was retired (${identity3}); adapt this definition before execution`;
}
function assertNoRetiredDependency(item) {
  const error = autoOCDependencyError(item);
  if (error) throw new Error(error);
}
function assertWorkflowDependencies(workflow, tasks, workflows = []) {
  if (workflow.steps?.some((step) => step.stepKind === "workflow")) for (const child of workflowClosure(workflow, workflows)) {
    assertWorkflowDependencies({ ...child, steps: child.steps.filter((step) => step.stepKind !== "workflow") }, tasks);
  }
  assertNoRetiredDependency(workflow);
  for (const step of workflow.steps || []) {
    assertNoRetiredDependency(step);
    if (step.stepKind === "task" || !step.stepKind && step.taskId) {
      const task = tasks.find((item) => item.id === step.taskId);
      if (task) assertNoRetiredDependency(task);
    }
  }
}

// code-workflow-host.ts
init_path_identity();
var fs26 = __toESM(require("fs"));
init_execution_lease();
init_execution_journal();
init_workflow_definition();

// workflow-session.ts
init_workflow_routing();
init_workflow_definition();
init_workflow_nesting();
async function advanceWorkflowSession(journal, definition, host, options = {}) {
  const verified = prepareWorkflowDefinition(definition.workflow, definition.tasks, { ...definition.settings, workflows: definition.workflows });
  const checkpoint = journal.snapshot();
  if (verified.hash !== definition.hash || checkpoint.definitionHash !== verified.hash || checkpoint.workflowId !== verified.workflow.id) throw new Error("Workflow definition does not match execution checkpoint");
  const plan = workflowExecutionPlan(verified), steps = plan.steps;
  if (new Set(steps.map((step) => step.id)).size !== steps.length) throw new Error("Duplicate workflow step identity");
  const limit = options.maxSteps ?? 1e4;
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid execution step limit");
  await host.onCheckpoint?.(journal.snapshot());
  for (let count = 0; count < limit; count++) {
    const state = journal.snapshot();
    const observed = state.phase === "in_flight" ? state.steps[state.steps.length - 1].result : void 0;
    if (state.phase === "in_flight" && !observed && !plan.scopes.get(state.nextStepId)?.boundary) throw new Error("Interrupted step requires reconciliation before continuation");
    if (!["ready", "in_flight"].includes(state.phase) || options.signal?.aborted) return state;
    const index = steps.findIndex((step2) => step2.id === state.nextStepId);
    if (index < 0) throw new Error("Checkpoint step is absent from workflow definition");
    const step = steps[index];
    const { outputs, input, scope } = workflowStepContext(plan, step.id, state);
    if (state.phase === "ready") {
      await journal.begin(step.id);
      try {
        await host.onCheckpoint?.(journal.snapshot());
      } catch (error) {
        await journal.finish(step.id, false, "[progress publication failed before step effects]", null);
        throw error;
      }
      if (options.signal?.aborted) {
        await journal.finish(step.id, false, "[cancelled before step effects]", null);
        await host.onCheckpoint?.(journal.snapshot());
        return journal.snapshot();
      }
    }
    const last = state.steps.filter((item) => item.status !== "in_flight").slice(-1)[0];
    const result = observed || (scope.boundary === "enter" ? { succeeded: true, output: input } : scope.boundary === "return" ? { succeeded: last?.status === "completed", output: last?.output || "", cancelled: last?.result?.cancelled } : await host.execute(step, input, outputs, options.signal));
    if (typeof result.succeeded !== "boolean" || typeof result.output !== "string") throw new Error("Invalid execution result");
    if (result.cancelled !== void 0 && (typeof result.cancelled !== "boolean" || result.cancelled && result.succeeded)) throw new Error("Invalid cancellation result");
    const output = observed ? result.output : host.redact(result.output);
    if (typeof output !== "string") throw new Error("Invalid redacted output");
    if (!observed) await journal.recordResult({ ...result, output });
    if (result.cancelled) {
      await journal.finish(step.id, false, output, null);
      await host.onCheckpoint?.(journal.snapshot());
      return journal.snapshot();
    }
    if (options.signal?.aborted) {
      await host.onCheckpoint?.(journal.snapshot());
      return journal.snapshot();
    }
    outputs[scope.localId] = output;
    const transitions = step.transitions || [];
    const next = await resolveWorkflowTransition(steps, index, output, result.succeeded, transitions, outputs, {
      evaluate: async (transition, target, input2) => {
        if (options.signal?.aborted) throw new Error("Workflow cancelled before evaluation");
        const key = String(transitions.indexOf(transition));
        const saved = journal.snapshot().steps.slice(-1)[0].evaluations?.find((entry) => entry.key === key);
        if (saved?.status === "completed") return saved.output;
        if (saved) throw new Error("Interrupted evaluation requires reconciliation; it cannot be replayed");
        await journal.recordEvaluation(key);
        await host.onCheckpoint?.(journal.snapshot());
        if (options.signal?.aborted) throw new Error("Workflow cancelled before evaluation effects");
        const response = host.redact(await host.evaluate(transition, target, input2));
        await journal.recordEvaluation(key, response);
        return response;
      },
      onError: (kind, error) => {
        host.onTransitionError(kind, error);
        if (kind === "eval") throw error;
      }
    });
    if (options.signal?.aborted) return journal.snapshot();
    await journal.finish(step.id, result.succeeded, output, workflowPlanNext(plan, step.id, next.nextStepId));
    await host.onCheckpoint?.(journal.snapshot());
  }
  return journal.snapshot();
}

// code-runtime.ts
function executeCode(options) {
  const fs48 = require("fs");
  const path49 = require("path");
  const vm2 = require("vm");
  const vaultBase = options.vaultBase;
  const defaultCwd = options.cwd;
  const resolveInVault = (p) => {
    const root = fs48.realpathSync(vaultBase);
    const resolved = path49.resolve(root, p || ".");
    if (resolved !== root && !resolved.startsWith(root + path49.sep)) {
      throw new Error(`Path escapes vault: ${p}`);
    }
    let current = root;
    for (const component of path49.relative(root, resolved).split(path49.sep).filter(Boolean)) {
      current = path49.join(current, component);
      try {
        if (fs48.lstatSync(current).isSymbolicLink()) throw new Error("Linked vault paths are unsupported");
      } catch (error) {
        if (error.code === "ENOENT") break;
        throw error;
      }
    }
    return resolved;
  };
  const readText = (p) => fs48.readFileSync(p, "utf8");
  const writeText = (p, content) => {
    fs48.mkdirSync(path49.dirname(p), { recursive: true });
    fs48.writeFileSync(p, String(content), "utf8");
    return p;
  };
  const sandbox = {
    input: options.input ?? "",
    outputs: options.outputs || {},
    String,
    Number,
    Boolean,
    Array,
    Object,
    JSON,
    Math,
    Date,
    RegExp,
    console: { log: options.log || (() => {
    }) }
  };
  if (options.codeAllowVault) {
    sandbox.vault = {
      basePath: vaultBase,
      resolve: (p) => resolveInVault(p),
      read: (p) => readText(resolveInVault(p)),
      write: (p, content) => {
        const full = writeText(resolveInVault(p), content);
        options.onVaultMutation?.({ path: full, operation: "write" });
        return full;
      },
      append: (p, content) => {
        const full = resolveInVault(p);
        fs48.mkdirSync(path49.dirname(full), { recursive: true });
        fs48.appendFileSync(full, String(content), "utf8");
        options.onVaultMutation?.({ path: full, operation: "append" });
        return full;
      },
      exists: (p) => fs48.existsSync(resolveInVault(p)),
      list: (p = ".") => fs48.readdirSync(resolveInVault(p))
    };
  }
  if (options.codeAllowFiles) {
    sandbox.files = {
      cwd: defaultCwd,
      resolve: (p) => path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p || "."),
      read: (p) => readText(path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p)),
      write: (p, content) => writeText(path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p), content),
      append: (p, content) => {
        const full = path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p);
        fs48.mkdirSync(path49.dirname(full), { recursive: true });
        fs48.appendFileSync(full, String(content), "utf8");
        return full;
      },
      exists: (p) => fs48.existsSync(path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p)),
      list: (p = ".") => fs48.readdirSync(path49.isAbsolute(p) ? path49.resolve(p) : path49.resolve(defaultCwd, p))
    };
  }
  if (options.codeAllowTerminal) {
    const { execSync } = require("child_process");
    sandbox.terminal = {
      run: (command, options2 = {}) => execSync(String(command), {
        cwd: options2.cwd ? path49.isAbsolute(options2.cwd) ? options2.cwd : path49.resolve(defaultCwd, options2.cwd) : defaultCwd,
        timeout: Math.min(Math.max(options2.timeoutMs || 3e4, 1e3), 6e5),
        encoding: "utf8",
        windowsHide: true
      })
    };
  }
  if (options.exposePaths === false) {
    if (sandbox.vault) {
      delete sandbox.vault.basePath;
      delete sandbox.vault.resolve;
    }
    if (sandbox.files) {
      delete sandbox.files.cwd;
      delete sandbox.files.resolve;
    }
  }
  const inputVar = options.codeInputVar || "input";
  const outputVar = options.codeOutputVar || "output";
  const preamble = `var ${inputVar} = input; var ${outputVar} = "";`;
  const result = vm2.runInNewContext(preamble + "\n" + options.code + "\n;" + outputVar, sandbox, { timeout: 9e5 });
  return String(result == null ? "" : result);
}
var CodeExecutionError = class extends Error {
};
function codeNodeExecutable() {
  if (!process.versions.electron) return process.execPath;
  const fs48 = require("fs");
  const path49 = require("path");
  const directories = (process.env.PATH || process.env.Path || "").split(path49.delimiter).map((directory2) => directory2.trim().replace(/^"|"$/g, "")).filter((directory2) => path49.isAbsolute(directory2));
  if (process.platform === "win32") {
    for (const base of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
      if (base && path49.isAbsolute(base)) directories.push(path49.join(base, "nodejs"));
    }
  } else directories.push("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin");
  for (const directory2 of directories) {
    const file = path49.join(directory2, process.platform === "win32" ? "node.exe" : "node");
    try {
      if (fs48.statSync(file).isFile()) {
        fs48.accessSync(file, fs48.constants.X_OK);
        return file;
      }
    } catch {
    }
  }
  throw new Error("Code tasks need Node.js 18 or later. Install Node.js and restart Obsidian, then try again.");
}
async function executeCodeAsync(options, signal) {
  if (signal?.aborted) throw new Error("Code execution stopped; external effects may be unconfirmed");
  const { log, onVaultMutation } = options;
  const data = {
    vaultBase: options.vaultBase,
    cwd: options.cwd,
    code: options.code,
    input: options.input,
    outputs: options.outputs,
    codeInputVar: options.codeInputVar,
    codeOutputVar: options.codeOutputVar,
    codeAllowVault: options.codeAllowVault,
    codeAllowFiles: options.codeAllowFiles,
    codeAllowTerminal: options.codeAllowTerminal,
    exposePaths: options.exposePaths
  };
  const workerSource = `
    const {parentPort, workerData} = require('worker_threads');
    const execute = ${executeCode.toString()};
    try {
      const output = execute({...workerData,
        log: (...args) => parentPort.postMessage({type:'log', text:args.map(String).join(' ')}),
        onVaultMutation: mutation => parentPort.postMessage({type:'mutation', mutation})});
      parentPort.postMessage({type:'result', output});
    } catch(error) { parentPort.postMessage({type:'error', text:String(error),
      name: typeof error?.name === 'string' ? error.name : 'Error',
      message: typeof error?.message === 'string' ? error.message : String(error)}); }
  `;
  const source = `
    if (Number(process.versions.node.split('.')[0]) < 18) throw Error('Code tasks need Node.js 18 or later');
    const {Worker} = require('worker_threads');
    process.on('disconnect', () => process.exit(1));
    const send = message => { if (process.connected) process.send(message); else process.exit(1); };
    process.once('message', data => {
      const worker = new Worker(${JSON.stringify(workerSource)}, {eval:true,workerData:data});
      let finished = false;
      const finish = message => {
        if (finished) return; finished = true;
        if (process.connected) process.send(message, () => process.exit(0)); else process.exit(1);
      };
      worker.on('message', message => message.type === 'result' || message.type === 'error' ? finish(message) : send(message));
      worker.once('error', () => finish({type:'runner-error'}));
      worker.once('exit', () => { if (!finished) finish({type:'runner-error'}); });
    });
    send({type:'ready'});
  `;
  const { spawn: spawn4 } = require("child_process");
  const child = spawn4(codeNodeExecutable(), ["-e", source], {
    cwd: options.cwd,
    windowsHide: true,
    detached: process.platform !== "win32",
    // Electron and the installed Node can use different V8 serialization versions.
    stdio: ["ignore", "ignore", "pipe", "ipc"],
    serialization: "json"
  });
  let closed = false, diagnostic = "", startupTimer;
  let resultTimer;
  let resultTimedOut = false;
  let dispatched = false, observedResult = false;
  let killTimer;
  let killer;
  const closedPromise = new Promise((resolve17) => child.once("close", () => {
    closed = true;
    resolve17();
  }));
  child.stderr?.on("data", (chunk) => {
    diagnostic = (diagnostic + String(chunk)).slice(-2e3);
  });
  const stop = () => {
    if (!child.pid || closed || child.exitCode !== null || child.signalCode !== null) return;
    const fallback = () => {
      try {
        if (!closed) child.kill("SIGKILL");
      } catch {
      }
    };
    const terminateTree = signal?.aborted || resultTimedOut || dispatched && !observedResult;
    if (terminateTree && process.platform === "win32") {
      const path49 = require("path");
      const system = process.env.SystemRoot || "C:\\Windows";
      killer = spawn4(path49.join(system, "System32", "taskkill.exe"), ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      killTimer = setTimeout(fallback, 2e3);
      killer.on("error", () => {
        clearTimeout(killTimer);
        fallback();
      });
      killer.once("close", () => {
        clearTimeout(killTimer);
        fallback();
      });
    } else if (terminateTree && process.platform !== "win32") {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        fallback();
      }
    } else fallback();
  };
  let abort;
  try {
    return await new Promise((resolve17, reject) => {
      let settled = false;
      const fail2 = (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      };
      abort = () => fail2(new Error("Code execution stopped; commands already started may still have effects"));
      signal?.addEventListener("abort", abort, { once: true });
      child.on("error", fail2);
      child.once("disconnect", () => fail2(new Error("Code runner disconnected without a result; effects may be unconfirmed")));
      child.once("close", (code) => fail2(new Error(`Code runner exited without a result (${code}). ${diagnostic}`)));
      startupTimer = setTimeout(() => fail2(new Error("The code runner did not start. Check your Node.js installation.")), 3e4);
      child.on("message", (message) => {
        if (settled) return;
        try {
          if (message.type === "ready") {
            if (dispatched) return;
            dispatched = true;
            clearTimeout(startupTimer);
            resultTimer = setTimeout(() => {
              resultTimedOut = true;
              fail2(new Error("Code runner result timed out; effects may be unconfirmed"));
            }, 93e4);
            child.send(data, (error) => {
              if (error) fail2(error);
            });
          } else if (message.type === "log") log?.(message.text);
          else if (message.type === "mutation") onVaultMutation?.(message.mutation);
          else if (message.type === "result") {
            observedResult = true;
            settled = true;
            resolve17(message.output);
          } else if (message.type === "runner-error") fail2(new Error("Code worker ended without a result; effects may be unconfirmed"));
          else if (message.type === "error") {
            observedResult = true;
            const error = new CodeExecutionError(message.message);
            error.name = message.name;
            error.toString = () => message.text;
            fail2(error);
          }
        } catch (error) {
          fail2(error);
        }
      });
      if (signal?.aborted) abort();
    });
  } finally {
    clearTimeout(startupTimer);
    clearTimeout(resultTimer);
    if (abort) signal?.removeEventListener("abort", abort);
    try {
      stop();
    } catch {
    }
    let closeTimer;
    try {
      await Promise.race([closedPromise, new Promise((resolve17) => {
        closeTimer = setTimeout(resolve17, 3e3);
      })]);
    } finally {
      clearTimeout(closeTimer);
      clearTimeout(killTimer);
      if (killer) {
        try {
          killer.kill();
        } catch {
        }
        killer.unref();
      }
    }
    if (!closed) {
      try {
        if (child.connected) child.disconnect();
      } catch {
      }
      child.stderr?.destroy();
      child.unref();
      throw new Error("Code runner termination is unconfirmed; inspect the existing run before continuing");
    }
  }
}

// code-vault-mutations.ts
async function runWithVaultMutations(factory, execute) {
  const batch = factory?.();
  let result;
  let failed = false;
  let original;
  try {
    result = await execute(batch?.record);
  } catch (error) {
    failed = true;
    original = error;
  }
  try {
    await batch?.flush();
  } catch (refreshError) {
    if (!failed) throw refreshError;
    const combined = new Error(`${String(original)}; ${String(refreshError)}`);
    combined.cause = original;
    throw combined;
  }
  if (failed) throw original;
  return result;
}

// workflow-delay.ts
function workflowDelay(value = 0, unit = "seconds") {
  if (!Number.isFinite(value)) throw new Error("Invalid workflow delay");
  const amount = Math.max(0, value);
  const milliseconds = amount * (unit === "hours" ? 36e5 : unit === "minutes" ? 6e4 : 1e3);
  if (!Number.isSafeInteger(Math.ceil(milliseconds))) throw new Error("Workflow delay is too large");
  return { milliseconds, output: `[delay ${amount} ${unit}]` };
}
function waitForWorkflowDelay(milliseconds, signal) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return Promise.reject(new Error("Invalid workflow delay"));
  return new Promise((resolve17, reject) => {
    let timer;
    let remaining = milliseconds;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      const error = new Error("Workflow delay cancelled");
      error.name = "AbortError";
      reject(error);
    };
    const schedule = () => {
      const chunk = Math.min(remaining, 2147483647);
      remaining -= chunk;
      timer = setTimeout(() => {
        if (remaining > 0) schedule();
        else {
          cleanup();
          resolve17();
        }
      }, chunk);
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });
    schedule();
  });
}

// workflow-handoff.ts
function extractSection(output, title) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = output.match(
    new RegExp(`(?:^|\\r?\\n)## ${escaped}\\s*(?:\\r?\\n)+([\\s\\S]*?)(?=(?:\\r?\\n){2}---(?:\\r?\\n){2}## |$)`)
  );
  return match ? match[1].trim() : "";
}
function extractContextForHandoff(output) {
  const cleaned = output;
  if (!cleaned) return "";
  const response = cleaned.startsWith("## Response\n") || cleaned.startsWith("## Response\r\n") ? extractSection(cleaned, "Response") : "";
  const touchedFiles = extractSection(cleaned, "Touched files");
  const parts = [];
  if (response) {
    parts.push(`PRIMARY HANDOFF INPUT \u2014 use this as the main input for the current task:

${response}`);
    if (touchedFiles) {
      parts.push(`DIAGNOSTIC ONLY \u2014 touched files (do not re-read unless the current task explicitly asks):

${touchedFiles}`);
    }
  } else {
    const primary = cleaned;
    parts.push(`PRIMARY HANDOFF INPUT \u2014 use this as the main input for the current task:

${primary}`);
  }
  return parts.join("\n\n");
}
function workflowTaskPrompt(prompt, workflow, previous) {
  if (!workflow.handoffOutput || !previous) return prompt;
  const previousStep = workflow.steps.find((s) => s.id === previous.stepId);
  const sourceLine = previousStep ? `Source: step "${previousStep.name || previous.stepId}" (${previousStep.stepKind}${previousStep.taskId ? ` -> task ${previousStep.taskId}` : ""})` : `Source: step ${previous.stepId}`;
  const cleanOutput = previousStep?.stepKind === "code" ? `PRIMARY HANDOFF INPUT \u2014 use this as the main input for the current task:

${previous.output}` : extractContextForHandoff(String(previous.output || ""));
  const contextBlock = [
    "",
    "=== WORKFLOW HANDOFF CONTEXT ===",
    sourceLine,
    "The previous step's output below is the PRIMARY INPUT for this task.",
    "Touched files are DIAGNOSTIC ONLY \u2014 do not re-read them unless this task explicitly asks.",
    "",
    cleanOutput || String(previous.output || "").trim(),
    "=== END WORKFLOW HANDOFF CONTEXT ==="
  ].join("\n");
  return `${prompt}
${contextBlock}`;
}

// workflow-recovery.ts
init_workflow_definition();
init_workflow_routing();
init_workflow_nesting();
async function reconcileWorkflowTask(journal, definition, read4, host) {
  const state = journal.snapshot();
  const verified = prepareWorkflowDefinition(definition.workflow, definition.tasks, { ...definition.settings, workflows: definition.workflows });
  const plan = workflowExecutionPlan(verified);
  if (verified.hash !== definition.hash || state.definitionHash !== verified.hash || state.workflowId !== verified.workflow.id) throw new Error("Recovery definition mismatch");
  if (state.phase !== "in_flight") return state;
  const step = state.steps[state.steps.length - 1];
  if (!step.codexThreadId || !step.codexTurnId) throw new Error("Exact Codex identity is unavailable; manual reconciliation required");
  const result = await read4(step.codexThreadId, step.codexTurnId);
  if (result.threadId !== step.codexThreadId || result.turnId !== step.codexTurnId) throw new Error("Recovery execution identity mismatch");
  if (!["completed", "failed", "interrupted"].includes(result.status)) return state;
  if (typeof result.output !== "string") throw new Error("Recovery output is unavailable");
  const index = plan.steps.findIndex((item) => item.id === step.stepId);
  if (index < 0) throw new Error("Recovery step is missing");
  const output = host.redact(result.output);
  if (typeof output !== "string") throw new Error("Invalid redacted recovery output");
  const { outputs, scope } = workflowStepContext(plan, step.stepId, state);
  outputs[scope.localId] = output;
  const succeeded = result.status === "completed";
  await journal.recordResult({ succeeded, output, cancelled: result.status === "interrupted" });
  if (result.status === "interrupted") {
    await journal.finish(step.stepId, false, output, null);
    return journal.snapshot();
  }
  const transitions = plan.steps[index].transitions || [];
  if (transitions.some((t) => t.mode === "eval")) return journal.snapshot();
  const next = await resolveWorkflowTransition(
    plan.steps,
    index,
    output,
    succeeded,
    transitions,
    { ...outputs },
    { evaluate: async () => {
      throw new Error("Reconciliation cannot launch a model evaluation");
    }, onError: host.onTransitionError.bind(host) }
  );
  await journal.finish(step.stepId, succeeded, output, workflowPlanNext(plan, step.stepId, next.nextStepId));
  return journal.snapshot();
}

// workflow-branch.ts
init_path_identity();
var path27 = __toESM(require("path"));
var import_child_process5 = require("child_process");
function validateBranchOptions(task) {
  if (task.branch !== void 0 && typeof task.branch !== "string") throw new Error("Branch must be a string");
  if (task.createBranch !== void 0 && typeof task.createBranch !== "boolean") throw new Error("createBranch must be boolean");
  if (task.createBranch && !task.branch?.trim()) throw new Error("Creating a branch requires its name");
  if (task.branch?.trim()) {
    try {
      (0, import_child_process5.execFileSync)("git", ["check-ref-format", "--branch", task.branch], { stdio: "ignore", windowsHide: true });
    } catch {
      throw new Error("Invalid Git branch name");
    }
    if (task.branch.startsWith("-") || task.branch.includes("@{")) throw new Error("Invalid Git branch name");
  }
}
function git(cwd, args) {
  try {
    const output = (0, import_child_process5.execFileSync)("git", ["-c", `safe.directory=${cwd.replace(/\\/g, "/")}`, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    return args.includes("-z") ? output : output.trim();
  } catch {
    throw new Error("Git branch operation failed; working tree preserved, no forced checkout or cleanup");
  }
}
function branchRepository(cwd, vault) {
  const directory2 = physicalPath(git(physicalPath(cwd), ["rev-parse", "--show-toplevel"]));
  if (!isWithinPhysicalPath(vault, directory2)) throw new Error("Git repository is outside the selected vault");
  const metadata = physicalPath(git(directory2, ["rev-parse", "--absolute-git-dir"]));
  const common = physicalPath(path27.resolve(directory2, git(directory2, ["rev-parse", "--git-common-dir"])));
  if (!isWithinPhysicalPath(vault, metadata) || !isWithinPhysicalPath(vault, common)) throw new Error("Git metadata is outside the selected vault");
  return directory2;
}
function preflightTaskBranch(task, cwd, vault) {
  if (!task.branch?.trim() || task.createBranch) return;
  const directory2 = branchRepository(cwd, vault);
  if (git(directory2, ["branch", "--show-current"]) === task.branch) return;
  const untracked = git(directory2, ["ls-files", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean);
  const target = git(directory2, ["ls-tree", "-r", "--name-only", "-z", task.branch]).split("\0").filter(Boolean);
  const collision = untracked.some((file) => target.some((name) => name === file || name.startsWith(file + "/") || file.startsWith(name + "/")));
  if (git(directory2, ["status", "--porcelain", "--untracked-files=no"]) || collision) {
    throw new Error("Git Branch cannot switch while the working tree has uncommitted changes. Clear Git Branch to use the current branch, or commit/stash your work first. No task was started.");
  }
}
async function prepareTaskBranch(journal, task, cwd, vault, handoff) {
  validateBranchOptions(task);
  const state = journal.snapshot();
  const previous = handoff ? [...state.steps].reverse().find((step) => step.branch)?.branch : void 0;
  if (!previous && !task.branch?.trim() && !handoff) return;
  const directory2 = branchRepository(cwd, vault);
  if (previous) {
    if (!samePhysicalPath(branchRepository(previous.directory, vault), directory2) || git(directory2, ["branch", "--show-current"]) !== previous.name) throw new Error("Workflow branch changed; reconcile before continuation");
  } else if (task.branch?.trim()) {
    const name2 = task.createBranch ? `${task.branch}-${state.runId.slice(0, 8)}-${state.steps.length}` : task.branch;
    git(directory2, task.createBranch ? ["checkout", "-b", name2] : ["checkout", name2]);
  }
  const name = git(directory2, ["branch", "--show-current"]);
  if (!name) throw new Error("Workflow branch requires an attached Git branch");
  await journal.recordBranch({ directory: directory2, name });
}
function verifyWorkflowBranch(journal, vault) {
  const branch = [...journal.snapshot().steps].reverse().find((step) => step.branch)?.branch;
  if (branch && git(branchRepository(branch.directory, vault), ["branch", "--show-current"]) !== branch.name) throw new Error("Workflow branch changed; reconcile before continuation");
}

// workflow-approval.ts
var fs25 = __toESM(require("fs"));
var path28 = __toESM(require("path"));
var import_crypto23 = require("crypto");
init_execution_journal();
init_execution_lease();
function responseFile(directory2, runId2, token) {
  if (!/^[a-f0-9-]+$/.test(token)) throw new Error("Invalid approval identity");
  return path28.join(directory2, `${runId2}-${token}.approval.json`);
}
function answerWorkflowApproval(directory2, runId2, token, approved) {
  if (typeof approved !== "boolean") throw new Error("Explicit approval decision required");
  const state = readExecutionCheckpoint(directory2, runId2), step = state.steps.slice(-1)[0];
  if (state.phase !== "in_flight" || step?.approval?.token !== token || step.result) throw new Error("Approval is no longer pending");
  const owner = readExecutionLeaseOwner(directory2);
  if (owner.token !== step.approval.ownerToken) throw new Error("Approval owner changed; reconcile execution");
  try {
    process.kill(owner.pid, 0);
  } catch {
    throw new Error("Approval owner is unavailable; reconcile execution");
  }
  fs25.writeFileSync(responseFile(directory2, runId2, token), JSON.stringify({ runId: runId2, token, approved }), { encoding: "utf8", flag: "wx", mode: 384 });
  return { runId: runId2, approval: token, decision: approved ? "approve" : "deny", recorded: true };
}
async function awaitWorkflowApproval(journal, directory2, request, redact, signal, onCheckpoint) {
  const token = (0, import_crypto23.randomUUID)(), runId2 = journal.snapshot().runId;
  const ownerToken = readExecutionLeaseOwner(directory2).token;
  await journal.recordApproval({ token, ownerToken, requestId: request.requestId, kind: request.kind, summary: redact(request.summary) });
  await onCheckpoint?.(journal.snapshot());
  const file = responseFile(directory2, runId2, token);
  const approved = await new Promise((resolve17, reject) => {
    const finish = (error, value) => {
      clearInterval(timer);
      signal?.removeEventListener("abort", abort);
      error ? reject(error) : resolve17(value);
    };
    const abort = () => finish(new Error("Approval interrupted; execution requires reconciliation"));
    const timer = setInterval(() => {
      try {
        if (!fs25.existsSync(file)) return;
        const stat = fs25.lstatSync(file);
        if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Invalid approval response file");
        const response = JSON.parse(fs25.readFileSync(file, "utf8"));
        if (response.runId !== runId2 || response.token !== token || typeof response.approved !== "boolean") throw new Error("Approval response identity mismatch");
        finish(void 0, response.approved);
      } catch {
        finish(new Error("Cannot read matching approval response"));
      }
    }, 100);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
  await journal.recordApproval();
  await onCheckpoint?.(journal.snapshot());
  return approved;
}

// code-workflow-host.ts
init_workflow_nesting();
init_execution_timing();
function supportsSharedWorkflow(definition, tasks) {
  assertWorkflowDependencies(definition.workflow, definition.tasks, definition.workflows);
  return !definition.workflow.requiresAutoOCSecrets && !definition.tasks.some((task) => task.requiresAutoOCSecrets) && ![definition.workflow, ...definition.workflows || []].some((w) => w.steps.some((step) => !["code", "delay", "task", "workflow"].includes(step.stepKind || "task"))) && definition.tasks.every((task) => !!tasks?.supports(task));
}
async function runCodeWorkflowHost(options) {
  return withExecutionTiming(options.runtimeDirectory, { runId: options.resumeRunId }, (timing) => executeTimedWorkflow({ ...options, timing, onCheckpoint: (checkpoint) => options.onCheckpoint?.(checkpoint, timing) || Promise.resolve() }), options.timing);
}
async function executeTimedWorkflow(options) {
  if (!options.reconcile) assertWorkflowEnabled(options.definition.workflow, options.definition.tasks, options.definition.workflows);
  assertWorkflowDependencies(options.definition.workflow, options.definition.tasks, options.definition.workflows);
  const definition = prepareWorkflowDefinition(options.definition.workflow, options.definition.tasks, { ...options.definition.settings, workflows: options.definition.workflows });
  if (definition.hash !== options.definition.hash) throw new Error("Workflow definition changed");
  if (options.reconcile && !options.resumeRunId) throw new Error("Reconciliation requires an existing run identity");
  if (options.maxSteps !== void 0 && (!Number.isSafeInteger(options.maxSteps) || options.maxSteps < 1)) throw new Error("Invalid execution step limit");
  const plan = workflowExecutionPlan(definition), steps = plan.steps;
  if (definition.tasks.some((task) => !options.tasks?.supports(task))) throw new Error("No adapter for referenced workflow task");
  if (!supportsSharedWorkflow(definition, options.tasks)) throw new Error("Unsupported step, task or model evaluation in this host");
  if (steps.some((step) => step.transitionMode === "eval" || step.transitions?.some((t) => t.mode === "eval")) && !options.evaluate) throw new Error("Model evaluation adapter is required");
  const entry = steps.find((step) => step.id === plan.entry);
  if (!entry) throw new Error("Workflow has no entry step");
  const lease = options.lease || acquireExecutionLease(options.runtimeDirectory);
  const ownsLease = !options.lease;
  let ownedAdmission;
  let failed = false;
  let failure;
  try {
    lease.assertOwned();
    if (!samePhysicalPath(options.runtimeDirectory, lease.directory)) throw new Error("Execution lease belongs to another runtime");
    const admission = options.admission || executionCoordinator(lease).admit(definition, options.vaultBase, options.resumeRunId);
    if (!options.admission) ownedAdmission = admission;
    admission.assertOwned(lease, definition);
    if (!options.admission) {
      const publish2 = options.onCheckpoint;
      options = { ...options, onCheckpoint: async (checkpoint) => {
        admission.bind(checkpoint);
        await publish2?.(checkpoint);
        admission.confirm(checkpoint);
      } };
    }
    const resumed = options.resumeRunId === void 0 ? void 0 : ExecutionJournal.open(lease, options.resumeRunId, definition.hash, options.timing);
    if (resumed) bindTimingRun(resumed.snapshot().runId, options.timing);
    if (resumed?.snapshot().phase === "abandoned") throw new Error("Abandoned execution cannot be resumed; inspect its unknown outcome before starting new work");
    if (resumed && resumed.snapshot().workflowId !== definition.workflow.id) throw new Error("Execution belongs to another workflow");
    if (resumed) admission.bind(resumed.snapshot());
    if (resumed && [definition.workflow, ...definition.workflows || []].some((w) => w.handoffBranch) && ["ready", "in_flight"].includes(resumed.snapshot().phase)) {
      verifyWorkflowBranch(resumed, options.vaultBase);
    }
    if (options.publicationRecovery && (!resumed || resumed.snapshot().phase !== "failed")) throw new Error("Recovery requires the original failed run");
    if (!options.publicationRecovery && resumed && ["completed", "failed"].includes(resumed.snapshot().phase)) {
      const state = resumed.snapshot();
      await options.onCheckpoint?.(state);
      return state;
    }
    if (resumed?.snapshot().phase === "in_flight" && !resumed.snapshot().steps.slice(-1)[0].result && !plan.scopes.get(resumed.snapshot().nextStepId)?.boundary) {
      if (!options.reconcile || !options.tasks?.reconcile) throw new Error("Interrupted execution requires reconciliation; cannot replay effects");
      const step = steps.find((step2) => step2.id === resumed.snapshot().nextStepId);
      const task = definition.tasks.find((task2) => task2.id === step?.taskId);
      if (!task) throw new Error("Interrupted step has no recoverable task");
      const result = await reconcileWorkflowTask(resumed, definition, (thread, turn) => options.tasks.reconcile(task, thread, turn), {
        redact: options.redact,
        evaluate: options.evaluate || (async () => {
          throw new Error("Model evaluation unavailable");
        }),
        onTransitionError: () => {
        }
      });
      await options.onCheckpoint?.(JSON.parse(JSON.stringify(result)));
      return result;
    }
    if (options.reconcile && resumed) {
      await options.onCheckpoint?.(resumed.snapshot());
      return resumed.snapshot();
    }
    const journal = await catalogTransaction(lease.directory + "/journal-admission", async () => {
      for (const file of fs26.readdirSync(lease.directory)) {
        if (!/^[a-f0-9-]+\.json$/.test(file)) continue;
        if (fs26.lstatSync(lease.directory + "/" + file).isSymbolicLink()) throw new Error("Execution checkpoint cannot be a link");
        const prior = readExecutionCheckpoint(lease.directory, file.slice(0, -5));
        if (prior.disposition && (prior.workflowId === definition.workflow.id || options.dependentRunIds?.includes(prior.runId))) {
          assertDispositionApplicable(lease.directory, prior);
        }
        const resolved = prior.phase === "abandoned" || prior.disposition || ["completed", "failed"].includes(prior.phase) && !checkpointUncertainties(prior).length;
        if (prior.runId !== options.resumeRunId && !resolved && !admission.permitsPending(prior)) {
          throw new Error(`Previous execution requires continuation or reconciliation (run ${prior.runId}, workflow ${prior.workflowId}, step ${prior.nextStepId}). No new task was started.`);
        }
      }
      const journal2 = resumed || await ExecutionJournal.create(lease, definition.workflow.id, definition.hash, entry.id, options.timing, options.historyPolicy);
      if (options.publicationRecovery) {
        const state = journal2.snapshot(), previous = state.steps.slice(0, -1);
        const failed2 = state.steps[state.steps.length - 1];
        if (!failed2 || !previous.some((s) => s.codexTurnId && s.result?.succeeded) || previous.some((s) => s.status !== "completed" || !s.result?.succeeded))
          throw new Error("Recovery requires a confirmed provider result and completed history");
        const pending = [failed2.stepId], visited = /* @__PURE__ */ new Set();
        while (pending.length) {
          const id2 = pending.pop();
          if (visited.has(id2)) continue;
          visited.add(id2);
          const i = steps.findIndex((s) => s.id === id2), step = steps[i];
          if (!step || step.stepKind !== "code" || previous.some((s) => s.stepId === id2) || plan.scopes.get(id2)?.boundary || definition.workflows?.length)
            throw new Error("Recovery route leaves the pending Code steps");
          const edges = step.transitions || [];
          if (edges.some((t) => t.mode === "eval")) throw new Error("Recovery cannot invoke a provider");
          for (const edge of edges) {
            if (edge.mode === "conditional" && !edge.forceContinue && edge.condition?.trim() === "false") continue;
            if (steps.findIndex((s) => s.id === edge.toStepId) <= i) throw new Error("Recovery requires forward-only Code routes");
            pending.push(edge.toStepId);
          }
          if (!edges.length && steps[i + 1]) pending.push(steps[i + 1].id);
        }
        await journal2.reopenPublicationFailure(options.publicationRecovery);
      }
      admission.bind(journal2.snapshot());
      return journal2;
    });
    bindTimingRun(journal.snapshot().runId, options.timing);
    return await advanceWorkflowSession(journal, definition, {
      async execute(step, input, outputs, signal) {
        admission.assertOwned(lease, definition);
        const context = workflowStepContext(plan, step.id, journal.snapshot());
        const workflow = context.scope.workflow;
        if ([definition.workflow, ...definition.workflows || []].some((w) => w.handoffBranch)) verifyWorkflowBranch(journal, options.vaultBase);
        if (!step.stepKind || step.stepKind === "task") {
          const task = definition.tasks.find((task2) => task2.id === step.taskId);
          if (!task || !options.tasks) throw new Error("Workflow task adapter is unavailable");
          const stepIndex = journal.snapshot().steps.length - 1;
          await prepareTaskBranch(journal, task, task.workingDirectory || definition.settings.workingDirectory || options.vaultBase, options.vaultBase, context.scope.handoffBranch);
          const prompt = workflowTaskPrompt(task.prompt || "", workflow, context.previous);
          let observing = true;
          const providerFinished = startPhaseTiming(task.taskKind === "code" ? "code" : "provider", step.id, options.timing);
          try {
            return await options.tasks.execute(task, prompt, signal, async (threadId, turnId) => {
              await journal.recordCodexThread(step.id, threadId, turnId, stepIndex);
              await options.onCheckpoint?.(journal.snapshot());
            }, {
              approve: (request, lifetime) => awaitWorkflowApproval(journal, options.runtimeDirectory, request, options.redact, lifetime || signal, options.onCheckpoint),
              onOutput: options.onTaskOutput ? (output) => {
                if (!observing || signal?.aborted) return;
                lease.assertOwned();
                const state = journal.snapshot();
                if (state.phase !== "in_flight" || state.steps.length - 1 !== stepIndex || state.steps[stepIndex].stepId !== step.id) return;
                options.onTaskOutput({ runId: state.runId, workflowId: state.workflowId, taskId: task.id, stepId: step.id, stepIndex, output: options.redact(output) });
              } : void 0
            });
          } finally {
            observing = false;
            providerFinished();
          }
        }
        if (step.stepKind === "delay") {
          const spec = workflowDelay(step.delayValue, step.delayUnit);
          try {
            await waitForWorkflowDelay(spec.milliseconds, signal);
          } catch (error) {
            if (signal?.aborted && error.name === "AbortError") {
              return { succeeded: false, cancelled: true, output: "[delay cancelled; no external effects]" };
            }
            throw error;
          }
          return { succeeded: true, output: spec.output };
        }
        const codeFinished = startPhaseTiming("code", step.id, options.timing);
        try {
          let liveLog = "";
          const output = await runWithVaultMutations(options.vaultMutations, (onVaultMutation) => executeCodeAsync({
            ...step,
            code: step.code || "",
            vaultBase: options.vaultBase,
            cwd: definition.settings.workingDirectory || options.vaultBase,
            input,
            outputs,
            onVaultMutation,
            log: (...args) => {
              liveLog = (liveLog + args.map(String).join(" ") + "\n").slice(-12e3);
              const state = journal.snapshot();
              if (!signal?.aborted) options.onTaskOutput?.({ runId: state.runId, workflowId: state.workflowId, taskId: "", stepId: step.id, stepIndex: state.steps.length - 1, output: options.redact(liveLog) });
            }
          }, signal));
          return { succeeded: true, output };
        } catch (error) {
          if (!(error instanceof CodeExecutionError)) throw error;
          return { succeeded: false, cancelled: signal?.aborted || void 0, output: `[code error: ${String(error)}]` };
        } finally {
          codeFinished();
        }
      },
      evaluate: async (...args) => {
        const finished = startPhaseTiming("evaluation", void 0, options.timing);
        try {
          if (!options.evaluate) throw new Error("Model evaluation is not supported by this host");
          return await options.evaluate(...args);
        } finally {
          finished();
        }
      },
      redact: options.redact,
      onTransitionError: () => {
      },
      onCheckpoint: options.onCheckpoint
    }, { signal: options.signal, maxSteps: options.maxSteps });
  } catch (error) {
    failed = true;
    failure = error;
    throw error;
  } finally {
    const cleanupErrors = [];
    try {
      ownedAdmission?.finish();
    } catch (error) {
      cleanupErrors.push(error);
    }
    try {
      if (ownsLease) lease.release();
    } catch (error) {
      cleanupErrors.push(error);
    }
    if (cleanupErrors.length) {
      const errors = failed ? [failure, ...cleanupErrors] : cleanupErrors;
      throw Object.assign(new Error(`Workflow resource cleanup failed: ${errors.map(String).join("; ")}`), {
        cause: failed ? failure : cleanupErrors[0],
        errors
      });
    }
  }
}

// code-workflow-adapter.ts
function createCodeWorkflowAdapter(vaultBase, workingDirectory = vaultBase, vaultMutations) {
  const supports = (task) => task.taskKind === "code";
  return {
    supports,
    async execute(task, _prompt, signal, _recordThread, interaction) {
      if (!supports(task)) throw new Error("Unsupported Code task");
      if (signal?.aborted) throw new Error("Code task cancelled before execution");
      if (!(task.code || task.prompt || "").trim()) return { succeeded: false, output: "[AutoOC] Code task not launched: code is empty." };
      let output = "[running code task...]\n";
      try {
        const result = await runWithVaultMutations(vaultMutations, (onVaultMutation) => executeCodeAsync({
          ...task,
          code: task.code || task.prompt || "",
          exposePaths: false,
          vaultBase,
          cwd: task.workingDirectory || workingDirectory,
          onVaultMutation,
          log: (...args) => {
            output += args.map(String).join(" ") + "\n";
            interaction?.onOutput?.(output);
          }
        }, signal));
        output += result;
        return { succeeded: true, output };
      } catch (error) {
        if (!(error instanceof CodeExecutionError)) throw error;
        return { succeeded: false, cancelled: signal?.aborted || void 0, output: output + `[code error: ${String(error)}]` };
      }
    }
  };
}

// codex-execution.ts
async function executeCodexTask(client, request) {
  if (!request.prompt?.trim()) throw new Error("Codex task prompt is empty");
  return await client.run(
    request.prompt,
    request.model || void 0,
    request.reasoningEffort || void 0,
    request.interactive ? "on-request" : "never"
  );
}

// codex-client.ts
var import_child_process6 = require("child_process");
var import_string_decoder2 = require("string_decoder");
var fs27 = __toESM(require("fs"));
var os = __toESM(require("os"));
var path29 = __toESM(require("path"));
function codexResultOutput(messages, status) {
  const transcript = messages.map((item) => item.text).filter(Boolean).join("\n\n").trim();
  const finals = messages.filter((item) => item.completed && item.phase === "final_answer");
  const output = status === "completed" && finals.length ? finals.map((item) => item.text).join("\n\n").trim() : transcript;
  return { output, ...output !== transcript ? { transcript } : {} };
}
var JsonLineRpcPeer = class {
  constructor(writeLine, onMessage) {
    this.writeLine = writeLine;
    this.onMessage = onMessage;
    this.buffer = "";
    // stdout may split a UTF-8 character across data events. Keep bytes per peer.
    this.decoder = new import_string_decoder2.StringDecoder("utf8");
    this.nextId = 1;
    this.pending = /* @__PURE__ */ new Map();
  }
  feed(chunk) {
    this.buffer += typeof chunk === "string" ? chunk : this.decoder.write(chunk);
    while (true) {
      const newline = this.buffer.indexOf("\n");
      if (newline < 0) return;
      const raw = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (!raw) continue;
      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        continue;
      }
      if (message.id !== void 0 && !message.method && (message.result !== void 0 || message.error)) {
        const pending = this.pending.get(message.id);
        if (!pending) continue;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) {
          pending.reject(new Error(message.error.message || `Codex RPC error ${message.error.code ?? "unknown"}`));
        } else {
          pending.resolve(message.result);
        }
        continue;
      }
      this.onMessage(message);
    }
  }
  request(method, params = {}, timeoutMs = 3e4) {
    const id2 = this.nextId++;
    return new Promise((resolve17, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id2);
        reject(new Error(`Codex RPC request timed out: ${method}`));
      }, timeoutMs);
      this.pending.set(id2, { resolve: resolve17, reject, timer });
      this.writeLine(JSON.stringify({ id: id2, method, params }) + "\n");
    });
  }
  notify(method, params = {}) {
    this.writeLine(JSON.stringify({ method, params }) + "\n");
  }
  respond(id2, result) {
    this.writeLine(JSON.stringify({ id: id2, result }) + "\n");
  }
  rejectAll(error) {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }
};
function resolveCodexNativeBin(bin) {
  if (os.platform() !== "win32" || !path29.isAbsolute(bin) || !/^codex\.(cmd|bat|ps1)$/i.test(path29.basename(bin))) return bin;
  try {
    if (!fs27.statSync(bin).isFile()) return bin;
  } catch {
    return bin;
  }
  const target = process.arch === "x64" ? "x86_64-pc-windows-msvc" : process.arch === "arm64" ? "aarch64-pc-windows-msvc" : void 0;
  if (!target) return bin;
  const scope = path29.join(path29.dirname(bin), "node_modules", "@openai");
  const platformPackage = `codex-win32-${process.arch}`;
  const vendors = [
    path29.join(scope, "codex", "node_modules", "@openai", platformPackage, "vendor"),
    path29.join(scope, platformPackage, "vendor"),
    path29.join(scope, "codex", "vendor")
  ];
  for (const vendor of vendors) for (const directory2 of ["bin", "codex"]) {
    const candidate = path29.join(vendor, target, directory2, "codex.exe");
    try {
      if (fs27.statSync(candidate).isFile()) return candidate;
    } catch {
    }
  }
  return bin;
}
function resolveCodexBin(configured = "codex") {
  const requested = (configured.trim() || "codex").replace(/^~(?=[/\\])/, os.homedir());
  if (path29.isAbsolute(requested)) return resolveCodexNativeBin(requested);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(requested)) return "";
  const windows = os.platform() === "win32";
  const extensions = windows && !path29.extname(requested) ? [".exe", ".cmd", ".bat", ".ps1"] : [""];
  const directories = (process.env.PATH || process.env.Path || "").split(path29.delimiter).map((value) => value.trim().replace(/^"|"$/g, "")).filter((directory2) => path29.isAbsolute(directory2));
  const candidates = [];
  const addDirectory = (directory2) => {
    if (path29.isAbsolute(directory2)) for (const extension of extensions) candidates.push(path29.join(directory2, requested + extension));
  };
  directories.forEach(addDirectory);
  if (requested === "codex") {
    const home = os.homedir();
    [
      path29.join(home, ".local", "bin"),
      path29.join(home, ".npm-global", "bin"),
      path29.join(home, ".bun", "bin"),
      path29.join(home, "bin")
    ].forEach(addDirectory);
    if (windows && process.env.APPDATA) addDirectory(path29.join(process.env.APPDATA, "npm"));
    if (!windows) ["/opt/homebrew/bin", "/usr/local/bin"].forEach(addDirectory);
  }
  if (windows && requested === "codex") {
    const localAppData = process.env.LOCALAPPDATA || "";
    const desktopBinRoot = path29.join(localAppData, "OpenAI", "Codex", "bin");
    try {
      const versionDirs = (path29.isAbsolute(desktopBinRoot) ? fs27.readdirSync(desktopBinRoot, { withFileTypes: true }) : []).filter((entry) => entry.isDirectory()).map((entry) => path29.join(desktopBinRoot, entry.name, "codex.exe")).filter((candidate) => fs27.existsSync(candidate)).sort((a, b) => fs27.statSync(b).mtimeMs - fs27.statSync(a).mtimeMs);
      candidates.push(...versionDirs);
    } catch {
    }
    if (path29.isAbsolute(localAppData)) candidates.push(path29.join(localAppData, "OpenAI", "Codex", "codex.exe"));
  }
  const selected = candidates.find((candidate) => {
    try {
      if (!fs27.statSync(candidate).isFile()) return false;
      fs27.accessSync(candidate, fs27.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  return selected ? resolveCodexNativeBin(selected) : "";
}
function buildCodexThreadUrl(threadId) {
  return `codex://threads/${encodeURIComponent(threadId)}`;
}
function openCodexThread(threadId) {
  if (!threadId?.trim()) throw new Error("Exact Codex thread identity is required");
  return openCodexUrl(buildCodexThreadUrl(threadId));
}
function openCodexUrl(url) {
  const launcher = process.platform === "win32" ? {
    bin: "powershell.exe",
    args: [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from("$ErrorActionPreference = 'Stop'\nStart-Process -FilePath $env:AUTOOC_CODEX_URL", "utf16le").toString("base64")
    ],
    env: { ...process.env, AUTOOC_CODEX_URL: url }
  } : process.platform === "darwin" ? { bin: "open", args: [url], env: process.env } : { bin: "xdg-open", args: [url], env: process.env };
  return new Promise((resolve17, reject) => {
    const child = (0, import_child_process6.spawn)(launcher.bin, launcher.args, {
      detached: false,
      stdio: "ignore",
      windowsHide: true,
      env: launcher.env
    });
    let settled = false;
    child.once("error", (error) => {
      settled = true;
      reject(error);
    });
    child.once("close", (code) => {
      if (settled) return;
      if (code === 0) resolve17();
      else reject(new Error(`ChatGPT/Codex URL launcher exited with code ${code ?? "unknown"}`));
    });
  });
}
var CodexAppServerClient = class {
  constructor(bin, cwd, callbacks = {}) {
    this.bin = bin;
    this.cwd = cwd;
    this.callbacks = callbacks;
    this.child = null;
    this.peer = null;
    this.initialized = false;
    this.disposed = false;
    this.stderr = "";
    this.output = "";
    this.agentMessages = /* @__PURE__ */ new Map();
    this.threadId = "";
    this.turnId = "";
    this.approvals = /* @__PURE__ */ new Map();
    this.reconcileTimer = null;
    this.reconciling = false;
  }
  async initialize() {
    if (this.initialized) return;
    if (!this.bin) throw new Error("Codex CLI was not found. Set its executable in AutoOC Settings > Harnesses > Codex CLI.");
    if (process.platform === "win32" && /\.(cmd|bat|ps1)$/i.test(this.bin)) {
      throw new Error(`Codex background execution requires a native App Server executable. No native binary was found for ${this.bin}. Update this Codex CLI installation or select its codex.exe in Settings; no alternative installation was started.`);
    }
    this.child = (0, import_child_process6.spawn)(this.bin, ["app-server"], {
      cwd: this.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
    this.peer = new JsonLineRpcPeer(
      (line) => this.child?.stdin.write(line),
      (message) => void this.handleMessage(message)
    );
    this.child.stdout.on("data", (chunk) => this.peer?.feed(chunk));
    this.child.stderr.on("data", (chunk) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-2e4);
      this.callbacks.onDiagnostic?.(chunk.toString());
    });
    this.child.on("error", (error) => this.fail(error));
    this.child.on("exit", (code, signal) => {
      if (!this.disposed) {
        const detail = this.stderr.trim();
        this.fail(new Error(`Codex App Server exited (${signal || (code ?? "unknown")})${detail ? `: ${detail}` : ""}`));
      }
    });
    await this.peer.request("initialize", {
      clientInfo: { name: "auto-oc", title: "AutoOC", version: "1.5.11" },
      capabilities: {}
    }, 15e3);
    this.peer.notify("initialized");
    this.initialized = true;
  }
  async listModels() {
    await this.initialize();
    const response = await this.peer.request("model/list", { limit: 100, includeHidden: false });
    return (response?.data || []).map((model) => ({
      value: model.model || model.id,
      label: model.displayName || model.model || model.id,
      defaultReasoningEffort: model.defaultReasoningEffort,
      supportedReasoningEfforts: (model.supportedReasoningEfforts || []).map((entry) => entry.reasoningEffort || entry.value || entry),
      isDefault: !!model.isDefault
    }));
  }
  async createThread(name) {
    await this.initialize();
    const response = await this.peer.request("thread/start", {
      cwd: this.cwd,
      approvalPolicy: "on-request",
      sandbox: "workspace-write",
      ephemeral: false,
      serviceName: "AutoOC"
    });
    const threadId = response?.thread?.id || "";
    if (!threadId) throw new Error("Codex did not return a thread id");
    if (name) {
      await this.peer.request("thread/inject_items", {
        threadId,
        items: [{
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: "" }]
        }]
      });
      await this.peer.request("thread/name/set", { threadId, name });
    }
    return threadId;
  }
  async run(prompt, model, effort, approvalPolicy = "on-request", options = {}) {
    await this.initialize();
    let draftConfig;
    if (options.toolsDisabled) {
      const current = await this.peer.request("config/read", { includeLayers: false });
      if (!current?.config || typeof current.config !== "object") throw new Error("Codex could not verify draft-only configuration. Update its CLI and try again.");
      draftConfig = {
        "features.apps": false,
        "features.shell_tool": false,
        "features.unified_exec": false,
        "features.multi_agent": false,
        "tools.view_image": false,
        web_search: "disabled",
        mcp_servers: Object.fromEntries(Object.keys(current.config.mcp_servers || {}).map((name) => [name, { enabled: false }]))
      };
    }
    this.output = "";
    this.agentMessages.clear();
    this.turnId = "";
    const threadResponse = await this.peer.request("thread/start", {
      cwd: this.cwd,
      model: model || null,
      approvalPolicy,
      sandbox: options.sandbox || "workspace-write",
      ephemeral: options.ephemeral === true,
      ...draftConfig ? { config: draftConfig } : {},
      serviceName: "AutoOC"
    });
    this.threadId = threadResponse?.thread?.id || "";
    if (!this.threadId) throw new Error("Codex did not return a thread id");
    await this.callbacks.onThreadCreated?.({ threadId: this.threadId });
    const completion = new Promise((resolve17, reject) => {
      this.completionResolve = resolve17;
      this.completionReject = reject;
    });
    void completion.catch(() => {
    });
    let turnResponse;
    try {
      turnResponse = await this.peer.request("turn/start", {
        threadId: this.threadId,
        input: [{ type: "text", text: prompt }],
        model: model || null,
        effort: effort || null,
        approvalPolicy,
        cwd: this.cwd
      });
    } catch (error) {
      this.completionResolve = void 0;
      this.completionReject = void 0;
      throw error;
    }
    this.turnId = turnResponse?.turn?.id || "";
    if (!this.turnId) throw new Error("Codex did not return a turn id");
    await this.callbacks.onStarted?.({ threadId: this.threadId, turnId: this.turnId });
    if (this.completionResolve) {
      this.reconcileTimer = setInterval(() => {
        void this.reconcileTurn();
      }, 3e4);
      this.reconcileTimer.unref?.();
    }
    return completion;
  }
  stopReconciliation() {
    if (this.reconcileTimer) clearInterval(this.reconcileTimer);
    this.reconcileTimer = null;
  }
  async reconcileTurn() {
    if (this.disposed || this.reconciling || !this.completionResolve || !this.peer || !this.turnId) return;
    this.reconciling = true;
    const threadId = this.threadId, turnId = this.turnId;
    try {
      const turn = await this.readExistingTurn(threadId, turnId);
      if (this.disposed || !this.completionResolve || threadId !== this.threadId || turnId !== this.turnId) return;
      if (!turn || !["completed", "failed", "interrupted"].includes(turn.status)) return;
      for (const item of turn.items || []) {
        if (item.type === "agentMessage") this.handleMessage({ method: "item/completed", params: { threadId, item } });
      }
      this.handleMessage({ method: "turn/completed", params: { threadId, turn } });
    } catch {
      this.callbacks.onDiagnostic?.("[AutoOC] Could not reconcile Codex turn; retaining current state.\n");
    } finally {
      this.reconciling = false;
    }
  }
  // Read only: reconnecting must never create a new thread or start a turn.
  // Absence/mismatch is uncertainty, not evidence that effects did not occur.
  async readExistingTurn(threadId, turnId) {
    if (!threadId?.trim() || !turnId?.trim()) throw new Error("Exact Codex thread and turn identities are required");
    await this.initialize();
    let result;
    try {
      result = await this.peer.request("thread/read", { threadId, includeTurns: true }, 15e3);
    } catch (error) {
      if (!/^thread not loaded(?::|$)/i.test(String(error.message))) throw error;
      result = await this.peer.request("thread/resume", { threadId }, 15e3);
    }
    if (result?.thread?.id !== threadId) throw new Error("Codex thread identity mismatch");
    const matches = result.thread.turns?.filter((turn) => turn.id === turnId);
    if (!Array.isArray(matches) || matches.length !== 1) throw new Error("Exact Codex turn is unavailable");
    return matches[0];
  }
  async readExistingResult(threadId, turnId) {
    const turn = await this.readExistingTurn(threadId, turnId);
    const messages = /* @__PURE__ */ new Map();
    for (const item of turn.items || []) if (item.type === "agentMessage" && typeof item.text === "string") {
      messages.set(String(item.id || "legacy"), { text: item.text, phase: item.phase, completed: true });
    }
    const status = String(turn.status || "unknown");
    return { ...codexResultOutput([...messages.values()], status), threadId, turnId, status, error: turn.error?.message || turn.error?.additionalDetails };
  }
  getIds() {
    return { threadId: this.threadId, turnId: this.turnId };
  }
  resolveApproval(requestId2, approved) {
    const approval = this.approvals.get(requestId2);
    if (!approval || !this.peer) return false;
    this.approvals.delete(requestId2);
    if (approval.kind === "permissions") {
      this.peer.respond(requestId2, {
        permissions: approved ? approval.params.permissions || {} : {},
        scope: "turn"
      });
    } else {
      this.peer.respond(requestId2, { decision: approved ? "accept" : "decline" });
    }
    return true;
  }
  async interrupt() {
    if (this.peer && this.threadId && this.turnId) {
      try {
        await this.peer.request("turn/interrupt", { threadId: this.threadId, turnId: this.turnId }, 5e3);
      } catch {
      }
    }
    this.dispose();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopReconciliation();
    this.peer?.rejectAll(new Error("Codex client closed"));
    this.completionReject?.(new Error("Codex client closed"));
    this.completionReject = void 0;
    this.completionResolve = void 0;
    this.child?.kill();
    this.child = null;
  }
  handleMessage(message) {
    if (message.id !== void 0 && message.method) {
      const approval = this.toApproval(message);
      if (approval) {
        this.approvals.set(message.id, approval);
        this.callbacks.onApproval?.(approval);
      } else {
        this.peer?.respond(message.id, {});
      }
      return;
    }
    if (message.method === "item/agentMessage/delta") {
      const delta = String(message.params?.delta || "");
      if (delta) {
        const id2 = String(message.params?.itemId || "legacy");
        const item = this.agentMessages.get(id2) || { text: "", completed: false };
        if (!item.completed) {
          item.text += delta;
          this.agentMessages.set(id2, item);
          this.publishAgentMessages();
        }
      }
      return;
    }
    if (message.method === "item/started" || message.method === "item/completed") {
      const item = message.params?.item;
      if (item?.type === "agentMessage" && typeof item.text === "string") {
        const id2 = String(item.id || "legacy");
        const previous = this.agentMessages.get(id2);
        const completed = message.method === "item/completed";
        this.agentMessages.set(id2, {
          text: completed ? item.text : previous?.text ?? item.text,
          phase: item.phase ?? previous?.phase,
          completed: completed || !!previous?.completed
        });
        this.publishAgentMessages();
      }
      return;
    }
    if (message.method === "turn/completed") {
      const turn = message.params?.turn || {};
      if (message.params?.threadId && message.params.threadId !== this.threadId) return;
      if (this.turnId && turn.id && turn.id !== this.turnId) return;
      this.stopReconciliation();
      const status = String(turn.status || "completed");
      const error = turn.error?.message || turn.error?.additionalDetails || void 0;
      this.completionResolve?.({
        ...codexResultOutput([...this.agentMessages.values()], status),
        threadId: this.threadId,
        turnId: turn.id || this.turnId,
        status,
        error
      });
      this.completionResolve = void 0;
      this.completionReject = void 0;
    }
  }
  publishAgentMessages() {
    this.output = [...this.agentMessages.values()].map((item) => item.text).filter(Boolean).join("\n\n");
    this.callbacks.onOutput?.(this.output);
  }
  toApproval(message) {
    const method = message.method || "";
    const params = message.params || {};
    let kind;
    if (method === "item/commandExecution/requestApproval") kind = "command";
    else if (method === "item/fileChange/requestApproval") kind = "file-change";
    else if (method === "item/permissions/requestApproval") kind = "permissions";
    else return null;
    const summary2 = String(params.reason || params.command || (kind === "command" ? "Codex wants to run a command" : kind === "file-change" ? "Codex wants to change files" : "Codex requests additional permissions"));
    return { requestId: message.id, method, kind, summary: summary2, params };
  }
  fail(error) {
    this.stopReconciliation();
    this.peer?.rejectAll(error);
    this.completionReject?.(error);
    this.completionReject = void 0;
    this.completionResolve = void 0;
  }
};

// codex-workflow-adapter.ts
var fs28 = __toESM(require("fs"));
function codexWorkflowAdapter(createClient, defaults = {}) {
  return {
    supports: (task) => task.taskKind === "codex" && (task.interactiveTerminal === void 0 || typeof task.interactiveTerminal === "boolean"),
    async execute(task, prompt, signal, recordThread, interaction) {
      if (task.taskKind !== "codex") throw new Error("Unsupported autonomous Codex task");
      if (task.interactiveTerminal !== void 0 && typeof task.interactiveTerminal !== "boolean") throw new Error("interactiveTerminal must be boolean");
      if (task.interactiveTerminal && !interaction) throw new Error("Interactive Codex requires an approval channel");
      if (signal?.aborted) throw new Error("Codex execution cancelled before launch");
      const lifetime = new AbortController();
      let approvalError;
      const client = createClient(task, { onThreadCreated: async ({ threadId }) => {
        if (!recordThread) throw new Error("Durable Codex identity recorder is required");
        await recordThread(threadId);
      }, onStarted: async ({ threadId, turnId }) => {
        if (!recordThread) throw new Error("Durable Codex identity recorder is required");
        await recordThread(threadId, turnId);
      }, onApproval: async (request) => {
        try {
          const approved = task.interactiveTerminal ? await interaction.approve(request, lifetime.signal) : false;
          if (!lifetime.signal.aborted && !client.resolveApproval?.(request.requestId, approved)) throw new Error("Codex approval is no longer active");
        } catch (error) {
          approvalError = error;
          await client.interrupt();
        }
      } });
      const abort = () => {
        lifetime.abort();
        void client.interrupt().catch(() => {
        });
      };
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const result = await executeCodexTask(client, {
          prompt,
          model: task.model || defaults.model,
          reasoningEffort: task.reasoningEffort || defaults.reasoningEffort || "medium",
          interactive: !!task.interactiveTerminal
        });
        if (approvalError) throw approvalError;
        if (signal?.aborted) throw new Error("Codex execution cancelled; reconcile its outcome");
        return { succeeded: result.status === "completed", output: result.output || result.error || "(no output)", ...result.status === "interrupted" ? { cancelled: true } : {} };
      } finally {
        lifetime.abort();
        signal?.removeEventListener("abort", abort);
        client.dispose();
      }
    }
  };
}
function createCodexWorkflowAdapter(definition, vaultBase) {
  const directory2 = (task) => {
    const cwd = fs28.realpathSync(task.workingDirectory || definition.settings.workingDirectory || vaultBase);
    if (!fs28.statSync(cwd).isDirectory()) throw new Error("Codex working directory is unavailable");
    return cwd;
  };
  const create = (task, callbacks) => {
    const bin = resolveCodexBin(definition.settings.codexPath);
    const client = new CodexAppServerClient(bin, directory2(task), {
      ...callbacks,
      onStarted: async (ids) => {
        await callbacks?.onStarted?.(ids);
        if (task.interactiveTerminal) await openCodexThread(ids.threadId);
      },
      onApproval: (request) => {
        if (callbacks?.onApproval) callbacks.onApproval(request);
        else client.resolveApproval(request.requestId, false);
      }
    });
    return client;
  };
  const adapter = codexWorkflowAdapter(create, { model: definition.settings.defaultCodexModel, reasoningEffort: definition.settings.defaultCodexReasoningEffort });
  adapter.reconcile = async (task, threadId, turnId) => {
    const client = create(task, {});
    try {
      return await client.readExistingResult(threadId, turnId);
    } finally {
      client.dispose();
    }
  };
  return adapter;
}

// cli-workflow-adapters.ts
var fs35 = __toESM(require("fs"));
var path37 = __toESM(require("path"));

// interactive-cli-task.ts
var fs33 = __toESM(require("fs"));
var path35 = __toESM(require("path"));

// interactive-cli.ts
var fs32 = __toESM(require("fs"));
var path34 = __toESM(require("path"));
var os4 = __toESM(require("os"));

// cli-launchers.ts
var fs31 = __toESM(require("fs"));
var path32 = __toESM(require("path"));
var os2 = __toESM(require("os"));

// interactive-task-terminal.ts
var InteractiveTerminalLaunchUncertainError = class extends Error {
  constructor() {
    super(...arguments);
    this.code = "AUTOOC_TERMINAL_UNCERTAIN";
  }
};

// cli-launchers.ts
var crypto = __toESM(require("crypto"));
var import_child_process7 = require("child_process");

// shared-windows-terminal.ts
var fs29 = __toESM(require("fs"));
var path30 = __toESM(require("path"));
var import_crypto24 = require("crypto");
var quote = (value) => `'${value.replace(/'/g, "''")}'`;
function resolveSharedWindowsTerminal() {
  if (process.platform !== "win32") throw new Error("Shared external terminal requires Windows and Windows Terminal (wt.exe).");
  const directories = (process.env.PATH || process.env.Path || "").split(path30.delimiter).map((value) => value.trim().replace(/^"|"$/g, "")).filter((value) => path30.isAbsolute(value));
  const local = process.env.LOCALAPPDATA;
  const aliases = local && path30.isAbsolute(local) ? path30.join(local, "Microsoft", "WindowsApps") : void 0;
  if (aliases) directories.push(aliases);
  for (const directory2 of directories) {
    const candidate = path30.join(directory2, "wt.exe");
    try {
      if (fs29.statSync(candidate).isFile()) return candidate;
    } catch (error) {
      if (aliases && path30.resolve(directory2).toLowerCase() === path30.resolve(aliases).toLowerCase() && ["EACCES", "EPERM"].includes(error.code || "")) {
        try {
          if (fs29.lstatSync(candidate).isSymbolicLink() && fs29.readdirSync(directory2).some((name) => name.toLowerCase() === "wt.exe")) return candidate;
        } catch {
        }
      }
    }
  }
  throw new Error("Windows Terminal (wt.exe) was not found. Install/enable its app execution alias and add it to PATH, or choose another terminal destination. Nothing was launched.");
}
function sharedWindowsTerminalScripts(input) {
  const canonical2 = fs29.realpathSync(input.cwd).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const color = "#" + (0, import_crypto24.createHash)("sha256").update(canonical2).digest("hex").slice(0, 6);
  const display = (value) => value.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 70);
  const title = [input.project || path30.basename(input.cwd), input.provider, input.task].filter(Boolean).map((value) => display(value)).join(" - ");
  const pipeName = `autooc-terminal-${input.attempt}`;
  const boundedHandshake = [
    "function Wait-AutoOCHandshake($task) {",
    "  if (-not $task.Wait(5000)) { $script:autoocErrorCode = 'handshake-timeout'; throw 'AutoOC handshake timed out' }",
    "  $task.GetAwaiter().GetResult()",
    "}"
  ].join("\n");
  const runnerPrefix = [
    boundedHandshake,
    `$pipe = New-Object IO.Pipes.NamedPipeClientStream('.', '${pipeName}', [IO.Pipes.PipeDirection]::InOut, [IO.Pipes.PipeOptions]::Asynchronous)`,
    "try {",
    "  $pipe.Connect(10000)",
    "  $writer = New-Object IO.StreamWriter($pipe); $writer.AutoFlush = $true",
    "  $reader = New-Object IO.StreamReader($pipe)",
    // Windows PowerShell exposes VoidTaskResult for non-generic write tasks.
    // Discard only write results; reads and the CLI's own stdout must survive.
    "  $null = Wait-AutoOCHandshake ($writer.WriteLineAsync([string]$PID))",
    "  $environment = (Wait-AutoOCHandshake ($reader.ReadLineAsync())) | ConvertFrom-Json",
    "  if ($null -eq $environment) { throw 'AutoOC environment handoff failed' }",
    "  foreach ($key in @([Environment]::GetEnvironmentVariables('Process').Keys)) { [Environment]::SetEnvironmentVariable([string]$key, $null, 'Process') }",
    "  foreach ($entry in $environment.PSObject.Properties) { [Environment]::SetEnvironmentVariable($entry.Name, [string]$entry.Value, 'Process') }",
    "  $null = Wait-AutoOCHandshake ($writer.WriteLineAsync('environment-applied'))",
    "} catch { Write-Error 'AutoOC: shared terminal environment handshake failed' -ErrorAction Continue; throw 'AutoOC shared handshake failed'",
    "} finally { $pipe.Dispose() }"
  ].join("\n");
  const runnerScript = `$ErrorActionPreference = 'Stop'
${runnerPrefix}
${input.runner}`;
  const invocation = Buffer.from(`& ${quote(input.runnerFile)}`, "utf16le").toString("base64");
  const observerLaunch = [
    boundedHandshake,
    "  $stage = 'dispatch'; Report 'pending' $false",
    "  $security = New-Object IO.Pipes.PipeSecurity",
    "  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User",
    "  $security.SetAccessRuleProtection($true, $false)",
    "  $security.AddAccessRule((New-Object IO.Pipes.PipeAccessRule($sid, 'FullControl', 'Allow')))",
    `  $pipe = New-Object IO.Pipes.NamedPipeServerStream('${pipeName}', [IO.Pipes.PipeDirection]::InOut, 1, [IO.Pipes.PipeTransmissionMode]::Byte, [IO.Pipes.PipeOptions]::Asynchronous, 4096, 4096, $security)`,
    "  try {",
    "    $connection = $pipe.BeginWaitForConnection($null, $null)",
    // The encoded literal path protects spaces, quotes and wt semicolons.
    // cwd/bin/CLI argv never pass through Terminal's command grammar.
    `    $router = Start-Process -FilePath ${quote(input.terminal)} -ArgumentList @('-w', 'AutoOC', 'new-tab', '--title', ${quote('"' + title + '"')}, '--tabColor', '${color}', '--suppressApplicationTitle', 'powershell.exe', '-NoLogo', '-NoProfile', '-EncodedCommand', '${invocation}') -PassThru -ErrorAction Stop`,
    "    $dispatched = $true",
    "    $stage = 'runner-connect'; Report 'pending' $false",
    "    if (-not $connection.AsyncWaitHandle.WaitOne(10000)) { $autoocErrorCode = 'handshake-timeout'; throw 'AutoOC runner did not connect; check Windows Terminal' }",
    "    $pipe.EndWaitForConnection($connection)",
    "    $stage = 'runner-identity'; Report 'pending' $false",
    "    $reader = New-Object IO.StreamReader($pipe)",
    "    $sessionId = 0",
    "    if (-not [int]::TryParse((Wait-AutoOCHandshake ($reader.ReadLineAsync())), [ref]$sessionId) -or $sessionId -le 0) { throw 'Invalid AutoOC runner identity' }",
    "    $session = Get-Process -Id $sessionId -ErrorAction Stop",
    "    $stage = 'environment-handoff'; Report 'pending' $false",
    "    $writer = New-Object IO.StreamWriter($pipe); $writer.AutoFlush = $true",
    "    $environment = @{}; foreach ($entry in [Environment]::GetEnvironmentVariables('Process').GetEnumerator()) { $environment[[string]$entry.Key] = [string]$entry.Value }",
    "    $null = Wait-AutoOCHandshake ($writer.WriteLineAsync(($environment | ConvertTo-Json -Compress)))",
    "    $stage = 'environment-ack'; Report 'pending' $false",
    "    if ((Wait-AutoOCHandshake ($reader.ReadLineAsync())) -cne 'environment-applied') { throw 'AutoOC environment acknowledgement failed' }",
    "  } finally { $pipe.Dispose() }"
  ].join("\n");
  return { color, title, runnerPrefix, observerLaunch, runnerScript };
}

// execution-files.ts
var fs30 = __toESM(require("fs"));
var path31 = __toESM(require("path"));
var AUXILIARY_COMPLETION = "autooc-cleanup.json";
var files = {
  interactive: ["prompt.txt", "state.json", ".gitignore", "runner.ps1"],
  runtime: ["stdout.txt", "stderr.txt", "done.txt", "process.pid", "instruction.txt", "input.txt", "launch.ps1", "launch.sh", "launch.vbs"]
};
function directoryOnly(directory2) {
  const stat = fs30.lstatSync(directory2);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("AutoOC auxiliary directory is redirected or invalid");
}
function validateDirectory(directory2, kind) {
  const root = path31.dirname(directory2);
  if (path31.basename(root) !== "auxiliary" || path31.basename(path31.dirname(root)) !== ".autooc" || !new RegExp(`^${kind}-[A-Za-z0-9]{6}$`).test(path31.basename(directory2))) {
    throw new Error("Invalid AutoOC auxiliary directory");
  }
  for (const location of [path31.dirname(root), root, directory2]) directoryOnly(location);
}
function auxiliaryCompletionRecord(directory2, kind) {
  return JSON.stringify({ schemaVersion: 1, kind, directory: path31.basename(directory2), completed: true });
}
function cleanCompleted(directory2, kind) {
  validateDirectory(directory2, kind);
  const marker = path31.join(directory2, AUXILIARY_COMPLETION);
  const stat = fs30.lstatSync(marker);
  if (!stat.isFile() || stat.isSymbolicLink()) return;
  const receipt = JSON.parse(fs30.readFileSync(marker, "utf8").replace(/^\uFEFF/, ""));
  if (receipt.schemaVersion !== 1 || receipt.kind !== kind || receipt.directory !== path31.basename(directory2) || receipt.completed !== true) return;
  for (const name of files[kind]) {
    try {
      fs30.unlinkSync(path31.join(directory2, name));
    } catch (error) {
      if (error.code !== "ENOENT") return;
    }
  }
  if (fs30.readdirSync(directory2).some((name) => name !== AUXILIARY_COMPLETION)) return;
  fs30.unlinkSync(marker);
  fs30.rmdirSync(directory2);
}
function completeAuxiliaryDirectory(directory2, kind) {
  try {
    validateDirectory(directory2, kind);
    fs30.writeFileSync(path31.join(directory2, AUXILIARY_COMPLETION), auxiliaryCompletionRecord(directory2, kind), { encoding: "utf8", flag: "wx", mode: 384 });
  } catch (error) {
    if (error.code !== "EEXIST") {
      console.warn("AutoOC: auxiliary cleanup pending");
      return;
    }
  }
  try {
    cleanCompleted(directory2, kind);
  } catch {
  }
}
function createAuxiliaryDirectory(cwd, kind) {
  const container = path31.join(path31.resolve(cwd), ".autooc");
  const root = path31.join(container, "auxiliary");
  for (const directory2 of [container, root]) {
    try {
      fs30.mkdirSync(directory2, { mode: 448 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    directoryOnly(directory2);
  }
  const ignore = path31.join(root, ".gitignore");
  try {
    fs30.writeFileSync(ignore, "*\n", { encoding: "utf8", flag: "wx", mode: 384 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const stat = fs30.lstatSync(ignore);
    if (!stat.isFile() || stat.isSymbolicLink() || fs30.readFileSync(ignore, "utf8") !== "*\n") throw new Error("AutoOC auxiliary ignore rules conflict");
  }
  for (const name of fs30.readdirSync(root)) {
    const previousKind = /^(interactive|runtime)-[A-Za-z0-9]{6}$/.exec(name)?.[1];
    if (previousKind) {
      try {
        cleanCompleted(path31.join(root, name), previousKind);
      } catch {
      }
    }
  }
  return fs30.mkdtempSync(path31.join(root, `${kind}-`));
}

// cli-launchers.ts
function resolveOpencodeBin(configured) {
  const requested = configured?.trim();
  if (requested && requested !== "opencode") return requested;
  const candidates = [];
  const extensions = os2.platform() === "win32" ? [".exe", ".cmd", ".bat"] : [""];
  for (const entry of (process.env.PATH || process.env.Path || "").split(path32.delimiter)) {
    const directory2 = entry.trim().replace(/^"|"$/g, "");
    if (!path32.isAbsolute(directory2)) continue;
    for (const extension of extensions) candidates.push(path32.join(directory2, `opencode${extension}`));
  }
  if (os2.platform() === "win32") {
    candidates.push(`${process.env.APPDATA}\\npm\\opencode.cmd`);
  } else {
    const home = process.env.HOME || "";
    candidates.push(
      `${home}/.bun/bin/opencode`,
      `${home}/.local/bin/opencode`,
      `${home}/.npm-global/bin/opencode`,
      `${home}/bin/opencode`,
      "/opt/homebrew/bin/opencode",
      "/usr/local/bin/opencode"
    );
  }
  const { accessSync: accessSync3, statSync: statSync15, constants: constants9 } = require("fs");
  for (const candidate of candidates) {
    try {
      accessSync3(candidate, constants9.X_OK);
      if (!statSync15(candidate).isFile()) continue;
      return candidate;
    } catch {
    }
  }
  return requested || "opencode";
}
function psSingleQuoted(value) {
  return `'${value.replace(/'/g, "''")}'`;
}
function shSingleQuoted(value) {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}
function buildPowerShellEnvLines(env) {
  return Object.entries(env).filter(([key]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)).map(([key, value]) => `$env:${key} = ${psSingleQuoted(value)}`);
}
function isWindows() {
  return process.platform === "win32";
}
function scriptExt() {
  return isWindows() ? ".ps1" : ".sh";
}
function buildShEnvLines(env) {
  return Object.entries(env).filter(([key]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)).map(([key, value]) => `export ${key}=${shSingleQuoted(value)}`);
}
function buildPosixLaunchCommand(bin, cwd, env, args) {
  const envPrefix = Object.entries(env).filter(([key]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)).map(([key, value]) => `${key}=${shSingleQuoted(value)}`).join(" ");
  return `cd ${shSingleQuoted(cwd)} && ${envPrefix ? `${envPrefix} ` : ""}${[bin, ...args].map(shSingleQuoted).join(" ")}`;
}
function appleScriptQuoted(value) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
var LINUX_TERMINAL_CANDIDATES = [
  { cmd: "x-terminal-emulator", args: ["-e"] },
  { cmd: "gnome-terminal", args: ["--"] },
  { cmd: "konsole", args: ["-e"] },
  { cmd: "xfce4-terminal", args: ["-e"] },
  { cmd: "lxterminal", args: ["-e"] },
  { cmd: "alacritty", args: ["-e"] },
  { cmd: "xterm", args: ["-e"] }
];
function commandExists(cmd) {
  try {
    const { execSync } = require("child_process");
    execSync(`command -v ${shSingleQuoted(cmd)}`, { stdio: "ignore", timeout: 5e3 });
    return true;
  } catch {
    return false;
  }
}
function resolveLinuxTerminal(configured) {
  if (configured && configured.trim()) {
    const parts = configured.trim().split(/\s+/);
    const cmd = parts.shift();
    if (commandExists(cmd)) return { cmd, args: [...parts, "-e"] };
    return null;
  }
  for (const candidate of LINUX_TERMINAL_CANDIDATES) {
    if (commandExists(candidate.cmd)) return candidate;
  }
  return null;
}
function openOpencodeCli(bin, cwd, env = {}, args = [], options = {}) {
  if (isWindows()) {
    const envScript = buildPowerShellEnvLines(env).join("; ");
    const runCommand = args.length > 0 ? `$bin = ${psSingleQuoted(bin)}; $argList = @(${args.map(psSingleQuoted).join(",")}); & $bin @argList` : `& ${psSingleQuoted(bin)}`;
    const command2 = `${envScript ? `${envScript}; ` : ""}Set-Location -LiteralPath ${psSingleQuoted(cwd)}; ${runCommand}`;
    const launcher = (0, import_child_process7.spawn)(
      "cmd.exe",
      ["/c", "start", "OpenCode CLI", "/D", cwd, "powershell.exe", "-NoLogo", "-NoExit", "-Command", command2],
      { detached: true, stdio: "ignore", windowsHide: false }
    );
    launcher.on?.("error", (error) => options.onError?.(error));
    launcher.on?.("spawn", () => options.onLaunched?.());
    launcher.unref();
    return;
  }
  const command = buildPosixLaunchCommand(bin, cwd, env, args);
  if (process.platform === "darwin") {
    const script = `tell application "Terminal" to do script ${appleScriptQuoted(command)}`;
    const launcher = (0, import_child_process7.spawn)("osascript", ["-e", script], { detached: true, stdio: "ignore" });
    launcher.on?.("error", (error) => options.onError?.(error));
    launcher.on?.("spawn", () => options.onLaunched?.());
    launcher.unref();
    return;
  }
  if (process.platform === "linux") {
    const terminal = resolveLinuxTerminal(options.linuxTerminal);
    if (!terminal) {
      throw new Error(
        "no supported Linux terminal emulator found (tried x-terminal-emulator, gnome-terminal, konsole, xfce4-terminal, lxterminal, alacritty, xterm)"
      );
    }
    const launcher = (0, import_child_process7.spawn)(terminal.cmd, [...terminal.args, "sh", "-lc", command], { detached: true, stdio: "ignore" });
    launcher.on?.("error", (error) => options.onError?.(error));
    launcher.on?.("spawn", () => options.onLaunched?.());
    launcher.unref();
    return;
  }
}
function openOpencodeCliLongPromptWindows(bin, cwd, env, model, agent, prompt, options = {}) {
  let sharedTerminal;
  try {
    if (options.sharedExternal) sharedTerminal = resolveSharedWindowsTerminal();
    if (options.signal?.aborted) throw new Error("CLI task cancelled before launch.");
  } catch (error) {
    options.onError?.(error instanceof Error ? error : new Error(String(error)));
    return;
  }
  const attempt = crypto.randomBytes(16).toString("hex");
  let directory2;
  try {
    directory2 = createAuxiliaryDirectory(cwd, "interactive");
  } catch (error) {
    options.onError?.(error instanceof Error ? error : new Error(String(error)));
    return;
  }
  const promptFile = path32.join(directory2, "prompt.txt");
  const stateFile = path32.join(directory2, "state.json");
  const ignoreFile = path32.join(directory2, ".gitignore");
  const cleanup = () => completeAuxiliaryDirectory(directory2, "interactive");
  let settled = false;
  let poll;
  let timeout;
  const finish = (error) => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);
    poll?.unref?.();
    if (error) options.onError?.(error);
    else options.onLaunched?.();
  };
  const stopPolling = () => {
    if (poll) clearInterval(poll);
  };
  try {
    fs31.writeFileSync(ignoreFile, "*\n", { encoding: "utf8", flag: "wx" });
    fs31.writeFileSync(promptFile, prompt, { encoding: "utf8", flag: "wx" });
    const instruction = `Read the full task prompt from ${path32.relative(path32.resolve(cwd), promptFile).split(path32.sep).join("/")} and follow it exactly.`;
    const completionFile = path32.join(directory2, AUXILIARY_COMPLETION);
    const completion = `  ${psSingleQuoted(auxiliaryCompletionRecord(directory2, "interactive"))} | Set-Content -LiteralPath ${psSingleQuoted(completionFile)} -Encoding UTF8`;
    const checkDirectory = `function Test-AutoOCAuxiliary { $item = Get-Item -LiteralPath ${psSingleQuoted(directory2)} -Force -ErrorAction SilentlyContinue; for ($i = 0; $i -lt 3; $i++) { if ($null -eq $item -or -not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { return $false }; $item = Get-Item -LiteralPath $item.Parent.FullName -Force -ErrorAction SilentlyContinue }; return $true }`;
    const runner = [
      "$ErrorActionPreference = 'Stop'",
      checkDirectory,
      `Set-Location -LiteralPath ${psSingleQuoted(path32.resolve(cwd))}`,
      "try {",
      `  $target = Get-Command -Name ${psSingleQuoted(bin)} -CommandType Application,ExternalScript -ErrorAction Stop | Select-Object -First 1`,
      `  $cliArgs = @(${options.manual ? "" : options.promptArgs ? options.promptArgs(instruction).map(psSingleQuoted).join(", ") : `${options.opencodeMajor === 2 ? "'mini', '--standalone', " : ""}'-m', ${psSingleQuoted(model)}${agent ? `, '--agent', ${psSingleQuoted(agent)}` : ""}, '--prompt', ${psSingleQuoted(instruction)}`})`,
      "  & $target.Source @cliArgs",
      "  exit $LASTEXITCODE",
      "} catch { Write-Error 'AutoOC: interactive CLI invocation failed' -ErrorAction Continue; exit 1 }",
      "finally {",
      `  if (Test-AutoOCAuxiliary) { Remove-Item -LiteralPath ${psSingleQuoted(promptFile)} -ErrorAction SilentlyContinue }`,
      // The standalone Node host exits after startup confirmation. Windows may
      // then stop its hidden observer, so the visible runner leaves a completion
      // receipt for cleanup on the next launch if that observer cannot finish.
      `  if ((Test-AutoOCAuxiliary) -and -not (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue)) {`,
      completion,
      "  }",
      "}"
    ].join("\n");
    const encodedRunner = Buffer.from(runner, "utf16le").toString("base64");
    const sharedRunnerFile = path32.join(directory2, "runner.ps1");
    const shared = sharedTerminal && options.sharedExternal ? sharedWindowsTerminalScripts({ ...options.sharedExternal, terminal: sharedTerminal, cwd, attempt, runner, runnerFile: sharedRunnerFile }) : void 0;
    if (shared) fs31.writeFileSync(sharedRunnerFile, "\uFEFF" + shared.runnerScript, { encoding: "utf8", flag: "wx" });
    const observer = [
      "$ErrorActionPreference = 'Stop'",
      checkDirectory,
      "$session = $null; $confirmed = $false; $dispatched = $false; $stage = 'dispatch'; $autoocErrorCode = 'stage-failed'",
      `function Report($status, $ended) { if (-not (Test-AutoOCAuxiliary)) { throw 'AutoOC auxiliary directory changed' }; @{ attempt = ${psSingleQuoted(attempt)}; status = $status; ended = $ended; confirmed = $confirmed; stage = $stage; errorCode = $autoocErrorCode } | ConvertTo-Json -Compress | Set-Content -LiteralPath ${psSingleQuoted(stateFile)} -Encoding UTF8 }`,
      "try {",
      shared ? shared.observerLaunch : `  $session = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoLogo', '-NoProfile', '-EncodedCommand', '${encodedRunner}') -WorkingDirectory ${psSingleQuoted(path32.resolve(cwd))} -PassThru`,
      "  $stage = 'process-inspection'; Report 'pending' $false",
      "  while (-not $session.HasExited) {",
      "    if (-not $confirmed) {",
      "      $all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name)",
      "      $parents = @($session.Id)",
      "      for ($depth = 0; $depth -lt 16 -and $parents.Count -gt 0; $depth++) {",
      "        $children = @($all | Where-Object { $parents -contains $_.ParentProcessId })",
      "        if (@($children | Where-Object { $_.Name -notmatch '^(powershell|pwsh|cmd|conhost|OpenConsole)\\.exe$' }).Count -gt 0) { $confirmed = $true; Report 'started' $false; break }",
      "        $parents = @($children | ForEach-Object { $_.ProcessId })",
      "      }",
      "    }",
      "    Start-Sleep -Milliseconds 100; $session.Refresh()",
      "  }",
      "  $stage = 'session-exit'; Report 'ended' $true",
      "} catch {",
      shared ? "  Report 'error' (-not $dispatched -and $null -eq $session)" : "  Report 'error' ($null -eq $session)",
      "  if ($null -ne $session) { $session.WaitForExit(); Report 'error' $true }",
      "} finally {",
      // The observer is the last writer of state.json. If the Node host has
      // exited, it owns final cleanup; the runner leaves a receipt as fallback.
      `  if ($null -ne $session -and $session.HasExited -and -not (Get-Process -Id ${process.pid} -ErrorAction SilentlyContinue) -and (Test-AutoOCAuxiliary)) {`,
      completion,
      `    Remove-Item -LiteralPath ${psSingleQuoted(promptFile)}, ${psSingleQuoted(stateFile)}, ${psSingleQuoted(ignoreFile)}${shared ? `, ${psSingleQuoted(sharedRunnerFile)}` : ""} -ErrorAction SilentlyContinue`,
      `    try { if (@([System.IO.Directory]::GetFileSystemEntries(${psSingleQuoted(directory2)})).Count -eq 1 -and (Test-Path -LiteralPath ${psSingleQuoted(completionFile)})) { Remove-Item -LiteralPath ${psSingleQuoted(completionFile)}; [System.IO.Directory]::Delete(${psSingleQuoted(directory2)}, $false) } } catch { }`,
      "  }",
      "}"
    ].join("\n");
    const encodedObserver = Buffer.from(observer, "utf16le").toString("base64");
    if (encodedObserver.length > 3e4 || encodedRunner.length > 3e4) throw new Error("Interactive launcher configuration exceeds Windows command-line limit");
    const stages2 = /* @__PURE__ */ new Set(["dispatch", "runner-connect", "runner-identity", "environment-handoff", "environment-ack", "process-inspection", "session-exit"]);
    let lastStage = "dispatch";
    const readState = () => {
      let state;
      try {
        state = JSON.parse(fs31.readFileSync(stateFile, "utf8").replace(/^\uFEFF/, ""));
      } catch {
        return;
      }
      if (state.attempt !== attempt) return;
      if (state.stage && stages2.has(state.stage)) lastStage = state.stage;
      const code = state.errorCode === "handshake-timeout" ? "handshake-timeout" : "stage-failed";
      if (state.status === "error") finish(new InteractiveTerminalLaunchUncertainError(`Interactive CLI launcher failed at ${lastStage} (${code}); inspect the existing session before retrying`));
      else if (state.confirmed === true && (state.status === "started" || state.status === "ended")) finish();
      else if (state.status === "ended") finish(new InteractiveTerminalLaunchUncertainError("Interactive CLI exited without confirmed startup"));
      if (state.ended === true && (state.status === "ended" || state.status === "error")) {
        stopPolling();
        cleanup();
      }
    };
    poll = setInterval(readState, 100);
    timeout = setTimeout(() => finish(new InteractiveTerminalLaunchUncertainError(`Interactive CLI startup was not confirmed within 30 seconds (last stage: ${lastStage}); prompt retained until session exit`)), 3e4);
    if (options.signal?.aborted) throw new Error("CLI task cancelled before launch.");
    const launcher = (0, import_child_process7.spawn)("powershell.exe", ["-NoLogo", "-NoProfile", "-EncodedCommand", encodedObserver], {
      // A detached hidden PowerShell can exit without executing its command on
      // Windows. The observer does not need a new process group; unref below
      // releases the host after confirmation while its visible session runs.
      detached: false,
      stdio: "ignore",
      windowsHide: true,
      env: { ...process.env, ...env }
    });
    launcher.on?.("error", () => {
      stopPolling();
      cleanup();
      finish(new Error("Could not start the interactive CLI observer"));
    });
    launcher.on?.("exit", () => {
      readState();
      stopPolling();
      finish(new InteractiveTerminalLaunchUncertainError("Interactive CLI observer exited without startup confirmation; prompt retained"));
    });
    launcher.unref();
  } catch (error) {
    stopPolling();
    cleanup();
    finish(error instanceof Error ? error : new Error(String(error)));
  }
}
function launchHiddenPS(psScriptFile, pidFile) {
  const fs48 = require("fs");
  const launcherFile = psScriptFile.replace(/\.ps1$/, ".vbs");
  const effectivePidFile = pidFile || psScriptFile.replace(/\.ps1$/, ".pid");
  const quotedPsScriptFile = psScriptFile.replace(/"/g, '""');
  const launcherScript = `Set sh = CreateObject("WScript.Shell")\r
sh.Run "powershell.exe -NoLogo -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File ""${quotedPsScriptFile}""", 0, False\r
`;
  fs48.writeFileSync(launcherFile, launcherScript, "utf8");
  const { spawn: spawn4 } = require("child_process");
  const child = spawn4("wscript.exe", [launcherFile], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  const launcherTimer = setTimeout(() => {
    try {
      fs48.unlinkSync(launcherFile);
    } catch {
    }
  }, 1e4);
  const scriptTimer = setTimeout(() => {
    try {
      fs48.unlinkSync(psScriptFile);
    } catch {
    }
  }, 6e5);
  const cleanup = (removeScript = false) => {
    clearTimeout(launcherTimer);
    clearTimeout(scriptTimer);
    try {
      fs48.unlinkSync(launcherFile);
    } catch {
    }
    if (removeScript) {
      try {
        fs48.unlinkSync(psScriptFile);
      } catch {
      }
    }
  };
  const kill = () => {
    let killedChildTree = false;
    if (child.pid) {
      try {
        const killer = spawn4("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { detached: true, stdio: "ignore", windowsHide: true });
        killer.unref();
        killedChildTree = true;
      } catch {
      }
    }
    if (!killedChildTree) {
      try {
        child.kill();
      } catch {
      }
    }
    try {
      const pid = fs48.existsSync(effectivePidFile) ? String(fs48.readFileSync(effectivePidFile, "utf8")).trim() : "";
      if (/^\d+$/.test(pid) && pid !== String(child.pid || "")) {
        const killer = spawn4("taskkill.exe", ["/PID", pid, "/T", "/F"], { detached: true, stdio: "ignore", windowsHide: true });
        killer.unref();
      }
    } catch {
    }
    cleanup(true);
    try {
      fs48.unlinkSync(effectivePidFile);
    } catch {
    }
  };
  const callbacks = [];
  let launchError = null;
  child.on?.("error", (error) => {
    launchError = error;
    cleanup(true);
    callbacks.forEach((callback) => callback(error));
  });
  return {
    kill,
    cleanup,
    onError: (callback) => {
      if (launchError) callback(launchError);
      else callbacks.push(callback);
    }
  };
}
function launchHiddenSh(shScriptFile, pidFile) {
  const fs48 = require("fs");
  const { spawn: spawn4 } = require("child_process");
  const effectivePidFile = pidFile || shScriptFile.replace(/\.sh$/, ".pid");
  try {
    fs48.chmodSync(shScriptFile, 448);
  } catch {
  }
  const child = spawn4("/bin/sh", [shScriptFile], { detached: true, stdio: "ignore" });
  child.unref();
  const scriptTimer = setTimeout(() => {
    try {
      fs48.unlinkSync(shScriptFile);
    } catch {
    }
  }, 6e5);
  const cleanup = (removeScript = false) => {
    clearTimeout(scriptTimer);
    if (removeScript) {
      try {
        fs48.unlinkSync(shScriptFile);
      } catch {
      }
    }
  };
  const kill = () => {
    let killedChildTree = false;
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGKILL");
        killedChildTree = true;
      } catch {
      }
    }
    if (!killedChildTree) {
      try {
        child.kill("SIGKILL");
      } catch {
      }
    }
    try {
      const pid = fs48.existsSync(effectivePidFile) ? String(fs48.readFileSync(effectivePidFile, "utf8")).trim() : "";
      if (/^\d+$/.test(pid) && pid !== String(child.pid || "")) {
        try {
          process.kill(-Number(pid), "SIGKILL");
        } catch {
        }
        try {
          process.kill(Number(pid), "SIGKILL");
        } catch {
        }
      }
    } catch {
    }
    cleanup(true);
    try {
      fs48.unlinkSync(effectivePidFile);
    } catch {
    }
  };
  const callbacks = [];
  let launchError = null;
  child.on?.("error", (error) => {
    launchError = error;
    cleanup(true);
    callbacks.forEach((callback) => callback(error));
  });
  return {
    kill,
    cleanup,
    onError: (callback) => {
      if (launchError) callback(launchError);
      else callbacks.push(callback);
    }
  };
}
function launchHidden(scriptFile, pidFile) {
  return isWindows() ? launchHiddenPS(scriptFile, pidFile) : launchHiddenSh(scriptFile, pidFile);
}
function writeUtf8BomFile(filePath, content) {
  fs31.writeFileSync(filePath, Buffer.concat([Buffer.from([239, 187, 191]), Buffer.from(content, "utf8")]));
}
function psUtf8Prelude() {
  return [
    `$utf8NoBom = New-Object System.Text.UTF8Encoding($false)`,
    `[Console]::OutputEncoding = $utf8NoBom`,
    `$OutputEncoding = $utf8NoBom`
  ];
}

// opencode-version.ts
var import_child_process8 = require("child_process");
var path33 = __toESM(require("path"));
var os3 = __toESM(require("os"));
function parseOpenCodeVersion(text3) {
  const match = text3.trim().match(/^(?:opencode\s+)?v?(\d+)\.(\d+)\.(\d+)(?:[-+][\w.-]+)?$/i);
  return match ? { version: match[0], major: Number(match[1]) } : void 0;
}
function readOpenCodeOutput(bin, args, cwd, timeout, maxBuffer) {
  if (!bin || !path33.isAbsolute(bin) && !/^[\w.-]+$/.test(bin)) throw new Error("Choose an absolute OpenCode executable path or a command name without arguments.");
  let command = bin;
  if (process.platform === "win32" && !/\.exe$/i.test(bin)) {
    command = path33.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const invocation = [bin, ...args].map((value) => `'${value.replace(/'/g, "''")}'`).join(" ");
    const script = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & ${invocation}; exit $LASTEXITCODE`;
    args = ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
  }
  return new Promise((resolve17, reject) => (0, import_child_process8.execFile)(
    command,
    args,
    { cwd, windowsHide: true, timeout, maxBuffer, encoding: "utf8" },
    (error, stdout) => error ? reject(error) : resolve17(stdout)
  ));
}
async function detectOpenCodeVersion(bin) {
  const output = await readOpenCodeOutput(bin, ["--version"], os3.tmpdir(), 1e4, 65536).catch(() => {
    throw new Error("Could not check the OpenCode version. Check its executable path in AutoOC Settings.");
  });
  const detected = parseOpenCodeVersion(output);
  if (!detected) throw new Error("The executable did not report a supported OpenCode version. Check its path in AutoOC Settings.");
  return detected;
}
async function assertOpenCode2(bin) {
  const detected = await detectOpenCodeVersion(bin);
  if (detected.major !== 2) throw new Error(`OpenCode 2 CLI requires version 2.x; detected ${detected.version}. Select its executable in AutoOC Settings, or use an OpenCode 1 task. Nothing was launched.`);
}

// interactive-cli.ts
var INTERACTIVE_CLIS = [
  { id: "opencode", label: "OpenCode 1 CLI", pathKey: "opencodePath" },
  { id: "opencode2", label: "OpenCode 2 CLI", pathKey: "opencode2Path" },
  { id: "codex", label: "Codex CLI", pathKey: "codexPath" },
  { id: "copilot", label: "GitHub Copilot CLI", pathKey: "copilotPath" },
  { id: "claude", label: "Claude Code CLI", pathKey: "claudePath" }
];
function executable(file) {
  try {
    if (!path34.isAbsolute(file) || !fs32.statSync(file).isFile()) return false;
    if (process.platform === "win32" && !/\.(exe|cmd|bat|ps1)$/i.test(file)) return false;
    fs32.accessSync(file, fs32.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function resolveInteractiveCli(provider, configured) {
  if (provider === "codex") {
    const selected = resolveCodexBin(configured);
    return selected && executable(selected) ? selected : void 0;
  }
  const defaultCommand = provider === "opencode2" ? "opencode" : provider;
  const requested = (configured?.trim() || defaultCommand).replace(/^~(?=[/\\])/, os4.homedir());
  if (path34.isAbsolute(requested)) return executable(requested) ? requested : void 0;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(requested)) return void 0;
  const directories = (process.env.PATH || process.env.Path || "").split(path34.delimiter).map((value) => value.trim().replace(/^"|"$/g, "")).filter((value) => path34.isAbsolute(value));
  if (requested === defaultCommand) {
    const home = os4.homedir();
    directories.push(path34.join(home, ".local", "bin"), path34.join(home, ".npm-global", "bin"), path34.join(home, ".bun", "bin"), path34.join(home, "bin"));
    if (process.platform === "win32") {
      if (process.env.APPDATA) directories.push(path34.join(process.env.APPDATA, "npm"));
    } else directories.push("/opt/homebrew/bin", "/usr/local/bin");
    if (provider === "claude") directories.push(path34.join(home, ".claude", "local"));
  }
  const extensions = process.platform === "win32" && !path34.extname(requested) ? [".exe", ".cmd", ".bat", ".ps1"] : [""];
  for (const directory2 of directories) for (const extension of extensions) {
    const file = path34.join(directory2, requested + extension);
    if (executable(file)) return file;
  }
  return void 0;
}

// interactive-cli-profile.ts
init_opencode_profile();
function isInteractiveCliProvider(value) {
  return INTERACTIVE_CLIS.some((cli) => cli.id === value);
}
function interactiveCliTaskArgs(provider, model, agent, instruction, reasoningEffort) {
  if (!isInteractiveCliProvider(provider)) throw new Error("Unsupported interactive CLI provider.");
  if (provider === "opencode" || provider === "opencode2") {
    const args2 = openCodeInteractiveArgs(provider === "opencode2" ? 2 : 1, model, agent, instruction);
    if (!model) args2.splice(args2.indexOf("-m"), 2);
    return args2;
  }
  if (agent) throw new Error(`Interactive CLI agent selection is only supported for OpenCode, not ${provider}.`);
  const args = model ? ["--model", model] : [];
  if (provider === "copilot") return [...args, "--interactive", instruction];
  if (provider === "codex" && reasoningEffort) {
    args.push("--config", `model_reasoning_effort=${JSON.stringify(reasoningEffort)}`);
  }
  return [...args, "--", instruction];
}

// interactive-cli-task.ts
init_opencode_profile();
function getCliTaskValidationError(task) {
  if (task.taskKind !== "cli") return task.cliProvider !== void 0 ? "cliProvider is only valid for taskKind cli." : null;
  if (!isInteractiveCliProvider(task.cliProvider)) return "CLI tasks require a known cliProvider: opencode, opencode2, codex, copilot, or claude.";
  if (task.interactiveTerminal !== true) return "CLI tasks require interactiveTerminal: true.";
  if (typeof task.prompt !== "string" || !task.prompt.trim()) return "CLI tasks require a non-empty prompt.";
  for (const field of ["codeAllowVault", "codeAllowFiles", "codeAllowTerminal", "copilotAllowAllTools", "useRalphLoop", "createBranch"]) {
    if (task[field] !== void 0 && task[field] !== false) return `${field} is not supported for interactive CLI tasks.`;
  }
  if (task.branch !== void 0 && task.branch !== "") return "branch is not supported for interactive CLI tasks.";
  if (task.model !== void 0 && typeof task.model !== "string") return "CLI model must be a string when provided.";
  if (task.agent !== void 0 && (typeof task.agent !== "string" || task.agent !== "" && !isOpenCodeTask(task.cliProvider))) return "agent is only supported for OpenCode CLI providers.";
  if (task.forceModel !== void 0 && typeof task.forceModel !== "boolean") return "forceModel must be a boolean when provided.";
  if (task.reasoningEffort !== void 0 && (task.cliProvider !== "codex" || typeof task.reasoningEffort !== "string" || !task.reasoningEffort.trim())) return "reasoningEffort is only valid as a non-empty string for the Codex CLI provider.";
  return null;
}
function prepareCliTask(task, settings, cwd, prompt, signal) {
  const error = getCliTaskValidationError(task);
  if (error) throw new Error(error);
  if (task.taskKind !== "cli") throw new Error("Expected an interactive CLI task.");
  if (signal?.aborted) throw new Error("CLI task cancelled before launch.");
  if (!path35.isAbsolute(cwd) || !fs33.statSync(cwd).isDirectory()) throw new Error("CLI task requires an existing absolute project directory.");
  if (!prompt.trim()) throw new Error("CLI task prompt must be nonempty.");
  const cli = INTERACTIVE_CLIS.find((cli2) => cli2.id === task.cliProvider);
  const bin = resolveInteractiveCli(cli.id, settings[cli.pathKey]);
  if (!bin) throw new Error(`${cli.label} executable was not found. Check AutoOC Settings.`);
  return {
    provider: cli.id,
    bin,
    cwd,
    label: task.name || cli.label,
    major: cli.id === "opencode2" ? 2 : 1,
    model: task.model || "",
    agent: task.forceModel ? "" : task.agent || "",
    prompt,
    reasoningEffort: task.reasoningEffort,
    signal
  };
}
async function launchExternalCliTask(request, linuxTerminal, destination) {
  if (!request.provider || !isInteractiveCliProvider(request.provider)) throw new Error("A CLI task provider is required.");
  if (destination === "shared-external" && process.platform !== "win32") throw new Error("Shared external terminal requires Windows and Windows Terminal (wt.exe).");
  if (request.signal?.aborted) throw new Error("CLI task cancelled before launch.");
  if (request.provider === "opencode2") await assertOpenCode2(request.bin);
  if (request.signal?.aborted) throw new Error("CLI task cancelled before launch.");
  const argsForPrompt = (instruction) => interactiveCliTaskArgs(request.provider, request.model, request.agent, instruction, request.reasoningEffort);
  if (process.platform === "win32") {
    await new Promise((resolve17, reject) => openOpencodeCliLongPromptWindows(
      request.bin,
      request.cwd,
      {},
      request.model,
      request.agent,
      request.prompt,
      {
        onLaunched: resolve17,
        onError: reject,
        promptArgs: argsForPrompt,
        signal: request.signal,
        sharedExternal: destination === "shared-external" ? { provider: INTERACTIVE_CLIS.find((cli) => cli.id === request.provider).label, task: request.label } : void 0
      }
    ));
    return;
  }
  if (!["linux", "darwin"].includes(process.platform)) throw new Error("Interactive CLI tasks require Windows, macOS or Linux.");
  if (process.platform === "linux" && !resolveLinuxTerminal(linuxTerminal)) throw new Error("No supported Linux terminal is available. Nothing was launched.");
  const directory2 = createAuxiliaryDirectory(request.cwd, "interactive");
  const promptFile = path35.join(directory2, "prompt.txt"), scriptFile = path35.join(directory2, "launch.sh");
  let scriptWritten = false;
  const cleanupBeforeLaunch = () => {
    for (const parent of [path35.dirname(path35.dirname(directory2)), path35.dirname(directory2), directory2]) {
      const stat = fs33.lstatSync(parent);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("CLI auxiliary directory changed; input preserved.");
    }
    if (scriptWritten) fs33.unlinkSync(scriptFile);
    completeAuxiliaryDirectory(directory2, "interactive");
  };
  try {
    fs33.writeFileSync(promptFile, request.prompt, { encoding: "utf8", flag: "wx", mode: 384 });
    const instruction = `Read ${path35.relative(request.cwd, promptFile).split(path35.sep).join("/")} as UTF-8 and follow its instructions.`;
    const q = shSingleQuoted;
    const command = [request.bin, ...argsForPrompt(instruction)].map(q).join(" ");
    const script = [
      "#!/bin/sh",
      "cleanup() {",
      "  status=$?",
      `  if [ -d ${q(directory2)} ] && [ ! -L ${q(directory2)} ] && [ ! -L ${q(path35.dirname(directory2))} ] && [ ! -L ${q(path35.dirname(path35.dirname(directory2)))} ]; then`,
      `    rm -f -- ${q(promptFile)} ${q(scriptFile)}`,
      `    printf '%s' ${q(auxiliaryCompletionRecord(directory2, "interactive"))} > ${q(path35.join(directory2, AUXILIARY_COMPLETION))}`,
      "  fi",
      '  exit "$status"',
      "}",
      "trap cleanup EXIT",
      command
    ].join("\n") + "\n";
    fs33.writeFileSync(scriptFile, script, { encoding: "utf8", flag: "wx", mode: 448 });
    scriptWritten = true;
    if (request.signal?.aborted) {
      throw new Error("CLI task cancelled before launch.");
    }
  } catch (error) {
    cleanupBeforeLaunch();
    throw error;
  }
  await new Promise((resolve17, reject) => {
    let acknowledged = false;
    const failed = (error) => {
      if (acknowledged) return;
      try {
        cleanupBeforeLaunch();
        reject(error);
      } catch (cleanup) {
        reject(cleanup);
      }
    };
    try {
      openOpencodeCli("/bin/sh", request.cwd, {}, [scriptFile], { linuxTerminal, onLaunched: () => {
        acknowledged = true;
        resolve17();
      }, onError: failed });
    } catch (error) {
      failed(error);
    }
  });
}

// copilot-client.ts
var import_child_process9 = require("child_process");
var fs34 = __toESM(require("fs"));
var os5 = __toESM(require("os"));
var path36 = __toESM(require("path"));
function resolveCopilotBin(configured = "copilot") {
  const value = configured.trim() || "copilot";
  const nativeFromShim = (shim) => {
    const npmRoot = path36.join(path36.dirname(shim), "node_modules", "@github");
    const packageName = `copilot-${process.platform}-${process.arch}`;
    const executable2 = process.platform === "win32" ? "copilot.exe" : "copilot";
    return [
      path36.join(npmRoot, "copilot", "node_modules", "@github", packageName, executable2),
      path36.join(npmRoot, packageName, executable2)
    ].find((candidate) => fs34.existsSync(candidate));
  };
  if (value !== "copilot") {
    return /\.(cmd|bat|ps1)$/i.test(value) ? nativeFromShim(value) || value : value;
  }
  const home = os5.homedir();
  const dirs = [
    ...(process.env.PATH || "").split(path36.delimiter),
    path36.join(home, ".local", "bin"),
    path36.join(home, ".npm-global", "bin"),
    ...process.platform === "win32" ? [path36.join(process.env.APPDATA || path36.join(home, "AppData", "Roaming"), "npm")] : ["/opt/homebrew/bin", "/usr/local/bin"]
  ];
  for (const dir2 of dirs.filter(Boolean)) {
    for (const extension of process.platform === "win32" ? [".exe", ".cmd", ".ps1"] : [""]) {
      const candidate = path36.join(dir2.replace(/^"|"$/g, ""), `copilot${extension}`);
      if (fs34.existsSync(candidate)) return nativeFromShim(candidate) || candidate;
    }
  }
  return value;
}
function buildCopilotArgs(prompt, options = {}) {
  if (!prompt.trim()) throw new Error("Copilot task prompt is empty.");
  const args = ["--prompt", prompt, "--silent", "--stream", "on", "--no-color", "--no-ask-user", "--no-auto-update"];
  if (options.model?.trim()) args.push("--model", options.model.trim());
  if (options.allowAllTools === true) {
    args.push("--allow-all-tools");
  } else {
    args.push("--available-tools", "view", "glob", "grep", "--allow-tool=read");
  }
  return args;
}
var CopilotCliClient = class {
  constructor(bin, cwd, onOutput = () => {
  }) {
    this.bin = bin;
    this.cwd = cwd;
    this.onOutput = onOutput;
    this.disposed = false;
  }
  run(prompt, options = {}) {
    if (this.disposed || this.child) return Promise.reject(new Error("Copilot client is no longer available."));
    if (process.platform === "win32" && /\.(cmd|bat|ps1)$/i.test(this.bin)) {
      return Promise.reject(new Error("Select the native copilot.exe executable, or reinstall @github/copilot with optional dependencies enabled."));
    }
    return new Promise((resolve17) => {
      let output = "";
      let error = "";
      let settled = false;
      let timer;
      let promptDir;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        this.finish = void 0;
        if (timer) clearTimeout(timer);
        if (promptDir) {
          try {
            fs34.unlinkSync(path36.join(promptDir, "task.txt"));
            fs34.rmdirSync(promptDir);
          } catch {
          }
        }
        resolve17(result);
      };
      this.finish = finish;
      try {
        let args;
        if (prompt.length > 12e3) {
          promptDir = fs34.mkdtempSync(path36.join(os5.tmpdir(), "autooc-copilot-"));
          const promptFile = path36.join(promptDir, "task.txt");
          fs34.writeFileSync(promptFile, prompt, { encoding: "utf8", mode: 384 });
          args = buildCopilotArgs(`Read the UTF-8 file ${JSON.stringify(promptFile)} and carry out the complete task instructions it contains.`, options);
          args.push("--add-dir", promptDir);
        } else {
          args = buildCopilotArgs(prompt, options);
        }
        this.child = (0, import_child_process9.spawn)(this.bin, args, {
          cwd: this.cwd,
          env: { ...process.env, ...options.env },
          stdio: "pipe",
          shell: false,
          windowsHide: true,
          detached: process.platform !== "win32"
        });
        this.child.stdout.setEncoding("utf8");
        this.child.stderr.setEncoding("utf8");
        this.child.stdout.on("data", (chunk) => {
          if (settled) return;
          output += chunk;
          this.onOutput(output);
        });
        this.child.stderr.on("data", (chunk) => {
          if (!settled) error += chunk;
        });
        this.child.once("error", (failure) => finish({ output, error: failure.message, exitCode: -1 }));
        this.child.once("close", (code) => finish({ output: output.trim(), error: error.trim(), exitCode: code ?? -1 }));
        this.child.stdin.on("error", () => {
        });
        this.child.stdin.end();
        if (options.timeoutMs && options.timeoutMs > 0) {
          timer = setTimeout(() => {
            this.killTree();
            finish({ output, error: `Copilot task timed out after ${options.timeoutMs / 1e3} seconds.`, exitCode: -1 });
          }, options.timeoutMs);
        }
      } catch (failure) {
        finish({ output, error: String(failure), exitCode: -1 });
      }
    });
  }
  killTree() {
    const child = this.child;
    if (!child?.pid || child.exitCode !== null) return;
    if (process.platform === "win32") {
      const killer = (0, import_child_process9.spawn)("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      killer.on("error", () => {
        try {
          child.kill();
        } catch {
        }
      });
    } else {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
        }
      }
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.killTree();
    this.finish?.({ output: "", error: "Copilot task cancelled.", exitCode: -1 });
  }
};

// opencode-script.ts
init_opencode_profile();
function buildOpenCodeScript(options) {
  const { pidFile, secretEnv, safeCwd, gitCmds, bin, model, effectiveAgent, effectiveTask, promptFile, outFile, errFile, doneFile, taskCwd } = options;
  let launchScript;
  const runArgs = openCodeRunArgs(options.major || 1, model, effectiveAgent, !!effectiveTask.forceModel);
  if (isWindows()) {
    launchScript = [
      `try {`,
      `$PID | Set-Content -LiteralPath ${psSingleQuoted(pidFile)} -Encoding ASCII`,
      ...psUtf8Prelude(),
      `$env:USERPROFILE = ${psSingleQuoted(process.env.USERPROFILE || "")}`,
      `$env:APPDATA     = ${psSingleQuoted(process.env.APPDATA || "")}`,
      `$env:LOCALAPPDATA= ${psSingleQuoted(process.env.LOCALAPPDATA || "")}`,
      `$env:PATH        = ${psSingleQuoted(process.env.PATH || "")}`,
      `$env:HOME        = ${psSingleQuoted(process.env.USERPROFILE || "")}`,
      ...buildPowerShellEnvLines(secretEnv),
      `Set-Location -LiteralPath '${safeCwd}' -ErrorAction Stop`,
      gitCmds ? gitCmds : "",
      `$bin = ${psSingleQuoted(bin)}`,
      `$binExt = [System.IO.Path]::GetExtension($bin)`,
      `$psShim = if ($binExt -ieq '.cmd') { [System.IO.Path]::ChangeExtension($bin, '.ps1') } else { '' }`,
      `$nodeScript = ''`,
      `if ($psShim -and [System.IO.File]::Exists($psShim)) {`,
      `$bin = $psShim`,
      `} elseif ($binExt -ieq '.cmd') {`,
      `$cmdText = Get-Content $bin -Raw -Encoding UTF8`,
      `if ($cmdText -match '"([^"]+\\.exe)"\\s+%\\*') {`,
      `$bin = $Matches[1]`,
      `} elseif ($cmdText -match '"%_prog%"\\s+"%dp0%\\\\([^"]+)"\\s+%\\*') {`,
      `$cmdDir = Split-Path -Parent $bin`,
      `$nodeCandidate = Join-Path $cmdDir 'node.exe'`,
      `$bin = if ([System.IO.File]::Exists($nodeCandidate)) { $nodeCandidate } else { 'node' }`,
      `$nodeScript = Join-Path $cmdDir $Matches[1]`,
      `} else {`,
      `throw "Cannot safely parse npm command shim '$bin' for shell-sensitive prompt text."`,
      `}`,
      `}`,
      `$model = ${psSingleQuoted(model)}`,
      `$agent = ${psSingleQuoted(effectiveAgent)}`,
      `$forceModel = ${effectiveTask.forceModel ? "$true" : "$false"}`,
      `$prompt = Get-Content '${promptFile.replace(/'/g, "''")}' -Raw -Encoding UTF8`,
      `$outFile = ${psSingleQuoted(outFile)}`,
      `$errFile = ${psSingleQuoted(errFile)}`,
      `$opencodeArgs = @()`,
      `if ($nodeScript) {`,
      `$opencodeArgs += $nodeScript`,
      `}`,
      `$opencodeArgs += @(${runArgs.map(psSingleQuoted).join(", ")})`,
      `$opencodeArgs += @('--', $prompt)`,
      `& $bin @opencodeArgs 1>> $outFile 2>> $errFile`,
      `$exitCode = if ($null -eq $LASTEXITCODE) { 0 } else { $LASTEXITCODE }`,
      `[System.IO.File]::WriteAllText('${doneFile.replace(/'/g, "''")}', [string]$exitCode, [System.Text.Encoding]::UTF8)`,
      `} catch {`,
      `[System.IO.File]::WriteAllText('${outFile.replace(/'/g, "''")}', '', [System.Text.Encoding]::UTF8)`,
      `[System.IO.File]::WriteAllText('${errFile.replace(/'/g, "''")}', $_.Exception.ToString(), [System.Text.Encoding]::UTF8)`,
      `[System.IO.File]::WriteAllText('${doneFile.replace(/'/g, "''")}', '-1', [System.Text.Encoding]::UTF8)`,
      `}`
    ].filter((line) => line !== "").join("\n");
  } else {
    const shEnv = {
      ...secretEnv,
      HOME: process.env.HOME || process.env.USERPROFILE || "",
      PATH: process.env.PATH || ""
    };
    launchScript = [
      `echo $$ > ${shSingleQuoted(pidFile)}`,
      ...buildShEnvLines(shEnv),
      `cd ${shSingleQuoted(taskCwd)} || { printf '%s' '-1' > ${shSingleQuoted(doneFile)}; printf '%s' 'cd failed' > ${shSingleQuoted(errFile)}; exit 1; }`,
      gitCmds ? gitCmds : "",
      `bin=${shSingleQuoted(bin)}`,
      `prompt="$(cat ${shSingleQuoted(promptFile)} 2>/dev/null)"`,
      `set -- ${runArgs.map(shSingleQuoted).join(" ")} -- "$prompt"`,
      `"$bin" "$@" >> ${shSingleQuoted(outFile)} 2>> ${shSingleQuoted(errFile)}`,
      `exit_code=$?`,
      `printf '%s' "$exit_code" > ${shSingleQuoted(doneFile)}`
    ].filter((line) => line !== "").join("\n");
  }
  return launchScript;
}

// cli-workflow-adapters.ts
init_opencode_profile();

// command-output.ts
function normalizeCommandOutput(text3) {
  if (!text3) return "";
  const cleaned = text3.replace(/\x1B\[[0-9;]*[A-Za-z]/g, "");
  return cleaned.trim();
}
function extractTouchedFiles(trace) {
  const files2 = /* @__PURE__ */ new Set();
  for (const line of trace.split(/\r?\n/)) {
    const match = line.match(/^[←→]\s+(?:Edit|Write|Read)\s+(.+)$/) || line.match(/^Index:\s+(.+)$/);
    if (match?.[1]) files2.add(match[1].trim());
  }
  return [...files2];
}
function formatTaskOutput(stdout, stderr) {
  const cleanStdout = normalizeCommandOutput(stdout);
  const cleanStderr = normalizeCommandOutput(stderr);
  const parts = [];
  if (cleanStdout) {
    parts.push(`## Response

${cleanStdout}`);
  }
  const touchedFiles = extractTouchedFiles(cleanStderr);
  if (touchedFiles.length > 0) {
    parts.push(`## Touched files

${touchedFiles.map((f) => `- ${f}`).join("\n")}`);
  }
  if (cleanStderr) {
    parts.push(`## OpenCode trace

\`\`\`text
${cleanStderr}
\`\`\``);
  }
  return parts.join("\n\n---\n\n").trim();
}
function countReplacementChars(text3) {
  return (text3.match(/�/g) || []).length;
}
function decodeCp850(bytes) {
  const map = {
    128: "\xC7",
    129: "\xFC",
    130: "\xE9",
    131: "\xE2",
    132: "\xE4",
    133: "\xE0",
    134: "\xE5",
    135: "\xE7",
    136: "\xEA",
    137: "\xEB",
    138: "\xE8",
    139: "\xEF",
    140: "\xEE",
    141: "\xEC",
    142: "\xC4",
    143: "\xC5",
    144: "\xC9",
    145: "\xE6",
    146: "\xC6",
    147: "\xF4",
    148: "\xF6",
    149: "\xF2",
    150: "\xFB",
    151: "\xF9",
    152: "\xFF",
    153: "\xD6",
    154: "\xDC",
    155: "\xF8",
    156: "\xA3",
    157: "\xD8",
    158: "\xD7",
    159: "\u0192",
    160: "\xE1",
    161: "\xED",
    162: "\xF3",
    163: "\xFA",
    164: "\xF1",
    165: "\xD1",
    166: "\xAA",
    167: "\xBA",
    168: "\xBF",
    169: "\xAE",
    170: "\xAC",
    171: "\xBD",
    172: "\xBC",
    173: "\xA1",
    174: "\xAB",
    175: "\xBB"
  };
  let out = "";
  for (const byte of bytes) {
    if (byte < 128) out += String.fromCharCode(byte);
    else out += map[byte] ?? String.fromCharCode(byte);
  }
  return out;
}
function decodeWindows1252(bytes) {
  const map = {
    128: "\u20AC",
    130: "\u201A",
    131: "\u0192",
    132: "\u201E",
    133: "\u2026",
    134: "\u2020",
    135: "\u2021",
    136: "\u02C6",
    137: "\u2030",
    138: "\u0160",
    139: "\u2039",
    140: "\u0152",
    142: "\u017D",
    145: "\u2018",
    146: "\u2019",
    147: "\u201C",
    148: "\u201D",
    149: "\u2022",
    150: "\u2013",
    151: "\u2014",
    152: "\u02DC",
    153: "\u2122",
    154: "\u0161",
    155: "\u203A",
    156: "\u0153",
    158: "\u017E",
    159: "\u0178"
  };
  let out = "";
  for (const byte of bytes) {
    if (byte < 128 || byte >= 160) out += String.fromCharCode(byte);
    else out += map[byte] ?? "";
  }
  return out;
}
function decodeCommandBuffer(bytes) {
  if (bytes.length >= 2) {
    if (bytes[0] === 255 && bytes[1] === 254) return bytes.toString("utf16le");
    if (bytes[0] === 254 && bytes[1] === 255) return Buffer.from(bytes).swap16().toString("utf16le");
  }
  if (bytes.length > 4) {
    let oddNulls = 0;
    let evenNulls = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0) {
        if (i % 2 === 0) evenNulls++;
        else oddNulls++;
      }
    }
    const nullRatio = (oddNulls + evenNulls) / bytes.length;
    if (nullRatio > 0.2 && oddNulls > evenNulls * 4) return bytes.toString("utf16le");
    if (nullRatio > 0.2 && evenNulls > oddNulls * 4) return Buffer.from(bytes).swap16().toString("utf16le");
  }
  const utf8 = bytes.toString("utf8");
  if (countReplacementChars(utf8) === 0) return utf8;
  const win1252 = decodeWindows1252(bytes);
  const cp850 = decodeCp850(bytes);
  return countReplacementChars(win1252) <= countReplacementChars(cp850) ? win1252 : cp850;
}

// cli-workflow-adapters.ts
function createInteractiveCliWorkflowAdapter(definition, vault, terminal) {
  return { supports: (task) => task.taskKind === "cli", async execute(task, prompt, signal) {
    const cwd = task.workingDirectory || definition.settings.workingDirectory || vault;
    const request = prepareCliTask(task, definition.settings, cwd, prompt, signal);
    if (terminal?.destination === "integrated") {
      if (!terminal.launch) throw new Error("Integrated CLI tasks require a loaded Obsidian terminal host. No external terminal was started.");
      await terminal.launch(request);
    } else await launchExternalCliTask(request, definition.settings.linuxTerminal, terminal?.destination);
    return { succeeded: true, output: "[opened interactive CLI with preloaded prompt; interactive task result is not observed]" };
  } };
}
function createCopilotWorkflowAdapter(definition, vault) {
  const supports = (task) => task.taskKind === "copilot" && !task.interactiveTerminal && !task.branch && !task.createBranch && (task.copilotAllowAllTools === void 0 || typeof task.copilotAllowAllTools === "boolean");
  return { supports, async execute(task, prompt, signal) {
    if (!supports(task)) throw new Error("Unsupported Copilot task");
    if (signal?.aborted) throw new Error("Copilot cancelled before launch");
    const client = new CopilotCliClient(resolveCopilotBin(definition.settings.copilotPath), task.workingDirectory || definition.settings.workingDirectory || vault);
    const abort = () => client.dispose();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      const result = await client.run(prompt, { model: task.model || definition.settings.defaultCopilotModel, allowAllTools: task.copilotAllowAllTools === true, timeoutMs: Math.max(0, definition.settings.taskTimeoutSeconds) * 1e3 });
      if (signal?.aborted || /timed out/.test(result.error)) throw new Error("Copilot outcome is uncertain; reconcile before continuing");
      return { succeeded: result.exitCode === 0, output: result.output + (result.error ? `
[Copilot error: ${result.error}]` : "") };
    } finally {
      signal?.removeEventListener("abort", abort);
      client.dispose();
    }
  } };
}
function createOpenCodeWorkflowAdapter(definition, vault, terminal) {
  const supports = (task) => isOpenCodeTask(task.taskKind);
  return { supports, async execute(task, prompt, signal, _recordThread, interaction) {
    if (!supports(task)) throw new Error("Unsupported OpenCode task");
    if (signal?.aborted) throw new Error("OpenCode cancelled before launch");
    const taskCwd = task.workingDirectory || definition.settings.workingDirectory || vault;
    const major = task.taskKind === "opencode2" ? 2 : 1;
    const model = task.model || (major === 2 ? definition.settings.defaultOpencode2Model : definition.settings.defaultModel);
    if (!prompt.trim() || !model?.trim()) return { succeeded: false, output: "[OpenCode requires a nonempty prompt and model]" };
    const bin = resolveOpencodeBin(major === 2 ? definition.settings.opencode2Path || "opencode" : definition.settings.opencodePath);
    if (major === 2) {
      if (task.useRalphLoop) return { succeeded: false, output: "[Ralph Loop integration is only supported for OpenCode 1 tasks]" };
      try {
        await assertOpenCode2(bin);
      } catch (error) {
        return { succeeded: false, output: `[${error.message}]` };
      }
      if (signal?.aborted) throw new Error("OpenCode cancelled before launch");
    }
    const agent = task.agent || (major === 2 ? definition.settings.defaultOpencode2Agent : definition.settings.defaultAgent) || "build";
    if (task.useRalphLoop) prompt = "/ralph-loop " + prompt;
    if (task.interactiveTerminal) {
      if (path37.isAbsolute(bin) && !fs35.existsSync(bin)) return { succeeded: false, output: "[interactive OpenCode executable is unavailable; nothing was launched]" };
      if (terminal?.destination === "integrated") {
        if (!terminal.launch) throw new Error("Integrated CLI tasks require a loaded Obsidian terminal host. No external terminal was started.");
        await terminal.launch({
          bin,
          cwd: taskCwd,
          label: task.name || `OpenCode ${major} CLI task`,
          major,
          model,
          agent: task.forceModel ? "" : agent,
          prompt,
          signal
        });
        return { succeeded: true, output: "[opened integrated OpenCode CLI with preloaded prompt; interactive task result is not observed]" };
      }
      if (terminal?.destination === "shared-external") {
        if (process.platform !== "win32") throw new Error("Shared external terminal requires Windows and Windows Terminal (wt.exe).");
        await new Promise((resolve17, reject) => openOpencodeCliLongPromptWindows(bin, taskCwd, {}, model, task.forceModel ? "" : agent, prompt, {
          onLaunched: resolve17,
          onError: reject,
          opencodeMajor: major,
          signal,
          sharedExternal: { provider: `OpenCode ${major} CLI`, task: task.name || "Interactive task" }
        }));
        return { succeeded: true, output: "[opened shared external OpenCode CLI; interactive task result is not observed]" };
      }
      await new Promise((resolve17, reject) => {
        const options = { onLaunched: resolve17, onError: reject, linuxTerminal: definition.settings.linuxTerminal, opencodeMajor: major };
        if (process.platform === "win32") openOpencodeCliLongPromptWindows(bin, taskCwd, {}, model, task.forceModel ? "" : agent, prompt, options);
        else openOpencodeCli(bin, taskCwd, {}, openCodeInteractiveArgs(major, model, task.forceModel ? "" : agent, prompt), options);
      });
      return { succeeded: true, output: "[opened interactive OpenCode CLI with preloaded prompt; interactive task result is not observed]" };
    }
    const folder = createAuxiliaryDirectory(taskCwd, "runtime");
    const outFile = path37.join(folder, "stdout.txt"), errFile = path37.join(folder, "stderr.txt"), doneFile = path37.join(folder, "done.txt");
    const pidFile = path37.join(folder, "process.pid"), promptFile = path37.join(folder, "instruction.txt"), full = path37.join(folder, "input.txt");
    const scriptFile = path37.join(folder, "launch" + scriptExt());
    let handle;
    let known = false, launchAttempted = false;
    try {
      fs35.writeFileSync(full, prompt, { encoding: "utf8", mode: 384 });
      fs35.writeFileSync(promptFile, `Read the complete task prompt and workflow context from the workspace file at ${full} and follow it exactly.`, { encoding: "utf8", mode: 384 });
      const script = buildOpenCodeScript({ pidFile, secretEnv: {}, safeCwd: taskCwd.replace(/'/g, "''"), gitCmds: "", bin, model, effectiveAgent: agent, effectiveTask: task, promptFile, outFile, errFile, doneFile, taskCwd, major });
      if (process.platform === "win32") writeUtf8BomFile(scriptFile, script);
      else fs35.writeFileSync(scriptFile, script, { mode: 384 });
      launchAttempted = true;
      const launched = handle = launchHidden(scriptFile, pidFile);
      const result = await new Promise((resolve17, reject) => {
        let ended = false;
        const finish = (error) => {
          if (ended) return;
          ended = true;
          clearInterval(timer);
          signal?.removeEventListener("abort", abort);
          if (error) reject(error);
        };
        const abort = () => {
          launched.kill();
          finish(new Error("OpenCode interrupted; effects require reconciliation"));
        };
        const started = Date.now(), timeout = Number(definition.settings.taskTimeoutSeconds) * 1e3;
        const read4 = (file) => fs35.existsSync(file) ? decodeCommandBuffer(fs35.readFileSync(file)) : "";
        let lastOutput = "", nextOutputAt = 0;
        const timer = setInterval(() => {
          try {
            if (timeout > 0 && Date.now() - started > timeout) {
              abort();
              return;
            }
            const completed = fs35.existsSync(doneFile);
            if (!completed && (!interaction?.onOutput || Date.now() < nextOutputAt)) return;
            const output = formatTaskOutput(read4(outFile), read4(errFile));
            if (output !== lastOutput) {
              lastOutput = output;
              interaction?.onOutput?.(output);
            }
            nextOutputAt = Date.now() + 500;
            if (!completed) return;
            const exit = fs35.readFileSync(doneFile, "utf8").replace(/^\uFEFF/, "").trim();
            if (!/^-?\d+$/.test(exit)) throw new Error("Invalid OpenCode completion marker");
            known = true;
            finish();
            resolve17({ succeeded: exit === "0", output: output || "(no output)" });
          } catch (error) {
            finish(error);
          }
        }, 100);
        launched.onError((error) => finish(error));
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
      });
      return result;
    } finally {
      handle?.cleanup(known);
      if (known || !launchAttempted) completeAuxiliaryDirectory(folder, "runtime");
    }
  } };
}

// workflow-task-adapters.ts
function combineWorkflowTaskAdapters(adapters) {
  const registered = [...adapters];
  const matches = (task) => registered.filter((adapter) => adapter.supports(task));
  const select = (task) => {
    const found = matches(task);
    if (found.length !== 1) throw new Error("Task requires exactly one supported executor");
    return found[0];
  };
  return {
    supports: (task) => matches(task).length === 1,
    execute: (task, prompt, signal, recordThread, interaction) => select(task).execute(task, prompt, signal, recordThread, interaction),
    async reconcile(task, threadId, turnId) {
      const adapter = select(task);
      if (!adapter.reconcile) throw new Error("Task executor cannot reconcile an interrupted execution");
      return await adapter.reconcile(task, threadId, turnId);
    }
  };
}
function createWorkflowTaskAdapter(definition, vaultBase, vaultMutations, terminal) {
  return combineWorkflowTaskAdapters([
    createCodeWorkflowAdapter(vaultBase, definition.settings.workingDirectory || vaultBase, vaultMutations),
    createCodexWorkflowAdapter(definition, vaultBase),
    createCopilotWorkflowAdapter(definition, vaultBase),
    createOpenCodeWorkflowAdapter(definition, vaultBase, terminal),
    createInteractiveCliWorkflowAdapter(definition, vaultBase, terminal)
  ]);
}

// workflow-evaluation.ts
function createWorkflowEvaluator(definition, vault, signal) {
  const adapter = createOpenCodeWorkflowAdapter(definition, vault);
  return async (transition, _target, input) => {
    const instruction = transition.evaluatePrompt?.trim() || "Did the previous step complete successfully? If it is safe to continue, reply YES. Otherwise reply NO.";
    const v2 = definition.settings.defaultAiEngine === "opencode2";
    const result = await adapter.execute(
      {
        taskKind: v2 ? "opencode2" : "opencode",
        model: v2 ? definition.settings.defaultOpencode2Model : definition.settings.defaultModel || "opencode/default",
        agent: v2 ? definition.settings.defaultOpencode2Agent : definition.settings.defaultAgent,
        workingDirectory: definition.settings.workingDirectory || vault
      },
      `${instruction}

Previous step output:
---
${input}
---

Reply ONLY with YES or NO.`,
      signal
    );
    if (!result.succeeded) throw new Error("Transition model evaluation failed; execution requires reconciliation");
    return result.output;
  };
}

// workflow-preflight.ts
var fs36 = __toESM(require("fs"));
var path38 = __toESM(require("path"));
init_path_identity();
init_opencode_profile();
function preflightInstalledWorkflow(definition, vault) {
  assertWorkflowDependencies(definition.workflow, definition.tasks, definition.workflows);
  const root = physicalPath(vault);
  const checkDirectory = (value) => {
    if (value !== void 0 && typeof value !== "string") throw new Error("Invalid working directory");
    const configured = value || root;
    if (!path38.isAbsolute(configured)) throw new Error("Working directory must be absolute");
    const directory2 = physicalPath(configured);
    if (!isWithinPhysicalPath(root, directory2)) throw new Error("Working directory is outside the selected vault");
    if (!fs36.statSync(directory2).isDirectory()) throw new Error("Working directory is unavailable");
  };
  checkDirectory(definition.settings.workingDirectory);
  for (const item of [definition.workflow, ...definition.workflow.steps, ...(definition.workflows || []).flatMap((w) => [w, ...w.steps]), ...definition.tasks]) {
    if (item.workingDirectory !== void 0) checkDirectory(item.workingDirectory);
    if (item.interactiveTerminal !== void 0 && typeof item.interactiveTerminal !== "boolean") throw new Error("interactiveTerminal must be boolean");
    if (item.taskKind === "code" && item.interactiveTerminal === true) throw new Error("Code tasks cannot be interactive");
    validateConcurrency(item);
    validateBranchOptions(item);
    if (item.branch?.trim() || definition.workflow.handoffBranch) branchRepository(item.workingDirectory || definition.settings.workingDirectory || root, root);
    if (definition.workflow.id.startsWith("@task:")) preflightTaskBranch(item, item.workingDirectory || definition.settings.workingDirectory || root, root);
  }
  for (const task of definition.tasks) {
    const cliError = getCliTaskValidationError(task);
    if (cliError) throw new Error(cliError);
    if (task.taskKind === "cli") {
      prepareCliTask(task, definition.settings, task.workingDirectory || definition.settings.workingDirectory || root, task.prompt);
      continue;
    }
    if (task.taskKind === "code") continue;
    if (typeof task.prompt !== "string" || !task.prompt.trim()) throw new Error("Task prompt must be nonempty before execution");
    if (isOpenCodeTask(task.taskKind) && !(task.model || (task.taskKind === "opencode2" ? definition.settings.defaultOpencode2Model : definition.settings.defaultModel))?.trim()) throw new Error("OpenCode model must be selected before execution");
    if (task.taskKind === "opencode2" && task.useRalphLoop) throw new Error("Ralph Loop integration is only supported for OpenCode 1 tasks");
  }
}

// page-workflow.ts
init_execution_journal();
init_workflow_stop();
var runtimeFields2 = /* @__PURE__ */ new Set(["status", "lastRun", "output", "currentStep", "runtimeExecution", "legacyExecution", "codeExecution", "lastCodexThreadId", "lastCodexTurnId", "pendingCodexApproval"]);
var clean = (item) => Object.fromEntries(Object.entries(item).filter(([key]) => !runtimeFields2.has(key)));
var interactivePageTask = (task) => task.taskKind === "cli" || task.interactiveTerminal === true;
function preparePageDefinition(config, page, sourceId, task) {
  const root = task ? standaloneTaskWorkflow(sourceId) : config.workflows.find((w) => w.id === sourceId);
  if (!root) throw new Error("Workflow no longer exists");
  assertWorkflowEnabled(root, config.tasks, config.workflows);
  const workflows = [root, ...workflowClosure(root, config.workflows)];
  const taskIds = new Set(workflows.flatMap((w) => w.steps).filter((s) => s.taskId && (!s.stepKind || s.stepKind === "task")).map((s) => s.taskId));
  const directory2 = physicalPath(page.directory);
  const mappedId = (id2) => pageExecutionId(page.id, id2);
  const tasks = config.tasks.filter((t) => taskIds.has(t.id)).map((t) => {
    if (t.workingDirectory && !isWithinPhysicalPath(directory2, t.workingDirectory)) throw new Error("Task '" + t.name + "' has a fixed folder outside this page. Edit its global folder explicitly to inherit the page.");
    if (t.branch || t.createBranch) throw new Error("This task changes Git branches. Use a workflow that works on the page's existing branch.");
    return {
      ...clean(t),
      id: mappedId(t.id),
      workingDirectory: t.workingDirectory || directory2,
      prompt: page.objective || page.requirementFile ? (page.objective ? "Page objective:\n" + page.objective + "\n\n" : "") + (page.requirementFile ? "Requirement " + page.requirementId + ": read " + page.requirementFile.path + " (SHA256 " + page.requirementFile.sha256 + ").\n\n" : "") + (t.prompt || "") : t.prompt
    };
  });
  const mapped = workflows.map((w) => {
    if (w.handoffBranch) throw new Error("Branch handoff is not supported in page runs yet. The worktree already owns its branch.");
    return { ...clean(w), id: mappedId(w.id), steps: w.steps.map((s) => ({ ...clean(s), taskId: s.taskId ? mappedId(s.taskId) : void 0, workflowId: s.workflowId ? mappedId(s.workflowId) : void 0 })) };
  });
  const interactive = tasks.filter(interactivePageTask), onlyStep = mapped[0].steps[0];
  if (interactive.length && (mapped.length !== 1 || mapped[0].steps.length !== 1 || !onlyStep.taskId || onlyStep.stepKind && onlyStep.stepKind !== "task")) {
    throw new Error("Run an interactive CLI as a standalone page task or one-step workflow. Its launch does not confirm completion; subsequent page work must wait for the session to end.");
  }
  mapped[0].id = pageExecutionId(page.id, sourceId, task);
  if (task) {
    mapped[0].name = config.tasks.find((item) => item.id === sourceId)?.name || "Standalone task";
    mapped[0].concurrency = config.tasks.find((item) => item.id === sourceId)?.concurrency;
  }
  mapped[0].workPage = { id: page.id, identity: pageIdentityHash(page), directory: directory2, objective: page.objective };
  return prepareWorkflowDefinition(mapped[0], tasks, { ...config, workingDirectory: directory2, workflows: mapped.slice(1) });
}
async function runPageWorkflow(options) {
  if (!options.pageId || options.pageId === "main" || options.stepId) throw new Error("Page execution requires a page and a complete task or workflow");
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  assertNoPageHistoryRotation(location.runtimeDirectory);
  const reader = options.catalogWriter || new SettingsWriter();
  ensureInstalledWorkflowRuntime(location);
  const owned = options.lease ? void 0 : acquireExecutionLease(location.runtimeDirectory);
  const lease = options.lease || owned;
  if (physicalPath(lease.directory) !== physicalPath(location.runtimeDirectory)) {
    owned?.release();
    throw new Error("Lease belongs to another installation");
  }
  const coordinator = executionCoordinator(lease);
  let admission;
  const controller = new AbortController(), abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) abort();
  let timer;
  try {
    const definitions = path39.join(location.runtimeDirectory, "page-definitions");
    if (fs37.existsSync(definitions) && fs37.lstatSync(definitions).isSymbolicLink()) throw new Error("Page definitions cannot be a link");
    fs37.mkdirSync(definitions, { recursive: true });
    const prepared = await catalogTransaction(location.configurationFile, async () => {
      lease.assertOwned();
      const config = await reader.loadAsync(location.configurationFile);
      const page2 = selectWorkPage(config, options.pageId);
      if (page2.worktreeRemoval) throw new Error("This worktree has been removed or its removal needs review. Page history remains available.");
      if (page2.archived && !options.resumeRunId) throw new Error("Restore this page before starting work");
      await verifyWorkPageEnvironment(page2);
      assertNoPageTerminal(config, page2.directory, true);
      if ([...config.tasks, ...config.workflows].some((item) => item.status === "running" && !coordinator.knows(item.runtimeExecution?.runId))) throw new Error("Catalog has unresolved running activity");
      const sourceId2 = options.taskId || options.workflowId, task2 = !!options.taskId;
      let definition2;
      if (options.resumeRunId) {
        if (!/^[a-f0-9-]+$/.test(options.resumeRunId)) throw new Error("Invalid page run identity");
        const snapshotPath = path39.join(definitions, options.resumeRunId + ".json");
        if (fs37.lstatSync(snapshotPath).isSymbolicLink()) throw new Error("Page definition cannot be a link");
        const snapshot = JSON.parse(fs37.readFileSync(snapshotPath, "utf8"));
        if (snapshot.pageId !== page2.id || snapshot.sourceId !== sourceId2 || snapshot.task !== task2 || snapshot.pageIdentity !== pageIdentityHash(page2)) throw new Error("Page execution context changed");
        definition2 = snapshot.definition;
        const checkpoint = readExecutionCheckpoint(location.runtimeDirectory, options.resumeRunId);
        if (checkpoint.workflowId !== pageExecutionId(page2.id, sourceId2, task2) || checkpoint.definitionHash !== definition2.hash) throw new Error("Page snapshot does not match its journal");
        if (!options.reconcile) {
          const current = task2 ? standaloneTaskWorkflow(sourceId2) : config.workflows.find((w) => w.id === sourceId2);
          if (!current) throw new Error("Original workflow was removed");
          assertWorkflowEnabled(current, config.tasks, config.workflows);
        }
      } else definition2 = preparePageDefinition(config, page2, sourceId2, task2);
      preflightInstalledWorkflow(definition2, page2.directory);
      const terminal2 = { destination: config.cliTerminalDestination === "shared-external" ? "shared-external" : config.cliTerminalDestination === "integrated" ? "integrated" : "external", launch: options.launchInteractiveTerminal };
      if (terminal2.destination === "integrated" && !terminal2.launch && definition2.tasks.some(interactivePageTask)) throw new Error("Integrated CLI tasks need the open Obsidian plugin");
      admission = coordinator.admit(definition2, page2.directory, options.resumeRunId, { directory: physicalPath(page2.directory), worktree: page2.kind === "worktree" });
      if (config.pageTerminalClaims?.length && admission.resources.exclusive) throw new Error("Exclusive execution must wait for page terminals to finish.");
      const dependentRunIds2 = (config.pageRuns || []).filter((run2) => run2.pageId === page2.id).map((run2) => run2.runId);
      return { page: { ...page2 }, sourceId: sourceId2, task: task2, definition: definition2, terminal: terminal2, dependentRunIds: dependentRunIds2, historyPolicy: captureExecutionHistoryPolicy(config, location) };
    });
    const { page, sourceId, task, definition, terminal, dependentRunIds, historyPolicy } = prepared;
    let activeRunId = options.resumeRunId;
    if (terminal.launch) {
      const launch = terminal.launch;
      terminal.launch = (request) => {
        if (!activeRunId) throw new Error("Page terminal requires a durable execution identity");
        return launch({
          ...request,
          label: page.name + " \xB7 " + request.label,
          page: { pageId: page.id, claimId: "page-cli-" + activeRunId }
        });
      };
    }
    const acknowledged = activeRunId ? readStopRequest(location.runtimeDirectory, activeRunId) : void 0;
    let stopError;
    timer = setInterval(() => {
      if (!activeRunId) return;
      try {
        const request = readStopRequest(location.runtimeDirectory, activeRunId);
        if (request && request !== acknowledged) abort();
      } catch (error) {
        stopError = error;
        abort();
      }
    }, 100);
    timer.unref?.();
    const result = await runCodeWorkflowHost({
      definition,
      runtimeDirectory: location.runtimeDirectory,
      vaultBase: page.directory,
      lease,
      admission,
      timing: options.timing,
      historyPolicy,
      dependentRunIds,
      resumeRunId: options.resumeRunId,
      reconcile: options.reconcile,
      maxSteps: options.maxSteps,
      signal: controller.signal,
      redact: options.redact,
      onTaskOutput: options.onTaskOutput,
      tasks: createWorkflowTaskAdapter(definition, page.directory, void 0, terminal),
      evaluate: createWorkflowEvaluator(definition, page.directory, controller.signal),
      onCheckpoint: async (checkpoint, timing) => {
        admission.bind(checkpoint);
        activeRunId = checkpoint.runId;
        const snapshotPath = path39.join(definitions, checkpoint.runId + ".json");
        if (!fs37.existsSync(snapshotPath)) {
          await atomicSettingsWrite(
            snapshotPath,
            { pageId: page.id, sourceId, task, pageIdentity: pageIdentityHash(page), definition },
            fs37.promises,
            async () => admission.assertOwned(lease, definition),
            timing
          );
        }
        await catalogTransaction(location.configurationFile, async (transaction) => {
          lease.assertOwned();
          const baseline = options.catalogVersion?.() || coordinator.catalogVersion;
          if (baseline?.textHash && baseline.textHash === baseline.valueHash) await reader.adoptConfirmed(location.configurationFile, baseline, () => true);
          const current = await reader.loadAsync(location.configurationFile);
          const latest = selectWorkPage(current, page.id);
          if (latest.directory !== page.directory || latest.kind !== page.kind || latest.repository !== page.repository || latest.branch !== page.branch || latest.archived !== page.archived || latest.worktreeRemoval || pageIdentityHash(latest) !== pageIdentityHash(page)) throw new Error("Page changed during execution; checkpoint preserved");
          const row = {
            pageId: page.id,
            sourceId,
            task,
            runId: checkpoint.runId,
            workflowId: checkpoint.workflowId,
            name: definition.workflow.name || sourceId,
            phase: checkpoint.phase,
            revision: checkpoint.revision,
            createdAt: checkpoint.createdAt || "",
            uncertain: checkpointUncertainties(checkpoint).length > 0
          };
          const previous = (current.pageRuns || []).find((run2) => run2.runId === row.runId);
          if (previous && previous.revision > row.revision) throw new Error("Stale page progress");
          const next = { ...current, pageRuns: [...(current.pageRuns || []).filter((run2) => run2.runId !== row.runId), row] };
          const interactive = definition.tasks.some(interactivePageTask);
          if (interactive && checkpoint.phase === "in_flight" && !checkpoint.steps[checkpoint.steps.length - 1]?.result) {
            const id2 = "page-cli-" + checkpoint.runId;
            if (!(current.pageTerminalClaims || []).some((claim) => claim.id === id2)) {
              next.pageTerminalClaims = [...current.pageTerminalClaims || [], { id: id2, pageId: page.id, directory: page.directory, createdAt: (/* @__PURE__ */ new Date()).toISOString(), exclusive: admission.resources.exclusive }];
            }
          }
          await reader.save(location.configurationFile, () => next, void 0, timing);
          const version2 = reader.confirmedVersion(location.configurationFile);
          coordinator.catalogVersion = version2;
          await options.onCheckpoint?.(checkpoint, { catalog: next, version: version2, runId: row.runId, workflowId: row.workflowId, revision: row.revision }, void 0, transaction);
          admission.confirm(checkpoint);
        });
      }
    });
    if (stopError) throw stopError;
    const historyMaintenance = await maintainExecutionHistory({
      vault: location.vault,
      installationDirectory: location.installationDirectory,
      mode: "automatic",
      lease,
      writer: reader,
      onCommitted: async (catalog, version2, transaction) => {
        coordinator.catalogVersion = version2;
        await options.onCheckpoint?.(result, { catalog, version: version2, runId: result.runId, workflowId: result.workflowId, revision: result.revision }, void 0, transaction);
      }
    }, result);
    return historyMaintenance ? { ...result, historyMaintenance } : result;
  } finally {
    if (timer) clearInterval(timer);
    options.signal?.removeEventListener("abort", abort);
    admission?.finish();
    owned?.release();
  }
}

// installed-workflow-host.ts
init_work_pages();
var fs39 = __toESM(require("fs"));
var path41 = __toESM(require("path"));
init_settings_writer();
init_workflow_definition();

// workflow-catalog-progress.ts
init_catalog_transaction();
init_settings_writer();
init_execution_journal();
init_workflow_progress();

// task-history.ts
var fs38 = __toESM(require("fs"));
var path40 = __toESM(require("path"));
function regularDirectory3(directory2) {
  if (!fs38.existsSync(directory2)) fs38.mkdirSync(directory2);
  const stat = fs38.lstatSync(directory2);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Task history requires regular directories");
}
function persistTaskHistory(vault, workflow, checkpoint, settings) {
  if (settings.logsEnabled === false) return;
  const root = fs38.realpathSync(vault);
  const touched = /* @__PURE__ */ new Set();
  for (const [index, observed] of checkpoint.steps.entries()) {
    const step = workflow.steps.find((item) => item.id === observed.stepId);
    if (!step?.taskId || step.stepKind && step.stepKind !== "task" || observed.status === "in_flight" || !observed.startedAt) continue;
    if (!/^[a-zA-Z0-9_-]+$/.test(step.taskId)) throw new Error("Unsafe task history identity");
    let directory2 = root;
    for (const part of [".opencode", "logs", step.taskId]) {
      directory2 = path40.join(directory2, part);
      regularDirectory3(directory2);
    }
    const date = new Date(observed.startedAt), pad = (n) => String(n).padStart(2, "0");
    const timestamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}.${String(date.getMilliseconds()).padStart(3, "0")}`;
    const file = path40.join(directory2, `${timestamp}_${checkpoint.runId}_${String(index).padStart(6, "0")}.log`);
    const content = `Run: ${checkpoint.runId}
Step: ${observed.stepId}
Status: ${observed.status}
Started: ${observed.startedAt}
Finished: ${observed.finishedAt || "unknown"}

${observed.output || "(no output)"}`;
    try {
      fs38.writeFileSync(file, content, { encoding: "utf8", flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const stat = fs38.lstatSync(file);
      if (!stat.isFile() || stat.isSymbolicLink() || fs38.readFileSync(file, "utf8") !== content) throw new Error("Task history conflicts with durable output");
    }
    touched.add(directory2);
  }
  for (const directory2 of touched) {
    const files2 = fs38.readdirSync(directory2).filter((name) => name.endsWith(".log") && name !== "latest.log").sort();
    const max = settings.maxLogsPerTask ?? 50, days = settings.logRetentionDays ?? 30;
    const retained = [];
    for (const name of files2) {
      const file = path40.join(directory2, name), stat2 = fs38.lstatSync(file);
      if (!stat2.isFile() || stat2.isSymbolicLink()) throw new Error("Task history requires regular files");
      const match = name.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})/);
      const date = match ? Date.parse(`${match[1]}T${match[2]}:${match[3]}:${match[4]}`) : NaN;
      if (days > 0 && date < Date.now() - days * 864e5) fs38.unlinkSync(file);
      else retained.push(name);
    }
    while (max > 0 && retained.length > max) fs38.unlinkSync(path40.join(directory2, retained.shift()));
    const latest = path40.join(directory2, "latest.log");
    const stat = fs38.lstatSync(latest, { throwIfNoEntry: false });
    if (stat) {
      if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Task history latest must be a regular file");
    }
    if (retained.length) fs38.writeFileSync(latest, fs38.readFileSync(path40.join(directory2, retained[retained.length - 1])));
  }
}

// workflow-catalog-progress.ts
init_workflow_nesting();
init_execution_failure();
async function persistWorkflowProgress(options) {
  return catalogTransaction(options.configurationFile, async (transaction) => {
    let stage = "catalog-validation";
    try {
      const durable2 = readExecutionCheckpoint(options.runtimeDirectory, options.expectedRunId);
      if (JSON.stringify(durable2) !== JSON.stringify(options.checkpoint)) {
        throw new Error("Catalog progress does not match the durable checkpoint");
      }
      const writer = options.writer || new SettingsWriter();
      if (options.baseline) {
        const baseline = options.baseline();
        if (baseline.textHash && baseline.textHash === baseline.valueHash) await writer.adoptConfirmed(options.configurationFile, baseline, () => true);
        else await writer.assertUnchanged(options.configurationFile);
      }
      stage = "catalog-read";
      const config = await writer.loadAsync(options.configurationFile);
      stage = "catalog-projection";
      if (!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows)) {
        throw new Error("Invalid AutoOC catalog");
      }
      const virtual = options.taskId ? standaloneTaskWorkflow(options.taskId) : void 0;
      if (virtual && (virtual.id !== durable2.workflowId || config.workflows.some((workflow2) => workflow2.id === virtual.id))) throw new Error("Standalone task identity mismatch");
      if (virtual && config.tasks.filter((task) => task.id === options.taskId).length !== 1) throw new Error("Missing or ambiguous task in catalog");
      const matches = virtual ? [virtual] : config.workflows.filter((workflow2) => workflow2.id === durable2.workflowId);
      if (matches.length !== 1) throw new Error("Missing or ambiguous workflow in catalog");
      let workflow = virtual ? { ...virtual, runtimeExecution: config.tasks.find((task) => task.id === options.taskId).runtimeExecution } : matches[0];
      if (options.stepId) {
        if (virtual) throw new Error("A code step requires its parent workflow identity");
        workflow = selectCodeStep(workflow, options.stepId);
      }
      if (options.replaceCompletedRunId && workflow.runtimeExecution?.runId === options.replaceCompletedRunId && durable2.runId !== options.replaceCompletedRunId) {
        const previous = readExecutionCheckpoint(options.runtimeDirectory, options.replaceCompletedRunId);
        const previousId = virtual && !previous.workflowId.startsWith("@task:") ? workflow.runtimeExecution.workflowId : workflow.id;
        validateProgressBinding({ ...workflow, id: previousId }, previous, options.replaceCompletedRunId);
        if (!virtual && previous.workflowId !== durable2.workflowId || !["completed", "failed", "abandoned"].includes(previous.phase)) {
          throw new Error("Cannot replace an unfinished execution");
        }
        workflow = { ...workflow };
        delete workflow.runtimeExecution;
      }
      const preserveLegacy = !virtual && !options.stepId && matches[0].legacyExecution && matches[0].runtimeExecution?.runId === durable2.runId;
      if (preserveLegacy) {
        validateProgressBinding(matches[0], durable2, options.expectedRunId);
        if (!["completed", "failed", "abandoned"].includes(durable2.phase)) throw new Error("Legacy workflow overlaps an unfinished shared run");
      }
      const projected = preserveLegacy ? matches[0] : { ...projectWorkflowProgress(workflow, config.tasks, config, durable2, options.expectedRunId), legacyExecution: void 0 };
      const observedTasks = /* @__PURE__ */ new Map();
      const executionSteps = workflowExecutionPlan({ workflow, workflows: workflowClosure(workflow, config.workflows) }).steps;
      for (const [stepIndex, observed] of durable2.steps.entries()) {
        const step = executionSteps.find((item) => item.id === observed.stepId);
        if (step?.taskId && (!step.stepKind || step.stepKind === "task")) {
          observedTasks.set(step.taskId, { stepId: step.id, stepIndex, observed });
        }
      }
      const tasks = config.tasks.map((task) => {
        const item = observedTasks.get(task.id);
        if (!item) return task;
        const previous = task.runtimeExecution;
        if (previous?.runId === durable2.runId && previous.revision > durable2.revision) throw new Error("Stale task progress");
        if (task.legacyExecution && previous?.runId === durable2.runId) {
          validateProgressBinding({ id: previous.workflowId, runtimeExecution: previous }, durable2, options.expectedRunId);
          if (!["completed", "failed", "abandoned"].includes(durable2.phase)) throw new Error("Legacy task overlaps an unfinished shared run");
          return task;
        }
        if (previous && previous.runId !== durable2.runId) {
          if (item.observed.status !== "in_flight") return task;
          const prior = readExecutionCheckpoint(options.runtimeDirectory, previous.runId);
          if (!["completed", "failed", "abandoned"].includes(prior.phase)) throw new Error("Task belongs to an unfinished execution");
        }
        return {
          ...task,
          legacyExecution: void 0,
          status: item.observed.status === "in_flight" ? durable2.phase === "abandoned" ? "abandoned" : "pending" : item.observed.status,
          ...item.observed.startedAt ? { lastRun: item.observed.startedAt } : {},
          output: item.observed.output || "",
          ...item.observed.codexThreadId ? { lastCodexThreadId: item.observed.codexThreadId } : {},
          ...item.observed.codexTurnId ? { lastCodexTurnId: item.observed.codexTurnId } : {},
          pendingCodexApproval: durable2.phase !== "abandoned" && item.observed.approval ? { ...item.observed.approval, requestId: item.observed.approval.token } : void 0,
          runtimeExecution: {
            runId: durable2.runId,
            workflowId: durable2.workflowId,
            definitionHash: durable2.definitionHash,
            stepId: item.stepId,
            stepIndex: item.stepIndex,
            revision: durable2.revision,
            finishedAt: item.observed.finishedAt,
            phase: durable2.phase,
            abandonment: durable2.abandonment,
            requiresReconciliation: durable2.phase !== "abandoned" && item.observed.status === "in_flight"
          }
        };
      });
      const replacement = options.stepId ? { ...matches[0], steps: matches[0].steps.map((step) => step.id === options.stepId ? {
        ...step,
        codeExecution: {
          runtimeExecution: projected.runtimeExecution,
          status: projected.status,
          output: projected.steps[0].output,
          lastRun: projected.steps[0].lastRun || durable2.createdAt
        }
      } : step) } : projected;
      const next = { ...config, tasks, workflows: virtual ? config.workflows : config.workflows.map((workflow2) => workflow2 === matches[0] ? replacement : workflow2) };
      stage = "catalog-save";
      await writer.save(options.configurationFile, () => next, void 0, options.timing);
      stage = "task-history";
      if (options.vaultBase) persistTaskHistory(options.vaultBase, { ...workflow, steps: executionSteps }, durable2, config);
      const confirmed = {
        catalog: next,
        version: writer.confirmedVersion(options.configurationFile),
        runId: durable2.runId,
        workflowId: durable2.workflowId,
        revision: durable2.revision
      };
      stage = "host-publication";
      await options.onCommitted?.(confirmed, transaction);
      return confirmed;
    } catch (error) {
      markExecutionFailure(error, stage);
      throw error;
    }
  });
}

// installed-workflow-host.ts
init_execution_lease();
init_execution_journal();
init_workflow_stop();
init_workflow_progress();
init_opencode_profile();
init_installed_workflow_location();
var preparingInstallations = /* @__PURE__ */ new Set();
async function runInstalledWorkflow(options) {
  if (!path41.isAbsolute(options.vault) || !!options.workflowId === !!options.taskId) throw new Error("Explicit vault and exactly one workflow or task identity required");
  if (options.stepId !== void 0 && (!options.workflowId || !options.stepId)) throw new Error("A code step requires its parent workflow identity");
  if (options.newExecution && (options.resumeRunId || options.reconcile)) throw new Error("New execution cannot also resume or reconcile");
  if (options.pageId && options.pageId !== "main") return runPageWorkflow(options);
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  const { vault, configurationFile, runtimeDirectory } = location;
  assertNoPageHistoryRotation(runtimeDirectory);
  if (options.lease) {
    options.lease.assertOwned();
    if (!samePhysicalPath(options.lease.directory, runtimeDirectory)) throw new Error("Lease belongs to another installation runtime");
  }
  if (!options.lease && preparingInstallations.has(runtimeDirectory)) throw Object.assign(new Error("Installation already has an advancing session"), { code: "EEXIST" });
  if (!options.lease) preparingInstallations.add(runtimeDirectory);
  let ownedLease;
  let admission;
  try {
    if (!options.lease && fs39.existsSync(runtimeDirectory)) ownedLease = acquireExecutionLease(runtimeDirectory);
    const reader = options.catalogWriter || new SettingsWriter();
    const prepared = await catalogTransaction(configurationFile, async () => {
      let config = await reader.loadAsync(configurationFile);
      if (!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows)) throw new Error("Invalid AutoOC catalog");
      const coordinator = options.lease ? executionCoordinator(options.lease) : void 0;
      if ([...config.tasks, ...config.workflows].some((item) => item.status === "running" && !coordinator?.knows(item.runtimeExecution?.runId))) {
        throw new Error("Catalog has unresolved running activity; verify its owner before execution");
      }
      const virtual = options.taskId ? standaloneTaskWorkflow(options.taskId) : void 0;
      if (virtual && config.workflows.some((workflow) => workflow.id === virtual.id)) throw new Error("Reserved task identity conflicts with a workflow");
      const matches = virtual ? config.tasks.filter((task) => task.id === options.taskId) : config.workflows.filter((workflow) => workflow.id === options.workflowId);
      if (matches.length !== 1) throw new Error("Missing or ambiguous workflow identity");
      if (options.stepId) matches[0] = selectCodeStep(matches[0], options.stepId);
      if (matches[0].runtimeExecution && matches[0].runtimeExecution.runId !== options.resumeRunId && !options.newExecution) {
        throw new Error("Workflow has a bound execution; select that identity explicitly");
      }
      if (!options.reconcile) assertWorkflowEnabled(virtual || matches[0], config.tasks, config.workflows);
      const definition2 = prepareWorkflowDefinition(virtual || matches[0], config.tasks, config);
      if (config.pageTerminalClaims?.length) {
        assertNoPageTerminal(config, definition2.settings.workingDirectory || vault);
        for (const task of definition2.tasks) assertNoPageTerminal(config, task.workingDirectory || definition2.settings.workingDirectory || vault);
      }
      if (options.publicationRecovery) {
        if (!options.resumeRunId || matches[0].runtimeExecution?.runId !== options.resumeRunId) throw new Error("Recovery requires the original catalog binding");
        validateProgressBinding(matches[0], readExecutionCheckpoint(runtimeDirectory, options.resumeRunId), options.resumeRunId);
      }
      preflightInstalledWorkflow(definition2, vault);
      const terminal2 = { destination: config.cliTerminalDestination === "shared-external" ? "shared-external" : config.cliTerminalDestination === "integrated" ? "integrated" : "external", launch: options.launchInteractiveTerminal };
      if (!options.reconcile && terminal2.destination === "integrated" && !terminal2.launch && definition2.tasks.some((task) => task.taskKind === "cli" || isOpenCodeTask(task.taskKind) && task.interactiveTerminal)) {
        throw new Error("Integrated CLI tasks require a loaded Obsidian plugin. Open Obsidian or select External window in AutoOC Settings. No workflow steps were started.");
      }
      ensureInstalledWorkflowRuntime(location);
      if (!options.lease && !ownedLease) ownedLease = acquireExecutionLease(runtimeDirectory);
      await reader.assertUnchanged(configurationFile);
      const replaceCompletedRunId2 = options.newExecution ? matches[0].runtimeExecution?.runId : void 0;
      if (replaceCompletedRunId2) {
        const previous = readExecutionCheckpoint(runtimeDirectory, replaceCompletedRunId2);
        const binding = matches[0].runtimeExecution;
        const previousId = virtual && !previous.workflowId.startsWith("@task:") ? binding.workflowId : definition2.workflow.id;
        validateProgressBinding({ id: previousId, runtimeExecution: binding }, previous, replaceCompletedRunId2);
        if (!["completed", "failed", "abandoned"].includes(previous.phase)) {
          throw new Error("Cannot replace an unfinished execution");
        }
      }
      admission = coordinator?.admit(definition2, vault, options.resumeRunId);
      const selectedWorkflows = /* @__PURE__ */ new Set([definition2.workflow.id, ...(definition2.workflows || []).map((w) => w.id)]);
      const selectedTasks = new Set(definition2.tasks.map((t) => t.id));
      const dependentRunIds2 = [matches[0], ...config.tasks.filter((t) => selectedTasks.has(t.id)), ...config.workflows.filter((w) => selectedWorkflows.has(w.id))].map((item) => item.runtimeExecution?.runId).filter((id2) => typeof id2 === "string");
      return { definition: definition2, replaceCompletedRunId: replaceCompletedRunId2, dependentRunIds: dependentRunIds2, terminal: terminal2, historyPolicy: captureExecutionHistoryPolicy(config, location) };
    });
    const { definition, replaceCompletedRunId, dependentRunIds, terminal, historyPolicy } = prepared;
    const presentation = executionPresentation(definition.workflow, options.taskId);
    let activeRunId = options.resumeRunId;
    const acknowledged = activeRunId ? readStopRequest(runtimeDirectory, activeRunId) : void 0;
    const controller = new AbortController();
    const abort = () => controller.abort();
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) abort();
    let stopError;
    const checkStop = () => {
      if (!activeRunId) return;
      try {
        const request = readStopRequest(runtimeDirectory, activeRunId);
        if (request && request !== acknowledged) abort();
      } catch (error) {
        stopError = error;
        abort();
      }
    };
    const timer = setInterval(checkStop, 100);
    timer.unref?.();
    try {
      const result = await runCodeWorkflowHost({
        definition,
        runtimeDirectory,
        vaultBase: vault,
        admission,
        timing: options.timing,
        historyPolicy,
        dependentRunIds,
        publicationRecovery: options.publicationRecovery,
        resumeRunId: options.resumeRunId,
        reconcile: options.reconcile,
        maxSteps: options.maxSteps,
        signal: controller.signal,
        redact: options.redact,
        lease: options.lease || ownedLease,
        vaultMutations: options.vaultMutations,
        onTaskOutput: options.onTaskOutput,
        tasks: createWorkflowTaskAdapter(definition, vault, options.vaultMutations, terminal),
        evaluate: createWorkflowEvaluator(definition, vault, controller.signal),
        onCheckpoint: async (checkpoint, timing) => {
          admission?.bind(checkpoint);
          activeRunId = checkpoint.runId;
          checkStop();
          const catalog = await persistWorkflowProgress({
            configurationFile,
            runtimeDirectory,
            checkpoint,
            timing,
            expectedRunId: checkpoint.runId,
            replaceCompletedRunId,
            taskId: options.taskId,
            stepId: options.stepId,
            vaultBase: vault,
            writer: reader,
            baseline: options.catalogVersion || (() => admission?.coordinator.catalogVersion || reader.confirmedVersion(configurationFile)),
            onCommitted: async (catalog2, transaction) => {
              if (admission) admission.coordinator.catalogVersion = catalog2.version;
              await options.onCheckpoint?.(checkpoint, catalog2, { ...presentation }, transaction);
              admission?.confirm(checkpoint);
            }
          });
        }
      });
      if (stopError) throw stopError;
      const historyMaintenance = await maintainExecutionHistory({
        vault,
        installationDirectory: location.installationDirectory,
        mode: "automatic",
        lease: options.lease || ownedLease,
        writer: reader,
        onCommitted: async (catalog, version2, transaction) => {
          if (admission) admission.coordinator.catalogVersion = version2;
          await options.onCheckpoint?.(result, { catalog, version: version2, runId: result.runId, workflowId: result.workflowId, revision: result.revision }, { ...presentation }, transaction);
        }
      }, result);
      const final = historyMaintenance ? { ...result, historyMaintenance } : result;
      return options.includePresentation ? { ...final, ...presentation } : final;
    } finally {
      clearInterval(timer);
      options.signal?.removeEventListener("abort", abort);
    }
  } finally {
    admission?.finish();
    try {
      ownedLease?.release();
    } finally {
      if (!options.lease) preparingInstallations.delete(runtimeDirectory);
    }
  }
}

// autooc-cli.ts
init_workflow_stop();
init_execution_lease();
init_page_creation();

// page-history-inspection.ts
var fs40 = __toESM(require("fs"));
var path42 = __toESM(require("path"));
var import_crypto25 = require("crypto");
init_installed_workflow_location();
init_page_creation();
init_execution_idle();
init_page_history_assessment();
init_settings_writer();
init_work_pages();
function historyFingerprint(runtime) {
  const rows = [], hash4 = (0, import_crypto25.createHash)("sha256");
  let entries = 0, bytes = 0;
  const observe = (directory2, nested = false) => {
    const parent = fs40.lstatSync(directory2);
    if (!parent.isDirectory() || parent.isSymbolicLink() || fs40.realpathSync(directory2) !== directory2) throw new Error();
    const names5 = fs40.readdirSync(directory2).sort();
    entries += names5.length;
    if (entries > 512) throw new Error();
    rows.push([path42.relative(runtime, directory2), names5]);
    for (const name of names5) {
      const file = path42.join(directory2, name);
      if (!nested && ["page-definitions", "page-requests"].includes(name)) {
        observe(file, true);
        continue;
      }
      if (!nested && !name.endsWith(".json") && !name.endsWith(".snapshot")) continue;
      const stat = fs40.lstatSync(file);
      bytes += stat.size;
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 16 * 1024 * 1024 || bytes > 64 * 1024 * 1024) throw new Error();
      rows.push([path42.relative(runtime, file), (0, import_crypto25.createHash)("sha256").update(fs40.readFileSync(file)).digest("hex")]);
    }
  };
  observe(runtime);
  return hash4.update(JSON.stringify(rows)).digest("hex");
}
async function inspectPageHistory(vault, requestId2) {
  const location = resolveInstalledWorkflowLocation(vault);
  const find = () => readPageCreationRecords(location.runtimeDirectory).find((record3) => record3.requestId === requestId2);
  const record2 = find();
  if (!record2) throw new Error("No retained Page creation request exists for history inspection");
  const originalBytes = JSON.stringify(record2), request = record2.request;
  const scope = request.mode === "create" ? {
    creating: true,
    pageId: record2.pageId,
    vault: location.vault,
    repository: request.repository,
    branch: request.branch,
    directory: path42.join(request.repository, WORKTREE_FOLDER, record2.pageId)
  } : { pageId: record2.pageId, directory: request.directory, vault: location.vault };
  const incomplete = (reason) => ({
    schemaVersion: 1,
    complete: false,
    runs: [],
    checks: [pageHistoryCheck("inventory", "unavailable", reason)]
  });
  let assessment;
  try {
    const pending = () => [".write-lock", ".write-intent"].some((suffix) => fs40.existsSync(location.configurationFile + suffix)) || fs40.readdirSync(location.installationDirectory).some((name) => name.startsWith(path42.basename(location.configurationFile) + ".") && name.endsWith(".tmp")) || fs40.readdirSync(location.runtimeDirectory).some((name) => name.endsWith(".tmp") || name.endsWith(".write-lock") || name === "update-pending.json" || name === "lease-recovery.lock");
    if (pending()) assessment = incomplete("PENDING_WRITE");
    else {
      const evidence = historyFingerprint(location.runtimeDirectory);
      const text3 = await readSettingsTextAsync(location.configurationFile);
      if (text3 === null) throw new Error();
      const settings = JSON.parse(text3);
      assessment = inspectPageCreationHistory(location.runtimeDirectory, settings, scope);
      const currentFingerprint = await settingsFingerprint(location.configurationFile);
      const currentRecord = JSON.stringify(find());
      if (pending()) assessment = incomplete("PENDING_WRITE");
      else if (currentFingerprint !== (0, import_crypto25.createHash)("sha256").update(text3).digest("hex") || currentRecord !== originalBytes || historyFingerprint(location.runtimeDirectory) !== evidence) assessment = incomplete("INVENTORY_INCOMPLETE");
    }
  } catch {
    assessment = incomplete("INVENTORY_INCOMPLETE");
  }
  if (!validPageHistoryAssessment(assessment)) throw new Error("Invalid Page history assessment; evidence preserved");
  const historyCodes = ["PAGE_HISTORY_IDENTITY_UNPROVEN", "PAGE_HISTORY_DEPENDENCY", "PAGE_HISTORY_RESOURCE_CONFLICT", "PAGE_HISTORY_EVIDENCE_INVALID"];
  return {
    schemaVersion: 1,
    requestId: record2.requestId,
    original: {
      pageId: record2.pageId,
      status: record2.stage,
      created: record2.registered === true,
      ...record2.errorCode && historyCodes.includes(record2.errorCode) ? { errorCode: record2.errorCode } : {}
    },
    assessmentSource: "persisted_read_only",
    authorizesCreation: false,
    assessment
  };
}

// autooc-cli.ts
init_page_history_archive_inspection();
init_page_history_review();

// page-history-archive.ts
var fs42 = __toESM(require("fs"));
var path43 = __toESM(require("path"));
var import_crypto26 = require("crypto");
init_installed_workflow_location();
init_catalog_transaction();
init_page_history_review();
init_page_history_barrier();
init_page_creation();

// standalone-pages.ts
init_page_creation();
init_page_history_barrier();
init_installed_workflow_location();
init_execution_lease();
init_execution_idle();
init_settings_writer();
init_catalog_transaction();
init_work_pages();
var fs41 = __toESM(require("fs"));
init_workflow_definition();
init_page_history_source();
init_page_history_review();
async function withPageHost(vault, action, installationDirectory, exclusive) {
  const location = resolveInstalledWorkflowLocation(vault, installationDirectory);
  ensureInstalledWorkflowRuntime(location);
  const lease = acquireExecutionLease(location.runtimeDirectory), writer = new SettingsWriter();
  let host, timer;
  let drainArchive;
  let abort;
  try {
    let running = false, reserved = false, closed = false, pollFailure;
    let historyObservation;
    let preparationScope;
    let preparationCatalog;
    const runs = /* @__PURE__ */ new Set(), controller = new AbortController();
    const run2 = async (options) => {
      if (historyObservation) throw new Error("Standalone history observation excludes execution");
      running = true;
      try {
        return await runInstalledWorkflow({
          ...options,
          lease,
          catalogWriter: writer,
          onCheckpoint: async (state, catalog, presentation, transaction) => {
            runs.add(state.runId);
            await options.onCheckpoint?.(state, catalog, presentation, transaction);
          }
        });
      } finally {
        running = false;
        runs.clear();
      }
    };
    const reserveHistory = () => {
      const token = Symbol();
      const assertHost = (held) => {
        lease.assertOwned();
        if (closed || pollFailure || controller.signal.aborted || running || writer.hasPendingWrites || reserved !== held || (held ? historyObservation !== token : !!historyObservation))
          throw new Error("Standalone history observation requires the current idle owner");
      };
      assertHost(false);
      const observation = executionCoordinator(lease).reserveHistoryObservation();
      historyObservation = token;
      reserved = true;
      const assertCurrent = () => {
        assertHost(true);
        observation.assertCurrent();
      };
      return { assertCurrent, release: () => {
        if (historyObservation === token) {
          historyObservation = void 0;
          reserved = false;
        }
        observation.release();
      } };
    };
    const observeHistory = async (action2) => {
      const observation = reserveHistory();
      try {
        const result = await action2(observation.assertCurrent);
        observation.assertCurrent();
        return result;
      } finally {
        observation.release();
      }
    };
    const reviewSource = (requestId2) => observeHistory((assertCurrent) => inspectPageHistorySource(location.vault, requestId2, {
      installationDirectory: location.installationDirectory,
      assertCurrent
    }));
    const reviewHistory = (request) => observeHistory(async (assertCurrent) => {
      const settings = await writer.loadAsync(location.configurationFile);
      assertCurrent();
      return reviewPageHistory({
        vault: location.vault,
        installationDirectory: location.installationDirectory,
        settings,
        ownerToken: lease.token,
        assertCurrent
      }, request);
    });
    const permitFor = (id2) => id2 !== void 0 && exclusive?.permit?.pageId === id2 ? exclusive.permit : void 0;
    const pages = createPageCreationService({
      lease,
      location,
      continuationPermit: permitFor,
      busy: () => running || reserved,
      activeRuns: () => {
        if (running && !runs.size) throw new Error("Wait for the foreground execution identity before submitting page creation");
        return [...runs];
      },
      assertOpen: () => {
        lease.assertOwned();
        if (closed || pollFailure) throw new Error("Standalone page host is closed");
      },
      reserve: (scope) => {
        if (running || reserved) throw new Error("Standalone work is active");
        lease.assertOwned();
        if (!scope) throw new Error("Page creation requires a resource scope");
        preparationScope = { ...scope, vault: location.vault };
        reserved = true;
        return () => {
          reserved = false;
          preparationScope = void 0;
          preparationCatalog = void 0;
        };
      },
      assertPreparationCurrent: (scope) => {
        lease.assertOwned();
        if (closed || pollFailure || controller.signal.aborted || running || writer.hasPendingWrites || !reserved || !preparationScope || !preparationCatalog || scope.pageId !== preparationScope.pageId)
          throw new Error("Page creation reservation is missing or changed");
        assertPageCreationIdle(location.runtimeDirectory, preparationCatalog, preparationScope, permitFor(scope.pageId));
      },
      catalog: async () => {
        const config = await writer.loadAsync(location.configurationFile);
        if (!reserved || !preparationScope) throw new Error("Page creation reservation is missing");
        assertPageCreationIdle(location.runtimeDirectory, config, preparationScope, permitFor(preparationScope.pageId));
        preparationCatalog = config;
        return config;
      },
      register: (page) => catalogTransaction(location.configurationFile, async () => {
        const config = await writer.loadAsync(location.configurationFile);
        lease.assertOwned();
        if (!reserved || !preparationScope) throw new Error("Page creation reservation is missing");
        const permit = permitFor(page.id);
        assertPageCreationIdle(location.runtimeDirectory, config, preparationScope, permit);
        await registerWorkPage(
          config,
          page,
          () => writer.save(location.configurationFile, () => config, void 0, void 0, permit),
          () => {
            lease.assertOwned();
            assertPageCreationIdle(location.runtimeDirectory, config, preparationScope, permit);
          }
        );
        executionCoordinator(lease).catalogVersion = writer.confirmedVersion(location.configurationFile);
      }),
      launch: (selection, pageId, signal, onCheckpoint) => run2({ vault, installationDirectory: location.installationDirectory, ...selection, pageId, newExecution: true, redact: (s) => s, signal, onCheckpoint })
    });
    if (exclusive) {
      drainArchive = () => pages.drain();
      try {
        return await action(run2, pages, reviewSource, reviewHistory, lease, reserveHistory);
      } finally {
        closed = true;
        pages.close();
      }
    }
    host = createPluginRequestHost(lease, async () => {
      throw new Error("This foreground owner accepts page preparation requests; use create-page with launch instead of recursive run");
    }, void 0, () => ({}), { pages, reviewHistory });
    timer = setInterval(() => {
      void host.poll().catch((error) => {
        pollFailure = error;
        controller.abort();
        host.close();
      });
    }, 50);
    abort = () => {
      controller.abort();
      host.close();
    };
    process.on("SIGINT", abort);
    process.on("SIGTERM", abort);
    try {
      const result = await action((options) => run2({ ...options, signal: options.signal || controller.signal }), pages, reviewSource, reviewHistory, lease, reserveHistory);
      if (pollFailure) throw pollFailure;
      await host.poll();
      await host.drain();
      await pages.flush();
      return result;
    } finally {
      closed = true;
    }
  } finally {
    if (timer) clearInterval(timer);
    if (abort) {
      process.off("SIGINT", abort);
      process.off("SIGTERM", abort);
    }
    host?.close();
    await host?.drain();
    await drainArchive?.();
    await writer.drain();
    lease.release();
  }
}
async function runStandaloneWorkflowWithPages(options) {
  const location = resolveInstalledWorkflowLocation(options.vault, options.installationDirectory);
  assertNoPageHistoryRotation(location.runtimeDirectory);
  if (!fs41.existsSync(location.runtimeDirectory) && (!options.pageId || options.pageId === "main")) {
    const config = await new SettingsWriter().loadAsync(location.configurationFile);
    if (!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows)) throw new Error("Invalid AutoOC catalog");
    let workflow = options.taskId ? standaloneTaskWorkflow(options.taskId) : config.workflows.find((w) => w.id === options.workflowId);
    if (!workflow) throw new Error("Missing workflow identity");
    if (options.stepId) workflow = selectCodeStep(workflow, options.stepId);
    preflightInstalledWorkflow(prepareWorkflowDefinition(workflow, config.tasks, config), location.vault);
  }
  return withPageHost(options.vault, (run2) => run2(options), options.installationDirectory);
}
async function createStandalonePage(vault, request, recover = false, expectedPageId) {
  assertNoPageHistoryRotation(resolveInstalledWorkflowLocation(vault).runtimeDirectory);
  await withPageHost(vault, async (_run, pages) => {
    await pages.submit(request, recover, expectedPageId);
    await pages.flush();
  });
  return inspectPageCreation(resolveInstalledWorkflowLocation(vault).runtimeDirectory, request.requestId);
}
async function reviewStandalonePageHistory(vault, request) {
  return withPageHost(vault, (_run, _pages, _source, review) => review(request));
}
function withStandaloneArchiveOwner(vault, action, installationDirectory) {
  const exclusive = {};
  return withPageHost(vault, (_run, pages, _source, _review, lease, reserve) => action(lease, pages, reserve, (permit) => {
    if (exclusive.permit) throw new Error("Continuation permit already installed");
    exclusive.permit = permit;
  }), installationDirectory, exclusive);
}

// page-history-archive.ts
init_work_pages();
init_page_archive_permit();
async function prepareArchivePageContinuation(vault, owner, sourceId, planHash, reviewHash2, current) {
  need2(owner.install, "This owner does not support scoped archive continuation");
  current();
  owner.lease.assertOwned();
  const grant = await acquireArchivePagePermit(vault, owner.lease, sourceId, planHash, reviewHash2, current);
  try {
    const record2 = readPageCreationRecords(owner.lease.directory).find((r) => r.requestId === grant.permit.requestId);
    need2(record2 && record2.pageId === grant.permit.pageId, "Missing accepted continuation");
    owner.install(grant.permit);
    await owner.pages.adoptAccepted(record2.request, grant.permit.pageId, current);
    let result;
    return { permit: grant.permit, release: grant.release, flush: async () => {
      assertNoPageHistoryRotation(owner.lease.directory, grant.permit);
      if (result) return inspectPageCreation(owner.lease.directory, grant.permit.requestId);
      await owner.pages.flush();
      assertNoPageHistoryRotation(owner.lease.directory, grant.permit);
      const observed = inspectPageCreation(owner.lease.directory, grant.permit.requestId);
      need2(observed.status !== "queued", "Release archive observation before native flush");
      result = observed;
      return observed;
    } };
  } catch (error) {
    grant.release();
    throw error;
  }
}
var need2 = (condition, reason) => {
  if (!condition) throw new Error(reason);
};
var sha4 = (bytes) => (0, import_crypto26.createHash)("sha256").update(bytes).digest("hex");
var digest3 = (o) => sha4(JSON.stringify(o));
var regular = (p, max = 16 * 1024 * 1024) => {
  const s = fs42.lstatSync(p);
  need2(s.isFile() && s.nlink === 1 && s.size <= max && fs42.realpathSync(p) === p, "Unsafe archive input");
  return fs42.readFileSync(p);
};
var dir = (p) => {
  need2(fs42.realpathSync(p) === p && fs42.lstatSync(p).isDirectory(), "Unsafe archive directory");
  return p;
};
var present2 = (p) => {
  try {
    fs42.lstatSync(p);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
};
var sync2 = (p) => {
  const fd = fs42.openSync(p, "r");
  try {
    fs42.fsyncSync(fd);
  } finally {
    fs42.closeSync(fd);
  }
};
var write2 = (p, b) => {
  fs42.writeFileSync(p, b, { flag: "wx", mode: 384 });
  sync2(p);
  sync2(path43.dirname(p));
};
var same3 = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function inventory2(rt, exceptions) {
  const rows = [], dirs = [];
  let count = 0, total = 0;
  const walk = (prefix) => {
    for (const n of fs42.readdirSync(dir(path43.resolve(rt, prefix))).sort()) {
      need2(++count <= 512, "Archive inventory too large");
      const rel = prefix + n;
      if (exceptions.has(rel)) continue;
      const p = path43.join(rt, rel);
      if (fs42.lstatSync(p).isDirectory()) {
        need2(!prefix && (/^(?:timings|page-requests)$/.test(n) || /^cli-[a-f0-9-]{36}$/.test(n)), "Unsupported runtime directory");
        dirs.push(rel);
        walk(rel + "/");
        continue;
      }
      need2(prefix === "timings/" ? /^timing-[a-f0-9-]{36}\.json$/.test(n) : prefix === "page-requests/" ? /^[a-f0-9]{64}\.json$/.test(n) : !prefix && /^(?:[a-f0-9-]{36}(?:\.stop)?\.json|disposition-[a-f0-9-]{36}-\d+\.snapshot|plugin-observation-[a-f0-9-]{36}\.proof)$/.test(n), "Unsupported runtime file");
      const b = regular(p);
      total += b.length;
      need2(total <= 64 * 1024 * 1024, "Archive bytes exceed bound");
      rows.push([rel, sha4(b)]);
    }
  };
  walk("");
  return { rows, dirs };
}
function identity(p) {
  const st = fs42.statSync(dir(p), { bigint: true });
  return [p, String(st.dev), String(st.ino)];
}
async function gitBinding(repo, base) {
  const git2 = (...args) => gitIn(repo, args), common = path43.resolve(repo, await git2("rev-parse", "--git-common-dir"));
  return digest3([
    identity(repo),
    identity(common),
    await git2("show-ref"),
    await git2("worktree", "list", "--porcelain", "-z"),
    await git2("rev-parse", "--verify", "--end-of-options", base + "^{commit}"),
    await git2("ls-files", "--stage", "-z"),
    present2(repo + "/.gitignore") ? sha4(regular(repo + "/.gitignore")) : null
  ]);
}
function readArchiveDecision(file) {
  const bytes = regular(file, 48e3);
  try {
    return JSON.parse(bytes.toString());
  } catch {
    throw new Error("Invalid archive decision JSON");
  }
}
async function archivePageHistoryCommand(command, vault, q, owner) {
  if ((command === "recover-page-archive" || command === "apply-page-archive") && process.platform === "linux" && validArchiveDecision(command, q)) {
    const loc = resolveInstalledWorkflowLocation(vault, owner?.installationDirectory);
    const { inspectPageHistoryArchive: inspectPageHistoryArchive2 } = await Promise.resolve().then(() => (init_page_history_archive_inspection(), page_history_archive_inspection_exports));
    const seen = await inspectPageHistoryArchive2(vault, q.requestId, loc.installationDirectory);
    const pending = (s) => s.archiveIntegrity === "verified" && (s.stage === "retiring" || s.stage === "retired") && !s.continuation && s.planHash === q.planHash && s.reviewHash === q.reviewHash;
    const recovering = command === "recover-page-archive" && !!owner && pending(seen);
    if ((recovering || command === "apply-page-archive" && seen.status === "no-archive") && readPageCreationRecords(loc.runtimeDirectory).some((r) => r.requestId === q.requestId && r.stage === "blocked")) {
      const apply = async (held) => {
        const initial = await inspectPageHistoryArchive2(loc.vault, q.requestId, loc.installationDirectory);
        if (recovering) {
          held.lease.assertOwned();
          const archive = path43.join(loc.installationDirectory, "page-history-archive-" + sha4(q.requestId));
          need2(pending(initial) && regular(path43.join(archive, "owner"), 4096).equals(
            regular(path43.join(loc.runtimeDirectory, "execution.lock", "owner.json"), 4096)
          ), "Recovery requires the exact retained owner");
        } else need2(initial.status === "no-archive", "Archive changed before fresh apply; inspect the retained operation");
        const receipt = await runArchivePageHistoryTransaction(command, loc.vault, q, held);
        if (!receipt.created) return receipt;
        return archivePageHistoryCommand("recover-page-archive", loc.vault, q, held);
      };
      return owner ? apply(owner) : withStandaloneArchiveOwner(loc.vault, (lease, pages, reserve, install) => apply({ lease, pages, reserve, install, installationDirectory: loc.installationDirectory }), loc.installationDirectory);
    }
    if (seen.stage === "registration-observed" || seen.stage === "finalized") {
      need2(seen.archiveIntegrity === "verified" && seen.reviewHash === q.reviewHash && seen.planHash === q.planHash, "Archive decision changed");
      const completed = seen.stage === "finalized", ar = path43.join(
        loc.installationDirectory,
        (completed ? "completed-page-history-" : "page-history-archive-") + sha4(q.requestId)
      );
      const plan = JSON.parse(regular(path43.join(ar, "plan"), 256 * 1024).toString());
      need2(digest3(plan) === q.planHash && same3(plan.sel, { requestId: q.requestId, selectedRunIds: [...q.selectedRunIds].sort() }), "Archive selection changed");
      const { sealArchiveReturn: sealArchiveReturn2, finishArchiveReturn: finishArchiveReturn2, inspectCompletedReturn: inspectCompletedReturn2 } = await Promise.resolve().then(() => (init_page_archive_finalize(), page_archive_finalize_exports));
      if (!completed) {
        if (!owner) return withStandaloneArchiveOwner(loc.vault, (lease, pages, reserve, install) => archivePageHistoryCommand(command, loc.vault, q, { lease, pages, reserve, install, installationDirectory: loc.installationDirectory }), loc.installationDirectory);
        const obs = owner.reserve(), retained = { lease: owner.lease, installationDirectory: loc.installationDirectory, assertCurrent: obs.assertCurrent };
        try {
          await catalogTransaction(loc.configurationFile, async () => {
            const seal = await sealArchiveReturn2(loc.vault, q.requestId, q.planHash, retained);
            await finishArchiveReturn2(loc.vault, q.requestId, seal.sealHash, retained);
          });
        } finally {
          obs.release();
        }
      }
      const result = inspectCompletedReturn2(loc.vault, q.requestId, loc.installationDirectory);
      need2(result.planHash === q.planHash && result.reviewHash === q.reviewHash, "Archive completion changed");
      return { ...result, created: true };
    }
  }
  if (command === "apply-page-archive" || command === "recover-page-archive") {
    throw Object.assign(new Error("Page history archive application is unavailable: scoped continuation and restart recovery are not verified; preserve originals and use read-only inspection"), {
      code: "PAGE_HISTORY_ARCHIVE_UNAVAILABLE"
    });
  }
  return runArchivePageHistoryTransaction(command, vault, q, owner);
}
async function runArchivePageHistoryTransaction(command, vault, q, owner) {
  need2(process.platform === "linux", "Archive is only validated on Linux");
  const planning = command === "plan-page-archive", recovery = command === "recover-page-archive";
  need2(validArchiveDecision(command, q), "Invalid archive decision");
  const sel = { requestId: q.requestId, selectedRunIds: q.selectedRunIds };
  need2(validPageHistoryReviewRequest(sel) && /^[a-f0-9]{64}$/.test(q.reviewHash) && (planning || /^[a-f0-9]{64}$/.test(q.planHash || "")) && Object.keys(q).length === (planning ? 3 : 4), "Invalid archive decision");
  sel.selectedRunIds = [...sel.selectedRunIds].sort();
  const loc = resolveInstalledWorkflowLocation(vault, owner?.installationDirectory), rt = loc.runtimeDirectory, bar = rt + "/page-history-rotation", ar = loc.installationDirectory + "/page-history-archive-" + sha4(q.requestId), sourceFile = "page-requests/" + sha4(q.requestId) + ".json", successor = "continue-" + sha4(q.requestId), target = rt + "/page-requests/" + sha4(successor) + ".json";
  if (!owner) return withStandaloneArchiveOwner(
    loc.vault,
    (lease2, pages, reserve, install) => runArchivePageHistoryTransaction(command, loc.vault, q, { lease: lease2, pages, reserve, install, installationDirectory: loc.installationDirectory }),
    loc.installationDirectory
  );
  if (!planning) need2(owner.install, "This owner does not support scoped archive continuation");
  const lease = owner.lease;
  need2(lease.directory === rt, "Archive owner location mismatch");
  const ignored = () => /* @__PURE__ */ new Set(["execution.lock", ...owner ? ["cli-" + lease.token] : []]);
  let answer, dispatch;
  try {
    const obs = owner.reserve();
    const check = () => {
      lease.assertOwned();
      obs.assertCurrent();
    };
    try {
      await catalogTransaction(loc.configurationFile, async () => {
        check();
        const locIdentity = [loc.vault, loc.installationDirectory, rt].map(identity);
        const original = readPageCreationRecords(rt).find((r) => r.requestId === q.requestId);
        need2(original && original.stage === "blocked" && original.request.mode === "create" && !original.request.launch, "Unsupported source receipt");
        const repo = original.request.repository, base = original.request.base, request = { ...original.request, requestId: successor };
        const stablePage = q.reviewHash.slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
        const checkSuccessor = () => {
          const settings = JSON.parse(regular(loc.configurationFile).toString());
          const pages = [...settings.workPages || [], ...(settings.deletedWorkPages || []).map((r) => r.page)];
          const destination = path43.join(repo, WORKTREE_FOLDER, stablePage);
          need2(!pages.some((p) => p.id === stablePage) && !readPageCreationRecords(rt).some((r) => r.pageId === stablePage || r.requestId === successor) && !present2(destination), "Successor identity or worktree already reserved");
          assertPageDirectoryAvailable({ ...settings, workPages: pages }, destination);
        };
        let plan, record2;
        const preparatory = present2(ar) && !present2(bar) && !present2(target);
        if (!present2(ar) || preparatory) {
          need2(!recovery || preparatory, "No retained archive to recover");
          if (preparatory) {
            need2(recovery, "Preparation pending: explicit recovery required");
            dir(ar);
            need2(fs42.readdirSync(ar).every((n) => ["plan", "bytes", "owner", "queued"].includes(n)), "Unexpected preparation evidence");
          }
          assertNoPageHistoryRotation(rt);
          const recheck = async () => {
            const live2 = await reviewPageHistory({ vault: loc.vault, installationDirectory: loc.installationDirectory, settings: owner?.settings || JSON.parse(regular(loc.configurationFile).toString()), ownerToken: lease.token, assertCurrent: check }, sel);
            if (live2.status !== "reviewed" || live2.reviewHash !== q.reviewHash) throw new Error("Stale or blocked native review");
            return live2;
          };
          const live = await recheck();
          checkSuccessor();
          const inv2 = inventory2(rt, ignored()), closure = new Set(live.closureRunIds);
          const retire = inv2.rows.filter(([n]) => n === `plugin-observation-${lease.token}.proof` && owner?.observationProof === path43.join(rt, n) || [...closure].some((id2) => n === id2 + ".json" || n === id2 + ".stop.json" || n.startsWith("disposition-" + id2 + "-") || n.startsWith("timings/") && JSON.parse(regular(rt + "/" + n).toString()).runId === id2)).map(([n]) => n);
          need2(retire.length > 0 && !present2(target), "Continuation already exists or no reviewed history");
          plan = { v: 1, sel, reviewHash: q.reviewHash, locIdentity, catalog: sha4(regular(loc.configurationFile)), git: await gitBinding(repo, base), ...inv2, retire, sourceFile, successor, stablePage };
          const planHash = digest3(plan);
          await recheck();
          check();
          if (planning) {
            answer = { status: "planned", requestId: q.requestId, reviewHash: q.reviewHash, planHash, closureRuns: closure.size, files: inv2.rows.length, unknownEffectsPreserved: true };
            return;
          }
          need2(q.planHash === planHash, "Stale archive plan");
          if (!preparatory) {
            fs42.mkdirSync(ar, { mode: 448 });
            sync2(loc.installationDirectory);
          }
          const ensure = (p, b) => {
            if (present2(p)) need2(regular(p).equals(Buffer.from(b)), "Preparation evidence mismatch");
            else write2(p, b);
          };
          ensure(ar + "/plan", JSON.stringify(plan));
          if (!present2(ar + "/bytes")) {
            fs42.mkdirSync(ar + "/bytes", { mode: 448 });
            sync2(ar);
          }
          dir(ar + "/bytes");
          need2(fs42.readdirSync(ar + "/bytes").every((h) => inv2.rows.some(([, v]) => v === h) && sha4(regular(ar + "/bytes/" + h)) === h), "Preparation preimage mismatch");
          for (const [n, h] of inv2.rows) {
            check();
            const b = regular(rt + "/" + n);
            need2(sha4(b) === h, "Source changed before archive");
            const p = ar + "/bytes/" + h;
            if (!present2(p)) write2(p, b);
            need2(sha4(regular(p)) === h, "Archived bytes changed");
          }
          record2 = present2(ar + "/queued") ? JSON.parse(regular(ar + "/queued").toString()) : queuedPageReceipt(request, lease.token, [], stablePage);
          ensure(ar + "/owner", regular(rt + "/execution.lock/owner.json"));
          const expected = queuedPageReceipt(request, lease.token, [], stablePage);
          expected.createdAt = record2.createdAt;
          need2(same3(expected, record2), "Preparation receipt mismatch");
          ensure(ar + "/queued", JSON.stringify(record2));
          await recheck();
          checkSuccessor();
          check();
          write2(bar, regular(ar + "/queued"));
        } else {
          need2(!planning, "Archive already initiated");
          dir(ar);
          plan = JSON.parse(regular(ar + "/plan").toString());
          need2(q.planHash === digest3(plan) && q.reviewHash === plan.reviewHash && same3(plan.sel, sel) && same3(plan.locIdentity, locIdentity), "Archive identity mismatch");
          record2 = JSON.parse(regular(ar + "/queued").toString());
        }
        need2(record2.pageId === stablePage && record2.requestId === successor && same3(record2.request, JSON.parse(JSON.stringify(queuedPageReceipt(request, record2.owner, [], stablePage).request))) && record2.stage === "queued" && same3(record2.waitForRuns, []) && same3(Object.keys(record2).sort(), Object.keys(queuedPageReceipt(request, record2.owner, [], stablePage)).sort()) && record2.requestHash === queuedPageReceipt(request, record2.owner, [], stablePage).requestHash, "Invalid archived continuation");
        dir(ar + "/bytes");
        for (const [, h] of plan.rows) need2(sha4(regular(ar + "/bytes/" + h)) === h, "Archive integrity mismatch");
        need2(sha4(regular(rt + "/" + sourceFile)) === new Map(plan.rows).get(sourceFile), "Original receipt changed");
        if (!present2(bar)) {
          const existing = readPageCreationRecords(rt).find((r) => r.requestId === successor);
          need2(existing && existing.pageId === stablePage && existing.requestHash === record2.requestHash, "Incomplete archive: preserve evidence");
          answer = inspectPageCreation(rt, successor);
          return;
        }
        need2(same3(regular(bar).toString(), regular(ar + "/queued").toString()), "Barrier identity mismatch");
        const exceptions = ignored();
        exceptions.add("page-history-rotation");
        if (record2.owner !== lease.token) {
          need2(recovery, "Pending archive; explicit recover-page-archive required");
          const old = "abandoned-lease-" + record2.owner;
          if (present2(rt + "/" + old)) {
            dir(rt + "/" + old);
            need2(same3(fs42.readdirSync(rt + "/" + old), ["owner.json"]) && sha4(regular(rt + "/" + old + "/owner.json")) === sha4(regular(ar + "/owner")), "Recovered owner changed");
            exceptions.add(old);
          }
        }
        need2(sha4(regular(loc.configurationFile)) === plan.catalog && await gitBinding(repo, base) === plan.git, "Git or catalog changed");
        const inv = inventory2(rt, exceptions), actual = new Map(inv.rows);
        need2(same3(inv.dirs, plan.dirs) && inv.rows.every(([n, h]) => plan.rows.some(([name, v]) => name === n && v === h)), "Changed operational inventory");
        const todo = plan.retire, absent = todo.filter((n) => !actual.has(n));
        need2(same3(absent, todo.slice(0, absent.length)) && plan.rows.every(([n]) => actual.has(n) || absent.includes(n)), "Unexplained missing history");
        checkSuccessor();
        const hashes = new Map(plan.rows);
        let unmarked = false;
        for (const [i, n] of todo.entries()) {
          const step = ar + "/step-" + i;
          if (!present2(step)) {
            need2(actual.has(n), "Missing pre-effect intent");
            unmarked = true;
            continue;
          }
          need2(!unmarked && regular(step).toString() === digest3([q.planHash, i, n, hashes.get(n)]), "Invalid retirement prefix");
        }
        for (let i = 0; i < todo.length; i++) {
          check();
          const n = todo[i], p = rt + "/" + n, h = new Map(plan.rows).get(n), step = ar + "/step-" + i, key = digest3([q.planHash, i, n, h]);
          if (present2(step)) need2(regular(step).toString() === key, "Invalid retirement intent");
          else {
            need2(actual.has(n), "Missing pre-effect intent");
            write2(step, key);
          }
          if (!actual.has(n)) continue;
          need2(sha4(regular(p)) === h && sha4(regular(ar + "/bytes/" + h)) === h, "Preimage changed");
          check();
          fs42.unlinkSync(p);
          sync2(path43.dirname(p));
        }
        check();
        need2(!present2(target) && sha4(regular(loc.configurationFile)) === plan.catalog && await gitBinding(repo, base) === plan.git, "Changed handoff dependencies");
        const final = inventory2(rt, exceptions);
        need2(same3(final.dirs, plan.dirs) && same3(final.rows, plan.rows.filter(([n]) => !todo.includes(n))), "Final inventory changed");
        checkSuccessor();
        check();
        dir(path43.dirname(target));
        need2(!present2(target), "Continuation collision");
        const ack = await owner.pages.acceptArchiveReservation(q.requestId, request, stablePage, sha4(regular(bar)), check);
        need2(ack.status === "queued" && !ack.created && ack.pageId === stablePage && ack.requestId === successor, "Invalid native reservation receipt");
        exceptions.add("page-requests/" + sha4(successor) + ".json");
        need2(await gitBinding(repo, base) === plan.git && sha4(regular(loc.configurationFile)) === plan.catalog && same3(inventory2(rt, exceptions), final), "Dependencies changed during durable acceptance");
        check();
        need2(same3(readPageCreationRecords(rt).find((r) => r.requestId === successor), record2) && same3(inspectPageCreation(rt, successor), ack), "Native acceptance changed");
        dispatch = await prepareArchivePageContinuation(loc.vault, owner, q.requestId, q.planHash, q.reviewHash, check);
        check();
        answer = ack;
      });
    } finally {
      obs.release();
    }
    if (dispatch) answer = await dispatch.flush();
    need2(answer, "Unresolved history archive");
    return answer;
  } finally {
    dispatch?.release();
  }
}

// autooc-cli.ts
init_installed_workflow_location();

// settings-write-inspection.ts
var fs43 = __toESM(require("fs"));
var path44 = __toESM(require("path"));
var import_crypto27 = require("crypto");
init_installed_workflow_location();
init_execution_idle();
init_settings_writer();
init_cooperative_json();
var hash3 = (text3) => (0, import_crypto27.createHash)("sha256").update(text3).digest("hex");
var identity2 = (s) => `${s.dev}:${s.ino}:${s.birthtimeMs}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`;
var present3 = (file) => {
  try {
    return fs43.lstatSync(file);
  } catch (e) {
    if (e.code === "ENOENT") return void 0;
    throw e;
  }
};
function regular2(file) {
  const stat = fs43.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe settings evidence file");
  return stat;
}
function stableBytes(file) {
  const before = identity2(regular2(file)), fd = fs43.openSync(file, "r");
  try {
    if (identity2(fs43.fstatSync(fd)) !== before) throw new Error("Settings evidence changed before reading");
    const bytes = fs43.readFileSync(fd);
    if (identity2(fs43.fstatSync(fd)) !== before || identity2(regular2(file)) !== before) throw new Error("Settings evidence changed during reading");
    return bytes;
  } finally {
    fs43.closeSync(fd);
  }
}
function small(file) {
  const before = regular2(file);
  if (before.size > 16384) throw new Error("Settings metadata exceeds size limit");
  const fd = fs43.openSync(file, "r");
  try {
    if (identity2(before) !== identity2(fs43.fstatSync(fd))) throw new Error("Settings metadata changed");
    const text3 = fs43.readFileSync(fd, "utf8");
    if (identity2(before) !== identity2(regular2(file))) throw new Error("Settings metadata changed");
    return text3;
  } finally {
    fs43.closeSync(fd);
  }
}
async function record(root, name) {
  const file = path44.join(root, name), stat = present3(file);
  if (!stat) return { name, identity: null, sha256: null };
  if (stat.isDirectory() && !stat.isSymbolicLink()) return { name, identity: identity2(stat), sha256: null };
  const before = identity2(regular2(file)), handle = await fs43.promises.open(file, "r");
  try {
    if (identity2(await handle.stat()) !== before) throw new Error("Settings evidence changed before reading");
    const digest4 = (0, import_crypto27.createHash)("sha256"), buffer = Buffer.alloc(256 * 1024);
    for (; ; ) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (!bytesRead) break;
      digest4.update(buffer.subarray(0, bytesRead));
      await new Promise((resolve17) => setImmediate(resolve17));
    }
    if (before !== identity2(regular2(file)) || before !== identity2(await handle.stat())) throw new Error("Settings evidence changed during hashing");
    return { name, identity: before, sha256: digest4.digest("hex") };
  } finally {
    await handle.close();
  }
}
function runtimeNames(root, relative13 = "runtime") {
  const directory2 = path44.join(root, relative13), stat = present3(directory2);
  if (!stat) return [];
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe settings runtime directory");
  const result = [];
  for (const name of fs43.readdirSync(directory2).sort()) {
    if (relative13 === "runtime" && (name === "lease-recovery.lock" || name.startsWith("settings-write-explicit-"))) continue;
    if (/secret|credential|^\.env(?:\.|$)/i.test(name)) throw new Error("Unexpected sensitive runtime evidence");
    const next = relative13 + "/" + name, s = fs43.lstatSync(path44.join(root, next));
    if (s.isSymbolicLink()) throw new Error("Linked runtime evidence");
    if (s.isDirectory()) result.push(next, ...runtimeNames(root, next));
    else result.push(next);
    if (result.length > 1e4) throw new Error("Runtime evidence inventory exceeds limit");
  }
  return result;
}
function names4(root) {
  return ["data.json", "data.json.write-lock", "data.json.write-intent", ...fs43.readdirSync(root).filter((n) => n.startsWith("data.json.") && n.endsWith(".tmp")).sort(), ...runtimeNames(root)];
}
async function inspectSettingsWrite(vault, ownGuard = false) {
  const location = resolveInstalledWorkflowLocation(vault), root = location.installationDirectory;
  const directoryIdentity3 = settingsDirectoryIdentity(root), runtimeIdentity = present3(location.runtimeDirectory) ? settingsDirectoryIdentity(location.runtimeDirectory) : null;
  const blockingReasons = [], inventory3 = names4(root), records = [];
  if (inventory3.includes("runtime/update-pending.json")) blockingReasons.push("UPDATE_PENDING");
  if (inventory3.some((n) => n.startsWith("runtime/") && (n.endsWith(".tmp") || n.endsWith(".write-lock")))) blockingReasons.push("RUNTIME_WRITE_PENDING");
  for (const name of inventory3) {
    try {
      records.push(await record(root, name));
    } catch {
      blockingReasons.push("UNSAFE_OR_UNSTABLE_EVIDENCE:" + name);
    }
  }
  let lock = null;
  try {
    lock = parseSettingsWriteLock(small(location.configurationFile + ".write-lock"));
  } catch {
    blockingReasons.push(present3(location.configurationFile + ".write-lock") ? "INCOMPLETE_LOCK_IDENTITY" : "NO_WRITE_LOCK");
  }
  let ownerState = "unknown";
  if (lock) {
    if ("legacy" in lock) blockingReasons.push("LEGACY_LOCK_WITHOUT_PROCESS_START");
    else {
      if (lock.directoryIdentity !== directoryIdentity3) blockingReasons.push("LOCK_INSTALLATION_MISMATCH");
      if (!lock.processStart) blockingReasons.push("PROCESS_START_UNVERIFIABLE");
      try {
        process.kill(lock.pid, 0);
        const current = await settingsProcessStart(lock.pid);
        ownerState = current && current !== lock.processStart ? "pid_reused" : "active_or_unverifiable";
        blockingReasons.push(current && current !== lock.processStart ? "PID_REUSED" : "WRITER_ACTIVE_OR_UNVERIFIABLE");
      } catch (e) {
        if (e.code === "ESRCH") ownerState = "absent";
        else blockingReasons.push("WRITER_ABSENCE_UNVERIFIABLE");
      }
    }
  }
  let catalogIntegrity = false, checkpointCoherence = false;
  try {
    const text3 = await readSettingsTextAsync(location.configurationFile);
    if (text3 === null) throw new Error();
    const catalog = await parseCooperatively(text3);
    if (!Array.isArray(catalog?.tasks) || !Array.isArray(catalog?.workflows)) throw new Error();
    catalogIntegrity = true;
    try {
      assertIdleCatalog(catalog, runtimeIdentity === null ? /* @__PURE__ */ new Map() : assertIdleJournals(location.runtimeDirectory));
      checkpointCoherence = true;
    } catch {
      blockingReasons.push("CATALOG_CHECKPOINT_COHERENCE_UNPROVEN");
    }
  } catch {
    blockingReasons.push("CATALOG_INVALID_OR_MISSING");
  }
  const ownerFile = path44.join(location.runtimeDirectory, "execution.lock", "owner.json");
  if (present3(path44.dirname(ownerFile))) {
    if (!present3(location.configurationFile + ".write-intent")) blockingReasons.push("EXECUTION_OWNER_BINDING_MISSING");
    try {
      const owner = JSON.parse(small(ownerFile));
      if (!lock || "legacy" in lock || owner.pid !== lock.pid || !Number.isSafeInteger(owner.pid)) throw new Error();
      let absent = false;
      try {
        process.kill(owner.pid, 0);
      } catch (e) {
        absent = e.code === "ESRCH";
      }
      if (!absent) throw new Error();
    } catch {
      blockingReasons.push("EXECUTION_OWNER_ACTIVE_OR_UNVERIFIABLE");
    }
  }
  if (!runtimeIdentity) blockingReasons.push("RUNTIME_MISSING");
  if (present3(path44.join(location.runtimeDirectory, "lease-recovery.lock")) && !ownGuard) blockingReasons.push("RECOVERY_ALREADY_PENDING");
  if (present3(location.configurationFile + ".write-intent")) {
    try {
      const intent = JSON.parse(small(location.configurationFile + ".write-intent"));
      const owner = JSON.parse(small(ownerFile));
      if (intent.schemaVersion !== 1 || intent.token !== lock?.token || intent.directoryIdentity !== directoryIdentity3 || intent.runtimeIdentity !== runtimeIdentity || JSON.stringify(intent.owner) !== JSON.stringify({ schemaVersion: owner.schemaVersion, token: owner.token, pid: owner.pid, createdAt: owner.createdAt }) || owner.settingsWriteIntent?.token !== intent.token || owner.settingsWriteIntent?.sha256 !== hash3(small(location.configurationFile + ".write-intent")) || !records.some((r) => r.name === "data.json" && (r.sha256 === intent.originalHash || r.sha256 === intent.preparedHash))) throw new Error();
    } catch {
      blockingReasons.push("INTENT_IDENTITY_OR_CATALOG_MISMATCH");
    }
  }
  const temporaries = [];
  for (const r of records.filter((r2) => !r2.name.includes("/") && r2.name.endsWith(".tmp"))) {
    let integrity = "not_checked_size";
    try {
      const target = path44.join(root, r.name);
      if (regular2(target).size <= 16 * 1024 * 1024) {
        integrity = "incomplete_or_invalid";
        const text3 = await readSettingsTextAsync(target), value = text3 === null ? null : await parseCooperatively(text3);
        if (text3 !== null) integrity = "valid_json_not_catalog";
        if (Array.isArray(value?.tasks) && Array.isArray(value?.workflows)) integrity = "valid_catalog_unpromoted";
      }
    } catch {
      integrity = "incomplete_or_invalid";
    }
    temporaries.push({ name: r.name, sha256: r.sha256, integrity });
  }
  if (JSON.stringify(inventory3) !== JSON.stringify(names4(root)) || directoryIdentity3 !== settingsDirectoryIdentity(root) || runtimeIdentity !== (present3(location.runtimeDirectory) ? settingsDirectoryIdentity(location.runtimeDirectory) : null)) blockingReasons.push("INSTALLATION_CHANGED");
  for (const prior of records) {
    try {
      if (JSON.stringify(prior) !== JSON.stringify(await record(root, prior.name))) blockingReasons.push("EVIDENCE_CHANGED:" + prior.name);
    } catch {
      blockingReasons.push("EVIDENCE_CHANGED:" + prior.name);
    }
  }
  const evidence = { schemaVersion: 1, vault: location.vault, installationDirectory: root, directoryIdentity: directoryIdentity3, runtimeIdentity, records, temporaries, lock, ownerState, catalogIntegrity, checkpointCoherence };
  return { ...evidence, inspectionHash: hash3(JSON.stringify(evidence)), recoverable: blockingReasons.length === 0, blockingReasons };
}
function readSettingsWriteDecision(file) {
  if (!path44.isAbsolute(file)) throw new Error("Explicit absolute decision file required");
  try {
    return JSON.parse(small(file));
  } catch {
    throw new Error("Invalid settings recovery decision file");
  }
}
function durable(file, text3) {
  const fd = fs43.openSync(file, "wx", 384);
  try {
    fs43.writeFileSync(fd, text3);
    fs43.fsyncSync(fd);
  } finally {
    fs43.closeSync(fd);
  }
}
function syncDirectory(directory2) {
  if (process.platform === "win32") return;
  const fd = fs43.openSync(directory2, "r");
  try {
    fs43.fsyncSync(fd);
  } finally {
    fs43.closeSync(fd);
  }
}
async function recoverSettingsWrite(vault, decision) {
  if (!decision || decision.schemaVersion !== 1 || decision.action !== "recover-settings-write" || typeof decision.reason !== "string" || !decision.reason.trim() || decision.preserveCatalog !== true || decision.executionsResumed !== false || !/^([a-f0-9]{64})$/.test(decision.inspectionHash || "")) throw new Error("Invalid explicit settings recovery decision");
  const initial = await inspectSettingsWrite(vault);
  const matches = (i) => i.recoverable && i.inspectionHash === decision.inspectionHash && decision.vault === i.vault && decision.installationDirectory === i.installationDirectory && decision.token === i.lock?.token && i.lock && "transactionId" in i.lock && decision.transactionId === i.lock.transactionId;
  if (!matches(initial)) throw new Error("Settings recovery decision is stale, mismatched or unsafe");
  const location = resolveInstalledWorkflowLocation(vault), guard = path44.join(location.runtimeDirectory, "lease-recovery.lock");
  fs43.mkdirSync(guard, { mode: 448 });
  const guardIdentity = settingsDirectoryIdentity(guard);
  let archive, committed = false, stage = "exclusion", failureReceiptWritten = false, backupVerified = false;
  const moved = [];
  try {
    const current = await inspectSettingsWrite(vault, true);
    if (!matches(current)) throw new Error("Settings recovery evidence changed under exclusion");
    const verify = () => {
      if (settingsDirectoryIdentity(guard) !== guardIdentity || settingsDirectoryIdentity(location.installationDirectory) !== current.directoryIdentity || settingsDirectoryIdentity(location.runtimeDirectory) !== current.runtimeIdentity) throw new Error("Settings recovery installation changed");
      if (!current.lock || "legacy" in current.lock) throw new Error("Missing structured owner");
      let absent = false;
      try {
        process.kill(current.lock.pid, 0);
      } catch (e) {
        absent = e.code === "ESRCH";
      }
      if (!absent) throw new Error("Settings writer is no longer verifiably absent");
      const expectedNames = names4(location.installationDirectory).filter((n) => !moved.includes(n));
      const originalNames = current.records.map((r) => r.name).filter((n) => !moved.includes(n));
      if (JSON.stringify(expectedNames) !== JSON.stringify(originalNames)) throw new Error("Settings recovery inventory changed");
      for (const r of current.records.filter((r2) => !moved.includes(r2.name))) {
        const target = path44.join(location.installationDirectory, r.name), s = present3(target);
        if (r.identity === null) {
          if (s) throw new Error("Settings evidence appeared");
          continue;
        }
        if (!s || s.isSymbolicLink() || identity2(s) !== r.identity || (r.sha256 === null ? !s.isDirectory() : identity2(regular2(target)) !== r.identity || hash3(stableBytes(target)) !== r.sha256)) throw new Error("Settings recovery evidence changed");
      }
    };
    verify();
    stage = "archive";
    const targetArchive = path44.join(location.runtimeDirectory, "settings-write-explicit-" + (0, import_crypto27.randomUUID)());
    fs43.mkdirSync(targetArchive, { mode: 448 });
    archive = targetArchive;
    syncDirectory(location.runtimeDirectory);
    durable(path44.join(guard, "settings-recovery.json"), JSON.stringify({ schemaVersion: 1, inspectionHash: current.inspectionHash, archive: path44.basename(archive) }));
    syncDirectory(guard);
    stage = "backup";
    const bytes = stableBytes(location.configurationFile), backup = path44.join(archive, "data.json.backup");
    durable(backup, bytes);
    if (hash3(stableBytes(backup)) !== current.records.find((r) => r.name === "data.json")?.sha256) throw new Error("Settings recovery backup verification failed");
    backupVerified = true;
    syncDirectory(archive);
    verify();
    stage = "archive-evidence";
    const artifacts = current.records.filter((r) => r.identity !== null && r.name !== "data.json" && !r.name.startsWith("runtime/"));
    artifacts.sort((a, b) => Number(a.name === "data.json.write-lock") - Number(b.name === "data.json.write-lock"));
    for (const r of artifacts) {
      verify();
      const target = path44.join(archive, r.name);
      if (present3(target)) throw new Error("Settings recovery destination already exists");
      fs43.renameSync(path44.join(location.installationDirectory, r.name), target);
      moved.push(r.name);
      syncDirectory(archive);
      syncDirectory(location.installationDirectory);
      if (hash3(stableBytes(target)) !== r.sha256) throw new Error("Settings recovery archive verification failed");
    }
    verify();
    stage = "receipt";
    durable(path44.join(archive, "receipt.json"), JSON.stringify({ schemaVersion: 1, inspectionHash: current.inspectionHash, backup: "data.json.backup", moved, executionsResumed: false, temporaryPromoted: false }));
    syncDirectory(archive);
    committed = true;
    stage = "release-guard";
    fs43.unlinkSync(path44.join(guard, "settings-recovery.json"));
    syncDirectory(guard);
    fs43.rmdirSync(guard);
    syncDirectory(location.runtimeDirectory);
    return { recovered: true, stage: "completed", archive, backup, moved, executionsResumed: false, temporaryPromoted: false, directorySync: process.platform === "win32" ? "not_supported" : "completed" };
  } catch {
    if (archive) {
      try {
        durable(path44.join(archive, "failure.json"), JSON.stringify({ stage, moved, committed, guardRetained: present3(guard) !== void 0 }));
        failureReceiptWritten = true;
      } catch {
      }
    } else {
      try {
        if (settingsDirectoryIdentity(guard) === guardIdentity) fs43.rmdirSync(guard);
      } catch {
      }
    }
    const pending = initial.records.filter((r) => r.identity !== null && r.name !== "data.json" && !r.name.startsWith("runtime/") && !moved.includes(r.name)).map((r) => r.name);
    return { recovered: false, error: "SETTINGS_RECOVERY_FAILED", stage, archive, backup: archive ? path44.join(archive, "data.json.backup") : void 0, backupVerified, moved, pending, committed, failureReceiptWritten, guardRetained: present3(guard) !== void 0, executionsResumed: false, temporaryPromoted: false };
  }
}

// release-maintenance.ts
var fs46 = __toESM(require("fs"));
var path47 = __toESM(require("path"));
var import_crypto29 = require("crypto");
init_installed_workflow_location();
init_execution_lease();
init_execution_journal();
init_execution_idle();

// package-maintenance.ts
var fs44 = __toESM(require("fs"));
var path45 = __toESM(require("path"));
init_page_history_barrier();
function assertPackageMaintenanceSafe(directory2) {
  const runtime = path45.join(directory2, "runtime");
  assertNoPageHistoryRotation(runtime);
  if (fs44.existsSync(path45.join(runtime, "update-pending.json"))) throw new Error("Incomplete plugin update requires recovery");
  if (fs44.readdirSync(directory2).some((name) => name === "data.json.write-lock" || name === "data.json.write-intent" || name.startsWith("data.json.") && name.endsWith(".tmp")) || fs44.readdirSync(runtime).some((name) => name.endsWith(".tmp") || name.endsWith(".write-lock"))) {
    throw new Error("Unfinished write requires reconciliation before package maintenance");
  }
}

// release-update.ts
var fs45 = __toESM(require("fs"));
var path46 = __toESM(require("path"));
var import_crypto28 = require("crypto");
var RELEASE_FILES = ["main.js", "manifest.json", "styles.css", "autooc-cli.cjs", "autooc-runtime.cjs", "skills/autooc-runtime/SKILL.md"];
var RELEASE_DESCRIPTOR = "release-integrity.json";
function verifyRelease(files2, expectedVersion) {
  const descriptor = JSON.parse(files2[RELEASE_DESCRIPTOR]?.toString("utf8") || "null");
  if (descriptor?.schemaVersion !== 1 || descriptor.version !== expectedVersion || !descriptor.sha256 || Object.keys(descriptor.sha256).sort().join() !== [...RELEASE_FILES].sort().join() || Object.keys(files2).sort().join() !== [...RELEASE_FILES, RELEASE_DESCRIPTOR].sort().join()) {
    throw new Error("Incomplete or incompatible AutoOC release");
  }
  for (const file of RELEASE_FILES) {
    if (!Buffer.isBuffer(files2[file]) || (0, import_crypto28.createHash)("sha256").update(files2[file]).digest("hex") !== descriptor.sha256[file]) {
      throw new Error(`Release integrity mismatch: ${file}`);
    }
  }
  const manifest = JSON.parse(files2["manifest.json"].toString("utf8"));
  if (manifest.id !== "auto-oc" || manifest.version !== expectedVersion) throw new Error("Release manifest identity mismatch");
}
function regularPath2(root, relative13, create = false) {
  let current = root;
  const parts = relative13.split("/");
  for (let i = 0; i < parts.length; i++) {
    current = path46.join(current, parts[i]);
    let stat;
    try {
      stat = fs45.lstatSync(current);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (stat && (stat.isSymbolicLink() || (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1))) {
      throw new Error(`Unsafe release destination: ${relative13}`);
    }
    if (!stat && i < parts.length - 1 && create) fs45.mkdirSync(current);
  }
  return current;
}
function installRelease(options) {
  const { files: files2, version: version2, lease } = options;
  verifyRelease(files2, version2);
  const directory2 = fs45.realpathSync(options.directory);
  if (fs45.lstatSync(options.directory).isSymbolicLink() || path46.join(directory2, "runtime") !== lease.directory) throw new Error("Update lease belongs to another installation");
  lease.assertOwned();
  const marker = path46.join(lease.directory, "update-pending.json");
  if (fs45.existsSync(marker)) throw new Error("Previous update requires recovery");
  assertPackageMaintenanceSafe(directory2);
  const names5 = [...RELEASE_FILES, RELEASE_DESCRIPTOR];
  for (const name of names5) regularPath2(directory2, name);
  const backup = path46.join(lease.directory, `update-backup-${(0, import_crypto28.randomUUID)()}`);
  fs45.mkdirSync(backup);
  const previous = /* @__PURE__ */ new Map();
  for (const name of names5) {
    const source = regularPath2(directory2, name);
    const bytes = fs45.existsSync(source) ? fs45.readFileSync(source) : void 0;
    previous.set(name, bytes);
    if (bytes) {
      const target = path46.join(backup, name);
      fs45.mkdirSync(path46.dirname(target), { recursive: true });
      fs45.writeFileSync(target, bytes, { flag: "wx" });
    }
  }
  const record2 = { schemaVersion: 1, version: version2, backup: path46.basename(backup), files: names5, absent: names5.filter((name) => !previous.has(name) || previous.get(name) === void 0) };
  fs45.writeFileSync(path46.join(backup, "recovery.json"), JSON.stringify(record2));
  const fd = fs45.openSync(marker, "wx");
  try {
    fs45.writeFileSync(fd, JSON.stringify(record2));
    fs45.fsyncSync(fd);
  } finally {
    fs45.closeSync(fd);
  }
  const written = [];
  try {
    for (const name of names5) {
      lease.assertOwned();
      const target = regularPath2(directory2, name, true);
      written.push(name);
      fs45.writeFileSync(target, files2[name]);
    }
    const installed = Object.fromEntries(names5.map((name) => [name, fs45.readFileSync(regularPath2(directory2, name))]));
    verifyRelease(installed, version2);
    fs45.unlinkSync(marker);
    return { version: version2, backup, installed: names5 };
  } catch (error) {
    for (const name of written.reverse()) {
      const target = regularPath2(directory2, name);
      const bytes = previous.get(name);
      if (bytes !== void 0) fs45.writeFileSync(target, bytes);
      else if (fs45.existsSync(target)) fs45.unlinkSync(target);
    }
    fs45.unlinkSync(marker);
    throw error;
  }
}

// release-maintenance.ts
init_path_identity();
function readDecisionFile(file) {
  if (!path47.isAbsolute(file)) throw new Error("Explicit absolute decision file required");
  const stat = fs46.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw new Error("Decision file must be a regular JSON file of at most 1MB");
  try {
    return JSON.parse(fs46.readFileSync(file, "utf8"));
  } catch {
    throw new Error("Invalid decision JSON");
  }
}
async function maintainRelease(options) {
  const names5 = [...RELEASE_FILES, RELEASE_DESCRIPTOR];
  const regular3 = (file) => {
    const stat = fs46.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe maintenance file");
    return fs46.readFileSync(file);
  };
  const source = physicalPath(options.sourceDirectory), files2 = {};
  for (const name of names5) {
    let current = source;
    for (const part of name.split("/").slice(0, -1)) {
      current = path47.join(current, part);
      if (fs46.lstatSync(current).isSymbolicLink() || !fs46.statSync(current).isDirectory()) throw new Error("Unsafe package directory");
    }
    files2[name] = regular3(path47.join(source, name));
  }
  verifyRelease(files2, options.version);
  const location = resolveInstalledWorkflowLocation(options.vault), identity3 = dispositionLocation(location);
  if (source === location.installationDirectory) throw new Error("Run maintenance from a separate extracted package");
  let abandonmentEvidence;
  const assertContext = () => {
    const current = dispositionLocation(resolveInstalledWorkflowLocation(options.vault));
    if (JSON.stringify(current) !== JSON.stringify(identity3)) throw new Error("Maintenance installation identity changed");
    assertPackageMaintenanceSafe(location.installationDirectory);
    const catalog = JSON.parse(regular3(location.configurationFile).toString("utf8"));
    if (["tasks", "workflows"].some((k) => !Array.isArray(catalog[k]))) throw new Error("Invalid maintenance catalog");
    const checkpoints = new Map(fs46.readdirSync(location.runtimeDirectory).filter((n) => /^[a-zA-Z0-9-]+\.json$/.test(n)).map((name) => {
      const state = readExecutionCheckpoint(location.runtimeDirectory, name.slice(0, -5));
      return [state.runId, state];
    }));
    const evidence = /* @__PURE__ */ new Map();
    for (const state of checkpoints.values()) if (state.abandonment) for (const name of [state.runId + ".json", state.abandonment.snapshot]) {
      evidence.set(name, regular3(path47.join(location.runtimeDirectory, name)));
    }
    if (abandonmentEvidence && (evidence.size !== abandonmentEvidence.size || [...evidence].some(([name, bytes]) => !abandonmentEvidence.get(name)?.equals(bytes)))) throw new Error("Abandonment evidence changed during maintenance");
    abandonmentEvidence ??= evidence;
    assertIdleCatalog(Object.fromEntries(["tasks", "workflows"].map((kind) => [kind, catalog[kind].filter((entry) => {
      const binding = entry.runtimeExecution;
      return binding && (!checkpoints.has(binding.runId) || checkpoints.get(binding.runId).phase === "abandoned");
    })])), checkpoints);
  };
  assertContext();
  if (fs46.existsSync(path47.join(location.runtimeDirectory, "execution.lock"))) throw new Error("Unload AutoOC normally; execution reservation is present");
  const executions = fs46.readdirSync(location.runtimeDirectory).filter((n) => /^[a-zA-Z0-9-]+\.json$/.test(n)).sort().map((name) => {
    const state = readExecutionCheckpoint(location.runtimeDirectory, name.slice(0, -5));
    if (["ready", "in_flight"].includes(state.phase)) return { runId: state.runId, workflowId: state.workflowId, phase: state.phase, revision: state.revision, causes: [], disposition: void 0, requiresReconciliation: true };
    return inspectTerminalExecution({ vault: location.vault, runId: state.runId });
  });
  const installedVersion = JSON.parse(regular3(path47.join(location.installationDirectory, "manifest.json")).toString("utf8")).version;
  if (!options.decisions) return { mode: "inspect", version: options.version, installedVersion, ...identity3, executions, activityVerified: false };
  if (!Array.isArray(options.decisions) || new Set(options.decisions.map((d) => d?.runId)).size !== options.decisions.length) throw new Error("Select distinct individual decisions");
  for (const d of options.decisions) {
    const observed = executions.find((e) => e.runId === d?.runId);
    if (!observed || observed.disposition || !observed.causes.length || Object.keys(observed).some((key) => key !== "disposition" && JSON.stringify(observed[key]) !== JSON.stringify(d[key])) || d.acknowledgedUnknownEffects !== true || typeof d.reason !== "string" || !d.reason.trim() || d.reason.length > 1e3) throw new Error("Decision identity, revision, reason or acknowledgement is invalid; inspect again");
  }
  const lease = acquireExecutionLease(location.runtimeDirectory), applied = [];
  let backup, failure;
  try {
    lease.assertOwned();
    assertContext();
    backup = path47.join(location.runtimeDirectory, "maintenance-backup-" + (0, import_crypto29.randomUUID)());
    fs46.mkdirSync(backup, { mode: 448 });
    const hashes = {};
    const save = (relative13, bytes) => {
      lease.assertOwned();
      const target = path47.join(backup, relative13);
      fs46.mkdirSync(path47.dirname(target), { recursive: true, mode: 448 });
      const fd = fs46.openSync(target, "wx", 384);
      try {
        fs46.writeFileSync(fd, bytes);
        fs46.fsyncSync(fd);
      } finally {
        fs46.closeSync(fd);
      }
      const digest4 = (b) => (0, import_crypto29.createHash)("sha256").update(b).digest("hex");
      if (digest4(regular3(target)) !== digest4(bytes)) throw new Error("Maintenance backup verification failed");
      hashes[relative13] = digest4(bytes);
    };
    for (const name of names5) save(name, regular3(path47.join(location.installationDirectory, name)));
    const catalog = regular3(location.configurationFile);
    save("data.json", catalog);
    const journals = fs46.readdirSync(location.runtimeDirectory).filter((n) => /^[a-zA-Z0-9-]+\.json$/.test(n) || /^(abandonment|disposition)-[a-zA-Z0-9-]+\.snapshot$/.test(n));
    for (const name of journals) save("runtime/" + name, regular3(path47.join(location.runtimeDirectory, name)));
    save("backup-integrity.json", Buffer.from(JSON.stringify({ version: installedVersion, ...identity3, sha256: hashes })));
    lease.assertOwned();
    assertContext();
    if (!regular3(location.configurationFile).equals(catalog)) throw new Error("Catalog changed before disposition");
    for (const d of options.decisions) {
      const state = await disposeTerminalExecution({ ...d, lease });
      applied.push({ runId: state.runId, revision: state.revision, phase: state.phase, outcome: "unknown" });
    }
    lease.assertOwned();
    assertContext();
    if (!regular3(location.configurationFile).equals(catalog)) throw new Error("Catalog changed during maintenance");
    assertPackageMaintenanceSafe(location.installationDirectory);
    const installed = installRelease({ directory: location.installationDirectory, version: options.version, files: files2, lease });
    return { mode: "installed", ...installed, maintenanceBackup: backup, applied, loadedInObsidian: false, reloadRequired: true };
  } catch (error) {
    const inspectionRequired = [];
    for (const decision of options.decisions) {
      if (applied.some((item) => item.runId === decision.runId)) continue;
      try {
        const state = readExecutionCheckpoint(location.runtimeDirectory, decision.runId), d = state.disposition;
        if (d && d.previousRevision === decision.revision && d.reason === decision.reason.trim() && d.definitionHash === decision.definitionHash && d.vaultIdentity === decision.vaultIdentity && d.installationIdentity === decision.installationIdentity) {
          applied.push({ runId: state.runId, revision: state.revision, phase: state.phase, outcome: "unknown" });
        }
      } catch {
        inspectionRequired.push(decision.runId);
      }
    }
    failure = new Error(JSON.stringify({ error: "Maintenance did not complete", detail: error.message, maintenanceBackup: backup, applied, inspectionRequired, loadedInObsidian: false }));
    throw failure;
  } finally {
    try {
      lease.release();
    } catch (error) {
      throw new Error(JSON.stringify({ error: "Maintenance reservation could not be released", detail: error.message, operationError: failure instanceof Error ? failure.message : void 0, maintenanceBackup: backup, applied, loadedInObsidian: false }));
    }
  }
}

// cli-catalog-summary.ts
function summarizeCliCatalog(config, includeStatus) {
  const status = (value) => ["idle", "pending", "running", "completed", "failed", "cancelled", "abandoned"].includes(value) ? value : "unknown";
  const summarize = (item, reason, recordedStatus = item?.status) => {
    if (!item || typeof item.id !== "string" || typeof item.name !== "string") throw new Error("Invalid catalog entry.");
    return {
      id: item.id,
      name: item.name,
      disabled: item.disabled === true,
      blockedByDisabled: !!reason,
      ...reason ? { disabledReason: reason } : {},
      ...includeStatus ? { recordedStatus: status(recordedStatus) } : {}
    };
  };
  const tasks = config.tasks.map((task) => summarize(task, taskDisabledReason(task)));
  const workflows = config.workflows.map((workflow) => summarize(workflow, workflowDisabledReason(workflow, config.tasks, config.workflows)));
  const codeSteps = config.workflows.flatMap((workflow) => (workflow.steps || []).filter((step) => step.stepKind === "code").map((step) => ({
    ...summarize(
      { id: step.id, name: step.name || step.id, disabled: step.disabled },
      workflowDisabledReason(selectCodeStep(workflow, step.id), config.tasks),
      codeStepDisplay(step).status
    ),
    workflowId: workflow.id,
    workflowName: workflow.name
  })));
  return { tasks, workflows, codeSteps };
}

// autooc-cli.ts
init_work_pages();
var version = "1.7.37";
async function main(args) {
  const [command, ...rest] = args;
  if (command === "prepare-page-return" || command === "finalize-page-archive") {
    const preparing = command === "prepare-page-return", flag = preparing ? "--plan-sha256" : "--seal-sha256";
    if (rest.length !== 6 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--request-id" || rest[4] !== flag) throw new Error(`Use ${command} --vault ROOT --request-id ORIGINAL ${flag} HASH`);
    const { finishArchiveReturn: finishArchiveReturn2, sealArchiveReturn: sealArchiveReturn2 } = await Promise.resolve().then(() => (init_page_archive_finalize(), page_archive_finalize_exports));
    return { version, ...await (preparing ? sealArchiveReturn2 : finishArchiveReturn2)(rest[1], rest[3], rest[5]) };
  }
  if (command === "inspect-page-archive") {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--request-id" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(rest[3])) throw new Error("Use inspect-page-archive --vault ROOT --request-id ORIGINAL_ID");
    const result = await inspectPageHistoryArchive(rest[1], rest[3]);
    if (result.status === "inspection-required") process.exitCode = 2;
    return { version, ...result };
  }
  if (["plan-page-archive", "apply-page-archive", "recover-page-archive"].includes(command)) {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--request" || !path48.isAbsolute(rest[3])) throw new Error("Use --vault ROOT --request ABSOLUTE_JSON");
    const q = readArchiveDecision(rest[3]);
    if (!validArchiveDecision(command, q)) throw new Error("Invalid archive decision");
    const result = await requestPluginArchive(resolveInstalledWorkflowLocation(rest[1]).runtimeDirectory, { command: "page-history-archive", action: command, request: q }) ?? await archivePageHistoryCommand(command, rest[1], q);
    if ("created" in result && !result.created) process.exitCode = 1;
    return { version, ...result };
  }
  if (command === "share-workflows") {
    if (rest[0] !== "--vault" || !path48.isAbsolute(rest[1] || "") || !(rest.length === 3 && rest[2] === "--status" || rest.length === 4 && rest[2] === "--request" && path48.isAbsolute(rest[3]))) throw new Error("Use share-workflows --vault ROOT --status or --request ABSOLUTE_JSON");
    let request = { action: "status" };
    if (rest[2] === "--request") {
      const stat = fs47.lstatSync(rest[3]);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 48e3) throw new Error("Sharing request must be a regular JSON file of at most 48000 bytes");
      request = JSON.parse(fs47.readFileSync(rest[3], "utf8"));
    }
    if (!validSharingCommand({ command: "share-workflows", request })) throw new Error("Invalid shared workflow request");
    const result = await requestPluginSharing(resolveInstalledWorkflowLocation(rest[1]).runtimeDirectory, request, (requestId2) => process.stderr.write(JSON.stringify({ event: "submitted", requestId: requestId2 }) + "\n"));
    return { version, ...result };
  }
  if (command === "review-page" || command === "page-action") {
    const parsed = parsePageManagementArgs(command, rest), location2 = resolveInstalledWorkflowLocation(parsed.vault);
    const controller = new AbortController(), abort = () => controller.abort();
    process.on("SIGINT", abort);
    process.on("SIGTERM", abort);
    try {
      const result = await requestPluginPageManagement(
        location2.runtimeDirectory,
        parsed.command,
        (requestId2) => process.stderr.write(JSON.stringify({ event: "submitted", requestId: requestId2, pageId: parsed.command.request.pageId }) + "\n"),
        controller.signal
      );
      return { version, ...result };
    } finally {
      process.off("SIGINT", abort);
      process.off("SIGTERM", abort);
    }
  }
  if (command === "recover-publication") {
    const keys3 = ["--vault", "--workflow", "--run", "--revision", "--journal-sha256", "--definition-hash"];
    if (rest.length !== 12 || keys3.some((key, i) => rest[2 * i] !== key) || !path48.isAbsolute(rest[1]) || !/^[0-9]+$/.test(rest[7]) || ![rest[9], rest[11]].every((hash4) => /^[a-f0-9]{64}$/.test(hash4)))
      throw new Error("Use recover-publication " + keys3.join(" VALUE ") + " VALUE");
    const run2 = await runInstalledWorkflow({
      vault: rest[1],
      workflowId: rest[3],
      resumeRunId: rest[5],
      redact: (text3) => text3,
      publicationRecovery: { revision: Number(rest[7]), journalHash: rest[9], definitionHash: rest[11] }
    });
    if (run2.phase !== "completed") process.exitCode = 1;
    return { version, runId: run2.runId, revision: run2.revision, phase: run2.phase };
  }
  if (command === "inspect-request" || command === "follow") {
    const values = /* @__PURE__ */ new Map();
    for (let i = 0; i < rest.length; i += 2) {
      const key = rest[i], value = rest[i + 1];
      if (!["--vault", "--request-id", "--run", "--include-output", ...command === "follow" ? ["--timeout-ms"] : []].includes(key) || !value || value.startsWith("--") || values.has(key)) throw new Error("Invalid inspection options; use help");
      values.set(key, value);
    }
    if (!path48.isAbsolute(values.get("--vault") || "") || values.has("--include-output") && values.get("--include-output") !== "true" || values.has("--timeout-ms") && !/^\d+$/.test(values.get("--timeout-ms"))) throw new Error("Inspection requires an absolute vault and valid options");
    const location2 = resolveInstalledWorkflowLocation(values.get("--vault"));
    const selector = { requestId: values.get("--request-id"), runId: values.get("--run"), includeOutput: values.get("--include-output") === "true" };
    const controller = new AbortController(), abort = () => controller.abort();
    process.on("SIGINT", abort);
    process.on("SIGTERM", abort);
    try {
      const result = command === "follow" ? await followPluginRequest(location2.runtimeDirectory, selector, {
        timeoutMs: values.has("--timeout-ms") ? Number(values.get("--timeout-ms")) : void 0,
        signal: controller.signal,
        onProgress: (state) => {
          const { result: output, ...summary3 } = state;
          process.stderr.write(JSON.stringify({ event: "observation", ...summary3 }) + "\n");
        }
      }) : inspectPluginRequest(location2.runtimeDirectory, selector);
      if (result.interrupted) process.exitCode = 130;
      else if (result.state === "unknown" || result.waitTimedOut) process.exitCode = 2;
      else if (result.state === "not-accepted" || result.checkpoint?.phase === "failed") process.exitCode = 1;
      return { version, ...result };
    } finally {
      process.off("SIGINT", abort);
      process.off("SIGTERM", abort);
    }
  }
  if (command === "inspect-page-history") {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--request-id" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(rest[3])) throw new Error("Use inspect-page-history --vault ROOT --request-id ID");
    return { version, ...await inspectPageHistory(rest[1], rest[3]) };
  }
  if (command === "review-page-history") {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--request" || !path48.isAbsolute(rest[3]))
      throw new Error("Use review-page-history --vault ROOT --request ABSOLUTE_JSON");
    const stat = fs47.lstatSync(rest[3]);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 48e3) throw new Error("History review request must be a regular JSON file of at most 48000 bytes");
    let request;
    try {
      request = JSON.parse(fs47.readFileSync(rest[3], "utf8"));
    } catch {
      throw new Error("Invalid history review JSON");
    }
    if (!validPageHistoryReviewRequest(request)) throw new Error("Invalid history review request; use requestId and selectedRunIds only");
    const location2 = resolveInstalledWorkflowLocation(rest[1]);
    const result = await requestPluginPageHistoryReview(location2.runtimeDirectory, request) || await reviewStandalonePageHistory(rest[1], request);
    if (result.status === "blocked") process.exitCode = 1;
    return { version, ...result };
  }
  if (command === "create-page" || command === "recover-page-request" || command === "inspect-page-request") {
    const inspect = command === "inspect-page-request", recover = command === "recover-page-request";
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== (inspect || recover ? "--request-id" : "--request")) throw new Error("Use create-page --vault ROOT --request JSON or inspect-page-request --vault ROOT --request-id ID");
    const location2 = resolveInstalledWorkflowLocation(rest[1]);
    if (inspect) return { version, ...inspectPageCreation(location2.runtimeDirectory, rest[3]) };
    const request = recover ? readPageRecoveryRequest(location2.runtimeDirectory, rest[3]) : readPageCreationRequest(rest[3]);
    const result = await requestPluginPageCreation(location2.runtimeDirectory, request, recover) || await createStandalonePage(rest[1], request, recover);
    if (["blocked", "needs-review", "environment", "preparing", "launching"].includes(result.status) || result.launchPhase === "failed") process.exitCode = 1;
    return { version, ...result };
  }
  if (command === "inspect-settings-write" || command === "recover-settings-write") {
    const inspect = command === "inspect-settings-write";
    if (rest.length !== (inspect ? 2 : 4) || rest[0] !== "--vault" || !path48.isAbsolute(rest[1] || "") || !inspect && (rest[2] !== "--decision" || !path48.isAbsolute(rest[3] || ""))) throw new Error("Use inspect-settings-write --vault <absolute path> or recover-settings-write --vault <absolute path> --decision <absolute JSON file>");
    if (inspect) return { version, ...await inspectSettingsWrite(rest[1]) };
    const result = await recoverSettingsWrite(rest[1], readSettingsWriteDecision(rest[3]));
    if (!result.recovered) process.exitCode = 1;
    return { version, ...result };
  }
  if (command === "maintain-release") {
    if (rest[0] !== "--vault" || !path48.isAbsolute(rest[1] || "") || !(rest.length === 3 && ["--inspect", "--install"].includes(rest[2]) || rest.length === 4 && rest[2] === "--decisions")) throw new Error("Use maintain-release --vault <absolute vault> <--inspect|--install|--decisions absolute-JSON-file>");
    return maintainRelease({ sourceDirectory: __dirname, vault: rest[1], version, decisions: rest[2] === "--decisions" ? readDecisionFile(rest[3]) : rest[2] === "--install" ? [] : void 0 });
  }
  if (command === "inspect-terminal" || command === "dispose-terminal") {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== (command === "inspect-terminal" ? "--run" : "--decision")) throw new Error("Use --vault <absolute path> and --run <id> or --decision <absolute JSON file>, in that order");
    if (command === "inspect-terminal") return { version, ...inspectTerminalExecution({ vault: rest[1], runId: rest[3] }) };
    const decision = readDecisionFile(rest[3]);
    if (!decision || Array.isArray(decision) || decision.vault !== resolveInstalledWorkflowLocation(rest[1]).vault) throw new Error("Decision vault identity mismatch");
    const result = await disposeTerminalExecution({ ...decision, lease: void 0 });
    return { version, runId: result.runId, workflowId: result.workflowId, phase: result.phase, revision: result.revision, disposition: result.disposition };
  }
  if (command === "export-workflow" || command === "edit-workflow") {
    const last = command === "export-workflow" ? "--out" : "--patch";
    if (rest.length !== 6 || rest[0] !== "--vault" || rest[2] !== "--workflow" || rest[4] !== last || !path48.isAbsolute(rest[1]) || !path48.isAbsolute(rest[5])) throw new Error("Use --vault <absolute path> --workflow <id> " + last + " <absolute JSON file>, in that order");
    const location2 = resolveInstalledWorkflowLocation(rest[1]);
    if (command === "export-workflow") {
      let catalog;
      try {
        catalog = JSON.parse(fs47.readFileSync(location2.configurationFile, "utf8"));
      } catch {
        throw new Error("Cannot read valid AutoOC configuration");
      }
      const workflows = catalog.workflows?.filter((w) => w.id === rest[3]);
      if (workflows?.length !== 1) throw new Error("Workflow identity is missing or ambiguous");
      const workflow = workflows[0];
      fs47.writeFileSync(rest[5], JSON.stringify({ workflowId: workflow.id, expectedHash: workflowEditHash(workflow), definition: workflowEditDefinition(workflow) }, null, 2), { flag: "wx", mode: 384 });
      return { version, workflowId: workflow.id, expectedHash: workflowEditHash(workflow), exported: true };
    }
    const stat = fs47.lstatSync(rest[5]);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Patch must be a regular JSON file");
    if (stat.size > WORKFLOW_EDIT_MAX_PATCH_BYTES) throw new Error(`Workflow patch size ${stat.size} exceeds maximum ${WORKFLOW_EDIT_MAX_PATCH_BYTES} UTF-8 bytes`);
    let patch;
    try {
      patch = JSON.parse(fs47.readFileSync(rest[5], "utf8"));
    } catch {
      throw new Error("Invalid workflow patch JSON");
    }
    const edit = { command: "edit-workflow", workflowId: rest[3], expectedHash: patch?.expectedHash, changes: patch?.changes };
    const sizeError = workflowEditSizeError(edit);
    if (sizeError) throw new Error(sizeError);
    if (!validWorkflowEdit(edit)) throw new Error("Invalid workflow patch; export current definition and use expectedHash plus supported changes");
    return { version, ...await requestPluginWorkflowEdit(location2.runtimeDirectory, edit) };
  }
  if (command === "export-task" || command === "edit-task") {
    const last = command === "export-task" ? "--out" : "--patch";
    if (rest.length !== 6 || rest[0] !== "--vault" || rest[2] !== "--task" || rest[4] !== last || !path48.isAbsolute(rest[1]) || !path48.isAbsolute(rest[5])) throw new Error("Use --vault <absolute path> --task <id> " + last + " <absolute JSON file>, in that order");
    const location2 = resolveInstalledWorkflowLocation(rest[1]);
    if (command === "export-task") {
      let catalog;
      try {
        catalog = JSON.parse(fs47.readFileSync(location2.configurationFile, "utf8"));
      } catch {
        throw new Error("Cannot read valid AutoOC configuration");
      }
      const tasks = catalog.tasks?.filter((w) => w.id === rest[3]);
      if (tasks?.length !== 1) throw new Error("Task identity is missing or ambiguous");
      const task = tasks[0];
      fs47.writeFileSync(rest[5], JSON.stringify({ taskId: task.id, expectedHash: taskEditHash(task), definition: taskEditDefinition(task) }, null, 2), { flag: "wx", mode: 384 });
      return { version, taskId: task.id, expectedHash: taskEditHash(task), exported: true };
    }
    const stat = fs47.lstatSync(rest[5]);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Patch must be a regular JSON file");
    if (stat.size > WORKFLOW_EDIT_MAX_PATCH_BYTES) throw new Error(`Task patch size ${stat.size} exceeds maximum ${WORKFLOW_EDIT_MAX_PATCH_BYTES} UTF-8 bytes`);
    let patch;
    try {
      patch = JSON.parse(fs47.readFileSync(rest[5], "utf8"));
    } catch {
      throw new Error("Invalid task patch JSON");
    }
    const edit = { command: "edit-task", taskId: rest[3], expectedHash: patch?.expectedHash, changes: patch?.changes };
    const sizeError = workflowEditSizeError(edit);
    if (sizeError) throw new Error(sizeError);
    if (!validTaskEdit(edit)) throw new Error("Invalid task patch; export current definition and use expectedHash plus supported changes");
    return { version, ...await requestPluginTaskEdit(location2.runtimeDirectory, edit) };
  }
  if (command === "abandon") {
    const keys3 = ["--vault", "--workflow", "--run", "--revision", "--reason", "--acknowledge-unknown-effects"];
    if (rest.length !== 12 || keys3.some((key, index) => rest[index * 2] !== key) || !/^(0|[1-9]\d*)$/.test(rest[7]) || rest[11] !== "true") {
      throw new Error("Abandon requires --vault, --workflow (use @task:ID for a standalone task), --run, --revision, --reason and --acknowledge-unknown-effects true, in that order");
    }
    const result = await abandonInstalledExecution({ vault: rest[1], workflowId: rest[3], runId: rest[5], revision: Number(rest[7]), reason: rest[9], acknowledgedUnknownEffects: true });
    return { version, runId: result.runId, workflowId: result.workflowId, phase: result.phase, revision: result.revision, abandonment: result.abandonment };
  }
  if (command === "approve" || command === "deny") {
    if (rest.length !== 6 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--run" || rest[4] !== "--approval") throw new Error("Decision requires --vault, --run and exact --approval token");
    let directory2 = fs47.realpathSync(rest[1]);
    for (const part of [".obsidian", "plugins", "auto-oc", "runtime"]) {
      directory2 = path48.join(directory2, part);
      const stat = fs47.lstatSync(directory2);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Invalid runtime directory");
    }
    return { version, ...answerWorkflowApproval(directory2, rest[3], rest[5], command === "approve") };
  }
  if (command === "recover-lease") {
    if (rest.length !== 4 || rest[0] !== "--vault" || !path48.isAbsolute(rest[1]) || rest[2] !== "--owner" || !rest[3]) throw new Error("Lease recovery requires explicit absolute vault and observed --owner identity");
    let directory2 = fs47.realpathSync(rest[1]);
    for (const part of [".obsidian", "plugins", "auto-oc", "runtime"]) {
      directory2 = path48.join(directory2, part);
      const stat = fs47.lstatSync(directory2);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Invalid runtime directory");
    }
    return { version, ...recoverExecutionLease(directory2, rest[3]) };
  }
  if (command === "version" && !rest.length) return { version, experimental: true, workflowSharing: 1, capabilities: ["share-workflows", "review-page", "page-action", "recover-publication", "inspect-request", "follow", "list", "status", "pages", "create-page", "recover-page-request", "inspect-page-request", "inspect-page-archive", ...process.platform === "linux" ? ["prepare-page-return", "finalize-page-archive"] : [], "run", "resume", "reconcile", "stop", "recover-lease", "inspect-settings-write", "recover-settings-write", "approve", "deny", "abandon", "inspect-terminal", "dispose-terminal", "maintain-release", "export-workflow", "edit-workflow", "export-task", "edit-task"], taskSelection: true, codeStepSelection: true, nestedWorkflows: 1, catalogAvailability: 1, pageSelection: 1, pageCreation: 1, pageCreationRecovery: 1, pageManagement: 1, pluginRequests: 1, requestInspection: 1, phaseTimings: 1, taskEditing: 1, workflowEditing: 1, workflowEditMaxChangesBytes: WORKFLOW_EDIT_MAX_CHANGES_BYTES };
  if (command === "help" && !rest.length) return { workflowSharing: { capability: 1, usage: "share-workflows --vault ROOT --status | --request ABSOLUTE_JSON", actions: ["connect", "publish", "review", "apply", "distribute"], contract: "Loaded owner required. Review returns explicit identity mapping and reviewHash; apply requires both, replaceLocal and acceptPermissions. Distribution needs target project IDs and observed localHash; closed targets remain pending. See Docs/workflow-sharing.md and the portable guide." }, pageManagement: pageManagementHelp, publicationRecovery: "recover-publication --vault ROOT --workflow ID --run ID --revision N --journal-sha256 HASH --definition-hash HASH. Unload plugin first. Continues pending forward-only Code steps after a verified pre-effect publication failure.", requestInspection: "inspect-request|follow --vault ROOT <--request-id UUID|--run ID> [--include-output true]; follow also accepts --timeout-ms (0..86400000, default 30000). Read-only; never executes or cancels work. States: not-accepted, running, finished, unknown. Exit 2 means uncertainty or wait timeout; retain the same identity and do not launch again. Stored output is opt-in; diagnostics contain numeric phase timings and optional allowlisted failure stage, class, code, reason and code locations; never arbitrary error text or private paths.", pageCreation: pageCreationHelp, usage: "node autooc-cli.cjs <list|status|pages> --vault <absolute-path>", execution: "<run|resume|reconcile|stop> --vault <absolute-path> <--workflow id [--step code-step-id]|--task id> [--run <run-id> for resume/reconcile/stop] [--page <id|main>]", nestedWorkflows: "Workflow steps reference workflowId in the catalog; exports use workflowExportId and schema 1.7.0. Run, stop, reconcile and resume select the parent workflow/run. Child schedules are ignored; cycles and more than 16 levels are rejected.", pages: "pages --vault <absolute path> lists page IDs without creating folders. Omit --page or use --page main for legacy Main workspace behavior, including task-specific folders. Custom --page selects an existing page for run/resume/reconcile/stop; status --vault <absolute path> --page <id> shows its runs. --step is Main workspace only. The current shell folder never selects a page. Plugin delegation requires pageSelection:1; a loaded older plugin is rejected before submission. Standalone execution keeps one owner per installation and requires compatible non-GUI tasks.", catalog: "list/status include disabled, blockedByDisabled, disabledReason and codeSteps; these are availability gates, not proof of readiness or live activity.", codeSteps: "--step selects one Code step with empty input/outputs and preserves the full workflow result. Requires codeStepSelection:true in CLI and loaded host. run/resume reject disabled items; reconcile/stop remain available for the exact recorded execution.", settingsWriteRecovery: "inspect-settings-write --vault <absolute path>; recover-settings-write --vault <absolute path> --decision <absolute JSON file>. Requires reviewed inspectionHash, token, transactionId, reason, preserveCatalog:true and executionsResumed:false. Never resumes or recovers the execution lease.", recovery: "recover-lease --vault <absolute-path> --owner <observed-owner-token>", decision: "<approve|deny> --vault <absolute-path> --run <run-id> --approval <observed-token>", terminalDisposition: "inspect-terminal --vault <absolute vault> --run <id>; dispose-terminal --vault <absolute vault> --decision <absolute JSON file containing the exact inspection plus reason and acknowledgedUnknownEffects:true>. Unload plugin first. Keeps historical phase and unknown outcome.", maintenance: "maintain-release --vault <absolute vault> <--inspect|--install|--decisions absolute-JSON-file> from a separate extracted corrected package; --install preserves all historical runs without resolving them; optional decisions are an array of individually reviewed inspections plus reason and acknowledgedUnknownEffects:true. Backs up and installs under one lease. Never recovers locks.", abandonment: "abandon --vault <absolute-path> --workflow <id or @task:ID> --run <run-id> --revision <observed-revision> --reason <human-decision> --acknowledge-unknown-effects true (close/disable plugin first; preserves unknown outcome, does not stop external processes)", taskEditing: "export-task --vault <absolute-path> --task ID --out <new absolute JSON file>; edit-task --vault <absolute-path> --task ID --patch <absolute JSON file containing expectedHash and changes>. Keep Obsidian open; name and prompt only. Shared task changes affect every referencing workflow. Maximum changes 2 MiB; patch 3 MiB. Requires taskEditing:1 on loaded host.", workflowEditing: "export-workflow --vault <absolute-path> --workflow ID --out <new absolute JSON file>; edit-workflow --vault <absolute-path> --workflow ID --patch <absolute JSON file containing expectedHash and changes>. Keep Obsidian open; name/description/existing step text only. Serialized changes: maximum 2097152 UTF-8 bytes (2 MiB), including JSON escapes; patch file: 3145728 bytes (3 MiB). Large edits require a host advertising workflowEditMaxChangesBytes.", experimental: true, foreground: true };
  if (["run", "resume", "reconcile", "stop"].includes(command)) {
    const values = /* @__PURE__ */ new Map();
    const target = rest.includes("--task") ? "--task" : "--workflow";
    const allowed = command === "run" ? ["--vault", target] : ["--vault", target, "--run"];
    if (rest.includes("--page")) allowed.push("--page");
    if (rest.includes("--step")) {
      if (target !== "--workflow") throw new Error("--step requires --workflow, not --task");
      allowed.push("--step");
    }
    if (rest.length !== allowed.length * 2) throw new Error("Execution requires explicit vault, workflow and recovery identity where applicable");
    for (let index = 0; index < rest.length; index += 2) {
      const key = rest[index], value = rest[index + 1];
      if (!allowed.includes(key) || values.has(key) || !value || value.startsWith("--")) throw new Error("Invalid execution options");
      values.set(key, value);
    }
    const pageId2 = normalizePageSelection(values.get("--page"));
    if (pageId2 && values.has("--step")) throw new Error("Page execution requires a complete workflow or task; --step is only supported in Main workspace.");
    if (command === "stop") {
      if (!path48.isAbsolute(values.get("--vault"))) throw new Error("Explicit absolute vault required");
      let directory2 = fs47.realpathSync(values.get("--vault"));
      for (const part of [".obsidian", "plugins", "auto-oc", "runtime"]) {
        directory2 = path48.join(directory2, part);
        const stat = fs47.lstatSync(directory2);
        if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Invalid runtime directory");
      }
      const state = readExecutionCheckpoint(directory2, values.get("--run"));
      const identity3 = pageId2 ? pageExecutionId(pageId2, values.get(target), target === "--task") : target === "--task" ? standaloneTaskWorkflow(values.get(target)).id : values.get(target);
      if (state.workflowId !== identity3) throw new Error("Execution belongs to another workflow or task");
      if (values.has("--step")) {
        let catalog;
        try {
          catalog = JSON.parse(fs47.readFileSync(path48.join(path48.dirname(directory2), "data.json"), "utf8"));
        } catch {
          throw new Error("Cannot read valid AutoOC configuration");
        }
        const matches = catalog.workflows?.filter((workflow) => workflow.id === identity3);
        if (matches?.length !== 1) throw new Error("Workflow identity is missing or ambiguous");
        const selected = readCodeStepCheckpoint(directory2, matches[0], values.get("--step"));
        if (selected?.runId !== state.runId) throw new Error("Execution does not belong to the selected isolated code step");
      }
      return { version, experimental: true, ...pageId2 ? { pageId: pageId2 } : {}, ...await requestWorkflowStop(directory2, state.runId) };
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    process.on("SIGINT", abort);
    process.on("SIGTERM", abort);
    try {
      const location2 = resolveInstalledWorkflowLocation(values.get("--vault"));
      const progress = (host, state) => process.stderr.write(JSON.stringify({ event: "progress", host, ...pageId2 ? { pageId: pageId2 } : {}, ...executionSummary(state) }) + "\n");
      const delegated = await requestPluginExecution(location2.runtimeDirectory, {
        command,
        workflowId: values.get("--workflow"),
        taskId: values.get("--task"),
        stepId: values.get("--step"),
        runId: values.get("--run"),
        ...pageId2 ? { pageId: pageId2 } : {}
      }, controller.signal, (state) => progress("obsidian", state), (requestId2) => process.stderr.write(JSON.stringify({ event: "submitted", host: "obsidian", requestId: requestId2 }) + "\n"));
      const result = delegated || await runStandaloneWorkflowWithPages({
        vault: values.get("--vault"),
        workflowId: values.get("--workflow"),
        taskId: values.get("--task"),
        stepId: values.get("--step"),
        pageId: pageId2,
        resumeRunId: values.get("--run"),
        newExecution: command === "run",
        reconcile: command === "reconcile",
        signal: controller.signal,
        redact: (text3) => text3,
        includePresentation: true,
        onCheckpoint: async (checkpoint, _catalog, presentation) => {
          progress("standalone", executionSummary(checkpoint, presentation));
        }
      });
      if (controller.signal.aborted) process.exitCode = 130;
      else if (result.phase === "failed") process.exitCode = 1;
      return { version, experimental: true, ...pageId2 ? { pageId: pageId2 } : {}, ...executionSummary(result) };
    } finally {
      process.off("SIGINT", abort);
      process.off("SIGTERM", abort);
    }
  }
  const pageStatus = command === "status" && rest.length === 4 && rest[2] === "--page";
  if (!["list", "status", "pages"].includes(command) || !(rest.length === 2 || pageStatus) || rest[0] !== "--vault" || !path48.isAbsolute(rest[1])) {
    throw new Error("Use help for supported commands; an explicit absolute --vault is required.");
  }
  const pageId = pageStatus ? normalizePageSelection(rest[3]) : void 0;
  const vault = fs47.realpathSync(rest[1]);
  let location = vault;
  for (const part of [".obsidian", "plugins", "auto-oc", "data.json"]) {
    location = path48.join(location, part);
    if (fs47.lstatSync(location).isSymbolicLink()) throw new Error("Linked installation paths are unsupported.");
  }
  if (!fs47.statSync(location).isFile()) throw new Error("Configuration is not a regular file.");
  let config;
  try {
    config = JSON.parse(fs47.readFileSync(location, "utf8"));
  } catch {
    throw new Error("Cannot read valid AutoOC configuration.");
  }
  if (!config || !Array.isArray(config.tasks) || !Array.isArray(config.workflows)) throw new Error("Invalid AutoOC catalog.");
  if (command === "pages") return { version, experimental: true, vault, worktreesEnabled: config.worktreesEnabled === true, pages: summarizeWorkPages(config, vault) };
  const page = pageId ? summarizeWorkPages(config, vault).find((p) => p.id === pageId) : void 0;
  if (pageId && !page) throw new Error("Work page is missing or ambiguous");
  const summary2 = summarizeCliCatalog(config, command === "status");
  let runtime = {};
  if (command === "status") {
    const directory2 = path48.join(path48.dirname(location), "runtime");
    const executions = [];
    let executionLockPresent = false;
    let executionOwner;
    if (fs47.existsSync(directory2)) {
      if (fs47.lstatSync(directory2).isSymbolicLink() || !fs47.statSync(directory2).isDirectory()) throw new Error("Invalid runtime directory");
      executionLockPresent = fs47.existsSync(path48.join(directory2, "execution.lock"));
      if (executionLockPresent) {
        try {
          executionOwner = readExecutionLeaseOwner(directory2);
        } catch {
        }
      }
      for (const file of fs47.readdirSync(directory2).sort()) {
        if (!/^[a-f0-9-]+\.json$/.test(file)) continue;
        const state = readExecutionCheckpoint(directory2, file.slice(0, -5));
        if (pageId && !state.workflowId.startsWith("@page:" + pageId + ":")) continue;
        executions.push({
          runId: state.runId,
          workflowId: state.workflowId,
          phase: state.phase,
          revision: state.revision,
          nextStepId: state.nextStepId,
          completedSteps: state.steps.filter((step) => step.status === "completed").length,
          failedSteps: state.steps.filter((step) => step.status === "failed").length,
          requiresReconciliation: state.phase !== "abandoned" && !state.disposition && (state.phase === "in_flight" || checkpointUncertainties(state).length > 0),
          abandonment: state.abandonment,
          disposition: state.disposition,
          ...state.phase === "in_flight" && state.steps.slice(-1)[0]?.approval ? { pendingApproval: state.steps.slice(-1)[0].approval } : {}
        });
      }
    }
    runtime = { executions, executionLockPresent, ...executionOwner ? { executionOwner } : {} };
  }
  return { version, experimental: true, vault, activityVerified: false, ...page ? { page } : summary2, ...runtime };
}
main(process.argv.slice(2)).then((result) => {
  process.stdout.write(JSON.stringify(result) + "\n");
}).catch((error) => {
  const code = error?.code;
  const message = code === "PAGE_HISTORY_ARCHIVE_UNAVAILABLE" ? "Page history archive application is unavailable: scoped continuation and restart recovery are not verified; preserve originals and use read-only inspection" : code === "PAGE_HISTORY_ROTATION_PENDING" ? "Page history rotation requires inspection and recovery before starting or changing work" : error instanceof Error && !code ? error.message : "Cannot read the selected AutoOC installation.";
  process.stderr.write(JSON.stringify({ error: message, ...error instanceof PluginRequestError ? { requestId: error.requestId, runId: error.runId, state: error.state, nextAction: "inspect-request or follow; do not launch again" } : {}, ...typeof code === "string" && /^[A-Z][A-Z0-9_]+$/.test(code) ? { errorCode: code } : {} }) + "\n");
  process.exitCode = 1;
});
