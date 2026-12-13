import { NotificationSettings } from '@/features/settings/components/notification-settings';

export const metadata = {
  title: 'Dashboard: Notification settings'
};

export default async function Page() {
  return <NotificationSettings />;
}
