import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

export function GET() {
  const r = rt();
  return Response.json({
    activeId: r.activeBankId,
    voiceReady: !!process.env.OPENAI_API_KEY,
    geminiReady: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
    banks: r.banks.map((b) => ({
      id: b.id,
      name: b.name,
      country: b.country,
      currency: b.currency,
      languages: b.languages,
      defaultLanguage: b.defaultLanguage,
      theme: b.theme,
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
