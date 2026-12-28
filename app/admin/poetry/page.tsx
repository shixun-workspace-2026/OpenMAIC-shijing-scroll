import type { Metadata } from 'next';
import '../../../tokens.css';
import { PoetryManagement } from './poetry-management';

export const metadata: Metadata = { title: '诗词管理 · 诗境' };

export default function AdminPoetryPage() {
  return <PoetryManagement />;
}
