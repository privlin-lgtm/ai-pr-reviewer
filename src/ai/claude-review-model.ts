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
const MAXIMUM_SCHEMA_ATTEMPTS = 2;

export class ClaudeReviewModel implements StructuredReviewModel {
  constructor(private readonly client: Anthropic) {}

  async complete(request: StructuredReviewModelRequest): Promise<string> {
    for (let attempt = 1; attempt <= MAXIMUM_SCHEMA_ATTEMPTS; attempt += 1) {
      const message = await this.client.messages.create({
        model: request.model,
        max_tokens: MAXIMUM_OUTPUT_TOKENS,
        output_config: {
          effort: "medium",
          format: zodOutputFormat(AIReviewResponseSchema),
        },
        system: request.systemPrompt,
        messages: [{ role: "user", content: request.userPrompt }],
      });

      if (message.stop_reason !== "schema_enforcement_failed") {
        return readReviewText(message);
      }
      // Anthropic advises discarding this response and resending a limited number of times.
    }

    throw new InvalidAIReviewResponseError(
      `Claude could not match the review format after ${MAXIMUM_SCHEMA_ATTEMPTS} attempts.`,
    );
  }
}

function readReviewText(message: Anthropic.Message): string {
  if (message.stop_reason === "max_tokens") {
    throw new InvalidAIReviewResponseError(
      `Claude stopped the review at the ${MAXIMUM_OUTPUT_TOKENS}-token output limit.`,
    );
  }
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
