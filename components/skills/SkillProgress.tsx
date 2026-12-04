"use client";

import { Badge, Group, Loader, Paper, Stack, Text } from "@mantine/core";
import { useNow } from "@/hooks/useNow";
import type { SkillJob } from "@/lib/client/skills";
import { formatElapsed } from "@/lib/format";
import { ANALYSIS_MODE_INFO } from "./AnalysisModePicker";

/** Analiz sürerken o anki adım ve geçen süre. */
export function SkillProgress({ job }: { job: SkillJob }) {
  const now = useNow(true);
  const info = ANALYSIS_MODE_INFO[job.mode ?? "standard"];

  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap={6}>
        <Group justify="space-between">
          <Group gap="xs">
            <Loader size="xs" color={info.color} />
            <Text fw={600}>{info.title} sürüyor</Text>
            {job.modelName ? (
              <Badge variant="light" color="gray">
                {job.modelName}
              </Badge>
            ) : null}
          </Group>
          <Text size="sm" c="dimmed">
            Geçen süre: {formatElapsed(now - Date.parse(job.startedAt))}
          </Text>
        </Group>
        <Text size="sm">{job.stage ?? "Hazırlanıyor"}…</Text>
        <Text size="xs" c="dimmed">
          {info.duration}. Bu sayfayı kapatma; analiz arka planda sürer ama sonucu burada görürsün.
        </Text>
      </Stack>
    </Paper>
  );
}
