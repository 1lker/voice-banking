import 'server-only';
import type { BankConfig } from '../config/schema';
import { rt } from './state';

/**
 * Per-bank subdomains: one service, many banks. With TENANT_BASE_DOMAIN=secoa.ai,
 * a request to harbor.secoa.ai is served the bank pack whose `subdomain` is
 * "harbor" (default: the bank id). Any other host (the plain Cloud Run URL,
 * localhost) resolves to null and keeps the global active bank.
 */
export function tenantBaseDomain(): string | null {
  // PUBLIC_BASE_DOMAIN is what the Cloud Run deploy workflow already sets (bank.secoa.ai).
  const d = (process.env.TENANT_BASE_DOMAIN || process.env.PUBLIC_BASE_DOMAIN)
    ?.trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, '');
  return d || null;
}

export function bankSubdomain(bank: Pick<BankConfig, 'id' | 'subdomain'>): string {
  return (bank.subdomain ?? bank.id).toLowerCase();
}

export function bankIdFromHost(host: string | null | undefined): string | null {
  const base = tenantBaseDomain();
  if (!base || !host) return null;
  // First entry of a comma list (proxies), drop the port, normalise case.
  const h = host.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!h.endsWith(`.${base}`)) return null;
  const sub = h.slice(0, -(base.length + 1));
  if (!sub || sub.includes('.')) return null;
  return rt().banks.find((b) => bankSubdomain(b) === sub)?.id ?? null;
}

/** Tenant bank for an incoming request (Host, or X-Forwarded-Host behind a proxy). */
export function bankIdFromRequest(req: Pick<Request, 'headers'>): string | null {
  return bankIdFromHeaders(req.headers);
}

export function bankIdFromHeaders(headers: Pick<Headers, 'get'>): string | null {
  return bankIdFromHost(headers.get('x-forwarded-host')) ?? bankIdFromHost(headers.get('host'));
}

/** Public URL a bank pack is served on, or null when subdomains are not configured. */
export function tenantUrl(bank: Pick<BankConfig, 'id' | 'subdomain'>): string | null {
  const base = tenantBaseDomain();
  return base ? `https://${bankSubdomain(bank)}.${base}` : null;
}

/**
 * Bank for a request-scoped operation (starting a call): explicit body.bankId,
 * then the tenant from the Host header, then the global active bank.
 * Returns { error } for an unknown explicit bankId.
 */
export function resolveRequestBankId(
  req: Pick<Request, 'headers'>,
  bankId?: unknown
): { bankId: string } | { error: string } {
  if (typeof bankId === 'string' && bankId) {
    return rt().banks.some((b) => b.id === bankId)
      ? { bankId }
      : { error: `Unknown bank ${bankId}` };
  }
  return { bankId: bankIdFromRequest(req) ?? rt().activeBankId };
}
