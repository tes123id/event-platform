export const PERMISSION_KEYS = {
  PLATFORM_ADMIN: 'platform.admin',
  ORGANIZATION_VIEW: 'organization.view',
  ORGANIZATION_MANAGE: 'organization.manage',
  MEMBER_MANAGE: 'member.manage',
  INVITATION_MANAGE: 'invitation.manage',
  EVENT_CREATE: 'event.create',
  EVENT_UPDATE: 'event.update',
  EVENT_PUBLISH: 'event.publish',
  EVENT_ARCHIVE: 'event.archive',
  EVENT_DELETE: 'event.delete',
  SESSION_MANAGE: 'session.manage',
  STAFF_MANAGE: 'staff.manage',
  CUSTOM_FIELD_MANAGE: 'custom_field.manage',
  PARTICIPANT_MANAGE: 'participant.manage',
  PARTICIPANT_MERGE: 'participant.merge',
  REGISTRATION_MANAGE: 'registration.manage',
  REGISTRATION_APPROVE: 'registration.approve',
  QR_REISSUE: 'qr.reissue',
  ATTENDANCE_SCAN: 'attendance.scan',
  ATTENDANCE_MANUAL: 'attendance.manual',
  ATTENDANCE_CORRECT: 'attendance.correct',
  CERTIFICATE_MANAGE: 'certificate.manage',
  INVITATION_CARD_MANAGE: 'invitation_card.manage',
  ANNOUNCEMENT_MANAGE: 'announcement.manage',
  REPORT_VIEW: 'report.view',
  REPORT_EXPORT: 'report.export',
  AUDIT_VIEW: 'audit.view',
  SETTINGS_MANAGE: 'settings.manage',
} as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

export const PERMISSION_DESCRIPTIONS: Record<PermissionKey, string> = {
  [PERMISSION_KEYS.PLATFORM_ADMIN]: 'Akses penuh ke administrasi platform',
  [PERMISSION_KEYS.ORGANIZATION_VIEW]: 'Melihat organisasi',
  [PERMISSION_KEYS.ORGANIZATION_MANAGE]: 'Mengelola profil dan pengaturan organisasi',
  [PERMISSION_KEYS.MEMBER_MANAGE]: 'Mengelola anggota dan role organisasi',
  [PERMISSION_KEYS.INVITATION_MANAGE]: 'Mengirim dan mencabut undangan organisasi',
  [PERMISSION_KEYS.EVENT_CREATE]: 'Membuat event',
  [PERMISSION_KEYS.EVENT_UPDATE]: 'Mengubah event dan pengaturannya',
  [PERMISSION_KEYS.EVENT_PUBLISH]: 'Publish, unpublish, dan membatalkan event',
  [PERMISSION_KEYS.EVENT_ARCHIVE]: 'Mengarsipkan event',
  [PERMISSION_KEYS.EVENT_DELETE]: 'Menghapus event secara permanen',
  [PERMISSION_KEYS.SESSION_MANAGE]: 'Mengelola sesi event',
  [PERMISSION_KEYS.STAFF_MANAGE]: 'Menugaskan staff dan operator event',
  [PERMISSION_KEYS.CUSTOM_FIELD_MANAGE]: 'Mengelola custom field registrasi',
  [PERMISSION_KEYS.PARTICIPANT_MANAGE]: 'Mengelola peserta event',
  [PERMISSION_KEYS.PARTICIPANT_MERGE]: 'Menggabungkan data peserta duplikat',
  [PERMISSION_KEYS.REGISTRATION_MANAGE]: 'Mengelola registrasi peserta',
  [PERMISSION_KEYS.REGISTRATION_APPROVE]: 'Menyetujui atau menolak registrasi',
  [PERMISSION_KEYS.QR_REISSUE]: 'Mencabut dan menerbitkan ulang QR',
  [PERMISSION_KEYS.ATTENDANCE_SCAN]: 'Melakukan scan QR check-in',
  [PERMISSION_KEYS.ATTENDANCE_MANUAL]: 'Melakukan verifikasi kehadiran manual',
  [PERMISSION_KEYS.ATTENDANCE_CORRECT]: 'Mengoreksi atau membatalkan attendance',
  [PERMISSION_KEYS.CERTIFICATE_MANAGE]: 'Menerbitkan dan mencabut sertifikat event',
  [PERMISSION_KEYS.INVITATION_CARD_MANAGE]: 'Mengelola template dan kartu undangan peserta',
  [PERMISSION_KEYS.ANNOUNCEMENT_MANAGE]: 'Mengirim pengumuman kepada peserta event',
  [PERMISSION_KEYS.REPORT_VIEW]: 'Melihat laporan event',
  [PERMISSION_KEYS.REPORT_EXPORT]: 'Mengekspor laporan event',
  [PERMISSION_KEYS.AUDIT_VIEW]: 'Melihat audit log organisasi',
  [PERMISSION_KEYS.SETTINGS_MANAGE]: 'Mengelola pengaturan organisasi',
};

