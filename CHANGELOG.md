# Changelog

All notable changes to Wilma2GCal will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-01-19

### Added
- Initial release of Wilma2GCal
- AI-powered event extraction using Google Gemini Flash Lite
- **Configurable AI model** - Choose between gemini-flash-lite-latest, gemini-2.5-flash, or gemini-2.5-pro in config.js
- **Silent background mode with auto-login (enabled by default)** - Sync messages without opening browser tabs using Wilma's API endpoint `/messages/list`
- **Automatic Wilma authentication** - Handles 15-minute session timeout by automatically logging in with stored credentials
- **Automatic calendar creation** - Use 'auto' as calendar ID to create/use dedicated "Wilma Events" calendar
- **Configurable message limit** - Set max messages per sync (default: 100, configurable from 1 to unlimited)
- **Legacy tab mode fallback** - Automatically falls back to tab-based sync if silent mode fails
- **Encrypted credential storage** - All credentials (API keys, Wilma passwords) encrypted by Chrome's storage API
- Automatic synchronization of Wilma messages to Google Calendar
- OAuth 2.0 authentication with Google Calendar (client ID read from manifest.json)
- Configuration file (config.js) for easy customization of Wilma URL, timezone, date formatting, and AI model
- Background sync with configurable intervals (minimum 5 minutes)
- Modern, beautiful options page with gradient design and organized sections
- Smart duplicate prevention by tracking processed message IDs
- Batch processing of up to 25 messages per AI request
- Parallel processing of multiple batches for improved performance
- Automatic token refresh for seamless authentication with interactive fallback
- Real-time sync progress updates in popup
- Comprehensive error handling with automatic retry logic
- Support for all-day and timed events
- Timezone support with Europe/Helsinki as default
- Calendar event descriptions with source message links
- Extension popup with authentication status and manual sync
- Settings page for API key and calendar configuration
- Failed message tracking for retry on next sync

### Security
- Implemented OAuth 2.0 implicit flow for secure Google authentication
- Secure storage of Wilma credentials using Chrome's encrypted storage API
- Automatic login to Wilma with stored credentials (credentials never sent to third parties)
- Local-only message processing (no external storage)
- Minimal Chrome permissions (storage, alarms, identity, tabs, scripting)
- Scoped Google Calendar access (calendar.events only)

### Performance
- Batch processing reduces Gemini API calls by up to 25x
- Parallel batch processing for faster synchronization
- Efficient message filtering to process only new messages
- Content truncation to optimize API usage

### User Interface
- Clean, modern popup interface
- Real-time progress updates during sync
- Detailed error reporting with retry information
- Settings page with validation
- Authentication status indicators

## [Unreleased]

### Planned Features
- Support for multiple Wilma instances
- Custom calendar event colors/tags
- Event editing and deletion capabilities
- Extended message history processing
- Notification system for new events
- Statistics dashboard
- Export/import settings functionality

---

For more details on each release, visit the [GitHub releases page](https://github.com/sukarth/Wilma2GCal/releases).
