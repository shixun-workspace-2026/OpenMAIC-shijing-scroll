import { handlePublicationRequest } from '@/lib/server/poetry-publications';
export const runtime = 'nodejs';
export const GET = handlePublicationRequest;
export const POST = handlePublicationRequest;
export const DELETE = handlePublicationRequest;
