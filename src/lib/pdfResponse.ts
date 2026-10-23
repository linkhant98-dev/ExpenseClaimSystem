/** A PDF download (or inline view with ?inline=1). */
export const pdfResponse = (req: Request, bytes: Uint8Array, filename: string) => new Response(new Uint8Array(bytes), { headers: {
  'content-type': 'application/pdf', 'cache-control': 'private, no-store',
  'content-disposition': `${new URL(req.url).searchParams.get('inline') === '1' ? 'inline' : 'attachment'}; filename="${filename}"`,
} });
