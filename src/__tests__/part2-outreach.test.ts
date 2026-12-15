const memLeads = new Map<string, any>();
const memLogs: any[] = [];
const memDnc = new Map<string, any>();
let memSetting = { dncOptOutKeywords: 'stop,unsubscribe,وقف,ايقاف,إيقاف,لا ترسل,غير مهتم,بلوك' };

jest.mock('@/lib/prisma', () => ({
  prisma: {
    systemSetting: {
      findUnique: jest.fn(async () => ({ ...memSetting })),
    },
    dncContact: {
      findFirst: jest.fn(async ({ where }: any) => {
        const list: string[] = where?.phone?.in || [];
        for (const p of list) {
          if (memDnc.has(p)) return memDnc.get(p);
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        const list: string[] = where?.phone?.in || [];
        return list.map((p) => memDnc.get(p)).filter(Boolean);
      }),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        const existing = memDnc.get(where.phone);
        const next = existing ? { ...existing, ...update } : { id: `dnc_${where.phone}`, ...create, createdAt: new Date() };
        memDnc.set(where.phone, next);
        return next;
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        let count = 0;
        for (const orItem of where?.OR || []) {
          if (orItem.phone && memDnc.delete(orItem.phone)) count += 1;
        }
        return { count };
      }),
    },
    outreachLead: {
      findUnique: jest.fn(async ({ where }: any) => memLeads.get(where.phone) || null),
      findFirst: jest.fn(async ({ where }: any) => {
        if (where?.phone?.in) {
          for (const p of where.phone.in) {
            if (memLeads.has(p)) return memLeads.get(p);
          }
          return null;
        }
        if (where?.OR) {
          for (const item of where.OR) {
            if (item.phone && memLeads.has(item.phone)) return memLeads.get(item.phone);
            if (item.id) {
              for (const l of memLeads.values()) {
                if (l.id === item.id) return l;
              }
            }
          }
        }
        return null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        const all = Array.from(memLeads.values());
        if (where?.phone?.in) {
          const set = new Set(where.phone.in);
          return all.filter((l) => set.has(l.phone));
        }
        return all;
      }),
      upsert: jest.fn(async ({ where, update, create }: any) => {
        const existing = memLeads.get(where.phone);
        if (existing) {
          const next = { ...existing, ...update };
          if (update.totalSentCount?.increment) {
            next.totalSentCount = (existing.totalSentCount || 0) + update.totalSentCount.increment;
          }
          memLeads.set(where.phone, next);
          return next;
        }
        const created = {
          id: `lead_${memLeads.size + 1}`,
          totalReplyCount: 0,
          isDnc: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...create,
        };
        memLeads.set(where.phone, created);
        return created;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        for (const [k, l] of memLeads.entries()) {
          if (l.id === where.id) {
            const next = { ...l, ...data };
            if (data.totalReplyCount?.increment) {
              next.totalReplyCount = (l.totalReplyCount || 0) + data.totalReplyCount.increment;
            }
            memLeads.set(k, next);
            return next;
          }
        }
        return null;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [k, l] of memLeads.entries()) {
          if (where.phone === l.phone || (where.phone?.in && where.phone.in.includes(l.phone))) {
            memLeads.set(k, { ...l, ...data });
            count += 1;
          }
        }
        return { count };
      }),
    },
    campaignSendLog: {
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `log_${memLogs.length + 1}`, ...data };
        memLogs.push(row);
        return row;
      }),
      findFirst: jest.fn(async ({ where }: any) => {
        const filtered = memLogs.filter((l) => {
          if (where?.leadId && l.leadId !== where.leadId) return false;
          if (where?.status && l.status !== where.status) return false;
          return true;
        });
        return filtered.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime())[0] || null;
      }),
      findMany: jest.fn(async ({ where }: any) => {
        return memLogs.filter((l) => {
          if (where?.campaignId && l.campaignId !== where.campaignId) return false;
          if (where?.status && l.status !== where.status) return false;
          if (where?.repliedAt?.not === null && !l.repliedAt) return false;
          return true;
        });
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const idx = memLogs.findIndex((l) => l.id === where.id);
        if (idx >= 0) {
          memLogs[idx] = { ...memLogs[idx], ...data };
          return memLogs[idx];
        }
        return null;
      }),
    },
  },
}));

