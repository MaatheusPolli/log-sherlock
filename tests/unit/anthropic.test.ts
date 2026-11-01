import { describe, expect, it } from "vitest";
import { AnthropicLlm } from "../../packages/core/src/diagnose/anthropic.js";
import { redact } from "../../packages/core/src/redact/redact.js";

const TOOL = { name: "registrar_diagnostico", description: "registra", input_schema: { type: "object", properties: {} } };

/** Cliente simulado: captura os parâmetros enviados e devolve a resposta pronta. */
function fakeClient(response: unknown, sent: Record<string, unknown>[]) {
  return {
    beta: {
      messages: {
        create: async (params: Record<string, unknown>) => (sent.push(params), response),
      },
    },
  } as never;
}

describe("AnthropicLlm", () => {
  it("envia ferramenta estrita, fallback de recusa e prompt de sistema cacheável", async () => {
    const sent: Record<string, unknown>[] = [];
    const llm = new AnthropicLlm({ client: fakeClient({ content: [], stop_reason: "end_turn" }, sent), model: "claude-opus-5" });
    await llm.complete({ system: "sistema", messages: [{ role: "user", content: redact("erro") }], tools: [TOOL] });
    const p = sent[0]!;
    expect(p.model).toBe("claude-opus-5");
    expect(p.fallbacks).toBe("default");
    expect((p.tools as { strict: boolean }[])[0]!.strict).toBe(true);
    expect(p.tool_choice).toEqual({ type: "auto", disable_parallel_tool_use: true });
    expect((p.system as { cache_control: unknown }[])[0]!.cache_control).toEqual({ type: "ephemeral" });
  });

  it("devolve a chamada de ferramenta e o texto da resposta", async () => {
    const sent: Record<string, unknown>[] = [];
    const response = {
      stop_reason: "tool_use",
      content: [
        { type: "text", text: "pensando" },
        { type: "tool_use", name: "registrar_diagnostico", input: { causa: "token" } },
      ],
    };
    const res = await new AnthropicLlm({ client: fakeClient(response, sent) }).complete({
      system: "s",
      messages: [{ role: "user", content: redact("x") }],
      tools: [TOOL],
    });
    expect(res).toEqual({ text: "pensando", toolCall: { name: "registrar_diagnostico", input: { causa: "token" } } });
  });

  it("recusa do modelo vira resposta vazia", async () => {
    const sent: Record<string, unknown>[] = [];
    const res = await new AnthropicLlm({ client: fakeClient({ stop_reason: "refusal", content: [] }, sent) }).complete({
      system: "s",
      messages: [{ role: "user", content: redact("x") }],
    });
    expect(res).toEqual({});
  });
});
