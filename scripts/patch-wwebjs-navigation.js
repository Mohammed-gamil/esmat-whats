/**
 * Patches whatsapp-web.js for compatibility with modern WhatsApp Web (2025/2026+),
 * headless Chromium navigation resiliency, and reliable DOM QR code extraction.
 *
 * Fixes addressed:
 * 1. AuthStore.js: Protects ExposeAuthStore against null/missing internal modules (WAWebSocketModel, etc.)
 * 2. Constants.js: Updates outdated Chrome 101 user-agent to modern Windows Chrome 133
 * 3. Client.js:
 *    - Navigation resiliency during inject()
 *    - Modern DOM-based needAuthentication check when WAWebSocketModel is null
 *    - Modern DOM div[data-ref] polling fallback for QR code emission
 *    - Safe state listener bindings so missing Socket/Cmd modules do not throw
 *    - Safe ClientInfo serialization
 */
'use strict';

const fs = require('fs');
const path = require('path');

const WWJS_ROOTS = [
  path.join(__dirname, '..', 'openwa', 'node_modules', 'whatsapp-web.js'),
  path.join(__dirname, '..', 'openwa-bundle', 'node_modules', 'whatsapp-web.js'),
  path.join(__dirname, '..', 'node_modules', 'whatsapp-web.js'),
];

function normalizeEol(str) {
  return str.replace(/\r\n/g, '\n');
}

function writeNormalized(filePath, content, isCrlf) {
  const finalContent = isCrlf ? content.replace(/\n/g, '\r\n') : content;
  fs.writeFileSync(filePath, finalContent, 'utf8');
}

function patchAuthStore(pkgRoot) {
  const filePath = path.join(pkgRoot, 'src', 'util', 'Injected', 'AuthStore', 'AuthStore.js');
  if (!fs.existsSync(filePath)) return false;

  const rawSource = fs.readFileSync(filePath, 'utf8');
  const isCrlf = rawSource.includes('\r\n');
  let source = normalizeEol(rawSource);

  if (source.includes('// [PATCHED: SAFE EXPOSE AUTH STORE]')) {
    console.log(`[patch-wwebjs] AuthStore already patched: ${filePath}`);
    return true;
  }

  const safeAuthStore = normalizeEol(`// [PATCHED: SAFE EXPOSE AUTH STORE]
exports.ExposeAuthStore = () => {
    window.AuthStore = window.AuthStore || {};
    try { window.AuthStore.AppState = window.require?.('WAWebSocketModel')?.Socket; } catch (e) {}
    try { window.AuthStore.Cmd = window.require?.('WAWebCmd')?.Cmd; } catch (e) {}
    try { window.AuthStore.Conn = window.require?.('WAWebConnModel')?.Conn; } catch (e) {}
    try {
        window.AuthStore.OfflineMessageHandler = window.require?.(
            'WAWebOfflineHandler',
        )?.OfflineMessageHandler;
    } catch (e) {}
    try {
        window.AuthStore.PairingCodeLinkUtils = window.require?.(
            'WAWebAltDeviceLinkingApi',
        );
    } catch (e) {}
    try { window.AuthStore.Base64Tools = window.require?.('WABase64'); } catch (e) {}
    try {
        window.AuthStore.RegistrationUtils = {
            ...(window.require?.('WAWebCompanionRegClientUtils') || {}),
            ...(window.require?.('WAWebAdvSignatureApi') || {}),
            ...(window.require?.('WAWebUserPrefsInfoStore') || {}),
            ...(window.require?.('WAWebSignalStoreApi') || {}),
        };
    } catch (e) {}
};`);

  const originalTarget = normalizeEol(`exports.ExposeAuthStore = () => {
    window.AuthStore = {};
    window.AuthStore.AppState = window.require('WAWebSocketModel').Socket;
    window.AuthStore.Cmd = window.require('WAWebCmd').Cmd;
    window.AuthStore.Conn = window.require('WAWebConnModel').Conn;
    window.AuthStore.OfflineMessageHandler = window.require(
        'WAWebOfflineHandler',
    ).OfflineMessageHandler;
    window.AuthStore.PairingCodeLinkUtils = window.require(
        'WAWebAltDeviceLinkingApi',
    );
    window.AuthStore.Base64Tools = window.require('WABase64');
    window.AuthStore.RegistrationUtils = {
        ...window.require('WAWebCompanionRegClientUtils'),
        ...window.require('WAWebAdvSignatureApi'),
        ...window.require('WAWebUserPrefsInfoStore'),
        ...window.require('WAWebSignalStoreApi'),
    };
};`);

  if (source.includes(originalTarget)) {
    source = source.replace(originalTarget, safeAuthStore);
    writeNormalized(filePath, source, isCrlf);
    console.log(`[patch-wwebjs] Successfully patched AuthStore: ${filePath}`);
    return true;
  }

  const fnRegex = /exports\.ExposeAuthStore\s*=\s*\(\)\s*=>\s*\{[\s\S]*?\};/;
  if (fnRegex.test(source)) {
    source = source.replace(fnRegex, safeAuthStore);
    writeNormalized(filePath, source, isCrlf);
    console.log(`[patch-wwebjs] Successfully patched AuthStore (regex): ${filePath}`);
    return true;
  }

  console.warn(`[patch-wwebjs] Could not find ExposeAuthStore target in ${filePath}`);
  return false;
}

