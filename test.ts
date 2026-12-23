import assert from "node:assert/strict";
import test from "node:test";
import type { TestContext } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { PanelFactory } from "./test/helpers.ts";
import { fileURLToPath } from "node:url";
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { assistantFixture, present } from "./test/helpers.ts";

const ask = fileURLToPath(new URL("./dist/index.js", import.meta.url));
const permissions = resolve(process.env.PI_PACKAGES_TEST_ROOT ?? ".", "pi-permissions", "dist", "index.js");
const modes = resolve(process.env.PI_PACKAGES_TEST_ROOT ?? ".", "pi-modes", "dist", "index.js");

async function fixture(t: TestContext, paths = [ask], mode: "tui" | "rpc" | "print" = "tui") {
  const base = fileURLToPath(new URL("./.local/standalone-ask-tests", import.meta.url));
  mkdirSync(base, { recursive: true });
  const root = mkdtempSync(join(base, "case-")), cwd = join(root, "project"), agentDir = join(root, "profile");
  mkdirSync(join(cwd, ".git"), { recursive: true });
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
    assert.ok(resolve(root).startsWith(base + sep));
    rmSync(root, { force: true, recursive: true });
  });
  const settingsManager = SettingsManager.inMemory();
  const modelRuntime = await ModelRuntime.create({ modelsPath: null, refreshOnCreate: false,
    credentials: { async read() {}, async list() { return []; }, async modify() {}, async delete() {} } });
  const loader = new DefaultResourceLoader({ cwd, agentDir, settingsManager, additionalExtensionPaths: paths,
    noSkills: true, noContextFiles: true, noPromptTemplates: true, noThemes: true,
    extensionFactories: paths.includes(ask) ? [] : [pi => {
      pi.registerTool({ name: "ask_user", label: "Unrelated tool", description: "Test origin checks",
        parameters: { type: "object", properties: {} },
        async execute() { return { content: [{ type: "text", text: "unrelated" }], details: {} }; } });
    }],
  });
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  if (paths.includes(ask)) {
    const extension = present(loader.getExtensions().extensions.find(ext => ext.tools.has("ask_user")));
    assert.deepEqual([...extension.tools.keys()], ["ask_user"]);
    assert.equal(extension.commands.size, 0);
    assert.equal(extension.shortcuts.size, 0);
  }
  const { session } = await createAgentSession({ cwd, agentDir, settingsManager, modelRuntime,
    resourceLoader: loader, sessionManager: SessionManager.inMemory(cwd) });
  t.after(() => session.dispose());
  const errors: unknown[] = [], screens: string[] = [], inputs: string[][] = [];
  const uiContext = {
    notify() {}, setStatus() {},
    async custom(create: PanelFactory) {
      let submitted: unknown;
      const panel = create({ children: [], terminal: { rows: 30 }, requestRender() {} },
        {} as Parameters<PanelFactory>[1], {}, value => { submitted = value; });
      try {
        await panel.ready;
        const text = stripVTControlCharacters(panel.render(100).join("\n"));
        screens.push(text);
        const keys = text.includes("A question for you") ? inputs.shift() : undefined;
        for (const key of keys ?? ["\x1b"]) { panel.handleInput(key); panel.render(100); }
        return submitted;
      } finally { panel.dispose(); }
    },
  } as unknown as ExtensionUIContext;
  await session.bindExtensions({ mode, onError: error => { errors.push(error); }, ...(mode === "print" ? {} : { uiContext }) });
  t.after(() => assert.deepEqual(errors, []));
  const tools = () => {
    session.agent.state.messages.push(assistantFixture([{ type: "toolCall", id: "fixture", name: "codemode", arguments: {} }], { stopReason: "toolUse" }));
    return session.extensionRunner.createToolContext("fixture", undefined);
  };
  const question = async (keys: string[], params: unknown = request) => {
    inputs.push(keys);
    const response = await tools().executeTool("ask_user", params);
    assert.equal(response.isError, false, JSON.stringify(response));
    return JSON.parse(response.result.content.map(part => part.type === "text" ? part.text : "").join(""));
  };
  const write = async () => {
    const response = await tools().executeTool("write", { path: "blocked.txt", content: "restricted" });
    assert.equal(response.isError, true);
    assert.equal(existsSync(join(cwd, "blocked.txt")), false);
    return JSON.stringify(response);
  };
  return { session, question, write, tools, screens };
}

const request = { questions: [{ id: "format", title: "Format", question: "Which format?",
  options: [{ id: "md", label: "Markdown", recommended: true }, { id: "txt", label: "Text" }] }] };

test("stock Pi submits reviewed answers only and discards cancelled drafts", async t => {
  const { question, screens } = await fixture(t);
  const answer = await question(["2", "\r", "1", "2", "\r", "notes", "\r", "\r"], { questions: [
    ...request.questions, { ...request.questions[0], id: "copies", multiSelect: true },
    { id: "details", title: "Details", question: "Anything else?" },
  ] });
  assert.equal(answer.status, "answered");
  assert.deepEqual(answer.answers[0].selected, [{ id: "txt", label: "Text" }]);
  assert.equal(answer.answers[1].selected.length, 2);
  assert.equal(answer.answers[2].text, "notes");
  assert.deepEqual(await question(["1", "\r", "\x1b"]), { status: "cancelled", answers: [] });
  assert.equal(screens.length, 2);
});

for (const mode of ["rpc", "print"] as const) {
  test(mode + " returns unavailable without opening a question", async t => {
    const { question, screens } = await fixture(t, [ask], mode);
    assert.deepEqual(await question([]), { status: "unavailable", answers: [] });
    assert.deepEqual(screens, []);
  });
}

const integration = process.env.PI_PACKAGES_TEST_ROOT ? test : test.skip;
for (const paths of [[ask, modes, permissions], [permissions, modes, ask]]) {
  integration("questions never authorize writes with " + (paths[0] === ask ? "Pi Ask" : "Pi Permissions") + " loaded first", async t => {
    const { session, question, write, screens } = await fixture(t, paths);
    await session.prompt("/permissions ask");
    assert.equal((await question(["\r", "\r"])).status, "answered");
    assert.match(await write(), /Permission was not granted/);
    assert.match(screens[1], /Permission request/);
    await session.prompt("/permissions deny");
    await session.reload();
    assert.equal((await question(["\r", "\r"])).status, "answered");
    assert.match(await write(), /blocked in Deny/);
    await session.prompt("/mode plan");
    assert.equal((await question(["\r", "\r"])).status, "answered");
    await session.prompt("/permissions allow");
    assert.match(await write(), /Plan mode/);
    assert.equal(screens.length, 4);
  });
}

integration("unrelated tools named ask_user remain blocked in Deny and Plan", async t => {
  const { session, tools } = await fixture(t, [permissions, modes]);
  await session.prompt("/permissions deny");
  assert.match(JSON.stringify(await tools().executeTool("ask_user", {})), /blocked in Deny/);
  await session.prompt("/permissions allow");
  await session.prompt("/mode plan");
  assert.match(JSON.stringify(await tools().executeTool("ask_user", {})), /Plan mode/);
});
