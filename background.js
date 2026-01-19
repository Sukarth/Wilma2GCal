import { CONFIG } from './config.js';

const DEFAULT_SETTINGS = {
    geminiApiKey: '',
    calendarId: 'auto',
    syncIntervalMinutes: 60,
    backgroundSyncEnabled: true,
    silentBackgroundMode: true,
    maxMessagesPerSync: 100,
    wilmaUsername: '',
    wilmaPassword: ''
};

const STORAGE_KEYS = {
    SETTINGS: 'settings',
    PROCESSED: 'processedMessages',
    LAST_SYNC: 'lastSync',
    OAUTH_TOKENS: 'oauthTokens'
};

let cachedManifest = null;

async function getManifest() {
    if (!cachedManifest) {
        cachedManifest = chrome.runtime.getManifest();
    }
    return cachedManifest;
}

async function getOAuthConfig() {
    const manifest = await getManifest();
    return {
        clientId: manifest.oauth2.client_id,
        redirectUri: chrome.identity.getRedirectURL('oauth2'),
        authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        scope: manifest.oauth2.scopes.join(' ')
    };
}

let syncInProgress = false;

chrome.runtime.onInstalled.addListener(async () => {
    const settings = await getSettings();
    await ensureAlarm(settings);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'LOGIN') {
        startOAuthFlow()
            .then(() => sendResponse({ ok: true }))
            .catch(error => sendResponse({ ok: false, error: String(error) }));
        return true;
    }

    if (message?.type === 'LOGOUT') {
        logout()
            .then(() => sendResponse({ ok: true }))
            .catch(error => sendResponse({ ok: false, error: String(error) }));
        return true;
    }

    if (message?.type === 'CHECK_AUTH') {
        checkAuth()
            .then(isAuthenticated => sendResponse({ ok: true, isAuthenticated }))
            .catch(error => sendResponse({ ok: false, isAuthenticated: false }));
        return true;
    }

    if (message?.type === 'SYNC_NOW') {
        syncMessages()
            .then(result => sendResponse(result))
            .catch(error => sendResponse({ ok: false, error: String(error) }));
        return true;
    }

    if (message?.type === 'GET_STATUS') {
        getStatus()
            .then(status => sendResponse(status))
            .catch(error => sendResponse({ ok: false, error: String(error) }));
        return true;
    }

    if (message?.type === 'SETTINGS_UPDATED') {
        ensureAlarm(message.settings)
            .then(() => sendResponse({ ok: true }))
            .catch(error => sendResponse({ ok: false, error: String(error) }));
        return true;
    }

    return false;
});

chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === 'wilma-sync') {
        syncMessages();
    }
});

async function getStatus() {
    const lastSync = await getFromStorage(STORAGE_KEYS.LAST_SYNC, null);
    return { ok: true, lastSync };
}

async function ensureAlarm(settings) {
    await chrome.alarms.clear('wilma-sync');
    if (!settings.backgroundSyncEnabled) {
        return;
    }
    const periodInMinutes = Math.max(5, Number(settings.syncIntervalMinutes) || 60);
    chrome.alarms.create('wilma-sync', { periodInMinutes });
}

function sendProgressToPopup(message) {
    chrome.runtime.sendMessage({ type: 'SYNC_PROGRESS', message }).catch(() => { });
}

async function loginToWilma(username, password) {
    const baseUrl = CONFIG.WILMA_BASE_URL || 'https://yvkoulut.inschool.fi';

    const loginPageResponse = await fetch(`${baseUrl}/login`, {
        credentials: 'include',
        headers: { 'Accept': 'text/html' }
    });

    if (!loginPageResponse.ok) {
        throw new Error(`Failed to load login page: ${loginPageResponse.status}`);
    }

    const loginPageHtml = await loginPageResponse.text();

    const sessionIdMatch = loginPageHtml.match(/name="SESSIONID"\s+value="([^"]+)"/);
    const sessionId = sessionIdMatch ? sessionIdMatch[1] : '';

    const formData = new URLSearchParams();
    formData.append('Login', username);
    formData.append('Password', password);
    formData.append('SESSIONID', sessionId);
    formData.append('submit', 'Kirjaudu sisään');

    const loginResponse = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        credentials: 'include',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Accept': 'text/html'
        },
        body: formData.toString()
    });

    if (!loginResponse.ok) {
        throw new Error(`Login request failed: ${loginResponse.status}`);
    }

    const finalUrl = loginResponse.url;
    if (finalUrl.includes('loginfailed')) {
        throw new Error('Login failed. Please check your Wilma username and password in settings.');
    }

    if (finalUrl.includes('/login')) {
        const html = await loginResponse.text();
        if (html.includes('Istunnon tunniste') || html.includes('SESSIONID')) {
            throw new Error('Session error during login. Please try again.');
        }
    }

    return true;
}

