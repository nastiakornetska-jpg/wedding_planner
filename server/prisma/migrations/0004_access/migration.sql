-- Зміна пароля, запрошення співорганізаторів і позначка про надіслане запрошення гостю
ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMPTZ;
ALTER TABLE weddings ADD COLUMN invite_token VARCHAR(64) UNIQUE;
ALTER TABLE guests ADD COLUMN invited_at TIMESTAMPTZ;
