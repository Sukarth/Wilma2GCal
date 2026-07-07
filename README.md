# Wilma2GCal

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> Automatically sync events from Wilma messages to Google Calendar using AI-powered extraction.

Wilma2GCal (Wilma to Google Calendar) is a Chrome extension that intelligently extracts calendar events from your Wilma school platform messages and automatically adds them to your Google Calendar. Using Google's Gemini AI, it accurately identifies dates, times, and event details, saving you from manual calendar entry.

## ✨ Features

- 🤖 **AI-Powered Event Extraction** - Uses Google Gemini (configurable model) to intelligently parse messages and extract event details
- 📅 **Automatic Calendar Sync** - Seamlessly adds events directly to your Google Calendar
- 🔄 **Background Sync** - Optional automatic synchronization at customizable intervals
- 🤫 **Silent Background Mode** - Enabled by default! Syncs completely in background without opening tabs (even when not logged in)
- 📊 **Configurable Message Limit** - Control max limit of messages to process per sync (default: 100)
- 🎯 **Smart Duplicate Prevention** - Tracks processed messages to avoid duplicate events
- ⚡ **Batch Processing** - Efficiently handles multiple messages in parallel
- 🔐 **Secure OAuth** - Safe Google account authentication with automatic token refresh
- 🔒 **Auto-Login** - Handles Wilma's login timeout automatically with stored credentials
- 🇫🇮 **Customizable Settings** - Configure timezone, date format, Wilma URL, and AI model
- ❌ **Automatic Retry** - Failed messages are automatically retried on next sync
- 🔙 **Legacy Tab Mode** - Automatic fallback to manual tab opening if silent mode fails

## 📋 Prerequisites

Before installing the extension, you'll need:

1. **Google Cloud Project** with Calendar API enabled
2. **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/app/apikey)
3. **Chrome Browser** (or Chromium-based browser)
4. **Wilma Account** with access to yvkoulut.inschool.fi

## 🚀 Installation

### Step 1: Set up Google Cloud OAuth

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the **Google Calendar API**
4. Go to **Credentials** → **Create Credentials** → **OAuth client ID**
5. Choose **Web application** as the application type
6. Note your **Client ID** (you'll need this in Step 3)

### Step 2: Clone and Prepare Extension

```bash
git clone https://github.com/sukarth/Wilma2GCal.git
cd Wilma2GCal
```

### Step 3: Configure OAuth Client ID

1. Open `manifest.json` in a text editor
2. Replace the `client_id` under `oauth2` section with your Google Cloud OAuth Client ID:

```json
"oauth2": {
    "client_id": "YOUR_CLIENT_ID_HERE.apps.googleusercontent.com",
    "scopes": [
        "https://www.googleapis.com/auth/calendar.events"
    ]
}
```

### Step 4: Add Redirect URI to Google Cloud

1. Load the extension in Chrome (see Step 5)
2. Open the extension and check the browser console for the redirect URI message
3. Go back to Google Cloud Console → Your OAuth Client → **Authorized redirect URIs**
4. Add the redirect URI shown in the console (format: `https://[extension-id].chromiumapp.org/oauth2`)
5. In the **Authorized JavaScript origins** section/field, add the same URI shown in the console, but without the ending `/oauth2` (format: `https://[extension-id].chromiumapp.org`)
6. Save all changes.

### Step 5: Load Extension in Chrome

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top right)
3. Click **Load unpacked**
4. Select the `Wilma2GCal` folder
5. The extension icon should appear in your toolbar

### Step 6: Configure Extension

1. Click the extension icon and then **Open settings**
2. Enter your **Gemini API key**
3. Set your **Calendar ID**:
   - **`auto`** (default, recommended) - Automatically creates a "Wilma Events" calendar if it doesn't exist, or uses it if it does
   - **`primary`** - Events go to your main Google Calendar
   - **Custom ID** (e.g., `abc123@group.calendar.google.com`) - Use a specific calendar
4. Configure **sync interval** in minutes (minimum: 5 minutes)
5. Set **max messages per sync** (default: 100, minimum: 1)
6. Enable/disable **background sync** as desired
7. **Silent background mode** is enabled by default for best performance
   - Enter your **Wilma username** and **password** (encrypted and stored securely locally)
   - Extension will automatically log in to Wilma every sync (if logged out)
   - Handles Wilma's auto-logout seamlessly
   - Falls back to legacy tab mode if credentials fail
8. Click **💾 Save Settings**

## 📖 Usage

### First-Time Setup

1. Click the extension icon
2. Click **Sign in with Google**
3. Grant calendar access permissions
4. Open extension settings and enter your wilma credentials for silent mode
5. Enter your Gemini API key
6. Click **💾 Save Settings**
7. Click **Sync now** to perform the first sync

### Manual Sync

1. Click the extension icon
2. Click **Sync now**
3. The extension will:
   - Use your Wilma messages tab
   - Fetch unprocessed messages
   - Extract events using AI
   - Add them to your calendar
   - Display a summary of results

### Automatic Sync

If enabled in settings, the extension will automatically sync at your configured interval. You'll see the last sync time in the popup.

## 🔧 Configuration Options

| Setting | Description | Default | Example |
|---------|-------------|---------|----------|
| **Gemini API Key** | Your Google AI API key for event extraction (encrypted in storage) | *Required* | `AIzaSyD...` |
| **Calendar ID** | Target Google Calendar | `auto` | See below |
| **Sync Interval** | Minutes between automatic syncs | `60` | `30`, `120` |
| **Max Messages Per Sync** | Maximum messages to process in one sync | `100` | `50`, `200` |
| **Background Sync** | Enable/disable automatic syncing | `Enabled` | - |
| **Silent Background Mode** | Sync without opening tabs (requires credentials) | `Enabled` | - |
| **Wilma Username** | Your Wilma login username (encrypted in storage) | *Optional* | `firstname.lastname` |
| **Wilma Password** | Your Wilma login password (encrypted in storage) | *Optional* | - |