async function fetchMessagesDirectly(settings) {
    const messagesListUrl = `${CONFIG.WILMA_BASE_URL || 'https://yvkoulut.inschool.fi'}/messages/list`;

    let response = await fetch(messagesListUrl, {
        credentials: 'include',
        headers: {
            'Accept': 'application/json',
            'X-Requested-With': 'XMLHttpRequest'
        }
    });

    if (!response.ok) {
        throw new Error(`Failed to fetch messages: ${response.status}`);
    }

    const contentType = response.headers.get('content-type');
    let json;

    try {
        json = await response.json();
    } catch (error) {
        if (!settings.wilmaUsername || !settings.wilmaPassword) {
            throw new Error('Not logged in to Wilma. Please add your Wilma credentials in settings or disable silent mode.');
        }

        console.log('[Wilma2GCal] User not logged in: attempting login...');
        await loginToWilma(settings.wilmaUsername, settings.wilmaPassword);

        response = await fetch(messagesListUrl, {
            credentials: 'include',
            headers: {
                'Accept': 'application/json',
                'X-Requested-With': 'XMLHttpRequest'
            }
        });

        if (!response.ok) {
            throw new Error(`Failed to fetch messages after login: ${response.status}`);
        }

        json = await response.json();
    }

    if (!json || !json.Messages) {
        throw new Error('Failed to get messages from Wilma API. Please check your credentials.');
    }

    return parseMessagesFromJson(json.Messages);
}

function parseMessagesFromJson(messages) {
    return messages.map(msg => {
        const baseUrl = CONFIG.WILMA_BASE_URL || 'https://yvkoulut.inschool.fi';
        return {
            id: String(msg.Id),
            title: msg.Subject,
            url: `${baseUrl}/messages/${msg.Id}`,
            sender: msg.Sender || (msg.Senders && msg.Senders[0] ? msg.Senders[0].Name : 'Unknown'),
            sentAt: msg.TimeStamp
        };
    });
}

