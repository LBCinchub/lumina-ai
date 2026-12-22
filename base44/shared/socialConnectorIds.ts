// Workspace-registered app-user connector IDs for social services.
//
// Base44 supports these as app user connectors (each signed-in person
// connects their own account): facebook_pages, instagram, linkedin, tiktok,
// discord. Before anyone can connect, a workspace owner/admin registers the
// OAuth app for the service in Base44 Workspace Settings and pastes the
// connector ID it returns below. Until an ID is filled in, the catalog
// honestly reports that service as unavailable instead of offering a
// connect button that cannot work.
//
// These IDs are identifiers, not secrets. OAuth client secrets live in
// Base44 Workspace Settings and must never be committed here.
export const FACEBOOK_PAGES_CONNECTOR_ID = '';
export const INSTAGRAM_CONNECTOR_ID = '';
export const LINKEDIN_CONNECTOR_ID = '';
export const TIKTOK_CONNECTOR_ID = '';
export const DISCORD_CONNECTOR_ID = '';
