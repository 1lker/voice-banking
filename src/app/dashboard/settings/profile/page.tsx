import { ProfileSettings } from '@/features/settings/components/profile-settings';

export const metadata = {
  title: 'Dashboard: Profile settings'
};

export default async function Page() {
  return <ProfileSettings />;
}
