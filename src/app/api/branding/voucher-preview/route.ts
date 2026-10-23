import { route } from '@/lib/http';
import { pdfResponse } from '@/lib/pdfResponse';
import { sampleVoucherPdf } from '@/lib/voucher';

export const GET = route(async ({ req, user }) => pdfResponse(req, await sampleVoucherPdf(user), 'Sample voucher.pdf'), { perm: 'settings.manage' });
