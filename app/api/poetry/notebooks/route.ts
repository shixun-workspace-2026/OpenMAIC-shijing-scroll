import { handleNotebooks } from '@/lib/server/poetry-notebooks';
export const runtime = 'nodejs';
export const GET = handleNotebooks;
export const POST = handleNotebooks;
export const PATCH = handleNotebooks;
export const DELETE = handleNotebooks;
