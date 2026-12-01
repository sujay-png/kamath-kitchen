import type { StaffRole } from '@kfe/shared';
import type { Request } from 'express';

export type StaffPrincipal = {
  staffId: string;
  userId: string;
  storeId: string;
  role: StaffRole;
  name: string;
  email: string | null;
};

export type AuthedRequest = Request & { staff?: StaffPrincipal };
