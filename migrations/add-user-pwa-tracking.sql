-- Optional migration: Add PWA install & notification tracking columns to users table
-- Note: The app also mirrors this in system_settings (pwa_user_registry) so tracking works immediately.

ALTER TABLE users ADD COLUMN IF NOT EXISTS pwa_installed BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS pwa_installed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notification_permission TEXT DEFAULT 'default';
ALTER TABLE users ADD COLUMN IF NOT EXISTS push_updated_at TIMESTAMPTZ;
