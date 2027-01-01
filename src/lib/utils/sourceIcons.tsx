import { FileIcon } from "@/components/icons/FileIcon";
import { LinkIcon } from "@/components/icons/LinkIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";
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
