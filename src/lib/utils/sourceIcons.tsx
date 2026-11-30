import { LinkIcon, FileIcon, NoteIcon } from "@/components/icons";
import type { SourceType } from "@/interfaces";

export function getSourceIcon(sourceType: SourceType) {
  switch (sourceType) {
    case "File":
      return <FileIcon />;
    case "Text":
      return <NoteIcon />;
    case "Website":
      return <LinkIcon />;
  }
}
