import Link from 'next/link';
import { ShijingState } from '@/components/poetry/shijing-state';

export default function NotFound() {
  return (
    <ShijingState fullPage kind="empty" title="未找到诗人列传"
      detail="链接可能已失效，可以重新查找。"
      action={<><Link href="/poets">查找诗人</Link><Link href="/">返回寻诗</Link></>}
    />
  );
}
