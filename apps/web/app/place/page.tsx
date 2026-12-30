import type { Metadata } from 'next';
import { PlaceScreen } from '../../components/PlaceScreen.tsx';
import { strings } from '../../strings/en-GB.ts';

export const metadata: Metadata = {
  title: strings.place.heading,
  description: strings.place.purpose,
};

export default function PlacePage() {
  return <PlaceScreen />;
}
