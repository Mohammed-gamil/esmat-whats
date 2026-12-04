import {
  AutomationExecutionState,
  CsvRow,
  DelaySettings,
  ExecutionLog,
  RecipientQueueItem,
} from '@/types/automation';
import { formatWhatsAppPhone } from './phone-formatter';
import { renderMessageTemplate, resolveSpintax } from './template-engine';

export const MIN_DELAY_SECONDS = 5;

/**
 * Validates and sanitizes delay setting (in seconds or minutes).
 * Minimum delay allowed is 5 seconds to prevent rate-limit flooding while giving full flexibility (10s, 20s, 30s, etc.).
 */
export function validateAndSanitizeDelay(
  delay: number,
  isMinutes: boolean = false
): {
  sanitizedSeconds: number;
  sanitizedMinutes: number;
  totalSeconds: number;
  isValid: boolean;
  warning?: string;
} {
  const rawSeconds = isMinutes ? delay * 60 : delay;

  if (isNaN(rawSeconds) || rawSeconds < MIN_DELAY_SECONDS) {
    return {
      sanitizedSeconds: MIN_DELAY_SECONDS,
      sanitizedMinutes: Math.round((MIN_DELAY_SECONDS / 60) * 100) / 100,
      totalSeconds: MIN_DELAY_SECONDS,
      isValid: false,
      warning: `Minimum delay must be at least ${MIN_DELAY_SECONDS} seconds for delivery safety. Delay set to ${MIN_DELAY_SECONDS}s.`,
    };
  }

  const roundedSeconds = Math.round(rawSeconds);
  return {
    sanitizedSeconds: roundedSeconds,
    sanitizedMinutes: Math.round((roundedSeconds / 60) * 100) / 100,
    totalSeconds: roundedSeconds,
    isValid: true,
  };
}

/**
 * Validates and sanitizes randomized min/max jitter delay bounds (enforces >= MIN_DELAY_SECONDS).
 */
export function validateAndSanitizeDelayRange(
  minSeconds: number,
  maxSeconds?: number
): {
  minDelaySeconds: number;
  maxDelaySeconds: number;
  isValid: boolean;
  warning?: string;
} {
  const minCheck = validateAndSanitizeDelay(minSeconds);
  const rawMax = maxSeconds !== undefined && !isNaN(maxSeconds) ? Math.round(maxSeconds) : minCheck.sanitizedSeconds;
  const sanitizedMax = Math.max(minCheck.sanitizedSeconds, rawMax);

  let warning = minCheck.warning;
  let isValid = minCheck.isValid;
  if (maxSeconds !== undefined && !isNaN(maxSeconds) && rawMax < minCheck.sanitizedSeconds) {
    isValid = false;
    warning = warning || `Max delay adjusted to ${sanitizedMax}s to match minimum delay.`;
  }

  return {
    minDelaySeconds: minCheck.sanitizedSeconds,
    maxDelaySeconds: sanitizedMax,
    isValid,
    warning,
  };
}

/**
 * Computes a randomized delay in seconds within [minDelaySeconds, maxDelaySeconds],
 * strictly enforcing MIN_DELAY_SECONDS (5s) even if legacy/smaller values were stored.
 */
export function computeJitterDelaySeconds(
  delaySettings: DelaySettings,
  rng: () => number = Math.random
): number {
  const hasExplicitRange =
    typeof delaySettings.minDelaySeconds === 'number' ||
    typeof delaySettings.maxDelaySeconds === 'number';

  const baseRaw =
    delaySettings.delaySeconds && delaySettings.delaySeconds > 0
      ? delaySettings.delaySeconds
      : delaySettings.delayMinutes && delaySettings.delayMinutes > 0
      ? Math.round(delaySettings.delayMinutes * 60)
      : 30;

  let minSec: number;
  let maxSec: number;

  if (hasExplicitRange) {
    const rawMin =
      typeof delaySettings.minDelaySeconds === 'number'
        ? delaySettings.minDelaySeconds
        : baseRaw;
    const rawMax =
      typeof delaySettings.maxDelaySeconds === 'number'
        ? delaySettings.maxDelaySeconds
        : rawMin;
    const range = validateAndSanitizeDelayRange(rawMin, rawMax);
    minSec = range.minDelaySeconds;
    maxSec = range.maxDelaySeconds;
  } else {
    const sanitizedBase = validateAndSanitizeDelay(baseRaw).sanitizedSeconds;
    minSec = Math.max(MIN_DELAY_SECONDS, Math.floor(sanitizedBase * 0.85));
    maxSec = Math.max(minSec, Math.ceil(sanitizedBase * 1.15));
  }

  if (maxSec <= minSec) return minSec;
  const clampedRand = Math.min(0.999999, Math.max(0, rng()));
  return minSec + Math.floor(clampedRand * (maxSec - minSec + 1));
}

