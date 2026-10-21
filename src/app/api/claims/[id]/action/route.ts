import { route, readJson, HttpError } from '@/lib/http';
import { ActionSchema } from '@/lib/schemas';
import { approveClaim, cancelClaim, getClaimFull, payClaim, rejectClaim, submitClaim, unpayClaim, withdrawClaim } from '@/lib/claims';

export const POST = route<{ id: string }>(async ({ req, user, params }) => {
  const b = await readJson(req, ActionSchema);
  const id = params.id;
  switch (b.action) {
    case 'submit': await submitClaim(user, id); break;
    case 'approve': await approveClaim(user, id, b.note.trim()); break;
    case 'reject': await rejectClaim(user, id, b.note); break;
    case 'withdraw': await withdrawClaim(user, id); break;
    case 'cancel': await cancelClaim(user, id); break;
    case 'unpay': await unpayClaim(user, id, b.note.trim()); break;
    case 'pay':
      if (!b.pay) throw new HttpError(400, 'pay_required', 'Payment details are missing.');
      await payClaim(user, id, b.pay);
      break;
  }
  return getClaimFull(id, user);
});
