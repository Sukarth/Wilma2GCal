// Configuration file for Wilma2GCal
// Modify these settings to customize for your school's Wilma instance

export const CONFIG = {
    // Wilma instance URL (change this to your school's Wilma URL)
    WILMA_BASE_URL: 'https://yvkoulut.inschool.fi',

    // Timezone for event parsing and display
    TIMEZONE: 'Europe/Helsinki',

    // Locale for date/time formatting
    LOCALE: 'en-GB',

    // Date format settings
    DATE_FORMAT: {
        hour12: false  // Use 24-hour format
    },

    // Gemini AI model to use for event extraction
    // Options: gemini-flash-lite-latest, gemini-2.5-flash, gemini-2.5-pro
    GEMINI_MODEL: 'gemini-flash-lite-latest'
};
