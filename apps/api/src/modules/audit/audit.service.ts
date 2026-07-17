import type { PrismaClient, Prisma } from '@prisma/client';

export interface AuditInput {
  actorUserId?: string | null;
  action: string; // e.g. "user.registered", "auth.password_reset"
  entityType: string; // e.g. "User"
  entityId?: string;
  changes?: Prisma.InputJsonValue;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Append-only audit writer used across modules. Never throws into the caller's
 * flow — an audit failure must not break the underlying operation.
 */
export async function writeAudit(prisma: PrismaClient, input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        changes: input.changes ?? undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  } catch {
    // Swallow: auditing is best-effort and must not fail the request.
  }
}
