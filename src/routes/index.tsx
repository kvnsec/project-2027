import { createFileRoute } from "@tanstack/react-router";
import { CommandPage } from "@/components/command/command-page";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { edit?: string } => {
    const edit = typeof search.edit === "string" ? search.edit.slice(0, 140) : "";
    if (!/^(task|event):[A-Za-z0-9-]{1,80}$/.test(edit)) return {};
    return { edit };
  },
  head: () => ({ meta: [{ title: "Command · PROJECT 2027" }] }),
  component: CommandPage,
});
