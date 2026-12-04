import { Badge, Group, List, Radio, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import type { AnalysisMode } from "@/lib/style-skill";

type ModeInfo = {
  title: string;
  similarity: string;
  duration: string;
  color: string;
  features: string[];
  footer: string;
};

export const ANALYSIS_MODE_INFO: Record<AnalysisMode, ModeInfo> = {
  standard: {
    title: "Normal analiz",
    similarity: "Tahmini benzerlik %80–85",
    duration: "Yaklaşık 3–8 dakika",
    color: "violet",
    features: [
      "Sahne kesmelerini bulur, her kesmenin öncesini ve sonrasını kare kare inceler",
      "Altyazı ve geçiş animasyonlarını ardışık karelerle çözer",
      "Renkleri piksel piksel ölçer, yazı ve kenar boşluklarını sayıyla yazar",
      "Konuşmayı kelime zamanlarıyla yazıya döker, altyazı zamanlamasını ölçer",
      "Temsilci kareleri skill'le saklar; video üretilirken ajan bunlara bakar",
    ],
    footer: "Çoğu tarz için yeterli, çıktı iyi olur.",
  },
  detailed: {
    title: "Detaylı analiz",
    similarity: "Hedef %90 ve üzeri",
    duration: "Yaklaşık 15–40 dakika · aboneliğinden daha çok harcar",
    color: "orange",
    features: [
      "Normal analizdeki her şey",
      "Yazdığı kılavuzla deneme üretir, referansla yan yana karşılaştırır ve farkları düzeltir (3 tura kadar)",
      "Videoya ek olarak ekran görüntüsü de yükleyebilirsin",
      "Analizi yapacak modeli ve efor seviyesini sen seçersin",
      "Altyazı için en yakın Google Fonts yazı tipini belirler",
    ],
    footer: "Bir tarzı birebir kopyalamak istiyorsan bunu seç.",
  },
};

/** Normal / detaylı analiz seçimi: her kartta tahmini benzerlik, süre ve neler yapıldığı yazar. */
export function AnalysisModePicker({ value, onChange }: { value: AnalysisMode; onChange: (mode: AnalysisMode) => void }) {
  return (
    <Radio.Group value={value} onChange={(next) => onChange(next as AnalysisMode)} label="Analiz türü">
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" mt={6}>
        {(Object.keys(ANALYSIS_MODE_INFO) as AnalysisMode[]).map((mode) => {
          const info = ANALYSIS_MODE_INFO[mode];
          return (
            <Radio.Card key={mode} value={mode} radius="md" p="md" withBorder style={{ height: "100%" }}>
              <Stack gap={8}>
                <Group justify="space-between" wrap="nowrap">
                  <Group gap="xs" wrap="nowrap">
                    <Radio.Indicator />
                    <Text fw={700}>{info.title}</Text>
                  </Group>
                  <Badge variant="light" color={info.color}>
                    {info.similarity}
                  </Badge>
                </Group>
                <Text size="xs" c="dimmed">
                  {info.duration}
                </Text>
                <List size="sm" spacing={4} icon={<IconCheck size={14} color={`var(--mantine-color-${info.color}-5)`} />}>
                  {info.features.map((feature) => (
                    <List.Item key={feature}>{feature}</List.Item>
                  ))}
                </List>
                <Text size="sm" fw={500}>
                  {info.footer}
                </Text>
              </Stack>
            </Radio.Card>
          );
        })}
      </SimpleGrid>
    </Radio.Group>
  );
}
