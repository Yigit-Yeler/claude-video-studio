import type { MediaItem } from "@/lib/media-types";

const KIND_LABELS: Partial<Record<MediaItem["kind"], string>> = { sources: "Kaynak", broll: "B-roll", references: "Referans" };
const KIND_COLORS: Partial<Record<MediaItem["kind"], string>> = { sources: "violet", broll: "orange", references: "cyan" };

export const kindLabel = (kind: MediaItem["kind"]) => KIND_LABELS[kind] ?? kind;
export const kindColor = (kind: MediaItem["kind"]) => KIND_COLORS[kind] ?? "gray";
