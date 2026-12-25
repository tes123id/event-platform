-- Indexes to support quota checks, org listing, and event owner lookups.
CREATE INDEX IF NOT EXISTS organization_members_user_role_status_idx
  ON organization_members (user_id, role_key, status);

CREATE INDEX IF NOT EXISTS organization_members_org_role_status_idx
  ON organization_members (organization_id, role_key, status);

CREATE INDEX IF NOT EXISTS organizations_status_idx
  ON organizations (status);

CREATE INDEX IF NOT EXISTS events_status_idx
  ON events (status);

CREATE INDEX IF NOT EXISTS events_org_status_idx
  ON events (organization_id, status);
