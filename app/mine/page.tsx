import type { Metadata } from 'next';
import '../../tokens.css';
import { PersonalStudy } from './personal-study';

export const metadata: Metadata = { title: '我的书斋 · 诗境' };

export default function MinePage() {
  return <PersonalStudy />;
}
