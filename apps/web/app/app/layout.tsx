import type { ReactNode } from 'react';
import { AppShell } from '../../components/AppShell.tsx';
import { earlyWorkerScript } from '../../lib/early-worker.ts';

export default function AppLayout({ children }: { readonly children: ReactNode }) {
  return (
    <>
      {/* The engine's worker starts as the page arrives, so its file comes with the app's own (D721). */}
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own fixed script, no data in it */}
      <script dangerouslySetInnerHTML={{ __html: earlyWorkerScript }} />
      <AppShell>{children}</AppShell>
    </>
  );
}
