import Link from 'next/link';
import { ShijingState } from '@/components/poetry/shijing-state';

export default function NotFound() {
  return (
    <ShijingState fullPage kind="empty" title="未找到诗篇"
      detail="链接可能已失效，可以重新查找。"
      action={<><Link href="/poems">重新选诗</Link><Link href="/">返回寻诗</Link></>}
    />
  );
}
