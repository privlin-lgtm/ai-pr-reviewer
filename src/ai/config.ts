export type AIReviewProvider = "anthropic" | "openai";

export interface AIReviewConfig {
  apiKey: string;
  model: string;
  provider: AIReviewProvider;
}

const DEFAULT_REVIEW_PROVIDER: AIReviewProvider = "anthropic";

const PROVIDER_SETTINGS = {
  anthropic: {
    apiKeyVariable: "ANTHROPIC_API_KEY",
    defaultModel: "claude-sonnet-5-6",
    modelVariable: "ANTHROPIC_REVIEW_MODEL",
  },
  openai: {
    apiKeyVariable: "OPENAI_API_KEY",
    defaultModel: "gpt-4.1-mini",
    modelVariable: "OPENAI_REVIEW_MODEL",
  },
} as const;

export function loadAIReviewConfig(
  environment: NodeJS.ProcessEnv = process.env,
): AIReviewConfig {
  const provider = environment.AI_REVIEW_PROVIDER?.trim() || DEFAULT_REVIEW_PROVIDER;
  if (provider !== "anthropic" && provider !== "openai") {
    throw new Error('AI_REVIEW_PROVIDER must be "anthropic" or "openai".');
  }

  const settings = PROVIDER_SETTINGS[provider];
  const apiKey = environment[settings.apiKeyVariable];
  if (apiKey === undefined || apiKey.trim().length === 0) {
    throw new Error(`${settings.apiKeyVariable} is required.`);
  }

  const model = environment[settings.modelVariable]?.trim() || settings.defaultModel;
  return { apiKey, model, provider };
}
