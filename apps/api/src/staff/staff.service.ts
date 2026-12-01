import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { StaffMember as StaffDto, StaffRole } from '@kfe/shared';
import type { StaffPrincipal } from '../auth/auth.types.js';
import { StaffCache } from '../auth/staff-cache.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthAdmin } from './auth-admin.js';

type Row = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: StaffRole;
  active: boolean;
  userId: string | null;
  createdAt: Date;
};

const select = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  active: true,
  userId: true,
  createdAt: true,
} as const;

const toDto = (r: Row): StaffDto => ({
  id: r.id,
  name: r.name,
  email: r.email,
  phone: r.phone,
  role: r.role,
  active: r.active,
  hasLogin: r.userId !== null,
  createdAt: r.createdAt.toISOString(),
});

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: StaffCache,
    private readonly authAdmin: AuthAdmin,
  ) {}

  async list(storeId: string): Promise<StaffDto[]> {
    const rows = await this.prisma.db.staffMember.findMany({
      where: { storeId },
      orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
      select,
    });
    return rows.map(toDto);
  }

  async invite(
    actor: StaffPrincipal,
    input: { name: string; email: string; phone?: string | undefined; role: StaffRole },
  ): Promise<StaffDto> {
    this.assertCanAssign(actor, input.role);
    const existing = await this.prisma.db.staffMember.findFirst({
      where: { storeId: actor.storeId, email: input.email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'staff_exists',
        message: 'Someone with this email is already on the staff list.',
      });
    }
    const userId = await this.authAdmin.invite(input.email, input.name);
    const row = await this.prisma.db.staffMember.create({
      data: {
        storeId: actor.storeId,
        userId,
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        role: input.role,
      },
      select,
    });
    return toDto(row);
  }

  async update(
    actor: StaffPrincipal,
    id: string,
    patch: {
      name?: string | undefined;
      role?: StaffRole | undefined;
      active?: boolean | undefined;
    },
  ): Promise<StaffDto> {
    const target = await this.prisma.db.staffMember.findFirst({
      where: { id, storeId: actor.storeId },
      select,
    });
    if (!target)
      throw new NotFoundException({ code: 'staff_not_found', message: 'Staff member not found.' });

    if (target.role === 'owner' && actor.role !== 'owner') {
      throw new ForbiddenException({
        code: 'owner_only',
        message: 'Only an owner can change another owner.',
      });
    }
    if (patch.role) this.assertCanAssign(actor, patch.role);
    if (
      target.id === actor.staffId &&
      (patch.active === false || (patch.role && patch.role !== actor.role))
    ) {
      throw new BadRequestException({
        code: 'cannot_change_self',
        message: 'You cannot change your own role or switch off your own access.',
      });
    }

    const losesOwner =
      target.role === 'owner' &&
      target.active &&
      (patch.active === false || (patch.role && patch.role !== 'owner'));
    if (losesOwner) {
      const owners = await this.prisma.db.staffMember.count({
        where: { storeId: actor.storeId, role: 'owner', active: true },
      });
      if (owners <= 1) {
        throw new BadRequestException({
          code: 'last_owner',
          message: 'The store needs at least one active owner.',
        });
      }
    }

    const row = await this.prisma.db.staffMember.update({
      where: { id: target.id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      },
      select,
    });
    this.cache.invalidate(row.userId);
    return toDto(row);
  }

  private assertCanAssign(actor: StaffPrincipal, role: StaffRole): void {
    if (role === 'owner' && actor.role !== 'owner') {
      throw new ForbiddenException({
        code: 'owner_only',
        message: 'Only an owner can add or make owners.',
      });
    }
  }
}
