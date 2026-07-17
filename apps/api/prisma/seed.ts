import { PrismaClient, RoleName } from '@prisma/client';
import argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  // 1. Seed the six fixed roles.
  const roleNames = Object.values(RoleName);
  for (const name of roleNames) {
    await prisma.role.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  console.log(`Seeded ${roleNames.length} roles`);

  // 2. Seed a platform admin (idempotent). Override via env in real setups.
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@nforcearena.dev').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe123!';

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: RoleName.PLATFORM_ADMIN } });
  const passwordHash = await argon2.hash(adminPassword);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash,
      firstName: 'Platform',
      lastName: 'Admin',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      roles: { create: { roleId: adminRole.id } },
    },
  });
  console.log(`Seeded platform admin: ${admin.email}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
