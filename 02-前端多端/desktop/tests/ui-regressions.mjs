import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { agentModelDisplayLabel, agentModelSelection, canSendAgent, friendlyUiError, localizedErrorText, presetDisplayName } from "../evidence/ui-safety-module/ui-safety.js";

const cloudConfig = { configured: true, provider: "deepseek", model: "deepseek-chat", secretStorage: "os_keychain" };
assert.equal(agentModelDisplayLabel(cloudConfig), "云端 · DeepSeek · deepseek-chat");
assert.equal(canSendAgent(cloudConfig, "cloud:deepseek:deepseek-chat"), true, "Agent can send through the explicitly selected configured cloud provider");
assert.equal(canSendAgent(cloudConfig, "local:qwen3:14b", ["qwen3:14b"]), false, "the cloud provider must not be used when a different model is selected");
const localConfig = { configured: false, provider: "ollama", model: "qwen2.5:7b", localModel: "qwen3:14b", secretStorage: "os_keychain" };
assert.equal(agentModelSelection(localConfig), "local:qwen3:14b");
assert.equal(canSendAgent(localConfig, "local:qwen3:14b", ["qwen3:14b"]), true, "an installed local model can send even though Ollama is not a cloud provider config");
assert.equal(canSendAgent(localConfig, "local:qwen3:14b", []), false, "missing local models keep Send disabled");
assert.match(await readFile(new URL("../src/App.vue", import.meta.url), "utf8"), /if \(!agentCanSend\.value\)[\s\S]*?return;[\s\S]*?modelConsentRef\.value\.submit\(text\)/);

assert.equal(friendlyUiError(Object.assign(new Error("已取消目录选择"), { code: "USER_CANCELLED" })), "已取消目录选择，尚未开始扫描。");
assert.equal(friendlyUiError(Object.assign(new Error("cancelled"), { code: "USER_CANCELLED" })), "已取消操作，未执行更改。");
assert.equal(friendlyUiError(Object.assign(new Error("not ready"), { code: "REPORT_NOT_READY" })), "当前任务尚未生成报告，请在任务完成后再查看。");
assert.equal(friendlyUiError(Object.assign(new Error("unexpected"), { code: "INTERNAL_CODE" })), null);
assert.equal(localizedErrorText({ code: "VERIFIED_REPLICA_REQUIRED", message: "75d0a52-ff19-4e6c-a82f-63da5f792e74" }), "所选素材还没有完成校验的备份副本，请先完成备份后再生成交付包。");
assert.equal(/[A-Za-z]/.test(localizedErrorText({ code: "UNKNOWN_CODE", message: "unexpected failure" })), false);
assert.equal(/[A-Za-z]/.test(localizedErrorText({ code: "LOCAL_AGENT_REQUEST_REJECTED", message: "HTTP 502" })), false);
assert.equal(localizedErrorText("DELIVERY_ARCHIVE_FAILED: io error"), "生成交付压缩包失败，请检查磁盘空间和目录权限后重试。");
console.log("PASS user-facing error text is localized without raw codes");

const presets = [
  { id: "preset-default", name: "新建预设", pattern: "日期", isDefault: false },
  { id: "preset-second", name: "新建预设", pattern: "项目", isDefault: false },
  { id: "customer-01", name: "客户交付", pattern: "客户/项目", isDefault: false },
];
assert.notEqual(presetDisplayName(presets[0], 0, presets), presetDisplayName(presets[1], 1, presets));
assert.match(presetDisplayName(presets[0], 0, presets), /#1$/);
assert.equal(presetDisplayName(presets[2], 2, presets), "客户交付");
console.log("PASS preset labels distinguish duplicate/default names and preserve unique names");

const app = await readFile(new URL("../src/App.vue", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/style.css", import.meta.url), "utf8");
assert.match(app, /:checked="isMock \? settings\.startOnLogin : false"[\s\S]*?:disabled="!isMock"/);
assert.match(app, /开机启动能力尚未接入，当前偏好不生效/);
assert.match(app, /:checked="isMock \? settings\.backgroundOnClose : false"[\s\S]*?:disabled="!isMock"/);
console.log("PASS unsupported launch/background controls render unchecked and disabled in native mode");

assert.match(app, /const libraryQuery = ref\(""\);\s*const historyQuery = ref\(""\);/);
assert.match(app, /api\.library\.searchPage\(\s*libraryQuery\.value/);
assert.match(app, /api\.history\.list\(historyQuery\.value/);
assert.match(app, /v-model="libraryQuery"/);
assert.match(app, /v-model="historyQuery"/);
console.log("PASS library and archive search inputs and requests use isolated query state");
assert.match(app, /<CloudModelSettings :service="api\.modelProviderConfig"/);
assert.match(app, /const canUseBaidu = computed\(\(\) => !!api\.netdisk\)/);
assert.match(app, /:api="api\.netdisk"/);
assert.match(app, /授权后可上传已校验的备份副本/);
assert.match(styles, /\.native-home-lower\{column-gap:9px;row-gap:9px\}/);
assert.match(styles, /\.naming-preset-row\{border-top:0!important\}/);