export const CUSTOM_ROLE_PERMISSION_KEYS = [
  'organization.view',
  'event.create',
  'event.update',
  'event.publish',
  'event.archive',
  'event.delete',
  'session.manage',
  'staff.manage',
  'custom_field.manage',
  'participant.manage',
  'participant.merge',
  'registration.manage',
  'registration.approve',
  'qr.reissue',
  'attendance.scan',
  'attendance.manual',
  'attendance.correct',
  'certificate.manage',
  'invitation_card.manage',
  'announcement.manage',
  'report.view',
  'report.export',
  'audit.view',
] as const;

export type CustomRolePermissionKey = (typeof CUSTOM_ROLE_PERMISSION_KEYS)[number];

export const CUSTOM_ROLE_PERMISSION_LABELS: Record<CustomRolePermissionKey, string> = {
  'organization.view': 'Melihat organisasi dan event',
  'event.create': 'Membuat event',
  'event.update': 'Mengubah event',
  'event.publish': 'Publish, unpublish, dan membatalkan event',
  'event.archive': 'Mengarsipkan event',
  'event.delete': 'Menghapus event permanen',
  'session.manage': 'Mengelola sesi event',
  'staff.manage': 'Menugaskan staff event',
  'custom_field.manage': 'Mengelola custom field registrasi',
  'participant.manage': 'Mengelola peserta',
  'participant.merge': 'Menggabungkan peserta duplikat',
  'registration.manage': 'Mengelola registrasi',
  'registration.approve': 'Menyetujui atau menolak registrasi',
  'qr.reissue': 'Menerbitkan ulang QR',
  'attendance.scan': 'Scan QR check-in',
  'attendance.manual': 'Check-in manual',
  'attendance.correct': 'Mengoreksi kehadiran',
  'certificate.manage': 'Mengelola sertifikat',
  'invitation_card.manage': 'Mengelola kartu undangan',
  'announcement.manage': 'Mengirim pengumuman peserta',
  'report.view': 'Melihat laporan',
  'report.export': 'Mengekspor laporan',
  'audit.view': 'Melihat audit log',
};

export const ROLE_KEYS = {
  SUPER_ADMIN: 'super_admin',
  ORG_OWNER: 'org_owner',
  ORG_MANAGER: 'org_manager',
  EVENT_STAFF: 'event_staff',
  CHECKIN_OPERATOR: 'checkin_operator',
} as const;

export type RoleKey = (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS];
export type RoleScope = 'platform' | 'organization' | 'event';

export interface RoleDefinition {
  key: RoleKey;
  name: string;
  scope: RoleScope;
  permissions: readonly PermissionKey[];
}

const P = PERMISSION_KEYS;