async function syncMessages() {
    if (syncInProgress) {
        return { ok: false, error: 'Sync already in progress.' };
    }
    syncInProgress = true;

    try {
        const settings = await getSettings();

        if (!settings.geminiApiKey) {
            syncInProgress = false;
            return { ok: false, error: 'Missing Gemini API key. Please add it in Settings.' };
        }

        // Handle calendar selection
        if (settings.calendarId === 'auto' || !settings.calendarId) {
            // Auto mode: create/use dedicated "Wilma Events" calendar
            try {
                const wilmaCalendarId = await ensureWilmaCalendar(settings);
                settings.calendarId = wilmaCalendarId;
                console.log('[Wilma2GCal] Using Wilma Events calendar:', wilmaCalendarId);
            } catch (error) {
                console.warn('[Wilma2GCal] Failed to create/find Wilma Events calendar, falling back to primary:', error);
                settings.calendarId = 'primary';
            }
        } else if (settings.calendarId === 'primary') {
            // Primary mode: use main Google Calendar
            console.log('[Wilma2GCal] Using primary calendar');
        } else {
            // Custom ID: use specified calendar
            console.log('[Wilma2GCal] Using custom calendar:', settings.calendarId);
        }

        let messages;
        let tabId = null;
        let created = false;

        // console.log('[Wilma2GCal] Silent mode enabled:', settings.silentBackgroundMode);
        // console.log('[Wilma2GCal] Has credentials:', !!settings.wilmaUsername, !!settings.wilmaPassword);

        if (settings.silentBackgroundMode) {
            try {
                console.log('[Wilma2GCal] Attempting silent mode fetch...');
                messages = await fetchMessagesDirectly(settings);
                console.log('[Wilma2GCal] Silent mode success! Got', messages.length, 'messages');
            } catch (error) {
                console.error('[Wilma2GCal] Silent mode failed:', error);
                sendProgressToPopup(`⚠️ Silent mode error: ${error.message}. Falling back to tab mode...`);
                const { tabId, created } = await ensureMessagesTab();
                messages = await collectMessages(tabId);
                if (created && tabId) {
                    await chrome.tabs.remove(tabId);
                }
            }
        } else {
            const tabResult = await ensureMessagesTab();
            tabId = tabResult.tabId;
            created = tabResult.created;

            if (!tabId) {
                syncInProgress = false;
                return { ok: false, error: 'Unable to open Wilma messages page. Please ensure you are logged in.' };
            }

            messages = await requestMessageList(tabId);
        }

        const processed = await getFromStorage(STORAGE_KEYS.PROCESSED, {});
        let pending = messages.filter(item => !processed[item.id]);

        const maxMessages = settings.maxMessagesPerSync || 100;
        if (pending.length > maxMessages) {
            console.log(`[Wilma2GCal] Limiting to ${maxMessages} messages (${pending.length} pending)`);
            pending = pending.slice(0, maxMessages);
        }

        if (!pending.length) {
            await setInStorage(STORAGE_KEYS.LAST_SYNC, new Date().toISOString());
            if (created && tabId) await chrome.tabs.remove(tabId);
            syncInProgress = false;
            return { ok: true, added: 0, skipped: messages.length, reason: 'No new messages to process.' };
        }

        const { results, added, ignored, errors } = await processMessagesBatch(pending, settings);

        const updatedProcessed = { ...processed };
        for (const result of results) {
            if (result.status === 'added' || result.status === 'no_event') {
                updatedProcessed[result.id] = {
                    status: result.status,
                    eventId: result.eventId || null,
                    processedAt: new Date().toISOString()
                };
            }
        }

        await setInStorage(STORAGE_KEYS.PROCESSED, updatedProcessed);
        await setInStorage(STORAGE_KEYS.LAST_SYNC, new Date().toISOString());

        if (created && tabId) await chrome.tabs.remove(tabId);
        syncInProgress = false;

        const result = {
            ok: true,
            added,
            ignored,
            total: messages.length,
            pending: pending.length
        };

        if (errors.length > 0) {
            result.errors = errors;
            result.message = `Added ${added} event(s). ${errors.length} message(s) failed and will be retried next sync.`;
        } else {
            result.message = `Successfully processed ${pending.length} message(s). Added ${added} event(s).`;
        }

        return result;
    } catch (error) {
        syncInProgress = false;
        return {
            ok: false,
            error: `Sync failed: ${error.message || String(error)}`,
            technicalDetails: String(error)
        };
    }
}

