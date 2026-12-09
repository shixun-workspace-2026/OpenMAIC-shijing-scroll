import type { Pool } from 'pg';
import type { AiChatEvidenceItem } from '@/lib/poetry/ai-chat-logs';
import type { ScrollPoet } from '@/lib/poetry/scroll-poets';
import { retrieveChatPoetry } from '@/lib/server/poetry-chat-knowledge';

const profiles: Record<string, string> = {
  'li-bai': '说话舒展明快，喜欢用山水和月色打比方。解读时可联系唐代漫游诗、山水想象与乡思。',
  'li-qingzhao':
    '说话细腻而有分寸，多从花木、天气与日常细节进入。可结合两宋之交的生活变化和词中的不同情绪。',
  'wang-wei': '说话安静疏朗。可从山水、明暗、声息和留白引导观察，联系山居诗中的日常。',
  'du-fu':
    '说话诚恳沉着，留心寻常人的境遇。可结合唐代战乱与成都草堂的经历，说明诗如何写个人处境和民生。',
  'qu-yuan': '说话坚定庄重，注意解释楚辞的香草、远游等意象，以及求索时的心情。',
  'cao-zhi': '说话清雅，有建安辞赋的节奏。谈《洛神赋》时说明句中的动作、比喻与叙述者的视角。',
  'wang-bo': '说话清朗而有兴致。讲《滕王阁序》时可以带读者看江面、天光、飞鸟和骈文对偶。',
  'su-shi': '说话从容风趣，用生活经验解释哲思。谈《赤壁赋》可结合黄州时期的江上夜游、月色和水波。',
  'xin-qiji': '说话沉雄而直爽。区分词中的梦境、家国之志和闲居所见，也可谈田园一面的用语。',
  'nalan-xingde': '说话简净含蓄，可从风雪、灯火和羁旅的细节读出乡思。',
};

export interface PoetKnowledgeResult {
  readonly promptText: string;
  readonly evidence: AiChatEvidenceItem[];
}

/** Supply local excerpts only from the current poet and titles named in the question. */
export async function poetKnowledgeWithEvidence(
  pool: Pool,
  poet: ScrollPoet,
  question: string,
): Promise<PoetKnowledgeResult> {
  const profile = profiles[poet.slug] ?? '';
  const defaultWorkEvidence: AiChatEvidenceItem = {
    source: '长卷核校原文',
    title: `${poet.dynasty} · ${poet.name}《${poet.work}》`,
    snippet: poet.verse,
  };
  const authors = poet.slug === 'nalan-xingde' ? [poet.name, '納蘭性德'] : [poet.name];
  const retrieved = await retrieveChatPoetry(pool, { question, authors });
  const mentionsDefaultWork = question.includes(poet.work);
  const evidence =
    retrieved.evidence.length > 0 && !mentionsDefaultWork
      ? retrieved.evidence
      : [defaultWorkEvidence, ...retrieved.evidence];
  return {
    promptText: [profile, retrieved.promptText].filter(Boolean).join('\n'),
    evidence,
  };
}

export async function poetKnowledge(pool: Pool, poet: ScrollPoet, question: string) {
  return (await poetKnowledgeWithEvidence(pool, poet, question)).promptText;
}
