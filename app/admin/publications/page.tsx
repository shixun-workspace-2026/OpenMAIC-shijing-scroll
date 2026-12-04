import type { Metadata } from 'next';
import '../../../tokens.css';
import { PublicationManagement } from './publication-management';
export const metadata: Metadata = { title: '公开作品管理 · 诗境' };
export default function AdminPublicationsPage() {
  return <PublicationManagement />;
}
