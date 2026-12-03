import { useEffect, useState } from "react";

import { RestartIcon, SlidersIcon } from "@/components/icons";
import { Alert, Button, Spinner } from "@/components/ui";
import { useGenerationJob } from "@/hooks";
import type {
  GenerationJob,
  GenerationRequestPayload,
  JobStatus,
  JobType,
  Source,
} from "@/interfaces";
import { getHttpErrorMessage } from "@/lib/utils";

import { ToolResultViewer } from "../ToolResultViewer";
import { CustomizeToolModal } from "./CustomizeToolModal";
import { TOOL_DEFINITIONS, getDefaultGenerationOptions } from "./toolConfig";

interface ToolResultTabProps {
  notebookId: string;
  jobId: string;
  toolType: JobType;
  title: string;
  sources?: Source[];
  selectedSourceIds?: string[];
  onClose: () => void;
  onTitleChange?: (title: string) => void;
  onStatusChange?: (jobId: string, status: JobStatus) => void;
  onOpenNewJob?: (job: GenerationJob) => void;
}

export function ToolResultTab({
  notebookId,
  jobId,
  toolType,
  title,
  sources = [],
  selectedSourceIds = [],
  onClose,
  onTitleChange,
  onStatusChange,
  onOpenNewJob,
}: ToolResultTabProps) {
  const {
    job,
    isChecking,
    isLoading,
    isFailed,
    result,
    error,
    fetchError,
    retryGeneration,
    createNewGeneration,
    renameGeneration,
    deleteGeneration,
    refetch,
  } = useGenerationJob(notebookId, jobId, {
    onUpdated: (updated) => {
      if (updated.title) {
        onTitleChange?.(updated.title);
      }
      onStatusChange?.(updated.id, updated.status);
    },
    onDeleted: () => {
      onClose();
    },
  });

  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [isSubmittingCustom, setIsSubmittingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const effectiveType = job?.type ?? toolType;
  const effectiveTitle = job?.title || title || TOOL_DEFINITIONS[effectiveType].title;
  const readySources = sources.filter((s) => s.status === "READY");

  useEffect(() => {
    if (job?.title && job.title !== title) {
      onTitleChange?.(job.title);
    }
  }, [job?.title, title, onTitleChange]);

  useEffect(() => {
    if (job?.id && job?.status) {
      onStatusChange?.(job.id, job.status);
    }
  }, [job?.id, job?.status, onStatusChange]);

  const handleCustomizeSubmit = async (payload: GenerationRequestPayload) => {
    setIsSubmittingCustom(true);
    setCustomError(null);
    try {
      const created = await createNewGeneration(payload);
      if (created) {
        setIsCustomizeOpen(false);
        onOpenNewJob?.(created);
      } else {
        setCustomError("Could not start generation. Please try again.");
      }
    } finally {
      setIsSubmittingCustom(false);
    }
  };

  const handleGenerateAnother = async () => {
    const created = await createNewGeneration({
      type: effectiveType,
      options:
        job?.options ??
        getDefaultGenerationOptions(effectiveType, selectedSourceIds, readySources.length),
    });
    if (created) {
      onOpenNewJob?.(created);
    }
  };

  if (isChecking) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Spinner size={28} />
      </div>
    );
  }

  if (!job && fetchError) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="flex w-full max-w-md flex-col items-start gap-3">
          <Alert
            variant="danger"
            message={
              fetchError.status === 404
                ? "This generation couldn't be found. It may have been deleted."
                : getHttpErrorMessage(fetchError.status)
            }
          />
          {fetchError.status !== 404 && (
            <Button
              variant="ghost"
              size="sm"
              icon={<RestartIcon className="size-4" />}
              onClick={() => void refetch(true)}
            >
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!job) {
    const toolDef = TOOL_DEFINITIONS[effectiveType];
    return (
      <>
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="mb-3 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
            <div className="size-10 text-blue-500 dark:text-blue-400">{toolDef.icon}</div>
          </div>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100">
            {toolDef.title}
          </h3>
          <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            {toolDef.description}
          </p>
          <Button
            icon={<SlidersIcon />}
            variant="primary"
            onClick={() => {
              setCustomError(null);
              setIsCustomizeOpen(true);
            }}
            disabled={isLoading || readySources.length === 0}
          >
            Configure &amp; generate {toolDef.title}
          </Button>
        </div>

        <CustomizeToolModal
          isOpen={isCustomizeOpen}
          toolType={effectiveType}
          sources={sources}
          defaultSelectedSourceIds={selectedSourceIds}
          isSubmitting={isSubmittingCustom}
          error={customError}
          onClose={() => {
            if (isSubmittingCustom) return;
            setIsCustomizeOpen(false);
            setCustomError(null);
          }}
          onGenerate={handleCustomizeSubmit}
        />
      </>
    );
  }

  return (
    <>
      <ToolResultViewer
        notebookId={notebookId}
        title={effectiveTitle}
        type={effectiveType}
        content={result ?? ""}
        options={job.options}
        viewerKey={`${job.id}:${job.completedAt ?? job.updatedAt ?? ""}`}
        isLoading={isLoading}
        isFailed={isFailed}
        errorMessage={job.errorMessage ?? error}
        onClose={onClose}
        onRetry={() => void retryGeneration()}
        onCustomize={() => {
          setCustomError(null);
          setIsCustomizeOpen(true);
        }}
        onGenerateAnother={() => void handleGenerateAnother()}
        onRename={async (nextTitle) => {
          const updated = await renameGeneration(nextTitle);
          if (updated?.title) {
            onTitleChange?.(updated.title);
          }
        }}
        onDelete={async () => {
          await deleteGeneration();
        }}
        className="h-full"
      />

      <CustomizeToolModal
        isOpen={isCustomizeOpen}
        toolType={effectiveType}
        sources={sources}
        defaultSelectedSourceIds={selectedSourceIds}
        initialOptions={job.options}
        isSubmitting={isSubmittingCustom}
        error={customError}
        onClose={() => {
          if (isSubmittingCustom) return;
          setIsCustomizeOpen(false);
          setCustomError(null);
        }}
        onGenerate={handleCustomizeSubmit}
      />
    </>
  );
}
