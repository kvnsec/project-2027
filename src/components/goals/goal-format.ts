import { format } from "date-fns";
import { parseISODate } from "@/lib/data/time";

/** Display label for a goal date (`YYYY-MM-DD`). */
export function formatGoalDate(iso: string): string {
  return format(parseISODate(iso), "d MMM yyyy");
}
