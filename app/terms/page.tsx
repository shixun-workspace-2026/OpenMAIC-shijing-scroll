import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: '用户服务协议 · 诗境',
  description: '诗境古典诗词学习空间使用约定、版权声明与内容社区准则。',
};

export default function TermsPage() {
  return (
    <main
      lang="zh-CN"
      style={{
        minHeight: 'calc(100svh - 64px)',
        background: '#f7f3e9',
        color: '#252e29',
        padding: 'clamp(2rem, 5vw, 3.5rem) clamp(1.25rem, 5vw, 3rem)',
        fontFamily: 'var(--shijing-sans, "Noto Sans SC", sans-serif)',
      }}
    >
      <article
        style={{
          maxWidth: '760px',
          marginInline: 'auto',
          padding: 'clamp(1.75rem, 4vw, 3rem)',
          borderRadius: '14px',
          border: '1px solid rgba(116, 94, 68, 0.2)',
          background: '#fcfaf4',
          lineHeight: 1.9,
        }}
      >
        <p style={{ margin: '0 0 0.4rem', color: '#8b4236', fontSize: '0.82rem', letterSpacing: '0.2em' }}>
          诗境 · 书斋公约
        </p>
        <h1 style={{ margin: '0 0 1.25rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '2rem' }}>
          用户服务协议
        </h1>

        <h2 style={{ marginTop: '1.5rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          一、服务定位
        </h2>
        <p style={{ color: '#3b443e', fontSize: '0.94rem' }}>
          诗境是面向古典诗词爱好者的沉浸阅读与创作学习空间，提供古诗词检索、逐句导读、历代诗人列传、诗境舆图、飞花令雅戏、个人书斋札记与多智能体诗词课堂。
        </p>

        <h2 style={{ marginTop: '1.5rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          二、社区与内容规范
        </h2>
        <ul style={{ paddingLeft: '1.3rem', color: '#3b443e', fontSize: '0.94rem' }}>
          <li>请友善交流诗艺，不得在作品广场、会话或公开课中发布违法违规、骚扰攻击、广告引流或侵犯他人著作权的内容。</li>
          <li>公开发布至作品广场的诗词课堂须经过基本合规核验；平台保留对违规公开内容下架处理的权利。</li>
          <li>禁止通过自动化脚本高频刷取接口、探测他人私有数据或滥用多媒体合成资源。</li>
        </ul>

        <h2 style={{ marginTop: '1.5rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          三、典籍与知识产权说明
        </h2>
        <p style={{ color: '#3b443e', fontSize: '0.94rem' }}>
          历代古诗词原文及传世古画素材属于中华公共文化遗产；您在书斋中原创撰写的读书札记与课件编排归您本人所有。AI 辅助生成的讲解、配图与朗诵仅供个人学习欣赏。
        </p>

        <div style={{ marginTop: '2.2rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <Link href="/privacy" style={{ color: '#8b4236', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
            查看隐私政策与未成年人保护
          </Link>
          <Link href="/" style={{ color: '#203f39', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
            返回诗境首页
          </Link>
        </div>
      </article>
    </main>
  );
}
