/**
 * Per-chat message coalescer (debouncer) + AI-sent echo detector.
 *
 * 1. When a prospect sends 3 short messages in 2 seconds ("Hi" / "I need info" / "about pricing"),
 *    we buffer them for `debounceMs` and merge them with `\n` into ONE LLM turn — saving ~70% tokens
 *    and producing one natural reply instead of 3 disjointed replies.
 * 2. When our AI sends a reply, we record its normalized signature for 60s so when OpenWA echoes
 *    `message.sent` (`fromMe: true`), we know it was the AI and NOT the owner replying manually.
 */

interface PendingBucket {
  texts: string[];
  timer: ReturnType<typeof setTimeout>;
  callbacks: Array<(mergedText: string | null) => void>;
}

const pendingByChat = new Map<string, PendingBucket>();
const recentAiSends = new Map<string, number>(); // key -> expiresAtMs

function normalizeEchoKey(digits: string, text: string): string {
  const cleanDigits = digits.replace(/[^\d]/g, '');
  const cleanText = text.trim().slice(0, 120);
  return `${cleanDigits}:${cleanText}`;
}

export function markAiSent(digits: string, text: string): void {
  const now = Date.now();
  // Prune expired entries opportunistically
  for (const [k, exp] of recentAiSends.entries()) {
    if (exp < now) recentAiSends.delete(k);
  }
  recentAiSends.set(normalizeEchoKey(digits, text), now + 90_000);
}

export function isRecentlyAiSent(digits: string, text: string): boolean {
  const key = normalizeEchoKey(digits, text);
  const exp = recentAiSends.get(key);
  if (!exp) return false;
  if (exp < Date.now()) {
    recentAiSends.delete(key);
    return false;
  }
  return true;
}

/**
 * Buffers inbound messages for `chatKey` for `debounceMs`.
 * Only the LAST caller in a burst resolves with the merged text (`"msg1\nmsg2"`);
 * earlier superseded callers resolve with `null` so only one AI reply fires.
 */
export function coalesceInboundMessage(
  chatKey: string,
  text: string,
  debounceMs: number
): Promise<string | null> {
  if (!debounceMs || debounceMs <= 0) {
    return Promise.resolve(text);
  }

  return new Promise((resolve) => {
    const existing = pendingByChat.get(chatKey);
    if (existing) {
      clearTimeout(existing.timer);
      existing.texts.push(text);
      existing.callbacks.push(resolve);
      existing.timer = setTimeout(() => flushBucket(chatKey), debounceMs);
      if (existing.timer.unref) existing.timer.unref();
      return;
    }

    const bucket: PendingBucket = {
      texts: [text],
      callbacks: [resolve],
      timer: setTimeout(() => flushBucket(chatKey), debounceMs),
    };
    if (bucket.timer.unref) bucket.timer.unref();
    pendingByChat.set(chatKey, bucket);
  });
}

function flushBucket(chatKey: string): void {
  const bucket = pendingByChat.get(chatKey);
  if (!bucket) return;
  pendingByChat.delete(chatKey);

  const merged = bucket.texts.join('\n');
  const lastIdx = bucket.callbacks.length - 1;
  bucket.callbacks.forEach((cb, idx) => {
    cb(idx === lastIdx ? merged : null);
  });
}

export function clearDebouncerForTesting(): void {
  for (const bucket of pendingByChat.values()) {
    clearTimeout(bucket.timer);
  }
  pendingByChat.clear();
  recentAiSends.clear();
}
