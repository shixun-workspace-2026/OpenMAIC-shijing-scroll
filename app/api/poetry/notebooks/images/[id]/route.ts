import { readNotebookImage } from '@/lib/server/notebook-images';
export const runtime = 'nodejs';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return readNotebookImage(request, (await context.params).id);
}
