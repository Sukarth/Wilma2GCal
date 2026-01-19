const statusEl = document.getElementById('status');
const syncBtn = document.getElementById('syncNow');
const optionsBtn = document.getElementById('openOptions');
const loginSection = document.getElementById('loginSection');
const syncSection = document.getElementById('syncSection');
const loginBtn = document.getElementById('loginBtn');
const logoutBtn = document.getElementById('logoutBtn');

// Listen for progress updates from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'SYNC_PROGRESS') {
        statusEl.textContent = message.message;
    }
});

async function checkAuthStatus() {
    try {
        const response = await chrome.runtime.sendMessage({ type: 'CHECK_AUTH' });
        if (response.ok && response.isAuthenticated) {
            loginSection.style.display = 'none';
            syncSection.style.display = 'block';
            await refreshStatus();
        } else {
            loginSection.style.display = 'block';
            syncSection.style.display = 'none';
        }
    } catch (error) {
        loginSection.style.display = 'block';
        syncSection.style.display = 'none';
    }
}

async function refreshStatus() {
    const response = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
    if (!response?.ok) {
        statusEl.textContent = response?.error || 'Unable to load status.';
        return;
    }
    statusEl.textContent = response.lastSync
        ? `Last sync: ${new Date(response.lastSync).toLocaleString()}`
        : 'No sync yet.';
}

loginBtn.addEventListener('click', async () => {
    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';

    try {
        const response = await chrome.runtime.sendMessage({ type: 'LOGIN' });
        if (response.ok) {
            await checkAuthStatus();
        } else {
            alert('Login failed: ' + (response.error || 'Unknown error'));
            loginBtn.disabled = false;
            loginBtn.textContent = 'Sign in with Google';
        }
    } catch (error) {
        alert('Login failed: ' + error.message);
        loginBtn.disabled = false;
        loginBtn.textContent = 'Sign in with Google';
    }
});

logoutBtn.addEventListener('click', async () => {
    try {
        await chrome.runtime.sendMessage({ type: 'LOGOUT' });
        await checkAuthStatus();
    } catch (error) {
        alert('Logout failed: ' + error.message);
    }
});

syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    statusEl.textContent = 'Starting sync...';

    const response = await chrome.runtime.sendMessage({ type: 'SYNC_NOW' });

    if (response?.ok) {
        if (response.message) {
            statusEl.textContent = response.message;
        } else {
            statusEl.textContent = `✓ Added ${response.added || 0} event(s)`;
        }

        // Show error details if any
        if (response.errors && response.errors.length > 0) {
            const errorSummary = response.errors.slice(0, 3).map(e =>
                `• ${e.title}: ${e.error}`
            ).join('\n');

            const moreErrors = response.errors.length > 3 ?
                `\n...and ${response.errors.length - 3} more` : '';

            statusEl.textContent += `\n\nErrors (will retry next sync):\n${errorSummary}${moreErrors}`;
        }
    } else {
        const errorMsg = response?.error || 'Sync failed. Please try again.';
        statusEl.textContent = `✗ ${errorMsg}`;

        // Show technical details if available
        if (response?.technicalDetails && response.technicalDetails !== errorMsg) {
            console.error('Sync error details:', response.technicalDetails);
        }
    }

    syncBtn.disabled = false;
});

optionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
});

checkAuthStatus();
