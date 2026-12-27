import { z } from "zod";

export const DOMAIN_IDS = [
  "academics",
  "career",
  "projects",
  "swimming",
  "fitness",
  "faith",
  "languages",
  "goals",
  "personal",
] as const;

export const GOAL_AREAS = ["academics", "career", "swimming", "fitness", "faith", "personal"] as const;

export const DomainSchema = z.enum(DOMAIN_IDS);
export const GoalAreaSchema = z.enum(GOAL_AREAS);
export const PrioritySchema = z.enum(["low", "medium", "high"]);
export const TaskStatusSchema = z.enum(["open", "done"]);
export const ThemeSchema = z.enum(["light", "dark", "system"]);

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const TaskSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(140),
  notes: z.string().max(2000),
  label: z.string().max(40),
  domain: DomainSchema,
  priority: PrioritySchema,
  status: TaskStatusSchema,
  durationMin: z.number().int().min(5).max(480).nullable(),
  dueDate: DateSchema.nullable(),
  sample: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const EventSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(140),
  notes: z.string().max(2000),
  location: z.string().max(80),
  domain: DomainSchema,
  date: DateSchema,
  startMin: z.number().int().min(0).max(1439),
  endMin: z.number().int().min(1).max(1440),
  sample: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const GoalSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(140),
  area: GoalAreaSchema,
  current: z.number().int().min(0).max(10000),
  target: z.number().int().min(1).max(10000),
  unit: z.string().min(1).max(24),
  sample: z.boolean(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

export const FocusSchema = z.object({
  taskId: z.string().min(1).max(80).nullable(),
  durationMin: z.union([z.literal(15), z.literal(25), z.literal(50)]),
  remainingSec: z.number().int().min(0).max(50 * 60),
  running: z.boolean(),
  endsAt: z.number().int().nullable(),
  finished: z.boolean(),
});

export const SettingsSchema = z.object({
  displayName: z.string().max(40),
  note: z.string().max(160),
  theme: ThemeSchema,
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  sidebarCollapsed: z.boolean(),
  focus: FocusSchema,
});

export type DomainId = z.infer<typeof DomainSchema>;
export type GoalArea = z.infer<typeof GoalAreaSchema>;
export type Priority = z.infer<typeof PrioritySchema>;
export type TaskStatus = z.infer<typeof TaskStatusSchema>;
export type ThemePref = z.infer<typeof ThemeSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type CalendarEvent = z.infer<typeof EventSchema>;
export type Goal = z.infer<typeof GoalSchema>;
export type FocusState = z.infer<typeof FocusSchema>;
export type Settings = z.infer<typeof SettingsSchema>;

export type WorkspaceSnapshot = {
  tasks: Task[];
  events: CalendarEvent[];
  goals: Goal[];
  settings: Settings;
};

export const DEFAULT_FOCUS: FocusState = {
  taskId: null,
  durationMin: 25,
  remainingSec: 25 * 60,
  running: false,
  endsAt: null,
  finished: false,
};

export const DEFAULT_SETTINGS: Settings = {
  displayName: "",
  note: "",
  theme: "system",
  weekStartsOn: 1,
  sidebarCollapsed: false,
  focus: DEFAULT_FOCUS,
};

export const GOAL_AREA_LABEL: Record<GoalArea, string> = {
  academics: "Academics",
  career: "Career",
  swimming: "Swimming",
  fitness: "Fitness",
  faith: "Faith",
  personal: "Personal development",
};

export const BACKUP_APP = "project-2027";
export const BACKUP_VERSION = 3;
