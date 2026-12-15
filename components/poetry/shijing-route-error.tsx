'use client';

import Link from 'next/link';
import { ShijingState } from './shijing-state';

export default function ShijingRouteError({ reset }: { reset: () => void }) {
  return (
    <ShijingState fullPage kind="error" title="这一页没能打开"
      detail="请检查网络连接，再试一次。"
      action={<><button type="button" onClick={reset}>重新加载</button><Link href="/">返回寻诗</Link></>}
    />
  );
}
