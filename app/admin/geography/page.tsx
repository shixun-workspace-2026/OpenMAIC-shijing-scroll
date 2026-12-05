import type { Metadata } from 'next';
import '../../../tokens.css';
import { GalleryManagement } from './gallery-management';
export const metadata: Metadata = { title: '舆图配图管理 · 诗境' };
export default function GeographyManagementPage() {
  return <GalleryManagement />;
}
