import { rt } from '@/platform/runtime/state';
import { bankIdFromRequest, bankSubdomain, tenantBaseDomain } from '@/platform/runtime/tenant';
export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const r = rt();
  return Response.json({
    activeId: r.activeBankId,
    /** Bank this host is pinned to (<subdomain>.<TENANT_BASE_DOMAIN>), or null on the plain URL. */
    tenantId: bankIdFromRequest(req),
    /** Runtime-configurable (not NEXT_PUBLIC): the client builds tenant URLs from it. */
    tenantBaseDomain: tenantBaseDomain(),
    voiceReady: !!process.env.OPENAI_API_KEY,
    geminiReady: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
    banks: r.banks.map((b) => ({
      id: b.id,
      name: b.name,
      subdomain: bankSubdomain(b),
      country: b.country,
      currency: b.currency,
      languages: b.languages,
      defaultLanguage: b.defaultLanguage,
      theme: b.theme,
      logo: b.logo,
      persona: { name: b.persona.name },
      adapter: b.core.adapter,
      voice: b.voice,
      actions: Object.entries(b.actions)
        .filter(([, v]) => v.enabled)
        .map(([k]) => k),
      demoCustomers: b.demoCustomers
    }))
  });
}