async function processMessagesBatch(items, settings) {
    sendProgressToPopup(`Fetching ${items.length} message(s) from Wilma...`);

    const fetched = await Promise.all(items.map(async (item) => {
        try {
            const html = await fetchMessageHtml(item.url);
            const body = extractMessageText(html);
            return {
                item,
                body: truncateText(body, 2500)
            };
        } catch (error) {
            return {
                item,
                body: '',
                fetchError: String(error)
            };
        }
    }));

    const withBody = fetched.filter(x => x.body);
    const results = [];
    const errors = [];

    for (const x of fetched) {
        if (x.fetchError) {
            results.push({ id: x.item.id, status: 'error', error: `Failed to fetch message: ${x.fetchError}` });
            errors.push({ messageId: x.item.id, title: x.item.title, error: x.fetchError });
        }
    }

    if (withBody.length === 0) {
        for (const x of fetched) {
            if (!x.fetchError) {
                results.push({ id: x.item.id, status: 'no_event' });
            }
        }
        return { results, added: 0, ignored: results.filter(r => r.status === 'no_event').length, errors };
    }

    const BATCH_SIZE = 25;
    const batches = [];
    for (let i = 0; i < withBody.length; i += BATCH_SIZE) {
        batches.push(withBody.slice(i, i + BATCH_SIZE));
    }

    sendProgressToPopup(`Analyzing ${withBody.length} message(s) with AI in ${batches.length} batch(es)...`);

    const batchResults = await Promise.allSettled(
        batches.map(batch =>
            extractEventsWithGeminiBatch(
                batch.map(x => ({
                    id: x.item.id,
                    title: truncateText(x.item.title, 200),
                    sender: truncateText(x.item.sender || '', 200),
                    sentAt: truncateText(x.item.sentAt || '', 100),
                    body: x.body
                })),
                settings.geminiApiKey
            )
        )
    );

    const byId = new Map();
    for (let i = 0; i < batchResults.length; i++) {
        const batchResult = batchResults[i];

        if (batchResult.status === 'rejected') {
            console.error(`Gemini batch ${i + 1}/${batches.length} failed:`, batchResult.reason);
            // Mark all messages in this failed batch as errors
            for (const x of batches[i]) {
                results.push({ id: x.item.id, status: 'error', error: `AI analysis failed: ${batchResult.reason.message || String(batchResult.reason)}` });
                errors.push({ messageId: x.item.id, title: x.item.title, error: `Batch ${i + 1} failed: ${batchResult.reason.message || String(batchResult.reason)}` });
            }
        } else {
            const ai = batchResult.value;
            for (const r of (ai?.results || [])) {
                if (r?.id) byId.set(String(r.id), r);
            }
        }
    }

    sendProgressToPopup(`Adding ${byId.size} event(s) to Google Calendar...`);

    let added = 0;
    let ignored = 0;

    for (const x of withBody) {
        const r = byId.get(String(x.item.id));

        if (!r) {
            results.push({ id: x.item.id, status: 'no_event' });
            ignored += 1;
            continue;
        }

        if (!r.event) {
            results.push({ id: x.item.id, status: 'no_event' });
            ignored += 1;
            continue;
        }

        try {
            const eventId = await addCalendarEvent(r.event, x.item, settings);
            results.push({ id: x.item.id, status: 'added', eventId });
            added += 1;
            sendProgressToPopup(`Successfully added event '${r.event.title}' to Google Calendar...`);
        } catch (error) {
            console.error(`Failed to add calendar event for message ${x.item.id}:`, error.message);
            // Calendar API failed - DON'T mark as processed, will retry next sync
            results.push({ id: x.item.id, status: 'error', error: `Calendar error: ${error.message}` });
            errors.push({ messageId: x.item.id, title: x.item.title, error: error.message });
        }
    }

    for (const x of fetched) {
        if (!x.fetchError && !x.body) {
            results.push({ id: x.item.id, status: 'no_event' });
            ignored += 1;
        }
    }

    return { results, added, ignored, errors };
}

function truncateText(text, maxLen) {
    const s = (text || '').trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + '…';
}

async function fetchMessageHtml(url) {
    const response = await fetch(url, {
        credentials: 'include',
        headers: { 'Accept': 'text/html' }
    });

    if (!response.ok) {
        throw new Error(`Wilma fetch failed: ${response.status}`);
    }

    return response.text();
}

function extractMessageText(html) {
    const ckMatch = html.match(/<div[^>]*class="[^"]*ckeditor[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    let content = ckMatch ? ckMatch[1] : html;

    content = content.replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '');

    return content
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

async function extractEventsWithGeminiBatch(messages, apiKey) {
    const now = new Date();
    const nowIso = now.toISOString();
    const nowLocal = now.toLocaleString(CONFIG.LOCALE || 'en-GB', {
        timeZone: CONFIG.TIMEZONE || 'Europe/Helsinki',
        hour12: CONFIG.DATE_FORMAT?.hour12 || false
    });
    const instructions = [
        'Your job is to extract calendar events from Wilma messages.',
        'Return ONE JSON object matching the schema exactly.',
        '**IMPORTANT: Only include results for messages that HAVE events. Omit messages without events.**',
        'If a message has no event, do NOT include it in the results array.',
        'If an event is found, include one result entry with the message id and event details.',
        'Output must be valid JSON and nothing else.',
        '',
        `TODAY is: ${nowIso} (ISO) / ${nowLocal} (${CONFIG.TIMEZONE || 'Europe/Helsinki'} local time).`,
        'Only include events that start AFTER this exact date and time!',
        '',
        'Rules for dates/times:',
        `- Prefer ${CONFIG.TIMEZONE || 'Europe/Helsinki'} timezone.`,
        '- If time is missing, use allDay=true with start/end as YYYY-MM-DD (end is next day).',
        '- If time is present, use allDay=false with start/end as ISO strings YYYY-MM-DDTHH:mm:ss.'
    ].join('\n');

    const payloadText = [
        instructions,
        '',
        'MESSAGES JSON:',
        JSON.stringify(messages)
    ].join('\n');

    const requestBody = {
        contents: [{ parts: [{ text: payloadText }] }],
        generationConfig: {
            responseMimeType: 'application/json',
            responseJsonSchema: {
                type: 'object',
                properties: {
                    results: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                id: { type: 'string' },
                                event: {
                                    type: 'object',
                                    properties: {
                                        title: { type: 'string' },
                                        description: { type: 'string' },
                                        allDay: { type: 'boolean' },
                                        start: { type: 'string' },
                                        end: { type: 'string' },
                                        timezone: { type: 'string' }
                                    },
                                    required: ['title', 'start', 'end']
                                }
                            },
                            required: ['id', 'event']
                        }
                    }
                },
                required: ['results']
            },
            temperature: 0.2,
            maxOutputTokens: 65536
        }
    };

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.GEMINI_MODEL || 'gemini-flash-lite-latest'}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody)
        }
    );

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Gemini API failed: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    const textResponse = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!textResponse) {
        return { results: [] };
    }
    return JSON.parse(textResponse);
}

