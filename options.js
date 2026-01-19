const geminiKeyEl = document.getElementById('geminiKey');
const calendarIdEl = document.getElementById('calendarId');
const syncIntervalEl = document.getElementById('syncInterval');
const maxMessagesEl = document.getElementById('maxMessages');
const backgroundEnabledEl = document.getElementById('backgroundEnabled');
const backgroundModeEl = document.getElementById('backgroundMode');
const wilmaUsernameEl = document.getElementById('wilmaUsername');
const wilmaPasswordEl = document.getElementById('wilmaPassword');
const wilmaCredentialsSection = document.getElementById('wilmaCredentialsSection');
const saveBtn = document.getElementById('save');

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

backgroundModeEl.addEventListener('change', () => {
    wilmaCredentialsSection.style.display = backgroundModeEl.checked ? 'block' : 'none';
});

async function loadSettings() {
    const stored = await chrome.storage.local.get('settings');
    const settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };

    geminiKeyEl.value = settings.geminiApiKey;
    calendarIdEl.value = settings.calendarId;
    syncIntervalEl.value = settings.syncIntervalMinutes;
    maxMessagesEl.value = settings.maxMessagesPerSync;
    backgroundEnabledEl.checked = settings.backgroundSyncEnabled;
    backgroundModeEl.checked = settings.silentBackgroundMode;
    wilmaUsernameEl.value = settings.wilmaUsername;
    wilmaPasswordEl.value = settings.wilmaPassword;

    wilmaCredentialsSection.style.display = settings.silentBackgroundMode ? 'block' : 'none';
}

saveBtn.addEventListener('click', async () => {
    const settings = {
        geminiApiKey: geminiKeyEl.value.trim(),
        calendarId: calendarIdEl.value.trim() || 'auto',
        syncIntervalMinutes: Number(syncIntervalEl.value) || 60,
        maxMessagesPerSync: Number(maxMessagesEl.value) || 100,
        backgroundSyncEnabled: backgroundEnabledEl.checked,
        silentBackgroundMode: backgroundModeEl.checked,
        wilmaUsername: wilmaUsernameEl.value.trim(),
        wilmaPassword: wilmaPasswordEl.value.trim()
    };

    if (settings.silentBackgroundMode && (!settings.wilmaUsername || !settings.wilmaPassword)) {
        alert('⚠️ Silent background mode requires both Wilma username and password.');
        return;
    }

    await chrome.storage.local.set({ settings });
    await chrome.runtime.sendMessage({ type: 'SETTINGS_UPDATED', settings });
    saveBtn.textContent = '✅ Saved!';
    setTimeout(() => { saveBtn.textContent = '💾 Save Settings'; }, 1500);
});

loadSettings();
