import { RUST_PROJECT_FILES } from '../data/rustProjectFiles';
import { buildZipArchive, ZipEntryInput } from './zipBuilder';

const APP_ICON_ASSETS: ReadonlyArray<{ target: string; sourceUrl: string }> = [
  { target: 'assets/AppIcon.iconset/icon_16x16.png', sourceUrl: '/assets/aistudio/icon_16x16_7fc3585d.png' },
  { target: 'assets/AppIcon.iconset/icon_16x16@2x.png', sourceUrl: '/assets/aistudio/icon_16x16_2x_d6ca0807.png' },
  { target: 'assets/AppIcon.iconset/icon_32x32.png', sourceUrl: '/assets/aistudio/icon_32x32_d6ca0807.png' },
  { target: 'assets/AppIcon.iconset/icon_32x32@2x.png', sourceUrl: '/assets/aistudio/icon_32x32_2x_cadb0eaf.png' },
  { target: 'assets/AppIcon.iconset/icon_128x128.png', sourceUrl: '/assets/aistudio/icon_128x128_755e7ae9.png' },
  { target: 'assets/AppIcon.iconset/icon_128x128@2x.png', sourceUrl: '/assets/aistudio/icon_128x128_2x_4c8300fc.png' },
  { target: 'assets/AppIcon.iconset/icon_256x256.png', sourceUrl: '/assets/aistudio/icon_256x256_4c8300fc.png' },
  { target: 'assets/AppIcon.iconset/icon_256x256@2x.png', sourceUrl: '/assets/aistudio/icon_256x256_2x_eccf7aba.png' },
  { target: 'assets/AppIcon.iconset/icon_512x512.png', sourceUrl: '/assets/aistudio/icon_512x512_eccf7aba.png' },
  { target: 'assets/AppIcon.iconset/icon_512x512@2x.png', sourceUrl: '/assets/aistudio/icon_512x512_2x_29d3acf8.png' },
];

export async function downloadRustProjectZip(): Promise<void> {
  const entries: ZipEntryInput[] = RUST_PROJECT_FILES.map((file) => ({
    path: `umc1820-studio-mixer/${file.path}`,
    content: file.content,
    executable: file.path.endsWith('.sh'),
  }));

  const iconEntries = await Promise.all(
    APP_ICON_ASSETS.map(async ({ target, sourceUrl }) => {
      try {
        const res = await fetch(sourceUrl);
        if (!res.ok) return null;
        const buf = await res.arrayBuffer();
        return {
          path: `umc1820-studio-mixer/${target}`,
          content: new Uint8Array(buf),
        } satisfies ZipEntryInput;
      } catch {
        return null;
      }
    }),
  );

  for (const iconEntry of iconEntries) {
    if (iconEntry) entries.push(iconEntry);
  }

  const blob = buildZipArchive(entries);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'umc1820-studio-mixer-rust.zip';
  a.click();
  URL.revokeObjectURL(url);
}
