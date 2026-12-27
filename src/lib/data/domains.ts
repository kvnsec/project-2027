import type { DomainId } from "@/lib/data/types";

export const LANGUAGE_NAMES = ["Arabic", "French", "Hindi", "Spanish"] as const;

export type DomainPage = {
  id: Exclude<DomainId, "personal">;
  label: string;
  path:
    | "/academics"
    | "/career"
    | "/projects"
    | "/swimming"
    | "/fitness"
    | "/faith"
    | "/languages"
    | "/goals";
  blurb: string;
};

export const DOMAIN_PAGES: DomainPage[] = [
  {
    id: "academics",
    label: "Academics",
    path: "/academics",
    blurb: "School blocks and study tasks live here. Subjects, chapters, exams, and marks come in a later phase.",
  },
  {
    id: "career",
    label: "Career",
    path: "/career",
    blurb: "Courses and focused work stay on this list. Certifications, applications, and GitHub tracking come later.",
  },
  {
    id: "projects",
    label: "Projects",
    path: "/projects",
    blurb: "Capture the next piece of work. Milestones and project notes come later.",
  },
  {
    id: "swimming",
    label: "Swimming",
    path: "/swimming",
    blurb: "Pool time stays on the calendar. Sets, personal bests, and meets come later.",
  },
  {
    id: "fitness",
    label: "Fitness",
    path: "/fitness",
    blurb: "Training blocks stay on the calendar. Exercise logs and recovery come later.",
  },
  {
    id: "faith",
    label: "Faith",
    path: "/faith",
    blurb: "Reading and prayer can be tracked as tasks. Study plans come later.",
  },
  {
    id: "languages",
    label: "Languages",
    path: "/languages",
    blurb: "Arabic, French, Hindi, and Spanish practice. Lesson history comes later.",
  },
  {
    id: "goals",
    label: "Goals",
    path: "/goals",
    blurb: "Goals with milestones, dates and progress live here. Tasks that move a goal stay on the list below.",
  },
];

export const AREA_OPTIONS: { id: DomainId; label: string }[] = [
  ...DOMAIN_PAGES.map((page) => ({ id: page.id, label: page.label })),
  { id: "personal", label: "Personal" },
];

export function domainLabel(id: DomainId): string {
  return AREA_OPTIONS.find((area) => area.id === id)?.label ?? "Personal";
}

export function domainPage(id: DomainId): DomainPage | undefined {
  return DOMAIN_PAGES.find((page) => page.id === id);
}
