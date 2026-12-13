// Bước nhỏ của nhiệm vụ tuần (FR-WEEK-03): mỗi dòng một bước, bước xong có `[x] ` ở đầu.
export interface Step {
  text: string;
  done: boolean;
}

export function parseSteps(lines: string[]): Step[] {
  return lines.map((line) => {
    const m = /^\[([xX ])\] ?(.*)$/.exec(line);
    return m ? { text: m[2], done: m[1] !== ' ' } : { text: line, done: false };
  });
}

export function formatSteps(steps: Step[]): string[] {
  return steps.map((s) => (s.done ? `[x] ${s.text}` : s.text));
}