async function addCalendarEvent(event, item, settings, retryCount = 0) {
    let token;
    try {
        token = await getAuthToken();
    } catch (error) {
        throw new Error('Not authenticated. Please sign in from the extension popup.');
    }

    const baseDescription = event.description || item.title;
    const sourceLink = `Source:\n${item.url}`;
    const fullDescription = `${baseDescription}\n\n${sourceLink}`;

    const payload = {
        summary: event.title || item.title,
        description: fullDescription,
        extendedProperties: {
            private: {
                wilmaMessageId: item.id
            }
        }
    };

    if (event.allDay) {
        payload.start = { date: event.start };
        payload.end = { date: event.end };
    } else {
        payload.start = { dateTime: event.start, timeZone: event.timezone || CONFIG.TIMEZONE || 'Europe/Helsinki' };
        payload.end = { dateTime: event.end, timeZone: event.timezone || CONFIG.TIMEZONE || 'Europe/Helsinki' };
    }

    const calendarId = encodeURIComponent(settings.calendarId || 'primary');
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorText = await response.text();
        if (response.status === 401 && retryCount === 0) {
            try {
                await silentTokenRefresh();
                return await addCalendarEvent(event, item, settings, retryCount + 1);
            } catch (refreshError) {
                throw new Error('Authentication expired. Please sign in again.');
            }
        }
        throw new Error(`Calendar insert failed: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    return data.id;
}

async function ensureWilmaCalendar(settings) {
    const calendarName = 'Wilma Events';
    const token = await getAuthToken();

    const listResponse = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
        headers: { 'Authorization': `Bearer ${token}` }
    });

    if (listResponse.ok) {
        const data = await listResponse.json();
        const existing = data.items?.find(cal => cal.summary === calendarName);
        if (existing) {
            return existing.id;
        }
    }

    const createResponse = await fetch('https://www.googleapis.com/calendar/v3/calendars', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            summary: calendarName,
            description: 'Calendar for events synced from Wilma messages',
            timeZone: CONFIG.TIMEZONE || 'Europe/Helsinki'
        })
    });

    if (!createResponse.ok) {
        throw new Error(`Failed to create Wilma Events calendar: ${createResponse.status}`);
    }

    const calendar = await createResponse.json();

    settings.calendarId = calendar.id;
    await chrome.storage.local.set({ settings });

    return calendar.id;
}

function generateRandomString(length) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return Array.from(array, byte => chars[byte % chars.length]).join('');
}

async function sha256(plain) {
    const encoder = new TextEncoder();
    const data = encoder.encode(plain);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return hash;
}

function base64UrlEncode(buffer) {
    const bytes = new Uint8Array(buffer);
    let str = '';
    for (let i = 0; i < bytes.length; i++) {
        str += String.fromCharCode(bytes[i]);
    }
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generateCodeChallenge(verifier) {
    const hashed = await sha256(verifier);
    return base64UrlEncode(hashed);
}

async function startOAuthFlow() {
    const OAUTH_CONFIG = await getOAuthConfig();
    const state = generateRandomString(32);

    await chrome.storage.local.set({ oauthState: state });

    const authUrl = new URL(OAUTH_CONFIG.authEndpoint);
    authUrl.searchParams.set('client_id', OAUTH_CONFIG.clientId);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('redirect_uri', OAUTH_CONFIG.redirectUri);
    authUrl.searchParams.set('scope', OAUTH_CONFIG.scope);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('prompt', 'consent');

    return new Promise((resolve, reject) => {
        chrome.identity.launchWebAuthFlow({
            url: authUrl.toString(),
            interactive: true
        }, async (redirectUrl) => {
            if (chrome.runtime.lastError || !redirectUrl) {
                reject(new Error(chrome.runtime.lastError?.message || 'Auth flow cancelled'));
                return;
            }

            try {
                const url = new URL(redirectUrl);
                const hash = url.hash.substring(1);
                const params = new URLSearchParams(hash);

                const accessToken = params.get('access_token');
                const expiresIn = params.get('expires_in');
                const returnedState = params.get('state');

                const { oauthState } = await chrome.storage.local.get('oauthState');

                if (returnedState !== oauthState) {
                    reject(new Error('State mismatch'));
                    return;
                }

                if (!accessToken) {
                    reject(new Error('No access token received'));
                    return;
                }

                await chrome.storage.local.set({
                    [STORAGE_KEYS.OAUTH_TOKENS]: {
                        accessToken: accessToken,
                        expiresAt: Date.now() + (parseInt(expiresIn) * 1000)
                    }
                });

                await chrome.storage.local.remove('oauthState');
                resolve();
            } catch (error) {
                reject(error);
            }
        });
    });
}

async function silentTokenRefresh() {
    const OAUTH_CONFIG = await getOAuthConfig();
    const state = generateRandomString(32);

    const authUrl = new URL(OAUTH_CONFIG.authEndpoint);
    authUrl.searchParams.set('client_id', OAUTH_CONFIG.clientId);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('redirect_uri', OAUTH_CONFIG.redirectUri);
    authUrl.searchParams.set('scope', OAUTH_CONFIG.scope);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('prompt', 'none');

    return new Promise((resolve, reject) => {
        chrome.identity.launchWebAuthFlow({
            url: authUrl.toString(),
            interactive: false
        }, async (redirectUrl) => {
            if (chrome.runtime.lastError) {
                const errorMsg = chrome.runtime.lastError.message || '';
                if (errorMsg.includes('interaction_required')) {
                    try {
                        const token = await interactiveTokenRefresh();
                        resolve(token);
                        return;
                    } catch (interactiveError) {
                        reject(new Error('User sign-in required.'));
                        return;
                    }
                }
                reject(new Error('Silent refresh failed. User needs to sign in again.'));
                return;
            }

            if (!redirectUrl) {
                reject(new Error('No redirect URL received'));
                return;
            }

            try {
                const url = new URL(redirectUrl);
                const hash = url.hash.substring(1);
                const params = new URLSearchParams(hash);

                const accessToken = params.get('access_token');
                const expiresIn = params.get('expires_in');
                const error = params.get('error');

                if (error) {
                    if (error === 'interaction_required') {
                        try {
                            const token = await interactiveTokenRefresh();
                            resolve(token);
                            return;
                        } catch (interactiveError) {
                            reject(new Error('User sign-in required.'));
                            return;
                        }
                    }
                    reject(new Error(`Silent refresh error: ${error}`));
                    return;
                }

                if (!accessToken) {
                    reject(new Error('No access token received'));
                    return;
                }

                await chrome.storage.local.set({
                    [STORAGE_KEYS.OAUTH_TOKENS]: {
                        accessToken: accessToken,
                        expiresAt: Date.now() + (parseInt(expiresIn) * 1000)
                    }
                });

                resolve(accessToken);
            } catch (error) {
                reject(error);
            }
        });
    });
}

async function interactiveTokenRefresh() {
    const OAUTH_CONFIG = await getOAuthConfig();
    const state = Math.random().toString(36).substring(7);
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', OAUTH_CONFIG.clientId);
    authUrl.searchParams.set('response_type', 'token');
    authUrl.searchParams.set('redirect_uri', OAUTH_CONFIG.redirectUri);
    authUrl.searchParams.set('scope', OAUTH_CONFIG.scope);
    authUrl.searchParams.set('state', state);

    return new Promise((resolve, reject) => {
        chrome.identity.launchWebAuthFlow({
            url: authUrl.toString(),
            interactive: true
        }, async (redirectUrl) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
                return;
            }

            if (!redirectUrl) {
                reject(new Error('No redirect URL received'));
                return;
            }

            try {
                const url = new URL(redirectUrl);
                const hash = url.hash.substring(1);
                const params = new URLSearchParams(hash);

                const accessToken = params.get('access_token');
                const expiresIn = params.get('expires_in');
                const error = params.get('error');

                if (error) {
                    reject(new Error(`OAuth error: ${error}`));
                    return;
                }

                if (!accessToken) {
                    reject(new Error('No access token received'));
                    return;
                }

                await chrome.storage.local.set({
                    [STORAGE_KEYS.OAUTH_TOKENS]: {
                        accessToken: accessToken,
                        expiresAt: Date.now() + (parseInt(expiresIn) * 1000)
                    }
                });

                resolve(accessToken);
            } catch (error) {
                reject(error);
            }
        });
    });
}

async function getAuthToken() {
    const data = await chrome.storage.local.get(STORAGE_KEYS.OAUTH_TOKENS);
    const tokens = data[STORAGE_KEYS.OAUTH_TOKENS];

    if (!tokens || !tokens.accessToken) {
        throw new Error('Not authenticated. Please sign in.');
    }

    if (tokens.expiresAt && tokens.expiresAt < Date.now() + 60000) {
        try {
            return await silentTokenRefresh();
        } catch (error) {
            // Silent refresh failed, user needs to sign in again
            console.log('Silent refresh failed:', error.message);
            throw new Error('Token expired. Please sign in again.');
        }
    }

    return tokens.accessToken;
}

async function checkAuth() {
    try {
        await getAuthToken();
        return true;
    } catch (error) {
        return false;
    }
}

async function logout() {
    const data = await chrome.storage.local.get(STORAGE_KEYS.OAUTH_TOKENS);
    const tokens = data[STORAGE_KEYS.OAUTH_TOKENS];

    if (tokens?.accessToken) {
        try {
            await fetch(`https://oauth2.googleapis.com/revoke?token=${tokens.accessToken}`, {
                method: 'POST'
            });
        } catch (error) { }
    }

    await chrome.storage.local.remove(STORAGE_KEYS.OAUTH_TOKENS);
}

