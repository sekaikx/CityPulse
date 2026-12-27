// Both ends enforce this small protocol. A response never carries computed facts or executable code.
export const actions = [
  "route",
  "access",
  "reports",
  "compare",
  "unsupported",
] as const;
export type Intent = {
  action: (typeof actions)[number];
  start: string;
  end: string;
  base: "clear" | "current";
  close: string[];
  reopen: string[];
  radius: number;
};
const keys = ["action", "start", "end", "base", "close", "reopen", "radius"];
export function label(x: unknown): x is string {
  return typeof x === "string" && x.length <= 100 && !/[\x00-\x1f<>]/.test(x);
}
export function names(x: unknown): x is string[] {
  return (
    Array.isArray(x) && x.length <= 6 && x.every((n) => label(n) && n.trim())
  );
}
export function parseIntent(input: unknown): Intent {
  const bad = () => {
    throw Error(
      "The model returned an incomplete request. Try naming the roads explicitly.",
    );
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) return bad();
  const x = input as Intent;
  if (
    Object.keys(x).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(x, k)) ||
    !actions.includes(x.action) ||
    !["current", "clear"].includes(x.base) ||
    !label(x.start) ||
    !label(x.end) ||
    !names(x.close) ||
    !names(x.reopen) ||
    !Number.isInteger(x.radius) ||
    x.radius < 10 ||
    x.radius > 5000 ||
    (x.action === "compare" && x.close.length < 2)
  )
    return bad();
  return x;
}
