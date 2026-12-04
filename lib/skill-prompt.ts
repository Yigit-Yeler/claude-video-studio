import type { ResearchResult } from "./skill-research";
import type { VerifyWorkspace } from "./skill-verify";
import { VT_PATH } from "./video-tools";

/** Skill ajanına verilen talimat. Normal ve detaylı analiz aynı temeli paylaşır; detaylı analiz deneme ve karşılaştırma ekler. */

const FONT_STACKS =
  'Arial, Helvetica, sans-serif | Impact, Haettenschweiler, sans-serif | Georgia, serif | "Courier New", monospace | "Segoe UI", sans-serif | "Trebuchet MS", sans-serif';

const GOOGLE_FONT_EXAMPLES =
  "Montserrat, Poppins, Inter, Bebas Neue, Anton, Oswald, Archivo Black, Bangers, Luckiest Guy, Rubik, Kanit, Lilita One, Titan One, Bungee, Outfit, Roboto, Open Sans, Nunito, Barlow, Permanent Marker";

/** Kılavuzun sabit başlıkları: her skill aynı yapıda, ölçülmüş değerlerle yazılır. */
function guideTemplate(strict: boolean): string {
  return [
    "## 1. Genel yapı ve ritim — sahne türleri, ortalama çekim süresi (sn), kesme sıklığı, kurgunun konuşmaya ya da müziğe göre mi aktığı",
    "## 2. Yerleşim — her öğenin konumu ekran oranı olarak (ör. altyazı merkezi alttan %22), güvenli kenar boşlukları",
    "## 3. Altyazı görünümü — Google Fonts adı, ağırlık, 1080x1920'de px boyut, harf aralığı, BÜYÜK/küçük harf, metin rengi (hex), dış çizgi (px + hex), gölge, arka plan kutusu (renk, köşe yarıçapı, iç boşluk), satır başına kelime, aynı anda kaç kelime, aktif kelime vurgusu (renk/ölçek/kutu)",
    "## 4. Altyazı animasyonu — giriş ve çıkış türü, süreleri 30 fps kare sayısıyla, ölçek/konum/opaklık değerleri, yay (spring) ya da yumuşatma, kelimenin sesten kaç kare önce/sonra göründüğü",
    "## 5. Diğer yazı ve grafikler — başlık kartları, emoji, ok, ikon, ilerleme çubuğu, logo: görünüm, konum, ne zaman ve ne kadar süre",
    "## 6. Kamera ve kadraj — zoom (yüzde ve kare süresi), pan, sarsıntı; hangi anlarda tetiklendiği",
    "## 7. Geçişler — türü, kare süresi, hangi kesmelerde kullanıldığı",
    "## 8. Renk ve görüntü — renk paleti (ölçülmüş hex değerleri), kontrast/doygunluk, vinyet, grenli doku, renk filtresi",
    "## 9. Ses — müzik karakteri ve temposu, ses efekti türleri, efektlerin tetiklendiği anlar (kesme, kelime, zoom), seviye",
    "## 10. Giriş ve kapanış — ilk 2 saniyede ne oluyor, video nasıl bitiyor",
    strict ? "## 11. Yasaklar — bu tarzda asla görülmeyen şeyler" : "## 11. Serbest bırakılanlar — ajanın kendi yorumunu katabileceği yerler",
    "## 12. Referans karelerini kullanma — skill'le saklanan karelerde hangi ayrıntılara bakılmalı",
  ].join("\n");
}

