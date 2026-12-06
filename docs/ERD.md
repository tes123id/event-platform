# ERD — Event Management Platform

Dokumen ini adalah versi ringkas dari schema yang diimplementasikan di
`apps/api/src/db/schema`. Migration awal ada di
`apps/api/drizzle/0000_bright_bloodstorm.sql`.

## Diagram

```mermaid
erDiagram
    USERS ||--o{ AUTH_SESSIONS : has
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS ||--o| USER_PROFILES : has
    USERS ||--o{ ORGANIZATION_MEMBERS : joins
    USERS ||--o{ ORGANIZATION_INVITATIONS : invites
    USERS ||--o{ EVENT_STAFF : assigned
    USERS ||--o{ REGISTRATIONS : creates
    USERS ||--o{ ATTENDANCES : verifies

    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
    ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends
    ORGANIZATIONS ||--o{ EVENTS : owns
    ORGANIZATIONS ||--o{ PARTICIPANTS : directory

    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : included
    ROLES ||--o{ ORGANIZATION_MEMBERS : assigned
    ROLES ||--o{ EVENT_STAFF : assigned

    EVENT_CATEGORIES ||--o{ EVENTS : categorizes
    EVENTS ||--o{ EVENT_SESSIONS : has
    EVENTS ||--o{ EVENT_STAFF : assigns
    EVENTS ||--o{ EVENT_CUSTOM_FIELDS : configures
    EVENTS ||--o| EVENT_SETTINGS : has
    EVENTS ||--o{ REGISTRATIONS : receives
    EVENTS ||--o{ PARTICIPANT_IMPORTS : imports

    EVENT_SESSIONS ||--o{ EVENT_STAFF_SESSIONS : scoped
    EVENT_STAFF ||--o{ EVENT_STAFF_SESSIONS : scoped
    EVENT_SESSIONS ||--o{ ATTENDANCES : records

    PARTICIPANTS ||--o{ REGISTRATIONS : registers
    REGISTRATIONS ||--o{ REGISTRATION_ANSWERS : answers
    REGISTRATIONS ||--o{ PARTICIPANT_QR_TOKENS : owns
    REGISTRATIONS ||--o{ ATTENDANCES : attends

    PARTICIPANT_IMPORTS ||--o{ PARTICIPANT_IMPORT_ROWS : contains
    ATTENDANCES ||--o{ ATTENDANCE_LOGS : logs
```

## Tabel

### Identity

| Tabel                     | Kolom kunci                                                                                                                   | Constraint              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `users`                   | id, name, email, password_hash, status, is_super_admin, email_verified_at, two_factor_enabled_at, two_factor_email_enabled_at | unique `email` (citext) |
| `user_profiles`           | user_id PK, phone, phone_verified_at, avatar_url, metadata                                                                    | FK user                 |
| `auth_sessions`           | user_id, token_hash, expires_at, revoked_at                                                                                   | unique `token_hash`     |
| `password_reset_tokens`   | user_id, token_hash, expires_at, used_at                                                                                      | unique `token_hash`     |
| `user_verification_codes` | user_id, purpose, target, code_hash, expires_at, consumed_at                                                                  | index user/purpose      |
| `two_factor_challenges`   | user_id, token_hash, method, code_hash, expires_at, consumed_at                                                               | unique `token_hash`     |

### Organization dan RBAC

| Tabel                      | Kolom kunci                                                                       | Constraint                                                 |
| -------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `organizations`            | name, slug, status, created_by                                                    | unique `slug` (citext)                                     |
| `organization_members`     | organization_id, user_id, role_key, status                                        | unique `(org, user)`; partial unique owner aktif           |
| `organization_invitations` | organization_id, email, role_key, token_hash, expires_at, accepted_at, revoked_at | unique `token_hash`; partial unique pending `(org, email)` |
| `roles`                    | organization_id, scope, key, name, is_system                                      | unique constraint `key`; index `organization_id`           |
| `permissions`              | key PK, description                                                               | —                                                          |
| `role_permissions`         | role_id, permission_key                                                           | composite PK                                               |

### Event

