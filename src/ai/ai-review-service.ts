import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

import { AIReviewEngine, type AIReviewEngineOptions } from "./ai-review-engine.js";
import { ClaudeReviewModel } from "./claude-review-model.js";
import type { AIReviewConfig } from "./config.js";
import { OpenAIReviewModel } from "./openai-review-model.js";
import type { StructuredReviewModel } from "./types.js";

export function createAIReviewEngine(
  config: AIReviewConfig,
  options: Omit<AIReviewEngineOptions, "model"> = {},
): AIReviewEngine {
  return new AIReviewEngine(createReviewModel(config), {
    ...options,
    model: config.model,
  });
}

function createReviewModel(config: AIReviewConfig): StructuredReviewModel {
  return config.provider === "anthropic"
    ? new ClaudeReviewModel(new Anthropic({ apiKey: config.apiKey }))
    : new OpenAIReviewModel(new OpenAI({ apiKey: config.apiKey }));
}
