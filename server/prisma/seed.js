/**
 * npm run db:seed — demo accounts (all five roles, password demo1234) plus
 * Kedarnath-valley reference data for any table that is still empty.
 * Safe to run repeatedly; it never deletes or overwrites existing rows.
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { seedDatabase } = require('../shared/demoSeed');

const prisma = new PrismaClient();

seedDatabase(prisma, { log: (m) => console.log(`  ✓ ${m}`) })
  .then(() => console.log('✅ Seed complete. Demo password: demo1234'))
  .catch((e) => { console.error('Seed failed:', e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
