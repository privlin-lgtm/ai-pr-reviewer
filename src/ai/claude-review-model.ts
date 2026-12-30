import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { InvalidAIReviewResponseError } from "./errors.js";
import {
  AIReviewResponseSchema,
  type StructuredReviewModel,
  type StructuredReviewModelRequest,
} from "./types.js";

/** Claude's thinking counts toward this limit, so it is higher than the visible review needs. */
const MAXIMUM_OUTPUT_TOKENS = 16_000;
/** A reply that missed the schema or ran out of room is resent once, with less thinking. */
const ATTEMPT_EFFORTS = ["medium", "low"] as const;
const REVIEW_FORMAT = zodOutputFormat(AIReviewResponseSchema);

export class ClaudeReviewModel implements StructuredReviewModel {
  constructor(private readonly client: Anthropic) {}

  async complete(request: StructuredReviewModelRequest): Promise<string> {
    let stopReason: Anthropic.Message["stop_reason"] = null;
    for (const effort of ATTEMPT_EFFORTS) {
      const message = await this.client.messages.create({
        model: request.model,
        max_tokens: MAXIMUM_OUTPUT_TOKENS,
        output_config: { effort, format: REVIEW_FORMAT },
        system: request.systemPrompt,
        messages: [{ role: "user", content: request.userPrompt }],
      });

      stopReason = message.stop_reason;
      if (stopReason !== "schema_enforcement_failed" && stopReason !== "max_tokens") {
        return readReviewText(message);
      }
    }

    throw new InvalidAIReviewResponseError(
      stopReason === "max_tokens"
        ? `Claude reached the ${MAXIMUM_OUTPUT_TOKENS}-token output limit in ${ATTEMPT_EFFORTS.length} attempts.`
        : `Claude could not match the review format in ${ATTEMPT_EFFORTS.length} attempts.`,
    );
  }
}

function readReviewText(message: Anthropic.Message): string {
  if (message.stop_reason === "refusal") {
    const category = message.stop_details?.category ?? "unspecified";
    throw new InvalidAIReviewResponseError(
      `Claude declined to review this diff (safety category: ${category}).`,
    );
  }
  if (message.stop_reason !== "end_turn") {
    throw new InvalidAIReviewResponseError(
      `Claude stopped the review early (${message.stop_reason ?? "no stop reason"}).`,
    );
  }

  // Thinking blocks can come first; the JSON is in the last text block.
  const text = message.content.findLast((block) => block.type === "text")?.text;
  if (text === undefined || text.trim().length === 0) {
    throw new InvalidAIReviewResponseError("Claude returned an empty review response.");
  }
  return text;
}