function patchConstants(pkgRoot) {
  const filePath = path.join(pkgRoot, 'src', 'util', 'Constants.js');
  if (!fs.existsSync(filePath)) return false;

  const rawSource = fs.readFileSync(filePath, 'utf8');
  const isCrlf = rawSource.includes('\r\n');
  let source = normalizeEol(rawSource);

  const modernUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
  if (source.includes(modernUa)) {
    console.log(`[patch-wwebjs] Constants already patched: ${filePath}`);
    return true;
  }

  const oldUaRegex = /userAgent:\s*['"][^'"]*Chrome\/[0-9.]+[^'"]*['"],?/;
  if (oldUaRegex.test(source)) {
    source = source.replace(oldUaRegex, `userAgent:\n        '${modernUa}',`);
    writeNormalized(filePath, source, isCrlf);
    console.log(`[patch-wwebjs] Successfully patched Constants userAgent: ${filePath}`);
    return true;
  }

  console.warn(`[patch-wwebjs] Could not find userAgent in ${filePath}`);
  return false;
}

function patchClient(pkgRoot) {
  const filePath = path.join(pkgRoot, 'src', 'Client.js');
  if (!fs.existsSync(filePath)) return false;

  const rawSource = fs.readFileSync(filePath, 'utf8');
  const isCrlf = rawSource.includes('\r\n');
  let source = normalizeEol(rawSource);

  let modified = false;

  // 1. Initial window.Debug check loop
  const targetLoop = normalizeEol(`        while (start > Date.now() - timeout) {
            res = await this.pupPage.evaluate(
                'window.Debug?.VERSION != undefined',
            );
            if (res) {
                break;
            }
            await new Promise((r) => setTimeout(r, 200));
        }`);

  const replacementLoop = normalizeEol(`        // [PATCHED: NAVIGATION-RESILIENT INJECT]
        while (start > Date.now() - timeout) {
            try {
                res = await this.pupPage.evaluate(
                    'window.Debug?.VERSION != undefined',
                );
            } catch (err) {
                // WhatsApp Web is navigating / reloading; ignore and wait for next context
                res = false;
            }
            if (res) {
                break;
            }
            await new Promise((r) => setTimeout(r, 200));
        }`);

  if (source.includes(targetLoop)) {
    source = source.replace(targetLoop, replacementLoop);
    modified = true;
  }

  // 2. Patch auth check loop & needAuthentication
  const targetAuthCheckUnpatched = normalizeEol(`        await this.setDeviceName(
            this.options.deviceName,
            this.options.browserName,
        );
        const pairWithPhoneNumber = this.options.pairWithPhoneNumber;
        const version = await this.getWWebVersion();

        await this.pupPage.evaluate(ExposeAuthStore);

        const needAuthentication = await this.pupPage.evaluate(async () => {
            let state = window.require('WAWebSocketModel').Socket.state;

            if (
                state === 'OPENING' ||
                state === 'UNLAUNCHED' ||
                state === 'PAIRING'
            ) {
                // wait till state changes
                await new Promise((r) => {
                    window
                        .require('WAWebSocketModel')
                        .Socket.on(
                            'change:state',
                            function waitTillInit(_AppState, state) {
                                if (
                                    state !== 'OPENING' &&
                                    state !== 'UNLAUNCHED' &&
                                    state !== 'PAIRING'
                                ) {
                                    window
                                        .require('WAWebSocketModel')
                                        .Socket.off(
                                            'change:state',
                                            waitTillInit,
                                        );
                                    r();
                                }
                            },
                        );
                });
            }
            state = window.require('WAWebSocketModel').Socket.state;
            return state == 'UNPAIRED' || state == 'UNPAIRED_IDLE';
        });`);

  const replacementAuthBlock = normalizeEol(`        const pairWithPhoneNumber = this.options.pairWithPhoneNumber;
        let version = '';
        let needAuthentication = false;
        let authCheckDone = false;
        const authCheckStart = Date.now();
        while (Date.now() - authCheckStart < timeout && !authCheckDone) {
            try {
                await this.setDeviceName(
                    this.options.deviceName,
                    this.options.browserName,
                );
                version = await this.getWWebVersion();
                await this.pupPage.evaluate(ExposeAuthStore);

                // [PATCHED: SAFE NEED_AUTHENTICATION CHECK]
                needAuthentication = await this.pupPage.evaluate(async () => {
                    try {
                        const wsModel = window.require?.('WAWebSocketModel');
                        if (wsModel?.Socket) {
                            let state = wsModel.Socket.state;
                            if (
                                state === 'OPENING' ||
                                state === 'UNLAUNCHED' ||
                                state === 'PAIRING'
                            ) {
                                await new Promise((r) => {
                                    wsModel.Socket.on(
                                        'change:state',
                                        function waitTillInit(_AppState, s) {
                                            if (
                                                s !== 'OPENING' &&
                                                s !== 'UNLAUNCHED' &&
                                                s !== 'PAIRING'
                                            ) {
                                                wsModel.Socket.off(
                                                    'change:state',
                                                    waitTillInit,
                                                );
                                                r();
                                            }
                                        },
                                    );
                                });
                            }
                            state = wsModel.Socket.state;
                            return state == 'UNPAIRED' || state == 'UNPAIRED_IDLE';
                        }
                    } catch (e) {}

                    // DOM fallback: if QR canvas/data-ref exists, we need auth. If chat list exists, we are authenticated.
                    const hasQr = !!document.querySelector('div[data-ref], canvas');
                    if (hasQr) return true;
                    const hasChats = !!document.querySelector('#pane-side, [data-testid="chat-list"]');
                    if (hasChats) return false;
                    return true;
                });
                authCheckDone = true;
            } catch (err) {
                // Navigation or context destroyed while exposing auth store; wait and retry
                await new Promise((r) => setTimeout(r, 300));
            }
        }
        if (!authCheckDone) {
            throw 'auth state check timeout';
        }`);

  if (source.includes(targetAuthCheckUnpatched)) {
    source = source.replace(targetAuthCheckUnpatched, replacementAuthBlock);
    modified = true;
  } else {
    // If the earlier version of the patch was applied, upgrade the needAuthentication inner snippet
    const targetOlderPatchedSnippet = normalizeEol(`                needAuthentication = await this.pupPage.evaluate(async () => {
                    let state = window.require('WAWebSocketModel').Socket.state;

                    if (
                        state === 'OPENING' ||
                        state === 'UNLAUNCHED' ||
                        state === 'PAIRING'
                    ) {
                        // wait till state changes
                        await new Promise((r) => {
                            window
                                .require('WAWebSocketModel')
                                .Socket.on(
                                    'change:state',
                                    function waitTillInit(_AppState, state) {
                                        if (
                                            state !== 'OPENING' &&
                                            state !== 'UNLAUNCHED' &&
                                            state !== 'PAIRING'
                                        ) {
                                            window
                                                .require('WAWebSocketModel')
                                                .Socket.off(
                                                    'change:state',
                                                    waitTillInit,
                                                );
                                            r();
                                        }
                                    },
                                );
                        });
                    }
                    state = window.require('WAWebSocketModel').Socket.state;
                    return state == 'UNPAIRED' || state == 'UNPAIRED_IDLE';
                });`);

    const replacementNeedAuthInner = normalizeEol(`                // [PATCHED: SAFE NEED_AUTHENTICATION CHECK]
                needAuthentication = await this.pupPage.evaluate(async () => {
                    try {
                        const wsModel = window.require?.('WAWebSocketModel');
                        if (wsModel?.Socket) {
                            let state = wsModel.Socket.state;
                            if (
                                state === 'OPENING' ||
                                state === 'UNLAUNCHED' ||
                                state === 'PAIRING'
                            ) {
                                await new Promise((r) => {
                                    wsModel.Socket.on(
                                        'change:state',
                                        function waitTillInit(_AppState, s) {
                                            if (
                                                s !== 'OPENING' &&
                                                s !== 'UNLAUNCHED' &&
                                                s !== 'PAIRING'
                                            ) {
                                                wsModel.Socket.off(
                                                    'change:state',
                                                    waitTillInit,
                                                );
                                                r();
                                            }
                                        },
                                    );
                                });
                            }
                            state = wsModel.Socket.state;
                            return state == 'UNPAIRED' || state == 'UNPAIRED_IDLE';
                        }
                    } catch (e) {}

                    // DOM fallback: if QR canvas/data-ref exists, we need auth. If chat list exists, we are authenticated.
                    const hasQr = !!document.querySelector('div[data-ref], canvas');
                    if (hasQr) return true;
                    const hasChats = !!document.querySelector('#pane-side, [data-testid="chat-list"]');
                    if (hasChats) return false;
                    return true;
                });`);

    if (source.includes(targetOlderPatchedSnippet)) {
      source = source.replace(targetOlderPatchedSnippet, replacementNeedAuthInner);
      modified = true;
    }
  }

  // 3. Patch onQRChangedEvent & RegistrationUtils evaluate block
  const targetQrBlock = normalizeEol(`                await this.pupPage.evaluate(async () => {
                    const registrationInfo =
                        await window.AuthStore.RegistrationUtils.waSignalStore.getRegistrationInfo();
                    const noiseKeyPair =
                        await window.AuthStore.RegistrationUtils.waNoiseInfo.get();
                    const staticKeyB64 = window.AuthStore.Base64Tools.encodeB64(
                        noiseKeyPair.staticKeyPair.pubKey,
                    );
                    const identityKeyB64 =
                        window.AuthStore.Base64Tools.encodeB64(
                            registrationInfo.identityKeyPair.pubKey,
                        );
                    const platform =
                        window.AuthStore.RegistrationUtils.DEVICE_PLATFORM;
                    const getQR = (ref) =>
                        ref +
                        ',' +
                        staticKeyB64 +
                        ',' +
                        identityKeyB64 +
                        ',' +
                        window
                            .require('WAWebUserPrefsMultiDevice')
                            .getADVSecretKey() +
                        ',' +
                        platform;
                    window.onQRChangedEvent(getQR(window.AuthStore.Conn.ref)); // initial qr
                    window.AuthStore.Conn.on('change:ref', (_, ref) => {
                        window.onQRChangedEvent(getQR(ref));
                    }); // future QR changes
                });`);

  const replacementQrBlock = normalizeEol(`                // [PATCHED: RESILIENT QR EMISSION WITH DOM POLLING]
                await this.pupPage.evaluate(async () => {
                    let lastEmittedQr = null;

                    // 1. Try legacy AuthStore event if available
                    try {
                        const registrationInfo =
                            await window.AuthStore?.RegistrationUtils?.waSignalStore?.getRegistrationInfo?.();
                        const noiseKeyPair =
                            await window.AuthStore?.RegistrationUtils?.waNoiseInfo?.get?.();
                        if (registrationInfo && noiseKeyPair) {
                            const staticKeyB64 = window.AuthStore.Base64Tools.encodeB64(
                                noiseKeyPair.staticKeyPair.pubKey,
                            );
                            const identityKeyB64 =
                                window.AuthStore.Base64Tools.encodeB64(
                                    registrationInfo.identityKeyPair.pubKey,
                                );
                            const platform =
                                window.AuthStore.RegistrationUtils.DEVICE_PLATFORM;
                            const advKey = window
                                .require('WAWebUserPrefsMultiDevice')
                                ?.getADVSecretKey?.();
                            const getQR = (ref) =>
                                ref +
                                ',' +
                                staticKeyB64 +
                                ',' +
                                identityKeyB64 +
                                ',' +
                                advKey +
                                ',' +
                                platform;

                            if (window.AuthStore?.Conn?.ref) {
                                lastEmittedQr = getQR(window.AuthStore.Conn.ref);
                                window.onQRChangedEvent(lastEmittedQr);
                            }

                            window.AuthStore?.Conn?.on?.('change:ref', (_, ref) => {
                                if (ref) {
                                    lastEmittedQr = getQR(ref);
                                    window.onQRChangedEvent(lastEmittedQr);
                                }
                            });
                        }
                    } catch (err) {
                        // RegistrationUtils not available in this build; DOM polling handles it below
                    }

                    // 2. Modern WhatsApp Web: poll DOM for div[data-ref]
                    const checkDomQr = () => {
                        const qrDiv = document.querySelector('div[data-ref]');
                        if (qrDiv) {
                            const ref = qrDiv.getAttribute('data-ref');
                            if (ref && ref !== lastEmittedQr) {
                                lastEmittedQr = ref;
                                window.onQRChangedEvent(ref);
                            }
                        }
                    };
                    checkDomQr();
                    const qrPoller = setInterval(checkDomQr, 500);
                    window.addEventListener('unload', () => clearInterval(qrPoller), { once: true });
                });`);

  if (source.includes(targetQrBlock)) {
    source = source.replace(targetQrBlock, replacementQrBlock);
    modified = true;
  }

  // 4. Patch state listeners block
  const targetStateListeners = normalizeEol(`        await this.pupPage.evaluate(() => {
            window
                .require('WAWebSocketModel')
                .Socket.on('change:state', (_AppState, state) => {
                    window.onAuthAppStateChangedEvent(state);
                });
            window
                .require('WAWebSocketModel')
                .Socket.on('change:hasSynced', () => {
                    window.onAppStateHasSyncedEvent();
                });
            // A warm profile can restore to hasSynced=true before this listener exists; the edge
            // then never fires again. Fire once on the already-reached level as well.
            if (window.require('WAWebSocketModel').Socket.hasSynced) {
                window.onAppStateHasSyncedEvent();
            }
            const Cmd = window.require('WAWebCmd').Cmd;
            Cmd.on('offline_progress_update_from_bridge', () => {
                window.onOfflineProgressUpdateEvent(
                    window.AuthStore.OfflineMessageHandler.getOfflineDeliveryProgress(),
                );
            });
            Cmd.on('logout', async () => {
                await window.onLogoutEvent();
            });
            Cmd.on('logout_from_bridge', async () => {
                await window.onLogoutEvent();
            });
        });`);

  const replacementStateListeners = normalizeEol(`        // [PATCHED: SAFE STATE LISTENERS + DOM AUTH SYNC]
        await this.pupPage.evaluate(() => {
            try {
                const socket = window.require?.('WAWebSocketModel')?.Socket;
                if (socket) {
                    socket.on('change:state', (_AppState, state) => {
                        window.onAuthAppStateChangedEvent?.(state);
                    });
                    socket.on('change:hasSynced', () => {
                        window.onAppStateHasSyncedEvent?.();
                    });
                    if (socket.hasSynced) {
                        window.onAppStateHasSyncedEvent?.();
                    }
                }
            } catch (e) {}

            try {
                const Cmd = window.require?.('WAWebCmd')?.Cmd;
                if (Cmd) {
                    Cmd.on('offline_progress_update_from_bridge', () => {
                        window.onOfflineProgressUpdateEvent?.(
                            window.AuthStore?.OfflineMessageHandler?.getOfflineDeliveryProgress?.(),
                        );
                    });
                    Cmd.on('logout', async () => {
                        await window.onLogoutEvent?.();
                    });
                    Cmd.on('logout_from_bridge', async () => {
                        await window.onLogoutEvent?.();
                    });
                }
            } catch (e) {}

            // DOM-based auth state watcher for modern WhatsApp Web:
            // When user scans QR, chat list elements appear in DOM
            let authPollInterval = setInterval(() => {
                const hasChats = !!document.querySelector('#pane-side, [data-testid="chat-list"]');
                if (hasChats) {
                    clearInterval(authPollInterval);
                    window.onAppStateHasSyncedEvent?.();
                }
            }, 1000);
            window.addEventListener('unload', () => clearInterval(authPollInterval), { once: true });
        });`);

  if (source.includes(targetStateListeners)) {
    source = source.replace(targetStateListeners, replacementStateListeners);
    modified = true;
  }

  // 5. Patch ClientInfo serialization
  const targetClientInfo = normalizeEol(`                    this.info = new ClientInfo(
                        this,
                        await this.pupPage.evaluate(() => {
                            return {
                                ...window
                                    .require('WAWebConnModel')
                                    .Conn.serialize(),
                                wid:
                                    window
                                        .require('WAWebUserPrefsMeUser')
                                        .getMaybeMePnUser() ||
                                    window
                                        .require('WAWebUserPrefsMeUser')
                                        .getMaybeMeLidUser(),
                            };
                        }),
                    );`);

  const replacementClientInfo = normalizeEol(`                    // [PATCHED: SAFE CLIENT INFO SERIALIZE]
                    this.info = new ClientInfo(
                        this,
                        await this.pupPage.evaluate(() => {
                            try {
                                const conn = window.require?.('WAWebConnModel')?.Conn;
                                const userPrefs = window.require?.('WAWebUserPrefsMeUser');
                                return {
                                    ...(conn?.serialize ? conn.serialize() : {}),
                                    wid:
                                        userPrefs?.getMaybeMePnUser?.() ||
                                        userPrefs?.getMaybeMeLidUser?.(),
                                };
                            } catch (e) {
                                return {};
                            }
                        }),
                    );`);

  if (source.includes(targetClientInfo)) {
    source = source.replace(targetClientInfo, replacementClientInfo);
    modified = true;
  }

  if (modified) {
    writeNormalized(filePath, source, isCrlf);
    console.log(`[patch-wwebjs] Successfully patched Client.js: ${filePath}`);
    return true;
  } else if (source.includes('// [PATCHED: RESILIENT QR EMISSION WITH DOM POLLING]')) {
    console.log(`[patch-wwebjs] Client.js already fully patched: ${filePath}`);
    return true;
  }

  console.warn(`[patch-wwebjs] No modifications applied to Client.js: ${filePath}`);
  return false;
}

function patchPackage(pkgRoot) {
  if (!fs.existsSync(pkgRoot)) return false;
  console.log(`[patch-wwebjs] Processing package root: ${pkgRoot}`);
  patchAuthStore(pkgRoot);
  patchConstants(pkgRoot);
  patchClient(pkgRoot);
  return true;
}

function main() {
  let anyPatched = false;
  for (const p of WWJS_ROOTS) {
    if (patchPackage(p)) {
      anyPatched = true;
    }
  }
  if (!anyPatched) {
    console.log('[patch-wwebjs] No target whatsapp-web.js packages found to patch.');
  }
}

if (require.main === module) {
  main();
}

module.exports = { patchPackage, patchClientFile: (fp) => patchPackage(path.dirname(path.dirname(fp))), main };
