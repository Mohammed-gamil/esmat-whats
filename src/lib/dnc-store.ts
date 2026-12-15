import { prisma } from '@/lib/prisma';
import { formatWhatsAppPhone } from '@/lib/phone-formatter';

export interface DncContactRecord {
  id: string;
  phone: string;
  reason: string;
  source: string;
  createdAt: Date;
}

/**
 * Normalizes a raw phone number or WhatsApp JID into canonical digits for DNC matching.
 */
export function normalizeDncPhone(
  rawPhone: string,
  defaultCountryCode: string = '20'
): string {
  if (!rawPhone) return '';
  const withoutJid = String(rawPhone).trim().split('@')[0];
  if (!withoutJid) return '';

  const formatted = formatWhatsAppPhone(withoutJid, defaultCountryCode);
  if (formatted) return formatted;

  return withoutJid.replace(/[^\d]/g, '');
}

/**
 * Checks whether a phone number or JID is present on the Do-Not-Contact blacklist.
 */
export async function isDnc(
  phone: string,
  defaultCountryCode: string = '20'
): Promise<boolean> {
  const normalized = normalizeDncPhone(phone, defaultCountryCode);
  const rawDigits = String(phone || '').split('@')[0].replace(/[^\d]/g, '');

  const candidates = Array.from(new Set([normalized, rawDigits].filter(Boolean)));
  if (candidates.length === 0) return false;

  const found = await prisma.dncContact.findFirst({
    where: { phone: { in: candidates } },
    select: { id: true },
  });
  if (found) return true;

  try {
    const leadDnc = await prisma.outreachLead?.findFirst({
      where: { phone: { in: candidates }, isDnc: true },
      select: { id: true },
    });
    return Boolean(leadDnc);
  } catch {
    return false;
  }
}

/**
 * Adds or updates a phone number in the Do-Not-Contact blacklist.
 */
export async function addToDnc(
  phone: string,
  reason: string = 'opt_out',
  source: string = 'manual',
  defaultCountryCode: string = '20'
): Promise<DncContactRecord> {
  const normalized = normalizeDncPhone(phone, defaultCountryCode);
  if (!normalized || normalized.length < 6) {
    throw new Error(`Invalid phone number for DNC blacklist: "${phone}"`);
  }

  const record = await prisma.dncContact.upsert({
    where: { phone: normalized },
    update: {
      reason: reason || 'opt_out',
      source: source || 'manual',
    },
    create: {
      phone: normalized,
      reason: reason || 'opt_out',
      source: source || 'manual',
    },
  });

  try {
    await prisma.outreachLead?.updateMany({
      where: { phone: normalized },
      data: {
        isDnc: true,
        dncReason: reason || 'opt_out',
        dncSource: source || 'manual',
        dncAt: new Date(),
      },
    });
  } catch {
    // ignore if OutreachLead is absent in mock
  }

  return record;
}

/**
 * Removes a contact from the Do-Not-Contact blacklist by record ID or phone number.
 */
export async function removeFromDnc(
  phoneOrId: string,
  defaultCountryCode: string = '20'
): Promise<boolean> {
  const target = String(phoneOrId || '').trim();
  if (!target) return false;

  const normalized = normalizeDncPhone(target, defaultCountryCode);
  const orFilters: Array<{ id?: string; phone?: string }> = [{ id: target }, { phone: target }];
  if (normalized && normalized !== target) {
    orFilters.push({ phone: normalized });
  }

  const deleted = await prisma.dncContact.deleteMany({
    where: { OR: orFilters },
  });

  try {
    const phoneTargets = Array.from(new Set([target, normalized].filter(Boolean)));
    await prisma.outreachLead?.updateMany({
      where: { phone: { in: phoneTargets } },
      data: {
        isDnc: false,
        dncReason: null,
        dncSource: null,
        dncAt: null,
      },
    });
  } catch {
    // ignore if OutreachLead is absent in mock
  }

  return deleted.count > 0;
}

/**
 * Lists Do-Not-Contact entries ordered newest first, with optional search filter.
 */
export async function listDnc(
  options: { search?: string; limit?: number } | number = {}
): Promise<DncContactRecord[]> {
  const opts = typeof options === 'number' ? { limit: options } : options;
  const search = opts.search?.trim();
  const limit = Math.min(Math.max(opts.limit || 500, 1), 5000);

  return prisma.dncContact.findMany({
    where: search
      ? {
          OR: [
            { phone: { contains: search } },
            { reason: { contains: search } },
            { source: { contains: search } },
          ],
        }
      : undefined,
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
}

/**
 * Partitions an array of phone strings into allowed and DNC-blocked lists.
 */
export async function filterOutDnc(
  phones: string[],
  defaultCountryCode: string = '20'
): Promise<{ allowed: string[]; blocked: string[] }> {
  if (!Array.isArray(phones) || phones.length === 0) {
    return { allowed: [], blocked: [] };
  }

  const normalizedPairs = phones.map((raw) => ({
    raw,
    norm: normalizeDncPhone(raw, defaultCountryCode),
    digits: String(raw || '').split('@')[0].replace(/[^\d]/g, ''),
  }));

  const lookupSet = Array.from(
    new Set(
      normalizedPairs
        .flatMap((p) => [p.norm, p.digits])
        .filter((v) => v && v.length > 0)
    )
  );

  if (lookupSet.length === 0) {
    return { allowed: [...phones], blocked: [] };
  }

  const matches = await prisma.dncContact.findMany({
    where: { phone: { in: lookupSet } },
    select: { phone: true },
  });
  const blockedSet = new Set(matches.map((m) => m.phone));

  const allowed: string[] = [];
  const blocked: string[] = [];
  for (const pair of normalizedPairs) {
    if ((pair.norm && blockedSet.has(pair.norm)) || (pair.digits && blockedSet.has(pair.digits))) {
      blocked.push(pair.raw);
    } else {
      allowed.push(pair.raw);
    }
  }

  return { allowed, blocked };
}
