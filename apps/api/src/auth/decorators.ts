import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { StaffRole } from '@kfe/shared';
import type { AuthedRequest, StaffPrincipal } from './auth.types.js';

export const IS_PUBLIC = 'kfe:isPublic';
export const ROLES = 'kfe:roles';

/** Skip authentication (health checks, webhooks with their own signature checks). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Allow only these staff roles. Owners are always allowed. */
export const Roles = (...roles: StaffRole[]) => SetMetadata(ROLES, roles);

/** The signed-in staff member, resolved by the auth guard. */
export const CurrentStaff = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): StaffPrincipal => {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.staff) throw new Error('CurrentStaff used on a public route');
    return req.staff;
  },
);
