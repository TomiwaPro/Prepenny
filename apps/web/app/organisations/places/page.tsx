import type { Metadata } from 'next';
import { PlacesScreen } from '../../../components/PlacesScreen.tsx';
import { strings } from '../../../strings/en-GB.ts';

export const metadata: Metadata = {
  title: strings.places.heading,
  description: strings.places.purpose,
};

export default function PlacesPage() {
  return <PlacesScreen />;
}
