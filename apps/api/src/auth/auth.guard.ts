import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { StaffRole } from '@kfe/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthedRequest, StaffPrincipal } from './auth.types.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { TokenVerifier } from './token-verifier.js';

const CACHE_MS = 60_000;

/**
 * Global guard: every route needs a valid Supabase token belonging to an active staff member,
 * unless marked @Public(). @Roles(...) narrows further; owners pass every role check.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly cache = new Map<string, { staff: StaffPrincipal; at: number }>();

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenVerifier,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      throw new UnauthorizedException({ code: 'unauthorized', message: 'Please sign in.' });
    }

    let userId: string;
    try {
      ({ userId } = await this.tokens.verify(token));
    } catch {
      throw new UnauthorizedException({
        code: 'invalid_token',
        message: 'Your session has expired. Please sign in again.',
      });
    }

    const staff = await this.staffFor(userId);
    if (!staff) {
      throw new ForbiddenException({
        code: 'not_staff',
        message: 'This account does not have access to the kitchen console.',
      });
    }
    req.staff = staff;

    const roles = this.reflector.getAllAndOverride<StaffRole[] | undefined>(ROLES, targets);
    if (roles?.length && staff.role !== 'owner' && !roles.includes(staff.role)) {
      throw new ForbiddenException({
        code: 'forbidden_role',
        message: 'Your role cannot do this.',
      });
    }
    return true;
  }

  private async staffFor(userId: string): Promise<StaffPrincipal | null> {
    const hit = this.cache.get(userId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.staff;

    const row = await this.prisma.db.staffMember.findFirst({
      where: { userId, active: true },
      select: { id: true, storeId: true, role: true, name: true, email: true },
    });
    if (!row) {
      this.cache.delete(userId);
      return null;
    }
    const staff: StaffPrincipal = {
      staffId: row.id,
      userId,
      storeId: row.storeId,
      role: row.role,
      name: row.name,
      email: row.email,
    };
    this.cache.set(userId, { staff, at: Date.now() });
    return staff;
  }
}