### Calendar ID Options

- **`auto`** (recommended) - Automatically creates/uses a dedicated "Wilma Events" calendar
- **`primary`** - Uses your main Google Calendar
- **Custom ID** - Use a specific calendar ID, format: `abc123def456@group.calendar.google.com`
  - To find a calendar ID: Open Google Calendar → Settings → Select calendar → "Integrate calendar" → Copy Calendar ID

## 🎯 How It Works

1. **Message Collection**: The extension reads your Wilma messages inbox
2. **Content Extraction**: Fetches full message content from Wilma
3. **AI Analysis**: Sends message text to Gemini AI for event extraction
4. **Event Creation**: Adds identified events to your Google Calendar
5. **Tracking**: Stores processed message IDs to prevent duplicates

### Event Detection

The AI intelligently identifies:
- 📅 Event titles and descriptions
- 🕐 Dates and times (with timezone support)
- ⏰ All-day vs timed events
- 📍 Events that occur after the current date/time

### Error Handling

- Failed message fetches are retried on next sync
- AI analysis errors are logged and retried
- Calendar API errors are tracked with detailed feedback
- Successfully processed messages are never retried

## 🛡️ Privacy & Security

- **No Data Storage**: Message content is processed in real-time and not stored
- **Secure Authentication**: Uses OAuth 2.0 with automatic token refresh
- **Minimal Permissions**: Only requests necessary Chrome and Google Calendar permissions
- **Encrypted Local Storage**: All credentials (API keys, passwords) are encrypted by Chrome's storage API
- **Local Credentials**: Wilma credentials are encrypted and stored locally using Chrome's built-in encryption
- **Local Processing**: All data handling occurs locally in your browser
- **No External Sharing**: Your credentials are only sent to Wilma for authentication, never to any third party

## 🐛 Troubleshooting

### Extension not syncing

- Ensure you're logged into Wilma in the same browser
- Check that your Gemini API key is valid
- Verify you've granted Google Calendar permissions
- Check the browser console for error messages

### Events not appearing in calendar

- Confirm the Calendar ID is correct
- Check that events are in the future (past events are ignored)
- Verify the Gemini API has usage quota available
- Look for error messages in the extension popup

### Authentication issues

- Sign out and sign in again
- Verify the OAuth client ID in manifest.json is correct
- Ensure the redirect URI is added to Google Cloud Console
- Check that Calendar API is enabled in your Google Cloud project

## 🔧 Customization

### For Different Wilma Instances

This extension is configured by default for `yvkoulut.inschool.fi`, but **Wilma is used by many schools with different URLs**. To customize for your school:

1. Open [config.js](config.js)
2. Change `WILMA_BASE_URL` to your school's Wilma URL:
   ```javascript
   WILMA_BASE_URL: 'https://yourschool.wilmaurl.fi'
   ```
3. Update the `matches` URL pattern in [manifest.json](manifest.json):
   ```json
   "matches": ["https://yourschool.wilmaurl.fi/messages*"]
   ```
4. Update the `host_permissions` in [manifest.json](manifest.json):
   ```json
   "host_permissions": ["https://yourschool.wilmaurl.fi/*", ...]
   ```

### Timezone and Date Format

The extension defaults to Finnish settings (`Europe/Helsinki` timezone, 24-hour format). To change:

Edit [config.js](config.js):
```javascript
const CONFIG = {
    WILMA_BASE_URL: 'https://yourschool.wilmaurl.fi',
    TIMEZONE: 'America/New_York',  // Your timezone
    LOCALE: 'en-US',  // Your locale
    DATE_FORMAT: {
        hour12: true  // Use 12-hour format (AM/PM)
    },
    GEMINI_MODEL: 'gemini-2.5-flash'  // AI model to use
};
```

**Available AI Models:**
- `gemini-flash-lite-latest` (default) - Fastest, most cost-effective
- `gemini-2.5-flash` - Fast with better accuracy
- `gemini-2.5-pro` - Highest accuracy, slower and more expensive
- more models (as available from Google AI Studio)

### Quick Setup (No OAuth Configuration Needed)

**Don't want to set up Google OAuth yourself?** Contact me!

- 📧 **Create an issue** on GitHub with your email
- 🔑 I'll add you as a **test user** to my OAuth configuration
- ✨ You can use the extension **immediately** with the pre-configured OAuth client

This way you can skip Steps 1, 3, and 4 of the installation process!

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request. For major changes, please open an issue first to discuss what you would like to change.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 📞 Help

If you encounter any issues or have questions:

1. Check the [Troubleshooting](#-troubleshooting) section
2. Search [existing issues](https://github.com/sukarth/Wilma2GCal/issues)
3. Open a [new issue](https://github.com/sukarth/Wilma2GCal/issues/new) with detailed information

## 💖 Support

If this project helps or saves you time, consider supporting my work, as it keeps projects like this free, open source, and maintained:

[![GitHub Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-%E2%9D%A4-EA4AAA?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/Sukarth)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/sukarth)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-☕-FFDD00?logoColor=black)](https://buymeacoffee.com/sukarth)

Can't donate? Starring the repo ⭐, reporting bugs, and sharing the project help just as much!

---

<center>

Made with ❤️ by [Sukarth](https://github.com/sukarth)
