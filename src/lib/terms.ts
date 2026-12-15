export const TERMS_VERSION = '1.0';
export const TERMS_EFFECTIVE_DATE = '2026-12-11';

export interface TermsSection {
  title: string;
  body: string;
}

export const TERMS_OF_SERVICE_SECTIONS: TermsSection[] = [
  {
    title: '1. Permitted Use & Anti-Spam Compliance',
    body: 'You are solely responsible for obtaining explicit recipient consent before sending messages, honoring all opt-out and Do-Not-Contact (DNC) requests, and complying with all applicable laws, anti-spam regulations, and WhatsApp / Meta terms of service. Sending unsolicited bulk spam, phishing, malware, or illegal content is strictly prohibited.',
  },
  {
    title: '2. No Affiliation & No Warranty Against Account Restrictions',
    body: 'This software is an independent productivity and sales automation tool and is not affiliated with, endorsed by, or sponsored by WhatsApp LLC or Meta Platforms, Inc. Using unofficial WhatsApp automation always carries inherent risk; the software is provided "as is" without warranty against number warnings, temporary rate-limits, or account bans.',
  },
  {
    title: '3. Subscription License, Hardware Binding & Dynamic Quotas',
    body: 'Each license key grants a non-transferable, time-limited right to run the desktop application on the authorized number of hardware seats. Plan entitlements (including maximum WhatsApp sessions, daily message quotas, AI Auto-Reply, and Group Suite access) are cryptographically signed by the license server and may be updated dynamically on renewal, upgrade, or administrative adjustment.',
  },
  {
    title: '4. Revocation & Updates',
    body: 'Licenses may be suspended or revoked in the event of chargebacks, key sharing beyond authorized seats, tampering with license checks, or abusive activity. Security or protocol updates may be marked mandatory to keep your workspace compatible and protected.',
  },
];

export const PRIVACY_POLICY_SECTIONS: TermsSection[] = [
  {
    title: '1. 100% Local Customer & Message Storage',
    body: 'Your contacts, phone numbers, CSV/Excel lead lists, campaign templates, message history, and your own AI provider API keys remain stored exclusively on your local PC inside an encrypted vault and local SQLite database. Your lead lists and message contents are never uploaded to our license server.',
  },
  {
    title: '2. Zero-PII Aggregate Behavioral Telemetry',
    body: 'To improve deliverability tools, monitor quota compliance, and understand product performance, the application collects anonymous behavioral counters only: campaign start/completion/stop statistics (such as variation counts, stop percentages, and stop hours), ISO-2 country dialing prefix counts, AI response/handover/opt-out rates, group tool usage counts, and app navigation counts.',
  },
  {
    title: '3. How Contact Uniqueness Is Counted Privately',
    body: 'Unique contacts reached and country distributions are counted locally using a one-way salted SHA-256 hash stored only on your PC and an ISO-2 country code derived from dialing prefixes. Raw phone numbers, contact names, group titles, and chat messages are never transmitted.',
  },
  {
    title: '4. AI Provider Requests (BYOK)',
    body: 'When you enable Bring-Your-Own-Key (BYOK) AI Auto-Reply, conversation turns needed to draft a reply are sent directly from your PC to the AI provider endpoint you configured under your own API credentials.',
  },
];
