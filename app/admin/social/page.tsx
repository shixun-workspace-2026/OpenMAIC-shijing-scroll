import type { Metadata } from 'next';
import { SocialManagement } from './social-management';

export const metadata: Metadata = { title: '聊天管理 · 诗境' };
export default function AdminSocialPage() { return <SocialManagement />; }