| Tabel                  | Kolom kunci                                                                                       | Constraint                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `event_categories`     | name, slug                                                                                        | unique `slug`                               |
| `events`               | organization_id, slug, timezone, starts_at, ends_at, capacity, visibility, status, registration_* | unique `slug`; check waktu; check kapasitas |
| `event_sessions`       | event_id, starts_at, ends_at, checkin_opens_at, checkin_closes_at, status                         | check waktu dan window                      |
| `event_staff`          | event_id, user_id, role_key, all_sessions                                                         | unique `(event, user)`                      |
| `event_staff_sessions` | event_staff_id, session_id                                                                        | composite PK                                |
| `event_custom_fields`  | event_id, field_key, field_type, options                                                          | unique `(event, field_key)`                 |
| `event_settings`       | event_id PK, settings JSONB                                                                       | FK event                                    |

### Peserta dan registrasi

| Tabel                     | Kolom kunci                                                                                    | Constraint                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `participants`            | organization_id, name, email, phone, institution                                               | index org/email dan org/name                 |
| `registrations`           | event_id, participant_id, registration_number, source, status, cancel_reason, rejection_reason | unique `(event, registration_number)`        |
| `registration_answers`    | registration_id, custom_field_id, value JSONB                                                  | unique `(registration, field)`               |
| `participant_qr_tokens`   | registration_id, token_hash, token_encrypted, revoked_at                                       | unique hash; partial unique satu token aktif |
| `participant_imports`     | event_id, uploaded_by, status, counts                                                          | index event                                  |
| `participant_import_rows` | import_id, row_number, raw_data, errors, status                                                | unique `(import, row)`                       |

### Attendance dan audit

| Tabel               | Kolom kunci                                                    | Constraint                                                  |
| ------------------- | -------------------------------------------------------------- | ----------------------------------------------------------- |
| `attendances`       | session_id, registration_id, checked_in_at, method, revoked_at | partial unique `(session, registration)` jika belum revoked |
| `attendance_logs`   | attendance_id, action, actor_id, metadata                      | index attendance                                            |
| `audit_logs`        | actor_id, organization_id, entity_type, entity_id, action      | index org/created dan entity                                |
| `notifications`     | user_id, type, payload, read_at                                | index user/read                                             |
| `platform_settings` | key PK, value JSONB                                            | —                                                           |

## Invariant

1. Setiap event dimiliki satu organisasi.
2. Setiap registrasi terhubung ke satu event dan satu participant.
3. Participant bersifat per organisasi; tidak ada penggabungan otomatis lintas tenant.
   3a. Role sistem memiliki `organization_id` null; role kustom terikat ke satu organisasi dan hanya memakai permission organisasi.
4. Satu registrasi memiliki maksimal satu QR aktif.
5. Satu registrasi memiliki maksimal satu attendance valid per sesi.
6. Attendance yang di-revoke tidak menghapus histori; check-in ulang membuat row baru.
7. Kuota event dihitung dari status `pending` dan `confirmed`; registrasi `rejected`/`cancelled` melepas kuota.
8. Nomor registrasi unik per event.
9. Waktu disimpan sebagai `timestamptz` (UTC); timezone event disimpan terpisah.
10. Soft delete/archive digunakan untuk entity yang memiliki histori.

## Partial index penting

```sql
-- Satu owner aktif per organisasi
CREATE UNIQUE INDEX one_active_owner_per_org
  ON organization_members (organization_id)
  WHERE role_key = 'org_owner' AND status = 'active';

-- Satu QR aktif per registrasi
CREATE UNIQUE INDEX one_active_qr_per_registration
  ON participant_qr_tokens (registration_id)
  WHERE revoked_at IS NULL;

-- Satu undangan pending per email per organisasi
CREATE UNIQUE INDEX organization_invitations_pending_unique
  ON organization_invitations (organization_id, email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- Satu attendance valid per sesi
CREATE UNIQUE INDEX one_valid_attendance_per_session
  ON attendances (session_id, registration_id)
  WHERE revoked_at IS NULL;
```

## Cara mengubah schema

1. Ubah file di `apps/api/src/db/schema/`.
2. Jalankan `pnpm db:generate`.
3. Review SQL di `apps/api/drizzle/`.
4. Jalankan `pnpm db:migrate`.
5. Jalankan `pnpm db:seed` jika ada perubahan role/permission.

Untuk perubahan destruktif, gunakan migration bertahap dan backup terlebih dahulu.