import {
  classifyReplySpeed,
  matchAutoDncKeyword,
  recordCampaignSend,
  recordInboundLeadReply,
  checkAndApplyAutoDnc,
  checkCampaignOverlap,
  getVariationStats,
  getBestTimeToSendInsights,
} from '../lib/lead-profile-store';

describe('Part 2 Outreach Features', () => {
  beforeEach(() => {
    memLeads.clear();
    memLogs.length = 0;
    memDnc.clear();
  });

  it('classifies reply speed accurately into fast, normal, and slow', () => {
    expect(classifyReplySpeed(120)).toBe('fast');
    expect(classifyReplySpeed(900)).toBe('fast');
    expect(classifyReplySpeed(3600)).toBe('normal');
    expect(classifyReplySpeed(20000)).toBe('slow');
  });

  it('matches English and Arabic auto-DNC opt-out keywords without false positives', () => {
    expect(matchAutoDncKeyword('Please STOP messaging me')).toBe('stop');
    expect(matchAutoDncKeyword('Unstoppable offer!')).toBeNull();
    expect(matchAutoDncKeyword('لا ترسل لي مرة اخرى')).toBe('لا ترسل');
    expect(matchAutoDncKeyword('ايقاف الرسائل لو سمحت')).toBe('ايقاف');
    expect(matchAutoDncKeyword('غير مهتم شكرا')).toBe('غير مهتم');
  });

  it('tracks lead profiles, variation reply rates, overlap, best time to send, and auto-DNC', async () => {
    const t0 = new Date(2026, 11, 15, 13, 0, 0);
    const tReply = new Date(2026, 11, 15, 13, 5, 0); // 5 min later -> fast, hour 13 (1:00 PM)

    await recordCampaignSend({
      campaignId: 'camp_1',
      campaignName: 'Agency Promo',
      phone: '+201122334455',
      variables: { name: 'Ahmed', 'Agency Name': 'Delta Media', City: 'Cairo' },
      variationId: 'var_1',
      variationTitle: 'Variation 1',
      resolvedMessage: 'Hi Ahmed from Delta Media',
      sentAt: t0,
    });

    await recordCampaignSend({
      campaignId: 'camp_1',
      campaignName: 'Agency Promo',
      phone: '+201099887766',
      variables: { name: 'Sara', 'Agency Name': 'Nile Ads', City: 'Alex' },
      variationId: 'var_2',
      variationTitle: 'Variation 2',
      resolvedMessage: 'Hello Sara from Nile Ads',
      sentAt: t0,
    });

    const replyRes = await recordInboundLeadReply({
      phone: '201122334455',
      replyBody: 'Yes tell me more!',
      repliedAt: tReply,
    });
    expect(replyRes.matched).toBe(true);
    expect(replyRes.replySpeedClass).toBe('fast');
    expect(replyRes.replyDelaySec).toBe(300);

    // Variation stats should show Variation 1 = 100%, Variation 2 = 0%
    const vStats = await getVariationStats('camp_1');
    const v1 = vStats.variations.find((v) => v.variationId === 'var_1');
    const v2 = vStats.variations.find((v) => v.variationId === 'var_2');
    expect(v1?.replyRatePct).toBe(100);
    expect(v2?.replyRatePct).toBe(0);

    // Best time to send should reflect reply hour 13
    const best = await getBestTimeToSendInsights();
    expect(best.hasEnoughData).toBe(true);
    expect(best.fastRepliersCount).toBe(1);
    expect(best.peakWindowLabel).toBeTruthy();

    // Auto-DNC keyword on Sara
    const dncRes = await checkAndApplyAutoDnc({
      phone: '201099887766',
      replyBody: 'غير مهتم وقف',
    });
    expect(dncRes.matched).toBe(true);
    expect(memDnc.has('201099887766')).toBe(true);
    expect(memLeads.get('201099887766')?.isDnc).toBe(true);

    // Overlap check on a new list containing both + a fresh number
    const overlap = await checkCampaignOverlap(['+201122334455', '+201099887766', '+201555000111']);
    expect(overlap.overlapCount).toBe(2);
    const ahmedOverlap = overlap.matches.find((m) => m.normalizedPhone === '201122334455');
    const saraOverlap = overlap.matches.find((m) => m.normalizedPhone === '201099887766');
    expect(ahmedOverlap?.responseStatus).toBe('responded');
    expect(ahmedOverlap?.isDnc).toBe(false);
    expect(saraOverlap?.responseStatus).toBe('no_response');
    expect(saraOverlap?.isDnc).toBe(true);
  });
});