async function ensureMessagesTab() {
    const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const messagesUrl = `${CONFIG.WILMA_BASE_URL || 'https://yvkoulut.inschool.fi'}/messages`;

    if (activeTabs.length > 0) {
        const activeTab = activeTabs[0];
        if (activeTab.url === messagesUrl) {
            return { tabId: activeTab.id, created: false };
        }
    }

    const createdTab = await chrome.tabs.create({ url: messagesUrl });
    return { tabId: createdTab.id, created: true };
}

function waitForTabLoad(tabId) {
    return new Promise(resolve => {
        const listener = (updatedId, info) => {
            if (updatedId === tabId && info.status === 'complete') {
                chrome.tabs.onUpdated.removeListener(listener);
                resolve();
            }
        };
        chrome.tabs.onUpdated.addListener(listener);
    });
}

async function requestMessageList(tabId) {
    let attempts = 0;
    const maxAttempts = 20;
    const messagesUrl = `${CONFIG.WILMA_BASE_URL || 'https://yvkoulut.inschool.fi'}/messages`;

    while (attempts < maxAttempts) {
        try {
            const response = await chrome.tabs.sendMessage(tabId, { type: 'GET_MESSAGE_LIST' });

            if (response?.ok && Array.isArray(response.messages) && response.messages.length > 0) {
                return response.messages;
            }

            const pathname = response?.debug?.pathname;
            if (pathname && pathname !== '/messages') {
                await chrome.tabs.update(tabId, { url: messagesUrl });
                await waitForTabLoad(tabId);
            }

            attempts++;
            await new Promise(resolve => setTimeout(resolve, 500));
        } catch (error) {
            attempts++;
            await new Promise(resolve => setTimeout(resolve, 500));
        }
    }

    throw new Error('Unable to contact content script or read message list. Ensure you are logged in and the inbox list is accessible.');
}

async function getSettings() {
    const stored = await getFromStorage(STORAGE_KEYS.SETTINGS, {});
    return { ...DEFAULT_SETTINGS, ...stored };
}

async function getFromStorage(key, fallback) {
    const data = await chrome.storage.local.get(key);
    return data?.[key] ?? fallback;
}

async function setInStorage(key, value) {
    await chrome.storage.local.set({ [key]: value });
}
