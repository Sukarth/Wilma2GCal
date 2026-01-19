console.log('Wilma2GCal content script loaded.');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'GET_MESSAGE_LIST') {
        return false;
    }

    try {
        const messages = collectMessages();
        sendResponse({
            ok: true,
            messages,
            debug: {
                href: location.href,
                pathname: location.pathname,
                readyState: document.readyState,
                rowCount: document.querySelectorAll('table tbody tr').length
            }
        });
    } catch (error) {
        sendResponse({
            ok: false,
            error: String(error),
            debug: {
                href: location.href,
                pathname: location.pathname,
                readyState: document.readyState
            }
        });
    }

    return true;
});

function collectMessages() {
    const rows = Array.from(document.querySelectorAll('table tbody tr'));
    const messages = [];

    for (const row of rows) {
        const link = row.querySelector('a[href*="/messages/"]');
        if (!link) {
            continue;
        }

        const href = link.getAttribute('href') || '';
        const idMatch = href.match(/\/messages\/(\d+)/);
        if (!idMatch) {
            continue;
        }

        const cells = row.querySelectorAll('td');
        const sender = cells[3]?.textContent?.trim() || '';
        const sentAt = cells[4]?.textContent?.trim() || '';

        messages.push({
            id: idMatch[1],
            title: link.textContent.trim(),
            url: new URL(href, location.origin).href,
            sender,
            sentAt
        });
    }

    return messages;
}
