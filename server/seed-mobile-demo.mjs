import { db, initDatabase } from './db.mjs';

const demoOrganization = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Shema Demo Network',
  slug: 'shema-demo-network',
};

const demoChurches = [
  {
    id: '22222222-2222-4222-8222-222222222222',
    branchId: '33333333-3333-4333-8333-333333333333',
    name: 'Grace Community Church',
    slug: 'grace-community-church-demo',
    code: 'GRACE1001',
    branch: 'Lagos Main Branch',
    address: '12 Adeola Odeku Street, Victoria Island, Lagos',
    country: 'Nigeria',
    region: 'Lagos State',
    city: 'Lagos',
    description: 'Demo church record for testing Shema discovery and onboarding.',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    branchId: '55555555-5555-4555-8555-555555555555',
    name: 'Living Word Church',
    slug: 'living-word-church-demo',
    code: 'LIVING1002',
    branch: 'Abuja Central Branch',
    address: '18 Garki Road, Abuja',
    country: 'Nigeria',
    region: 'Federal Capital Territory',
    city: 'Abuja',
    description: 'Demo church record for testing location filters and church codes.',
  },
];

await initDatabase();
const database = db();

await database.execute(
  `INSERT INTO organizations (id, name, slug, platform_status)
   VALUES (?, ?, ?, 'active')
   ON DUPLICATE KEY UPDATE name = VALUES(name), platform_status = 'active'`,
  [demoOrganization.id, demoOrganization.name, demoOrganization.slug],
);

for (const church of demoChurches) {
  await database.execute(
    `INSERT INTO churches (id, org_id, name, slug, platform_status)
     VALUES (?, ?, ?, ?, 'active')
     ON DUPLICATE KEY UPDATE name = VALUES(name), org_id = VALUES(org_id), platform_status = 'active'`,
    [church.id, demoOrganization.id, church.name, church.slug],
  );
  await database.execute(
    `INSERT INTO church_mobile_settings
       (church_id, mobile_access_enabled, public_discoverable, discovery_code,
        public_description, membership_approval_mode, branch_selection_mode)
     VALUES (?, 1, 1, ?, ?, 'manual', 'optional')
     ON DUPLICATE KEY UPDATE
       mobile_access_enabled = 1,
       public_discoverable = 1,
       discovery_code = VALUES(discovery_code),
       public_description = VALUES(public_description)`,
    [church.id, church.code, church.description],
  );
  await database.execute(
    `INSERT INTO church_branches
       (id, church_id, name, code, address, country, region, city, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON DUPLICATE KEY UPDATE
       church_id = VALUES(church_id),
       name = VALUES(name),
       address = VALUES(address),
       country = VALUES(country),
       region = VALUES(region),
       city = VALUES(city),
       is_active = 1`,
    [
      church.branchId,
      church.id,
      church.branch,
      `${church.code}-MAIN`,
      church.address,
      church.country,
      church.region,
      church.city,
    ],
  );
}

console.log('Mobile demo churches are ready:');
for (const church of demoChurches) console.log(`- ${church.name}: ${church.code}`);
await database.end();
