import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { AIReviewEngine } from "./ai-review-engine.js";
import { ClaudeReviewModel } from "./claude-review-model.js";
import { loadAIReviewConfig } from "./config.js";
import { InvalidAIReviewResponseError } from "./errors.js";

const review = JSON.stringify({ findings: [], recommendations: [], summary: "No issues." });
const request = { model: "claude-sonnet-5-6", systemPrompt: "system", userPrompt: "diff" };

function reply(stopReason: string, content: unknown[], stopDetails: unknown = null) {
  return {
    content,
    id: "msg_test",
    model: "claude-sonnet-5-6",
    role: "assistant",
    stop_details: stopDetails,
    stop_reason: stopReason,
    stop_sequence: null,
    type: "message",
    usage: { input_tokens: 1, output_tokens: 1 },
  };
}

/** A real SDK client whose network layer is replaced, so no request leaves the machine. */
function stubClient(replies: unknown[]) {
  const bodies: Array<Record<string, unknown>> = [];
  const client = new Anthropic({
    apiKey: "test-key",
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify(replies.shift()), {
        headers: { "content-type": "application/json" },
      });
    },
  });
  return { bodies, model: new ClaudeReviewModel(client) };
}

describe("ClaudeReviewModel", () => {
  it("sends only settings Sonnet 5.6 accepts and skips thinking blocks", async () => {
    const { bodies, model } = stubClient([
      reply("end_turn", [
        { signature: "sig", thinking: "", type: "thinking" },
        { citations: null, text: review, type: "text" },
      ]),
    ]);

    await expect(model.complete(request)).resolves.toBe(review);

    expect(Object.keys(bodies[0]!).sort()).toEqual([
      "max_tokens",
      "messages",
      "model",
      "output_config",
      "system",
    ]);
    expect(bodies[0]).toMatchObject({
      model: "claude-sonnet-5-6",
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
  });

  it("asks for every finding field and returns output the engine accepts", async () => {
    const finding = {
      category: "BUG",
      confidence: 0.9,
      endLine: null,
      path: "src/a.ts",
      rationale: "Reason",
      recommendation: "Fix",
      severity: "LOW",
      side: null,
      standardViolation: null,
      startLine: null,
      title: "Title",
    };
    const { bodies, model } = stubClient([
      reply("end_turn", [
        {
          text: JSON.stringify({ findings: [finding], recommendations: [], summary: "One." }),
          type: "text",
        },
      ]),
    ]);

    const result = await new AIReviewEngine(model, { model: request.model }).analyzeDiff({
      diff: "+a",
      pullRequest: { baseRef: "main", headSha: "abc", number: 1, repository: "o/r" },
    });

    expect(result.findings).toEqual([finding]);
    // The SDK moves nested objects into $defs, so look the finding schema up by its fields.
    const { output_config: outputConfig } = bodies[0] as {
      output_config: { format: { schema: { $defs: Record<string, { required?: string[] }> } } };
    };
    const requiredLists = Object.values(outputConfig.format.schema.$defs).map(
      (definition) => definition.required?.toSorted(),
    );
    expect(requiredLists).toContainEqual(Object.keys(finding).sort());
  });

  it.each([
    ["schema_enforcement_failed", /review format/],
    ["max_tokens", /output limit/],
  ])("resends once with less thinking after %s, then gives up", async (reason, message) => {
    const missed = () => reply(reason, []);
    const recovered = stubClient([missed(), reply("end_turn", [{ text: review, type: "text" }])]);
    await expect(recovered.model.complete(request)).resolves.toBe(review);

    const failed = stubClient([missed(), missed()]);
    const failure = failed.model.complete(request);
    await expect(failure).rejects.toThrow(InvalidAIReviewResponseError);
    await expect(failure).rejects.toThrow(message);
    expect(failed.bodies.map((body) => body.output_config)).toEqual([
      expect.objectContaining({ effort: "medium" }),
      expect.objectContaining({ effort: "low" }),
    ]);
  });

  it.each([
    ["refusal", { category: "cyber", explanation: null, type: "refusal" }, /category: cyber/],
    ["model_context_window_exceeded", null, /stopped the review early/],
    ["end_turn", null, /empty review/],
  ])("rejects an unusable %s response without resending", async (reason, details, message) => {
    const { bodies, model } = stubClient([reply(reason, [], details)]);
    const failure = model.complete(request);
    await expect(failure).rejects.toThrow(InvalidAIReviewResponseError);
    await expect(failure).rejects.toThrow(message);
    expect(bodies).toHaveLength(1);
  });
});

describe("loadAIReviewConfig", () => {
  it("uses Claude Sonnet 5.6 unless OpenAI is chosen", () => {
    const keys = { ANTHROPIC_API_KEY: "a", NODE_ENV: "test", OPENAI_API_KEY: "o" } as const;
    expect(loadAIReviewConfig(keys)).toEqual({
      apiKey: "a",
      model: "claude-sonnet-5-6",
      provider: "anthropic",
    });
    expect(loadAIReviewConfig({ ...keys, AI_REVIEW_PROVIDER: "openai" })).toEqual({
      apiKey: "o",
      model: "gpt-4.1-mini",
      provider: "openai",
    });
  });

  it("names the missing key and rejects an unknown provider", () => {
    expect(() => loadAIReviewConfig({ NODE_ENV: "test", OPENAI_API_KEY: "o" })).toThrow(
      "ANTHROPIC_API_KEY is required.",
    );
    expect(() =>
      loadAIReviewConfig({ AI_REVIEW_PROVIDER: "other", NODE_ENV: "test" }),
    ).toThrow("AI_REVIEW_PROVIDER");
  });
});
