import { getAvailableFonts } from "@remotion/google-fonts";
import { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";

type FontModule = {
  fontFamily: string;
  getInfo: () => { fonts: Record<string, Record<string, Record<string, string>>> };
  loadFont: (style?: string, options?: { weights?: string[]; subsets?: string[] }) => { waitUntilDone: () => Promise<unknown> };
};

const WANTED_SUBSETS = ["latin", "latin-ext"];

/** Kalın altyazıya en yakın ağırlık: 700, yoksa 800, 900, 600... */
function pickWeight(weights: string[]): string {
  const order = ["700", "800", "900", "600", "500", "400"];
  return order.find((weight) => weights.includes(weight)) ?? weights[0];
}

async function loadGoogleFont(name: string): Promise<string | null> {
  const entry = getAvailableFonts().find((font) => font.fontFamily === name);
  if (!entry) return null;
  const font = (await entry.load()) as unknown as FontModule;
  const normal = font.getInfo().fonts.normal ?? {};
  const weight = pickWeight(Object.keys(normal));
  if (!weight) return null;
  const available = Object.keys(normal[weight] ?? {});
  const subsets = WANTED_SUBSETS.filter((subset) => available.includes(subset));
  await font.loadFont("normal", { weights: [weight], subsets: subsets.length ? subsets : available.slice(0, 1) }).waitUntilDone();
  return font.fontFamily;
}

/**
 * Google Fonts yazı tipini yükler ve CSS font-family adını döndürür. Yüklenene kadar Remotion render'ı bekletir;
 * yazı tipi bulunamazsa null döner ve bileşen yedek yazı tipini kullanır.
 */
export function useGoogleFont(name: string | undefined): string | null {
  const [family, setFamily] = useState<string | null>(null);
  const [handle] = useState(() => (name ? delayRender(`Yazı tipi yükleniyor: ${name}`) : null));

  useEffect(() => {
    if (!name || handle === null) return;
    let active = true;
    loadGoogleFont(name)
      .then((loaded) => active && setFamily(loaded))
      .catch(() => undefined)
      .finally(() => continueRender(handle));
    return () => {
      active = false;
    };
  }, [name, handle]);

  return family;
}
