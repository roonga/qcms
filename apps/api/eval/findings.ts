export interface EvalFinding {
  readonly check: string;
  readonly severity: "fail" | "warn";
  readonly text: string;
  readonly evidence: string;
}

export function failures(findings: readonly EvalFinding[]): EvalFinding[] {
  return findings.filter((finding) => finding.severity === "fail");
}

export function fail(check: string, text: string, evidence: string): EvalFinding {
  return { check, severity: "fail", text, evidence };
}

/** The window around an offence, so a finding carries its own evidence. */
export function quote(text: string, index: number): string {
  const from = Math.max(0, index - 40);
  return `${from > 0 ? "..." : ""}${text
    .slice(from, index + 60)
    .replace(/\s+/gu, " ")
    .trim()}...`;
}
