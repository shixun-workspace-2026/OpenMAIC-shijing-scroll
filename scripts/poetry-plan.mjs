#!/usr/bin/env node

/**
 * Generate a validated poetry interpretation and storyboard plan.
 *
 * Required environment variables
 *   DEEPSEEK_API_KEY
 *
 * Optional environment variables
 *   DEEPSEEK_BASE_URL, DEEPSEEK_MODEL
 *
 * Usage
 *   node scripts/poetry-plan.mjs --title "枫桥夜泊" --author "张继" \
 *     --lines "月落乌啼霜满天|江枫渔火对愁眠|姑苏城外寒山寺|夜半钟声到客船" \
 *     --out output/fengqiao/poetry-plan.json
 */

import { writeFile } from 'node:fs/promises';

const args = parseArgs(process.argv.slice(2));
const title = required(args.title, '--title');
const author = required(args.author, '--author');
const lines = required(args.lines, '--lines')
  .split('|')
  .map((line) => line.trim());
const outputPath = required(args.out, '--out');
const apiKey = process.env.DEEPSEEK_API_KEY;
if (!apiKey) throw new Error('DEEPSEEK_API_KEY is required');

const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/$/, '');
const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
const expectedLines = JSON.stringify(lines);

const system = `You are a poetry-film director and literary editor. Return only valid JSON.
The response must contain poem, interpretation, narration, styleBible, and segments.
segments and narration.lines must contain one item for each poem line in the original order.
Each segment must contain id, line, visualIntent, imagePrompt, motionPrompt, shotDurationSec, and assistantContext.
imagePrompt describes a static 16:9 keyframe with no text. motionPrompt describes restrained five-second motion.
narration contains overallDirection and line-level delivery and pauseAfterMs.
Use only imagery supported by the poem. Keep literary interpretation separate from visual invention.
The visual style is two-dimensional light-colour ink-line Chinese painting with restrained motion.`;

const user = `Create a complete plan for the poem.
Title: ${title}
Author: ${author}
Lines in canonical order: ${expectedLines}
The plan will drive keyframe generation, image-to-video generation, one complete narration, subtitles, and line-level AI questions.`;

const response = await fetch(`${baseUrl}/chat/completions`, {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.4,
    max_tokens: 5000,
    response_format: { type: 'json_object' },
  }),
});

const body = await response.json().catch(() => ({}));
if (!response.ok) {
  const message = body?.error?.message || `DeepSeek request failed with HTTP ${response.status}`;
  throw new Error(message);
}

const content = body?.choices?.[0]?.message?.content;
if (typeof content !== 'string') throw new Error('DeepSeek returned no JSON content');
const plan = normalizePlan(JSON.parse(content), title, author, lines);
validatePlan(plan, lines);
await writeFile(outputPath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
console.log(
  JSON.stringify({ outputPath, model: body.model || model, segmentCount: plan.segments.length }),
);

function parseArgs(values) {
  const result = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value.startsWith('--')) throw new Error(`Unexpected argument: ${value}`);
    result[value.slice(2)] = values[++index];
  }
  return result;
}

function required(value, name) {
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function validatePlan(plan, canonicalLines) {
  if (!plan || typeof plan !== 'object') throw new Error('Plan must be an object');
  if (!plan.interpretation || !plan.narration || !plan.styleBible) {
    throw new Error('Plan is missing interpretation, narration, or styleBible');
  }
  if (!Array.isArray(plan.segments) || plan.segments.length !== canonicalLines.length) {
    throw new Error(`Expected ${canonicalLines.length} storyboard segments`);
  }
  if (
    !Array.isArray(plan.narration.lines) ||
    plan.narration.lines.length !== canonicalLines.length
  ) {
    throw new Error(`Expected ${canonicalLines.length} narration lines`);
  }
  for (const [index, line] of canonicalLines.entries()) {
    if (plan.segments[index]?.line !== line || plan.narration.lines[index]?.line !== line) {
      throw new Error(`Poem line order mismatch at index ${index}`);
    }
  }
}

function normalizePlan(plan, poemTitle, poemAuthor, canonicalLines) {
  const normalized = { ...plan };
  normalized.poem = {
    ...(plan.poem || {}),
    title: poemTitle,
    author: poemAuthor,
    lines: canonicalLines,
  };
  if (typeof plan.interpretation === 'string') {
    normalized.interpretation = {
      overallEmotion: plan.interpretation,
      emotionalArc: '',
      imagery: [],
      teachingNotes: [],
    };
  } else if (plan.interpretation && !plan.interpretation.overallEmotion) {
    normalized.interpretation = {
      ...plan.interpretation,
      overallEmotion:
        plan.interpretation.literaryReading ||
        plan.interpretation.literalReading ||
        plan.interpretation.summary ||
        '',
      imagery: plan.interpretation.imagery || [],
      teachingNotes: plan.interpretation.teachingNotes || [],
    };
  }
  normalized.segments = (plan.segments || []).map((segment, index) => ({
    ...segment,
    id: `line-${index + 1}`,
    line: canonicalLines[index],
    assistantContext:
      typeof segment.assistantContext === 'string'
        ? segment.assistantContext
        : [segment.assistantContext?.focus, ...(segment.assistantContext?.answerAnchors || [])]
            .filter(Boolean)
            .join('。'),
  }));
  normalized.narration = {
    ...(plan.narration || {}),
    lines: (plan.narration?.lines || []).map((line, index) => ({
      ...line,
      line: canonicalLines[index],
    })),
  };
  return normalized;
}
