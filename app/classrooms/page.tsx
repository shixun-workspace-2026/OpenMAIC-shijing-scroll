import type { Metadata } from 'next';
import { ShijingClassroomHome } from '@/components/poetry/shijing-classroom-home';

export const metadata: Metadata = {
  title: '诗词课堂 · 诗境',
  description: '古诗词声画与智能导学——挑选古诗词生成专属诗画成片与互动精讲。',
};

export default function ClassroomsPage() {
  return (
    <main lang="zh-CN">
      <ShijingClassroomHome standalone />
    </main>
  );
}
