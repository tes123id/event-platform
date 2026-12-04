import type { AdminDashboardData, AuthUser, PaginationMeta } from '@event-platform/shared';

export type { AdminDashboardData };

export type ModerationAction = 'approve' | 'reject' | 'suspend' | 'reactivate';

export interface AdminUserListData {
  items: AuthUser[];
  meta: PaginationMeta;
}
