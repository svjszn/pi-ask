import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { fileURLToPath } from "node:url";
import askUser from "./extensions/ask-user.ts";
import { registerQuestionTool } from "./lib/workspace-tools.ts";

export default function piAsk(pi: ExtensionAPI) {
  let release: (() => void) | undefined;
  pi.on("session_start", (_event, ctx) => {
    release?.();
    release = registerQuestionTool(ctx.sessionManager, fileURLToPath(import.meta.url));
  });
  pi.on("session_shutdown", () => { release?.(); release = undefined; });
  askUser(pi);
}
