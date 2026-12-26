import type {
  ConversationStatus,
  JobStatus,
  JobType,
  NotificationTarget,
  NotificationTargetKind,
} from "@/interfaces";

const TARGET_KINDS: readonly NotificationTargetKind[] = ["tool", "source", "conversation"];
const JOB_TYPES: readonly JobType[] = ["MIND_MAP", "STUDY_GUIDE", "FLASHCARDS", "QUESTIONNAIRE"];
const TOOL_COMPLETION_GRACE_MS = 60_000;
const SOURCE_CREATED_RECENCY_MS = 15 * 60_000;

const TOOL_LABELS: Record<JobType, string> = {
  MIND_MAP: "Mind map",
  STUDY_GUIDE: "Study guide",
  FLASHCARDS: "Flashcards",
  QUESTIONNAIRE: "Questionnaire",
};

export function isJobType(value: unknown): value is JobType {
  return typeof value === "string" && JOB_TYPES.includes(value as JobType);
}

export function getToolNotificationLabel(type?: JobType): string {
  return type ? TOOL_LABELS[type] : "Study tool";
}

export function isNotificationTarget(value: unknown): value is NotificationTarget {
  if (!value || typeof value !== "object") return false;
  const target = value as Record<string, unknown>;
  return (
    typeof target.kind === "string" &&
    TARGET_KINDS.includes(target.kind as NotificationTargetKind) &&
    typeof target.notebookId === "string" &&
    Boolean(target.notebookId) &&
    typeof target.id === "string" &&
    Boolean(target.id) &&
    (target.label === undefined || typeof target.label === "string") &&
    (target.toolType === undefined || isJobType(target.toolType))
  );
}

export function buildNotificationRoute(target: NotificationTarget): string {
  const params = new URLSearchParams({
    open: target.kind,
    item: target.id,
  });
  if (target.label) params.set("title", target.label);
  if (target.toolType) params.set("type", target.toolType);
  return `/notebook/${encodeURIComponent(target.notebookId)}?${params.toString()}`;
}

export function createNativeNotificationId(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return (values[0] % 2_147_483_646) + 1;
  }
  return Math.floor(Math.random() * 2_147_483_646) + 1;
}

export function shouldNotifyToolStatus(
  previousStatus: JobStatus | undefined,
  nextStatus: JobStatus,
  timestamp: string | null | undefined,
  now = Date.now(),
): boolean {
  if (nextStatus !== "COMPLETED" && nextStatus !== "FAILED") return false;
  if (previousStatus === nextStatus) return false;
  if (previousStatus !== undefined) return true;

  const parsed = timestamp ? Date.parse(timestamp) : NaN;
  return Number.isFinite(parsed) && Math.abs(now - parsed) <= TOOL_COMPLETION_GRACE_MS;
}

export function shouldNotifySourceStatus(
  previousStatus: string | undefined,
  status: string,
  error?: string,
): boolean {
  if (status === "FAILED" || Boolean(error?.trim())) return true;
  return status === "READY" && previousStatus !== "READY";
}

export function isRecentSourceCreatedAt(
  createdAt: string | Date | undefined | null,
  now = Date.now(),
): boolean {
  if (!createdAt) return false;
  const timestamp = createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  if (!Number.isFinite(timestamp)) return false;
  const age = now - timestamp;
  return age >= -60_000 && age <= SOURCE_CREATED_RECENCY_MS;
}

export function shouldNotifyConversationStatus(
  previousStatus: ConversationStatus | undefined,
  previousUnseen: boolean | undefined,
  nextStatus: ConversationStatus,
  hasUnseenReply?: boolean,
): boolean {
  if (nextStatus === "GENERATING") return false;
  if (previousStatus === "GENERATING") return true;
  return hasUnseenReply === true && previousUnseen !== true;
}
