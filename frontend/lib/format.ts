import type { ActionType } from "./types";

const ACTION_LABELS: Record<ActionType, string> = {
  like: "Like",
  skip: "Skip",
  not_interested: "Not interested",
};

export function formatAction(action: ActionType): string {
  return ACTION_LABELS[action];
}

// "+2" for gains, "-0.5" for losses, "0" for no change.
export function formatSigned(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

export function signClass(value: number): string {
  if (value > 0) return "text-green-400";
  if (value < 0) return "text-red-400";
  return "text-neutral-500";
}
