import { Alert, Badge, Button, Group, Paper, Progress, Stack, Text, Title } from "@mantine/core";
import Link from "next/link";
import type { StyleSkillSpec } from "@/lib/style-skill";
import { ANALYSIS_MODE_INFO } from "./AnalysisModePicker";

function scoreColor(score: number): string {
  if (score >= 90) return "teal";
  if (score >= 75) return "yellow";
  return "orange";
}

export function SkillResult({ skill, modelName }: { skill: StyleSkillSpec; modelName: string | null }) {
  const mode = ANALYSIS_MODE_INFO[skill.analysisMode ?? "standard"];
  const { verification } = skill;

  return (
    <Paper withBorder p="lg" radius="md">
      <Stack gap="sm">
        <Group gap="sm">
          <Title order={3}>{skill.name}</Title>
          <Badge variant="light" color={skill.strict ? "violet" : "gray"}>
            {skill.strict ? "Bağlayıcı" : "Esinlenme"}
          </Badge>
          <Badge variant="light" color={mode.color}>
            {mode.title}
          </Badge>
          {skill.style.googleFont ? (
            <Badge variant="outline" color="gray">
              Yazı tipi: {skill.style.googleFont}
            </Badge>
          ) : null}
        </Group>
        <Text>{skill.summary}</Text>
        <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
          {skill.analysis}
        </Text>

        {verification ? (
          <Alert color={scoreColor(verification.score)} variant="light" title={`Deneme ile karşılaştırma: %${verification.score} benzerlik (${verification.rounds} tur)`}>
            <Stack gap={6}>
              <Progress value={verification.score} color={scoreColor(verification.score)} />
              {verification.notes ? <Text size="sm">{verification.notes}</Text> : null}
              <Text size="xs" c="dimmed">
                Puan, ajanın deneme kareleriyle referans karelerini karşılaştırarak verdiği tahmindir.
              </Text>
            </Stack>
          </Alert>
        ) : null}

        <Text size="sm">Kullanılan model: {modelName ?? "bildirilmedi"}</Text>
        <Text size="sm" c="dimmed">
          {skill.frames?.length ? `${skill.frames.length} referans karesi skill'le saklandı; video üretilirken ajan bunlara bakacak. ` : ""}
          Dosya: data/generated-skills/{skill.id}.md
        </Text>
        <Button component={Link} href="/" variant="light">
          Stüdyoda kullan
        </Button>
      </Stack>
    </Paper>
  );
}
