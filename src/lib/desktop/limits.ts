/**
 * Client-safe desktop account-linking limits.
 *
 * The server enforces these values in the desktop OAuth flow. The account UI
 * imports the same constant to display the limit without pulling Node-only
 * crypto helpers into the client bundle.
 */
export const MAX_ACTIVE_DEVICES = 10;