function verifySection(verify: VerifyWorkspace): string {
  const vt = `node "${VT_PATH}"`;
  return [
    "",
    "# Deneme ve karşılaştırma (detaylı analiz)",
    `Kılavuzun taslağını yazdıktan sonra onu gerçekten dene. Çalışma klasörü: \`${verify.directory}\` (Remotion projesi hazır).`,
    `- \`public/background.mp4\`: referansın ${verify.seconds} sn'lik kesiti, yazı ve grafikleri okunmasın diye bulanıklaştırıldı. Tarzı bunun üstüne kur.`,
    "- `public/reference.mp4`: aynı kesitin gerçek hâli. Yalnızca karşılaştırma içindir; Video.tsx'te kullanma.",
    "- **Arka plandaki çekimi (kişi, mekân, ürün, sahne) yeniden çizme**; o zaten bulanık arka planda var ve gerçek videoda kullanıcının kendi çekimi olacak. Yalnızca çekimin üstüne eklenen katmanları kur ve karşılaştır: altyazı, yazılar, grafikler, kartlar, renk filtresi, zoom ve kadraj hareketi, geçişler. Puanı da yalnızca bu katmanlara göre ver.",
    verify.hasWords
      ? "- `words.json`: bu kesitte söylenen kelimeler ve zamanları. Altyazıyı bu kelime ve zamanlarla yap."
      : "- Bu kesitte transkript yok; referans karelerinde gördüğün yazıları kullan.",
    `- Kompozisyon: 1080x1920, ${verify.fps} fps, ${verify.frames} kare. \`src/Root.tsx\`'i değiştirme; tarzı \`src/Video.tsx\` (ve gerekirse yeni dosyalar) içinde yaz.`,
    "- Yalnızca kurulu paketleri kullan: remotion, @remotion/google-fonts, @remotion/transitions, @remotion/shapes, @remotion/noise, @remotion/layout-utils, react. Her hareket useCurrentFrame()'den türesin.",
    "",
    "Döngü (en fazla 3 tur):",
    `1. Video.tsx'i yalnızca kılavuzdaki değerlere bakarak yaz (kılavuzda olmayan bir şeyi koda ekliyorsan önce kılavuza ekle).`,
    `2. Aynı 4–6 anı karşılaştır: deneme karesi \`${vt} still <kare> out/round-<n>/t-<kare>.png --scale 0.5\` (komutu çalışma klasöründen çalıştır), gerçek kare \`${vt} frames public/reference.mp4 out/round-<n>/ref <saniye,...> --width 540\`. Animasyon anları için ardışık 3–4 kare de al.`,
    "3. Kareleri Read ile yan yana incele. Farkları somut yaz: yazı tipi, boyut, kalınlık, dış çizgi, renk, konum, kaç kelime, animasyon zamanı, grafikler, renk filtresi.",
    "4. Her farkı önce kılavuzda düzelt (sayıyla), sonra koda yansıt ve bir sonraki tura geç. Farklar küçükse dur.",
    "",
    "Son durumda `verification` alanını doldur: score = son turdaki görsel benzerlik tahminin (0–100, dürüst ol), rounds = kaç tur yaptın, notes = Türkçe kısa özet (neyi düzelttin, kalan farklar ne).",
    "Kılavuzun son hâli, denemede işe yarayan değerleri içermeli: video ajanı bu kılavuzla videoyu sıfırdan kuracak.",
  ].join("\n");
}

