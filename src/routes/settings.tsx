import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/settings/settings-page";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings · PROJECT 2027" }] }),
  component: SettingsPage,
});
