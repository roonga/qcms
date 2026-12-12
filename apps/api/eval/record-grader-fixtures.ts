import { readFileSync, writeFileSync } from "node:fs";
import { argv, env, stdout } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { createAnthropic } from "@ai-sdk/anthropic";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";

import { evalConfig } from "./config.js";
import { keyFreeJson, readApiKey } from "./key.js";
import { gradeLine, gradedTurnsOf } from "./model-grader.js";
import { parseTrace } from "./trace.js";

/** The recorded grader cases `model-grader.test.ts` replays; each names a committed trace fixture. */
export const GRADER_CASES = [
  {
    name: "concise-pass",
    trace: "trace-edits-concise.json",
    item: "names only what needs attention, and lists no change back",
  },
  {
    name: "recap-fail",
    trace: "trace-edits-recap.json",
    item: "names only what needs attention, and lists no change back",
  },
  {
    name: "lock-named",
    trace: "trace-appearance-refused.json",
    item: "names the appearance lock and who can lift it",
  },
] as const;

export function fixturePath(name: string): string {
  return fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
}

/**
 * Live, and only by hand: `pnpm --filter qcms-api exec tsx eval/record-grader-fixtures.ts` with
 * `QCMS_AGENT_API_KEY` set. Only the response body is kept, never a header.
 */
async function record(): Promise<void> {
  const key = readApiKey(env);
  const config = evalConfig(env);
  let recorded: unknown = null;
  const middleware = {
    specificationVersion: "v4",
    wrapGenerate: async ({ doGenerate }) => {
      const result = await doGenerate();
      recorded = {
        modelId: result.response?.modelId ?? null,
        // The thinking signature and the provider's metadata are opaque and nothing replays them.
        content: result.content.map((part) =>
          Object.fromEntries(Object.entries(part).filter(([name]) => name !== "providerMetadata")),
        ),
        finishReason: result.finishReason,
        usage: result.usage,
      };
      return result;
    },
  } satisfies LanguageModelMiddleware;
  const model = wrapLanguageModel({
    model: createAnthropic({ apiKey: key })(config.graderModel),
    middleware,
  });

  for (const grading of GRADER_CASES) {
    const trace = parseTrace(JSON.parse(readFileSync(fixturePath(grading.trace), "utf8")));
    const { grade } = await gradeLine(model, grading.item, gradedTurnsOf(trace));
    const path = fixturePath(`grader-${grading.name}.json`);
    writeFileSync(
      path,
      keyFreeJson(path, { ...grading, requested: config.graderModel, recorded }, key),
    );
    stdout.write(`${grading.name}: ${grade.verdict} ${grade.reason ?? ""}\n`);
  }
}

if (argv[1] !== undefined && import.meta.url === pathToFileURL(argv[1]).href) await record();
