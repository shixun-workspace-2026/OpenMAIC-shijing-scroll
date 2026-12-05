import type { Metadata } from 'next';
import '../../../tokens.css';
import { UserManagement } from './user-management';

export const metadata: Metadata = { title: '用户管理 · 诗境' };

export default function UsersPage() {
  return <UserManagement />;
}
