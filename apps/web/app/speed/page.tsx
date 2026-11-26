import type { Metadata } from 'next';
import { SpeedScreen } from '../../components/SpeedScreen.tsx';
import { strings } from '../../strings/en-GB.ts';

// The speed check (step 4p, D724): linked from nowhere, and kept out of search
// engines, as it's only for checking PrePenny on a phone.
export const metadata: Metadata = {
  title: strings.speedCheck.heading,
  description: strings.speedCheck.purpose,
  robots: { index: false, follow: false },
};

export default function SpeedPage() {
  return <SpeedScreen />;
}
