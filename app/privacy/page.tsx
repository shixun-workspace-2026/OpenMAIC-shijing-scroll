import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: '隐私政策与未成年人保护 · 诗境',
  description: '诗境个人数据保护、AI 生成说明与未成年人阅读保护指引。',
};

export default function PrivacyPage() {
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
          诗境 · 合规与信任
        </p>
        <h1 style={{ margin: '0 0 1.25rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '2rem' }}>
          隐私政策与未成年人保护说明
        </h1>
        <p style={{ color: '#5c635b', fontSize: '0.92rem' }}>
          欢迎来到诗境。我们高度重视每位诗词爱好者及青少年读者的个人信息安全与学习隐私，坚持「最小必要收集、归属清晰隔离、AI 透明标注」原则。
        </p>

        <h2 style={{ marginTop: '1.8rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          一、我们收集与保存的信息
        </h2>
        <ul style={{ paddingLeft: '1.3rem', color: '#3b443e', fontSize: '0.94rem' }}>
          <li>游客模式下，仅在当前浏览器中保存诗藏、阅读足迹及游客会话标识，不强制要求实名信息。</li>
          <li>注册登录账号后，我们仅保存您主动填写的用户名、昵称、加盐哈希加密后的密码凭证，以及您主动创建的札记、诗藏与诗词课堂作品。</li>
          <li>所有个人札记、私有课堂与好友会话均按账号严格隔离，未经您主动点击「公开发布」，其他用户无法查看。</li>
        </ul>

        <h2 style={{ marginTop: '1.6rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          二、人工智能辅助说明
        </h2>
        <p style={{ color: '#3b443e', fontSize: '0.94rem' }}>
          诗境中的「云间先生」「墨团」「诗人对话」与舆图考据由人工智能语言模型结合古典诗词馆藏数据库生成，回答仅供学习参考，请以权威古籍与校勘本为准。
        </p>

        <h2 style={{ marginTop: '1.6rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          三、未成年人保护特别提示
        </h2>
        <p style={{ color: '#3b443e', fontSize: '0.94rem' }}>
          若您未满 18 周岁，请在监护人指导下注册账号、使用互动对话或公开发布作品。诗境所有伴学角色均限制为古典诗词教育语境，严禁收集未成年人真实姓名、学校、家庭住址或联系方式。
        </p>

        <h2 style={{ marginTop: '1.6rem', fontFamily: 'var(--shijing-serif, serif)', fontSize: '1.2rem' }}>
          四、您的权利
        </h2>
        <p style={{ color: '#3b443e', fontSize: '0.94rem' }}>
          您可随时在「我的书斋」修改昵称、修改密码、导出全部札记文稿，或删除您创建的诗课与公开作品。
        </p>

        <div style={{ marginTop: '2.2rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <Link href="/terms" style={{ color: '#8b4236', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
            查看用户服务协议
          </Link>
          <Link href="/" style={{ color: '#203f39', textDecoration: 'underline', textUnderlineOffset: '4px' }}>
            返回诗境首页
          </Link>
        </div>
      </article>
    </main>
  );
}
