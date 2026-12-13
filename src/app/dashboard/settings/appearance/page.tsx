import { AppearanceSettings } from '@/features/settings/components/appearance-settings';

export const metadata = {
  title: 'Dashboard: Appearance settings'
};

export default async function Page() {
  return <AppearanceSettings />;
}