export function buildSkillInstruction(input: {
  research: ResearchResult;
  workDirectory: string;
  prompt: string;
  strict: boolean;
  detailed: boolean;
  verify: VerifyWorkspace | null;
}): string {
  const { research, workDirectory, prompt, strict, detailed, verify } = input;
  const vt = `node "${VT_PATH}"`;
  const imageLines = research.images.map((item) => `- \`${item.image}\``);

  const schemaStyle = detailed
    ? '"style":{"fontFamily":"Arial, Helvetica, sans-serif","googleFont":"","primaryText":"#f8fafc","accent":"#c4b5fd","sampleText":"","textAnimation":"fade-up","transition":"none","grade":"neutral","motion":"static","subtitlePosition":"bottom"}'
    : '"style":{"fontFamily":"Arial, Helvetica, sans-serif","primaryText":"#f8fafc","accent":"#c4b5fd","sampleText":"","textAnimation":"fade-up","transition":"none","grade":"neutral","motion":"static","subtitlePosition":"bottom"}';
  const schema = `{"name":"","summary":"","analysis":"","guide":"","outroSeconds":0,${schemaStyle}${detailed && verify ? ',"verification":{"score":0,"rounds":0,"notes":""}' : ""}}`;

  return [
    "# Görev",
    "Referans videoların (ve varsa ekran görüntülerinin) görsel ve işitsel tarzını, bir video ajanının birebir kopyalayabileceği kadar ayrıntılı bir stil kılavuzuna dönüştür.",
    "Hedef: bu kılavuzla üretilen video, referansın yanına konunca aynı editörün elinden çıkmış gibi görünmeli.",
    "",
    "# Hazır ölçümler",
    `Önce \`${research.factsPath}\` dosyasını Read ile oku: süre, kesme zamanları, ölçülmüş renkler, konuşma hızı, transkript ve tüm kare dosyalarının yolları orada.`,
    "Sonra kareleri Read ile gerçekten aç ve incele, bu sırayla:",
    "1. Genel kareler (1080 px): yerleşim, yazı tipi karakteri, altyazı boyutu ve rengi, grafikler.",
    "2. Kesme öncesi/sonrası çiftleri: geçiş türü ve süresi, kesmede zoom/flaş olup olmadığı.",
    "3. Animasyon dizileri (0,6 sn'de 6 kare): altyazının ve grafiklerin nasıl girip çıktığı; ölçek ve konum değişimini kare kare çıkar.",
    "4. Transkript varsa: altyazıda görünen kelimelerle karşılaştır; aynı anda kaç kelime göründüğünü, kelimenin sesten ne kadar önce çıktığını ölç.",
    ...(imageLines.length ? ["5. Ekran görüntüleri (yerleşim, yazı tipi ve renk için en net kaynak):", ...imageLines] : []),
    "",
    "# Araçlar",
    `Read ile dosya aç. Ek inceleme gerekirse Bash ile video aracını kullan (çıktıları \`${workDirectory}\\extra\` altına yaz):`,
    `- Belirli saniyelerden kare: \`${vt} frames <video> <klasör> <s1,s2,...> --width 1080\``,
    `- Bir bölgeyi büyüt (altyazıyı yakından görmek için): \`${vt} crop <video> <çıktı.mp4> --x .. --y .. --w .. --h .. --width 1080 --height 1920 --from s --to s\`, sonra o klipten frames al`,
    `- Kısa aralıkta ardışık kareler: \`${vt} grid <video> <çıktı.jpg> --count 8 --cols 4 --from s --to s\``,
    `- Sahne kesmeleri: \`${vt} scenes <video> --threshold 0.3\``,
    "Paket kurma, internetten bir şey indirme, referans dosyalarını değiştirme.",
    "",
    "# Kılavuz (guide alanı)",
    strict
      ? "guide, bu skill seçildiğinde video ajanının birebir uygulayacağı bağlayıcı bir Markdown kılavuzudur."
      : "guide, video ajanının esinleneceği bir Markdown stil notudur; ajan kendi yorumunu katabilir.",
    "Tam olarak şu başlıklarla yaz (görmediğin bir bölüm için 'referansta yok' yaz):",
    guideTemplate(strict),
    "Kurallar: her değer sayıyla olsun (px, %, hex, 30 fps kare sayısı). 'Büyük', 'hızlı', 'canlı' gibi belirsiz kelimeleri tek başına kullanma. Renkleri ölçülmüş değerlerden seç. Görmediğin ya da ölçemediğin bir şeyi uydurma; tahminse 'tahmini' yaz.",
    "",
    "# Diğer alanlar",
    "- analysis: tarzı anlatan Türkçe bir paragraf. summary: tek cümle.",
    "- outroSeconds: konuşma bittikten sonra ayrı bir kapanış kartı varsa saniyesi (ör. 3.5), yoksa 0.",
    `- style.fontFamily yalnız şunlardan biri: ${FONT_STACKS} (stüdyo önizlemesi için en yakın olanı)`,
    ...(detailed ? [`- style.googleFont: altyazı yazı tipine en yakın Google Fonts adı, birebir yazımıyla (ör. ${GOOGLE_FONT_EXAMPLES}).`] : []),
    "- style.textAnimation: fade-up | pop | slide | typewriter · transition: none | flash | dip | zoom · grade: neutral | warm | cool | cinematic | vhs · motion: static | slow-zoom | drift | shake · subtitlePosition: bottom | center | top",
    "- style.primaryText ve style.accent: ölçülmüş renklerden altyazı metni ve vurgu rengi (#RRGGBB).",
    ...(verify ? [verifySection(verify)] : []),
    "",
    "# Çıktı",
    "Son mesajın yalnızca tek bir JSON nesnesi olsun (açıklama yazma). Şema:",
    schema,
    "",
    prompt.trim() ? `# Kullanıcının notu (buna mutlaka uy)\n${prompt.trim().slice(0, 2000)}` : "Kullanıcı not yazmadı.",
  ].join("\n");
}