/**
 * Generates sample rendered previews for templates containing {opt1|opt2} spintax.
 */
export function previewSpintaxVariants(
  template: string,
  sampleRow?: CsvRow,
  count: number = 3
): string[] {
  if (!template) return [];
  const total = Math.min(Math.max(count, 1), 10);
  const previews: string[] = [];
  for (let i = 0; i < total; i++) {
    const rendered = sampleRow
      ? renderMessageTemplate(template, sampleRow)
      : resolveSpintax(template);
    previews.push(rendered);
  }
  return previews;
}

/**
 * Creates an initial automation state for execution.
 */
export function createInitialExecutionState(
  queue: RecipientQueueItem[]
): AutomationExecutionState {
  return {
    status: 'idle',
    currentIndex: 0,
    totalRecipients: queue.length,
    sentCount: 0,
    failedCount: 0,
    skippedDncCount: 0,
    remainingSecondsForNext: 0,
    queue: queue.map((q) => ({ ...q, status: 'queued' })),
    logs: [
      {
        id: `log_init_${Date.now()}`,
        timestamp: new Date().toISOString(),
        type: 'info',
        message: `Automation session initialized with ${queue.length} queued recipient(s).`,
      },
    ],
  };
}

/**
 * Helper to add structured execution log.
 */
export function addExecutionLog(
  logs: ExecutionLog[],
  type: ExecutionLog['type'],
  message: string,
  recipientContact?: string,
  variationTitle?: string
): ExecutionLog[] {
  const newLog: ExecutionLog = {
    id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    type,
    message,
    recipientContact,
    variationTitle,
  };

  // Keep last 100 logs for memory performance
  return [newLog, ...logs.slice(0, 99)];
}

/**
 * Executes real message dispatch via OpenWA Gateway server proxy with human typing simulation & auto +20 prefix.
 */
export async function sendRecipientMessage(
  item: RecipientQueueItem,
  simulateTyping: boolean = true,
  defaultCountryCode: string = '20'
): Promise<{ success: boolean; messageId?: string; error?: string }> {
  if (!item.recipientContact || item.recipientContact.trim() === '') {
    return {
      success: false,
      error: 'Recipient contact/phone column value is empty.',
    };
  }

  // Format phone with +20 Egypt / country code auto-prefix
  const cleanPhone = formatWhatsAppPhone(item.recipientContact, defaultCountryCode);
  if (!cleanPhone || cleanPhone.length < 6) {
    return {
      success: false,
      error: `Invalid phone number format: "${item.recipientContact}". Minimum 6 digits required.`,
    };
  }

  try {
    // Determine if this message has an image attachment
    const hasImage = !!(item.imageUrl && item.imageUrl.trim());

    if (hasImage) {
      // Send the image (with caption = the message text for context)
      const imageRes = await fetch('/api/whatsapp/sessions-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send-image',
          chatId: `${cleanPhone}@c.us`,
          imageUrl: item.imageUrl!.trim(),
          caption: item.resolvedMessage || '',
          simulateTyping: simulateTyping,
          defaultCountryCode: defaultCountryCode,
        }),
      });

      const imageData = await imageRes.json().catch(() => ({}));

      if (!imageRes.ok || !imageData.success) {
        // Fallback: if image send fails, try sending as plain text instead
        console.warn('[automation-engine] Image send failed, falling back to text-only:', imageData.error);
        const textRes = await fetch('/api/whatsapp/sessions-proxy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send-text',
            chatId: `${cleanPhone}@c.us`,
            text: item.resolvedMessage,
            simulateTyping: simulateTyping,
            defaultCountryCode: defaultCountryCode,
          }),
        });
        const textData = await textRes.json().catch(() => ({}));
        if (textRes.ok && textData.success) {
          const msgId = textData.result?.messageId || textData.result?.id || textData.result?.key?.id;
          return { success: true, messageId: msgId };
        }
        return { success: false, error: imageData.error || textData.error || 'Image and text fallback both failed' };
      }

      const imgMsgId = imageData.result?.messageId || imageData.result?.id || imageData.result?.key?.id;
      return { success: true, messageId: imgMsgId };
    }

    // No image — standard text-only send
    const res = await fetch('/api/whatsapp/sessions-proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'send-text',
        chatId: `${cleanPhone}@c.us`,
        text: item.resolvedMessage,
        simulateTyping: simulateTyping,
        defaultCountryCode: defaultCountryCode,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data.success) {
      const msgId = data.result?.messageId || data.result?.id || data.result?.key?.id;
      return { success: true, messageId: msgId };
    }

    if (data.error) {
      return { success: false, error: data.error };
    }

    return {
      success: false,
      error: `Gateway returned unexpected status ${res.status}`,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Failed to reach OpenWA Gateway server.',
    };
  }
}
