import type { Metadata, Viewport } from 'next';
import { AdaptiveProvider } from '@/lib/adaptive/adaptive-provider';
import { identifyRequestDevice } from '@/lib/adaptive/request-device';
import { cookies, headers } from 'next/headers';
import { GeistSans } from 'geist/font/sans';
import { GeistMono } from 'geist/font/mono';
import './globals.css';
import '@openmaic/renderer/fonts.css';
import 'animate.css';
import 'katex/dist/katex.min.css';
import { ThemeProvider } from '@/lib/hooks/use-theme';
import { I18nProvider } from '@/lib/hooks/use-i18n';
import { Toaster } from '@/components/ui/sonner';
import { AgentRegistryInit } from '@/components/agent-registry-init';
import { ModelSettingsInit } from '@/components/model-settings-init';
import { StorageHealthNotice } from '@/components/storage-health-notice';
import { AccessCodeGuard } from '@/components/access-code-guard';
import { ShijingBgmProvider } from '@/components/poetry/shijing-bgm-provider';
import { ShijingBgmGlobalDock } from '@/components/poetry/shijing-bgm-global-dock';
import { ShijingGuideProvider } from '@/components/poetry/shijing-usage-guide';
import { PoetryPageTransition } from '@/components/poetry/scroll-transition';
import { WorkbenchShellExtensionsProvider } from '@/lib/workbench/shell-extensions';
import { loadLocaleResource } from '@/lib/i18n/load-resource';
import { LOCALE_COOKIE, resolveRequestLocale } from '@/lib/i18n/resolve-locale';

// The UI font is loaded from @fontsource's stylesheet rather than next/font,
// because only the stylesheet carries the per-subset `unicode-range`
// declarations. Pointing next/font at `inter-latin-wght-normal.woff2` loaded
// exactly one subset, so every character outside Latin — Cyrillic for ru-RU,
// tone-marked letters for vi-VN — fell back to an arbitrary OS font and
// rendered in a different typeface mid-word.
//
// Declaring the other subset files as sibling faces of the same family does not
// fix it either: faces with identical descriptors and no `unicode-range` do not
// fall through per glyph, so the browser simply picks one.
//
// `--font-sans` moves to globals.css since the family no longer comes from
// next/font's generated class.
import '@fontsource-variable/inter';
// Every font the slide font picker offers, by the names it writes (see configs/font.ts),
// on every page: a slide renders its picked font outside the editor too.
import './slide-fonts';

/** Reset previous dark/system preferences before the first paint. */
const THEME_INIT_SCRIPT = `document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';try{localStorage.removeItem('theme')}catch(e){}`;

// Keep the browser's default cutout avoidance: full-screen routes such as
// classroom do not yet pad their controls for edge-to-edge rendering.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: '诗境',
  description: '一诗一境 · 古诗词多智能体声画互动课堂与沉浸导读平台。',
  icons: {
    icon: '/shijing-mark.svg',
    shortcut: '/shijing-mark.svg',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The client hydrates with this same locale and bundle instead of detecting
  // its own, so the first render matches the server's HTML.
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const locale = resolveRequestLocale({
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerStore.get('accept-language'),
  });
  const resources = await loadLocaleResource(locale);
  const { initialMobileLayout } = identifyRequestDevice(headerStore.get('user-agent'));

  return (
    <html lang={locale} style={{ colorScheme: 'light' }} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}
        data-shijing={
          /^(true|1)$/.test(process.env.OPENMAIC_POETRY_HOME?.trim() ?? '') || undefined
        }
        suppressHydrationWarning
      >
        <AdaptiveProvider initialMobileLayout={initialMobileLayout}>
          <ThemeProvider>
            <I18nProvider initialLocale={locale} initialResources={resources}>
              <ModelSettingsInit />
              <AgentRegistryInit />
              {/* The workspace shell's host extension slots, empty upstream. A
                  deployment that adds rail entries, account menu items or an
                  account summary provides them here (see
                  `lib/workbench/shell-extensions.tsx`). */}
              <WorkbenchShellExtensionsProvider>
                <ShijingBgmProvider>
                  <ShijingGuideProvider>
                    <PoetryPageTransition>
                      <AccessCodeGuard>{children}</AccessCodeGuard>
                    </PoetryPageTransition>
                    <ShijingBgmGlobalDock />
                  </ShijingGuideProvider>
                </ShijingBgmProvider>
              </WorkbenchShellExtensionsProvider>
              <Toaster position="top-center" />
              {/* After the Toaster: this one raises a toast on mount when
                persistence is already broken, and a toast raised before its
                host exists has nowhere to go. */}
              <StorageHealthNotice />
            </I18nProvider>
          </ThemeProvider>
        </AdaptiveProvider>
      </body>
    </html>
  );
}
