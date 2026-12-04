"use client";

import { Button, Checkbox, Group, List, Paper, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { IconPhoto, IconWand } from "@tabler/icons-react";
import { useState } from "react";
import { UploadButton } from "@/components/common/UploadButton";
import { useClaudeModels } from "@/hooks/useClaudeModels";
import type { SkillRequest } from "@/lib/client/skills";
import { formatBytes } from "@/lib/format";
import type { AnalysisMode } from "@/lib/style-skill";
import { ANALYSIS_MODE_INFO, AnalysisModePicker } from "./AnalysisModePicker";

const MAX_VIDEOS = 8;
const MAX_IMAGES = 12;
const SKILL_VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime,.mkv";
const SKILL_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";

const STRICT_HELP = {
  on: "Açık: skill bağlayıcı bir kılavuz olur. Ajan videoyu yalnızca bu tarzla editler, kılavuzda olmayan efekt, geçiş veya ses eklemez.",
  off: "Kapalı: skill yine üretilir ama ajan ondan yalnızca esinlenir; kendi yaratıcı kararlarıyla birleştirir.",
};

/** Aynı dosya iki kez seçilirse bir kez eklenir; liste en fazla `max` olur. */
function addFiles(current: File[], picked: File[], max: number): File[] {
  const fresh = picked.filter((file) => !current.some((item) => item.name === file.name && item.size === file.size));
  return [...current, ...fresh].slice(0, max);
}

type FilePickerProps = {
  files: File[];
  onChange: (files: File[]) => void;
  max: number;
  accept: string;
  emptyLabel: string;
  addLabel: string;
  pickLabel: string;
  hint: string;
  icon?: React.ReactNode;
};

/** Seçilen dosyaların listesi ve ekleme butonu. */
function FilePicker({ files, onChange, max, accept, emptyLabel, addLabel, pickLabel, hint, icon }: FilePickerProps) {
  return (
    <Stack gap="xs">
      <Group>
        <UploadButton multiple accept={accept} icon={icon} disabled={files.length >= max} onFiles={(picked) => onChange(addFiles(files, picked, max))}>
          {files.length ? addLabel : pickLabel}
        </UploadButton>
        <Text size="sm" c="dimmed">
          {files.length}/{max} · {hint}
        </Text>
      </Group>
      {files.length > 0 ? (
        <List spacing="xs">
          {files.map((file, index) => (
            <List.Item key={`${file.name}-${index}`}>
              <Group gap="sm">
                <Text size="sm">
                  {file.name} · {formatBytes(file.size)}
                </Text>
                <Button size="compact-xs" variant="subtle" color="red" onClick={() => onChange(files.filter((_, itemIndex) => itemIndex !== index))}>
                  Çıkar
                </Button>
              </Group>
            </List.Item>
          ))}
        </List>
      ) : (
        <Text size="sm" c="dimmed">
          {emptyLabel}
        </Text>
      )}
    </Stack>
  );
}

type SkillFormProps = {
  canSubmit: boolean;
  busy: boolean;
  onSubmit: (request: SkillRequest) => void;
};

export function SkillForm({ canSubmit, busy, onSubmit }: SkillFormProps) {
  const [mode, setMode] = useState<AnalysisMode>("standard");
  const [videos, setVideos] = useState<File[]>([]);
  const [images, setImages] = useState<File[]>([]);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [strict, setStrict] = useState(true);
  const [pickedModel, setModel] = useState<string | null>(null);
  const [pickedEffort, setEffort] = useState<string | null>(null);
  const catalog = useClaudeModels();

  const detailed = mode === "detailed";
  const model = pickedModel && catalog.models.some((item) => item.id === pickedModel) ? pickedModel : catalog.preferred;
  const effort = pickedEffort ?? catalog.preferredEffort ?? "high";
  const hasReference = videos.length > 0 || (detailed && images.length > 0);
  const valid = canSubmit && hasReference && name.trim().length > 0;

  return (
    <Paper withBorder p="lg" radius="md">
      <Stack gap="md">
        <AnalysisModePicker value={mode} onChange={setMode} />

        <FilePicker
          files={videos}
          onChange={setVideos}
          max={MAX_VIDEOS}
          accept={SKILL_VIDEO_ACCEPT}
          pickLabel="Videoları seç"
          addLabel="Video ekle"
          emptyLabel="Henüz video seçilmedi."
          hint="Aynı anda birden fazla seçebilir veya tekrar tıklayıp ekleyebilirsin. Her biri en fazla 150 MB."
        />

        {detailed ? (
          <FilePicker
            files={images}
            onChange={setImages}
            max={MAX_IMAGES}
            accept={SKILL_IMAGE_ACCEPT}
            icon={<IconPhoto size={16} />}
            pickLabel="Ekran görüntüsü seç"
            addLabel="Ekran görüntüsü ekle"
            emptyLabel="İsteğe bağlı: tarzın net göründüğü ekran görüntüleri (yazı tipi, renk ve yerleşim için çok değerli)."
            hint="PNG, JPG veya WEBP, her biri en fazla 20 MB."
          />
        ) : null}

        {detailed ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <Select
              label="Analiz modeli"
              description="En güçlü model en iyi sonucu verir."
              placeholder={catalog.error ? "Önce Claude'a bağlan" : "Model seç"}
              data={catalog.models.map((item) => ({ value: item.id, label: item.label }))}
              value={model}
              onChange={setModel}
              allowDeselect={false}
            />
            <Select
              label="Efor"
              description="Yüksek efor daha dikkatli inceler, daha çok harcar."
              data={catalog.efforts.map((item) => ({ value: item.id, label: item.label }))}
              value={effort}
              onChange={setEffort}
              allowDeselect={false}
            />
          </SimpleGrid>
        ) : null}

        <TextInput
          label="Skill adı"
          description="Bu isim stüdyoda ve skill listesinde görünür."
          placeholder="Örneğin: Sert kesim altyazı"
          required
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <Textarea
          label="Prompt"
          description="İsteğe bağlı. Örneğin: altyazılar hep altta, geçişler sert, yazı kalın olsun."
          placeholder="Boş bırakırsan yalnızca referanslardaki ortak tarz kullanılır."
          minRows={3}
          value={prompt}
          onChange={(event) => setPrompt(event.currentTarget.value)}
        />
        <Checkbox
          label="Video üretilirken bu skill'e tamamen bağlı kalınsın"
          description={strict ? STRICT_HELP.on : STRICT_HELP.off}
          checked={strict}
          onChange={(event) => setStrict(event.currentTarget.checked)}
        />
        {detailed && videos.length === 0 && images.length > 0 ? (
          <Text size="sm" c="yellow">
            Yalnızca ekran görüntüsü yükledin: deneme ve karşılaştırma için en az bir video gerekir, bu adım atlanır.
          </Text>
        ) : null}
        <Button
          leftSection={<IconWand size={16} />}
          color={ANALYSIS_MODE_INFO[mode].color}
          loading={busy}
          disabled={!valid}
          onClick={() => onSubmit({ name, prompt, strict, mode, videos, images: detailed ? images : [], model: detailed ? model : null, effort: detailed ? effort : null })}
        >
          {detailed ? "Detaylı analizi başlat" : "Tarzı çıkar ve skill yaz"}
        </Button>
      </Stack>
    </Paper>
  );
}
