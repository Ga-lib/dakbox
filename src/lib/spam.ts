/** Hidden field that people never see. Simple bots fill in everything. */
export const HONEYPOT = "_gotcha";

const PHRASES = /\b(seo services?|backlinks?|guest post|casino|crypto investment|loan offer|rank (?:your|on) (?:site|google)|viagra|escort)\b/i;

/** A few cheap rules. Spam is filed separately and never deleted unseen, so a wrong guess costs little. */
export function looksLikeSpam(data: Record<string, string>, honeypot: string | undefined) {
  if (honeypot) return true;
  const text = Object.values(data).join("\n");
  const links = text.match(/https?:\/\/|www\./gi)?.length ?? 0;
  if (links >= 4) return true;
  if (/<a\s+href|\[url=/i.test(text)) return true;
  return PHRASES.test(text) && links >= 1;
}
