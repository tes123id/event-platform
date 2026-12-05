import type {
  MemberStatus,
  OrganizationInvitation,
  OrganizationRoleKey,
  OrganizationStatus,
} from '@event-platform/shared';
import type { BadgeVariant } from '../../components/ui/Badge';

export const organizationStatusVariant: Record<OrganizationStatus, BadgeVariant> = {
  active: 'success',
  suspended: 'warning',
  archived: 'neutral',
};

export const organizationStatusLabel: Record<OrganizationStatus, string> = {
  active: 'Aktif',
  suspended: 'Ditangguhkan',
  archived: 'Diarsipkan',
};

export const memberStatusVariant: Record<MemberStatus, BadgeVariant> = {
  active: 'success',
  invited: 'warning',
  suspended: 'warning',
  removed: 'neutral',
};

export const roleLabel: Record<OrganizationRoleKey, string> = {
  org_owner: 'Owner',
  org_manager: 'Manager',
  event_staff: 'Event Staff',
  checkin_operator: 'Check-in Operator',
};

export function displayRoleName(roleKey: string, roleName?: string): string {
  return roleName ?? roleLabel[roleKey as OrganizationRoleKey] ?? roleKey;
}

export const invitationStatusVariant: Record<OrganizationInvitation['status'], BadgeVariant> = {
  pending: 'warning',
  accepted: 'success',
  revoked: 'neutral',
  expired: 'danger',
};

export const invitationStatusLabel: Record<OrganizationInvitation['status'], string> = {
  pending: 'Pending',
  accepted: 'Diterima',
  revoked: 'Dicabut',
  expired: 'Kedaluwarsa',
};

export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function initials(name: string): string {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}
