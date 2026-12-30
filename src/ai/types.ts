import { z } from "zod";

import type { AIReviewProvider } from "./config.js";

export const FindingCategorySchema = z.enum([
  "BUG",
  "SECURITY",
  "PERFORMANCE",
  "MAINTAINABILITY",
]);

export const FindingSeveritySchema = z.enum([
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
  "INFO",
]);

export const StandardViolationAreaSchema = z.enum([
  "CODING",
  "ARCHITECTURE",
  "SECURITY",
  "DATA_ACCESS",
]);

export const StandardSnippetReferenceSchema = z
  .string()
  .regex(/^\[standard:[^\]\r\n]+\]$/, "Expected a retrieved standard snippet reference.");

export const StandardViolationSchema = z
  .object({
    areas: z.array(StandardViolationAreaSchema).min(1).max(4),
    references: z.array(StandardSnippetReferenceSchema).min(1).max(10),
  })
  .strict();

export const MAXIMUM_TITLE_CHARACTERS = 200;
export const MAXIMUM_TEXT_CHARACTERS = 4_000;
const MAXIMUM_PATH_CHARACTERS = 1_000;

const DiffSideSchema = z.enum(["LEFT", "RIGHT"]).nullable();
const LineNumberSchema = z.number().int().positive().nullable();

export const AIReviewFindingSchema = z
  .object({
    category: FindingCategorySchema.default("MAINTAINABILITY"),
    confidence: z.number().min(0).max(1).default(0.5),
    endLine: LineNumberSchema.default(null),
    path: z.string().min(1).max(MAXIMUM_PATH_CHARACTERS).default("<repository>"),
    rationale: z.string().min(1).max(MAXIMUM_TEXT_CHARACTERS).default("No rationale was supplied."),
    recommendation: z.string().min(1).max(MAXIMUM_TEXT_CHARACTERS),
    severity: FindingSeveritySchema,
    side: DiffSideSchema.default(null).describe(
      "Set exactly when startLine and endLine are both set; otherwise null.",
    ),
    startLine: LineNumberSchema.default(null),
    standardViolation: StandardViolationSchema.nullable().default(null),
    title: z.string().min(1).max(MAXIMUM_TITLE_CHARACTERS),
  })
  .strict()
  .superRefine((finding, context) => {
    const hasStartLine = finding.startLine !== null;
    const hasEndLine = finding.endLine !== null;

    if (hasStartLine !== hasEndLine) {
      context.addIssue({
        code: "custom",
        message: "startLine and endLine must both be set or both be null.",
      });
    }

    if (hasStartLine && finding.endLine !== null && finding.startLine !== null) {
      if (finding.endLine < finding.startLine) {
        context.addIssue({
          code: "custom",
          message: "endLine must not precede startLine.",
        });
      }
    }

    if (hasStartLine !== (finding.side !== null)) {
      context.addIssue({
        code: "custom",
        message: "side must be set exactly when line coordinates are set.",
      });
    }
  });

export const AIReviewRecommendationSchema = z
  .object({
    detail: z.string().min(1).max(MAXIMUM_TEXT_CHARACTERS),
    priority: FindingSeveritySchema,
    relatedPaths: z.array(z.string().min(1).max(MAXIMUM_PATH_CHARACTERS)).max(20),
    title: z.string().min(1).max(MAXIMUM_TITLE_CHARACTERS),
  })
  .strict();

export const AIReviewResponseSchema = z
  .object({
    findings: z.array(AIReviewFindingSchema).max(100),
    recommendations: z.array(AIReviewRecommendationSchema).max(20),
    summary: z.string().min(1).max(MAXIMUM_TEXT_CHARACTERS),
  })
  .strict();

export type FindingCategory = z.infer<typeof FindingCategorySchema>;
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;
export type StandardViolationArea = z.infer<typeof StandardViolationAreaSchema>;
export type StandardViolation = z.infer<typeof StandardViolationSchema>;
export type AIReviewFinding = z.infer<typeof AIReviewFindingSchema>;
export type AIReviewRecommendation = z.infer<typeof AIReviewRecommendationSchema>;
export interface RetrievedStandardSource {
  chunkIndex: number;
  contentSha: string;
  path: string;
  reference: string;
  similarity: number;
}

export interface RetrievedStandardsContext {
  snippets: string[];
  sources: RetrievedStandardSource[];
}

export type AIReviewResult = z.infer<typeof AIReviewResponseSchema> & {
  sourceProvenance?: RetrievedStandardSource[];
};

export interface ReviewCoverage {
  /** Files that size limits kept from being reviewed in full. */
  incompletePaths: string[];
  modelCalls: number;
  /** Lockfiles, generated files and the like, which are never sent to the model. */
  skippedPaths: string[];
}

export type AnalyzedDiff = AIReviewResult & { coverage: ReviewCoverage };

export interface AnalyzeDiffRequest {
  diff: string;
  pullRequest: {
    baseRef: string;
    headSha: string;
    number: number;
    repository: string;
  };
  ragContext?: {
    branch: string;
    repositoryId: string;
  };
  ragSourceProvenance?: RetrievedStandardSource[];
  repositoryStandards?: string[];
}

export interface StructuredReviewModelRequest {
  model: string;
  systemPrompt: string;
  userPrompt: string;
}

export interface StructuredReviewModel {
  complete(request: StructuredReviewModelRequest): Promise<string>;
}

export interface AIReviewContextProvider {
  getStandards(
    request: AnalyzeDiffRequest,
  ): Promise<RetrievedStandardsContext | string[]>;
}

export interface PrismaFindingDraft {
  category: FindingCategory;
  confidence: number;
  endLine: number | null;
  evidence: {
    source: AIReviewProvider;
    citedStandards?: RetrievedStandardSource[];
    standardViolation?: StandardViolation;
  };
  path: string;
  rationale: string;
  severity: FindingSeverity;
  side: "LEFT" | "RIGHT" | null;
  startLine: number | null;
  status: "PENDING";
  suggestedFix: string;
  title: string;
}

export function toPrismaFindingDraft(
  finding: AIReviewFinding,
  source: AIReviewProvider,
): PrismaFindingDraft {
  return {
    category: finding.category,
    confidence: finding.confidence,
    endLine: finding.endLine,
    evidence:
      finding.standardViolation === null
        ? { source }
        : {
            source,
            standardViolation: finding.standardViolation,
          },
    path: finding.path,
    rationale: finding.rationale,
    severity: finding.severity,
    side: finding.side,
    startLine: finding.startLine,
    status: "PENDING",
    suggestedFix: finding.recommendation,
    title: finding.title,
  };
}