export const ROLE_DEFINITIONS: readonly RoleDefinition[] = [
  {
    key: ROLE_KEYS.SUPER_ADMIN,
    name: 'Super Admin',
    scope: 'platform',
    permissions: [P.PLATFORM_ADMIN],
  },
  {
    key: ROLE_KEYS.ORG_OWNER,
    name: 'Organization Owner',
    scope: 'organization',
    permissions: [
      P.ORGANIZATION_VIEW,
      P.ORGANIZATION_MANAGE,
      P.MEMBER_MANAGE,
      P.INVITATION_MANAGE,
      P.EVENT_CREATE,
      P.EVENT_UPDATE,
      P.EVENT_PUBLISH,
      P.EVENT_ARCHIVE,
      P.EVENT_DELETE,
      P.SESSION_MANAGE,
      P.STAFF_MANAGE,
      P.CUSTOM_FIELD_MANAGE,
      P.PARTICIPANT_MANAGE,
      P.PARTICIPANT_MERGE,
      P.REGISTRATION_MANAGE,
      P.REGISTRATION_APPROVE,
      P.QR_REISSUE,
      P.ATTENDANCE_SCAN,
      P.ATTENDANCE_MANUAL,
      P.ATTENDANCE_CORRECT,
      P.CERTIFICATE_MANAGE,
      P.INVITATION_CARD_MANAGE,
      P.ANNOUNCEMENT_MANAGE,
      P.REPORT_VIEW,
      P.REPORT_EXPORT,
      P.AUDIT_VIEW,
      P.SETTINGS_MANAGE,
    ],
  },
  {
    key: ROLE_KEYS.ORG_MANAGER,
    name: 'Organization Manager',
    scope: 'organization',
    permissions: [
      P.ORGANIZATION_VIEW,
      P.EVENT_CREATE,
      P.EVENT_UPDATE,
      P.EVENT_PUBLISH,
      P.EVENT_ARCHIVE,
      P.EVENT_DELETE,
      P.SESSION_MANAGE,
      P.STAFF_MANAGE,
      P.CUSTOM_FIELD_MANAGE,
      P.PARTICIPANT_MANAGE,
      P.PARTICIPANT_MERGE,
      P.REGISTRATION_MANAGE,
      P.REGISTRATION_APPROVE,
      P.QR_REISSUE,
      P.ATTENDANCE_SCAN,
      P.ATTENDANCE_MANUAL,
      P.ATTENDANCE_CORRECT,
      P.CERTIFICATE_MANAGE,
      P.INVITATION_CARD_MANAGE,
      P.ANNOUNCEMENT_MANAGE,
      P.REPORT_VIEW,
      P.REPORT_EXPORT,
    ],
  },
  {
    key: ROLE_KEYS.EVENT_STAFF,
    name: 'Event Staff',
    scope: 'event',
    permissions: [
      P.ORGANIZATION_VIEW,
      P.PARTICIPANT_MANAGE,
      P.REGISTRATION_MANAGE,
      P.ATTENDANCE_SCAN,
      P.ATTENDANCE_MANUAL,
      P.REPORT_VIEW,
    ],
  },
  {
    key: ROLE_KEYS.CHECKIN_OPERATOR,
    name: 'Check-in Operator',
    scope: 'event',
    permissions: [P.ORGANIZATION_VIEW, P.ATTENDANCE_SCAN, P.ATTENDANCE_MANUAL],
  },
];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly PermissionKey[]> = {
  [ROLE_KEYS.SUPER_ADMIN]: ROLE_DEFINITIONS.find((role) => role.key === ROLE_KEYS.SUPER_ADMIN)!
    .permissions,
  [ROLE_KEYS.ORG_OWNER]: ROLE_DEFINITIONS.find((role) => role.key === ROLE_KEYS.ORG_OWNER)!
    .permissions,
  [ROLE_KEYS.ORG_MANAGER]: ROLE_DEFINITIONS.find((role) => role.key === ROLE_KEYS.ORG_MANAGER)!
    .permissions,
  [ROLE_KEYS.EVENT_STAFF]: ROLE_DEFINITIONS.find((role) => role.key === ROLE_KEYS.EVENT_STAFF)!
    .permissions,
  [ROLE_KEYS.CHECKIN_OPERATOR]: ROLE_DEFINITIONS.find(
    (role) => role.key === ROLE_KEYS.CHECKIN_OPERATOR,
  )!.permissions,
};

export function roleHasPermission(role: RoleKey, permission: PermissionKey): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
