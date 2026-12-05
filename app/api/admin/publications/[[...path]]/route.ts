import { handleAdminPublicationRequest } from '@/lib/server/poetry-publications';
export const runtime = 'nodejs';
export const GET = handleAdminPublicationRequest;
export const POST = handleAdminPublicationRequest;
