import { describe, expect, it } from 'vitest';
import { PERMISSION_KEYS, ROLE_DEFINITIONS, ROLE_KEYS, roleHasPermission } from './permissions';

const allPermissions = Object.values(PERMISSION_KEYS);

describe('permission definitions', () => {
  it('only references known permissions', () => {
    for (const role of ROLE_DEFINITIONS) {
      for (const permission of role.permissions) {
        expect(allPermissions).toContain(permission);
      }
    }
  });

  it('gives the owner audit and settings access', () => {
    expect(roleHasPermission(ROLE_KEYS.ORG_OWNER, PERMISSION_KEYS.AUDIT_VIEW)).toBe(true);
    expect(roleHasPermission(ROLE_KEYS.ORG_OWNER, PERMISSION_KEYS.SETTINGS_MANAGE)).toBe(true);
  });

  it('lets owner and manager correct attendance', () => {
    expect(roleHasPermission(ROLE_KEYS.ORG_OWNER, PERMISSION_KEYS.ATTENDANCE_CORRECT)).toBe(true);
    expect(roleHasPermission(ROLE_KEYS.ORG_MANAGER, PERMISSION_KEYS.ATTENDANCE_CORRECT)).toBe(true);
  });

  it('does not let a check-in operator manage participants', () => {
    expect(roleHasPermission(ROLE_KEYS.CHECKIN_OPERATOR, PERMISSION_KEYS.PARTICIPANT_MANAGE)).toBe(
      false,
    );
    expect(roleHasPermission(ROLE_KEYS.CHECKIN_OPERATOR, PERMISSION_KEYS.ATTENDANCE_SCAN)).toBe(
      true,
    );
  });

  it('does not give event staff correction access', () => {
    expect(roleHasPermission(ROLE_KEYS.EVENT_STAFF, PERMISSION_KEYS.ATTENDANCE_CORRECT)).toBe(
      false,
    );
  });
});
