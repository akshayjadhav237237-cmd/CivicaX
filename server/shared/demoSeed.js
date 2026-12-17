/**
 * Idempotent database seed for the Kedarnath–Mandakini deployment.
 *
 * - Demo accounts are always synced into the users table under their fixed ids, so the
 *   records they create (SOS, reports, grievances, notifications) have a real owner row.
 * - Reference and sample data are inserted only into tables that are still empty, so this is
 *   safe to run on every boot and never overwrites real data.
 *
 * Used by `npm run db:seed` and by server start-up (disable with SEED_DEMO_DATA=false).
 */
const bcrypt = require('bcryptjs');
const { DEMO_USERS, demoAccountsEnabled } = require('./demoUsers');
const { ZONE_POLYGONS, ELEVATION_DATA } = require('./seedGeo');

const ago = (h) => new Date(Date.now() - h * 3600 * 1000);

const DEPARTMENTS = [
  { id: 'dept-pwd', name: 'Public Works Department (PWD Uttarakhand)', categories: ['pothole', 'other'], email: 'pwd@rudraprayag.gov.in', phone: '+91 1364 233301' },
  { id: 'dept-upcl', name: 'Uttarakhand Power Corporation (UPCL)', categories: ['broken_streetlight'], email: 'upcl@rudraprayag.gov.in', phone: '+91 1364 233302' },
  { id: 'dept-waste', name: 'Swachh Kedarnath Waste Management', categories: ['waste_management'], email: 'waste@rudraprayag.gov.in', phone: '+91 1364 233303' },
  { id: 'dept-irrigation', name: 'Irrigation & Flood Control Board', categories: ['drainage'], email: 'floodcontrol@rudraprayag.gov.in', phone: '+91 1364 233304' },
  { id: 'dept-jal', name: 'Uttarakhand Jal Sansthan (Water Supply)', categories: ['water_supply'], email: 'jal@rudraprayag.gov.in', phone: '+91 1364 233305' },
];

const SAFE_ZONES = [
  { id: 'safe-001', name: 'Guptkashi Helipad Ground Relief Shelter', type: 'government_building', latitude: 30.5235, longitude: 79.0792, capacity: 2500, occupancy: 420, status: 'activated', address: 'Guptkashi Main Helipad, Kedarnath Highway, Rudraprayag 246439', contact: '+91 1364 267001', amenities: ['Medical evacuation', 'Triage unit', 'Satellite phone', 'Drinking water'], foodDays: 6, waterLitres: 18000, medicalKits: 140, blankets: 900 },
  { id: 'safe-002', name: 'Phata Disaster Relief Base', type: 'community_hall', latitude: 30.575, longitude: 79.041, capacity: 1800, occupancy: 610, status: 'activated', address: 'Phata Aviation Hub, Kedarnath Route 246471', contact: '+91 1364 267002', amenities: ['Field kitchen', 'First aid', 'Generator'], foodDays: 4, waterLitres: 9000, medicalKits: 60, blankets: 700 },
  { id: 'safe-003', name: 'Sonprayag Community Hall Shelter', type: 'community_hall', latitude: 30.6315, longitude: 79.0325, capacity: 1200, occupancy: 1090, status: 'activated', address: 'Sonprayag Sangam Road, Mandakini Valley 246471', contact: '+91 1364 267003', amenities: ['First aid', 'Drinking water'], foodDays: 2, waterLitres: 3500, medicalKits: 25, blankets: 400 },
  { id: 'safe-004', name: 'Ukhimath Youth Centre Relief Camp', type: 'school', latitude: 30.518, longitude: 79.095, capacity: 1500, occupancy: 0, status: 'available', address: 'Ukhimath Administrative Block, Rudraprayag 246469', contact: '+91 1364 267004', amenities: ['Classrooms', 'Kitchen'], foodDays: 10, waterLitres: 12000, medicalKits: 80, blankets: 1200 },
  { id: 'safe-005', name: 'Triyuginarayan Temple Ridge Safe Point', type: 'other', latitude: 30.641, longitude: 78.988, capacity: 800, occupancy: 0, status: 'available', address: 'Triyuginarayan Temple Ridge 246471', contact: '+91 1364 267005', amenities: ['High ground', 'Shelter tents'], foodDays: 3, waterLitres: 4000, medicalKits: 20, blankets: 300 },
];

const CIVIC_REPORTS = [
  { code: 'CIV-2026-00001', category: 'pothole', title: 'Trail collapse near Rambara crossing', description: 'About 15 m of the pedestrian trail has caved in near the Rambara bridge. Dangerous for pilgrims and pack mules in the rain.', address: 'Kedarnath trek route, near Rambara bridge', latitude: 30.6975, longitude: 79.0494, urgency: 'critical', status: 'in_progress', dept: 'dept-pwd', upvotes: 48, h: 50 },
  { code: 'CIV-2026-00002', category: 'broken_streetlight', title: 'Floodlights out at Gaurikund base camp', description: 'The solar high-mast light cluster near the Gaurikund bridge boarding counter is dark, leaving the queue area unlit at night.', address: 'Gaurikund bridge boarding counter', latitude: 30.6508, longitude: 79.0272, urgency: 'high', status: 'assigned', dept: 'dept-upcl', upvotes: 31, h: 30 },
  { code: 'CIV-2026-00003', category: 'drainage', title: 'Storm drain blocked above Sonprayag market', description: 'Plastic and silt are choking the roadside storm drain; water is already spilling across NH-107 during showers.', address: 'Sonprayag market, NH-107', latitude: 30.6318, longitude: 79.0331, urgency: 'critical', status: 'submitted', dept: 'dept-irrigation', upvotes: 57, h: 8 },
  { code: 'CIV-2026-00004', category: 'water_supply', title: 'Burst water main at Guptkashi bazaar', description: 'A pressurised pipe has burst beside the bazaar steps. Shops have no supply and the lane is flooding.', address: 'Guptkashi main bazaar', latitude: 30.5241, longitude: 79.0785, urgency: 'high', status: 'resolved', dept: 'dept-jal', upvotes: 22, h: 120 },
  { code: 'CIV-2026-00005', category: 'waste_management', title: 'Garbage dumped on the Mandakini bank', description: 'Hotel waste is being dumped on the river bank behind the Gaurikund taxi stand and washes into the river.', address: 'Behind Gaurikund taxi stand', latitude: 30.6522, longitude: 79.0266, urgency: 'medium', status: 'in_progress', dept: 'dept-waste', upvotes: 19, h: 72 },
  { code: 'CIV-2026-00006', category: 'other', title: 'Railing missing on Lincholi bridge', description: 'Two sections of the safety railing on the Lincholi footbridge are gone after the last storm.', address: 'Lincholi footbridge', latitude: 30.7178, longitude: 79.0631, urgency: 'high', status: 'submitted', dept: 'dept-pwd', upvotes: 35, h: 14 },
];

const SAFETY_REPORTS = [
  { incidentType: 'other', description: 'Active rockfall and mudflow between Jungle Chatti and Rambara. Pilgrim movement stopped.', address: 'Kedarnath trek, near Rambara', latitude: 30.6975, longitude: 79.0494, urgency: 'immediate', credibilityScore: 9, status: 'dispatched', h: 1 },
  { incidentType: 'other', description: 'River rose about 1.5 m in the last hour at the Gaurikund ghats; the lower bathing pool is under water.', address: 'Gaurikund thermal springs ghat', latitude: 30.6508, longitude: 79.0272, urgency: 'immediate', credibilityScore: 7, status: 'pending', h: 2 },
  { incidentType: 'medical_emergency', description: 'Elderly pilgrim with altitude sickness and chest pain at the Bhimbali rest point.', address: 'Bhimbali rest point', latitude: 30.6845, longitude: 79.0441, urgency: 'immediate', credibilityScore: 4, status: 'dispatched', h: 3 },
  { incidentType: 'road_accident', description: 'Shuttle jeep skidded into the drain on the Sonprayag–Gaurikund road; two minor injuries.', address: 'Sonprayag–Gaurikund road, km 3', latitude: 30.6402, longitude: 79.0298, urgency: 'non_urgent', credibilityScore: 3, status: 'resolved', h: 20 },
];

const ROAD_CLOSURES = [
  { id: 'road-001', roadName: 'Gaurikund–Kedarnath trek (Rambara section)', blockageType: 'landslide', severity: 'full', latitude: 30.6975, longitude: 79.0494, reason: 'Debris flow across the trail after overnight cloudburst', alternativeRoute: 'Hold at Gaurikund; helicopter shuttle from Phata for medical cases' },
  { id: 'road-002', roadName: 'NH-107 near Sonprayag', blockageType: 'flood', severity: 'partial', latitude: 30.6318, longitude: 79.0331, reason: 'Water over the road at the Sonprayag market drain', alternativeRoute: 'Single-lane diversion through the upper bazaar road' },
];

const MISSING_PERSONS = [
  { id: 'missing-001', name: 'Ramesh Chauhan', age: 58, gender: 'male', lastKnownLat: 30.6975, lastKnownLng: 79.0494, description: 'Wearing a red jacket and grey cap, walking with a stick. Last seen at the Rambara tea stall.', reporterContact: '+91 98100 11223', reporterRelationship: 'son', h: 9 },
  { id: 'missing-002', name: 'Sunita Devi', age: 34, gender: 'female', lastKnownLat: 30.6508, lastKnownLng: 79.0272, description: 'Green salwar suit, carrying a blue backpack. Separated from family at Gaurikund bus stand.', reporterContact: '+91 98972 44556', reporterRelationship: 'husband', h: 5 },
];

const VOLUNTEERS = [
  { name: 'Deepak Rana', skills: ['first_aid', 'mountaineering'], languages: ['Hindi', 'Garhwali'], availability: 'immediate', vehicle: 'yes', latitude: 30.5241, longitude: 79.0785, phone: '+91 94120 33445' },
  { name: 'Anjali Semwal', skills: ['medical', 'counselling'], languages: ['Hindi', 'English'], availability: '2h', vehicle: 'no', latitude: 30.575, longitude: 79.041, phone: '+91 94120 55667' },
  { name: 'Harish Negi', skills: ['rescue', 'driving'], languages: ['Hindi', 'Garhwali', 'English'], availability: 'immediate', vehicle: 'yes', latitude: 30.6315, longitude: 79.0325, phone: '+91 94120 77889' },
];

const HOSPITALS = [
  { id: 'hosp-001', name: 'District Hospital Rudraprayag', distanceKm: 74, totalBeds: 120, availableBeds: 38, icuBeds: 6, ambulancesTotal: 8, ambulancesDeployed: 3 },
  { id: 'hosp-002', name: 'Community Health Centre Guptkashi', distanceKm: 30, totalBeds: 40, availableBeds: 11, icuBeds: 0, ambulancesTotal: 4, ambulancesDeployed: 2 },
  { id: 'hosp-003', name: 'Kedarnath Base Medical Unit (Gaurikund)', distanceKm: 16, totalBeds: 20, availableBeds: 7, icuBeds: 2, ambulancesTotal: 3, ambulancesDeployed: 1 },
];

const ZONES = [
  { id: 'zone-kedarnath-001', key: 'kedarnath', name: 'Kedarnath Temple Basin & Chorabari Catchment', level: 'green', description: 'Glacial catchment above the temple town; first to feel a Chorabari outburst.' },
  { id: 'zone-rambara-002', key: 'rambara', name: 'Rambara Gorge & Mandakini Trail', level: 'green', description: 'Narrow gorge on the pilgrim trail; the main flood chokepoint.' },
  { id: 'zone-gaurikund-003', key: 'gaurikund', name: 'Gaurikund Base Camp & Thermal Springs', level: 'green', description: 'Trailhead town on the river bank: ghats, bus stand and parking.' },
  { id: 'zone-guptkashi-004', key: 'guptkashi', name: 'Guptkashi & Triyuginarayan High Ground', level: 'green', description: 'High plateau used for relief camps and helicopter evacuation.' },
];

async function isEmpty(model) {
  return (await model.count()) === 0;
}

/** Make sure every demo account exists in the users table under its fixed id. */
async function syncDemoUsers(prisma, log = () => {}) {
  if (!demoAccountsEnabled()) return 0;
  const passwordHash = await bcrypt.hash(process.env.DEMO_PASSWORD || 'demo1234', 10);
  let changed = 0;
  for (const u of DEMO_USERS) {
    const data = { name: u.name, email: u.email, role: u.role, city: u.city, phone: u.phone, smsAlertsEnabled: u.smsAlertsEnabled };
    const byId = await prisma.user.findUnique({ where: { id: u.id }, select: { id: true } });
    if (byId) continue;
    const byEmail = await prisma.user.findUnique({ where: { email: u.email }, select: { id: true } });
    if (byEmail) {
      // Re-key an older seeded row to the fixed demo id (foreign keys cascade on update).
      await prisma.$executeRaw`UPDATE "users" SET "id" = ${u.id} WHERE "id" = ${byEmail.id}`;
    } else {
      await prisma.user.create({ data: { id: u.id, passwordHash, ...data } });
    }
    changed += 1;
    log(`demo account ready: ${u.email}`);
  }
  return changed;
}

/** Insert reference + sample data into empty tables. */
async function seedReferenceData(prisma, log = () => {}) {
  const citizen = DEMO_USERS.find((u) => u.role === 'citizen');
  const gov = DEMO_USERS.find((u) => u.role === 'government');
  const responder = DEMO_USERS.find((u) => u.role === 'responder');
  const dept = DEMO_USERS.find((u) => u.role === 'department_op');
  const users = demoAccountsEnabled();

  // Village-level zones sit alongside the basin-wide zone the flood pipeline creates.
  const zonesAdded = await prisma.emergencyZone.createMany({
    data: ZONES.map(({ key, ...z }) => ({ ...z, geojson: ZONE_POLYGONS[key] })),
    skipDuplicates: true,
  });
  if (zonesAdded.count) log('emergency zones');

  if (await isEmpty(prisma.safeZone)) {
    await prisma.safeZone.createMany({ data: SAFE_ZONES });
    log('relief camps / safe zones');
  }

  if (await isEmpty(prisma.civicDepartment)) {
    await prisma.civicDepartment.createMany({ data: DEPARTMENTS });
    log('civic departments');
  }

  if (users && (await isEmpty(prisma.civicReport))) {
    for (const r of CIVIC_REPORTS) {
      const created = ago(r.h);
      const report = await prisma.civicReport.create({
        data: {
          userId: citizen.id, category: r.category, title: r.title, description: r.description,
          address: r.address, latitude: r.latitude, longitude: r.longitude, urgency: r.urgency,
          upvotes: r.upvotes, reportCode: r.code, status: r.status, departmentId: r.dept,
          createdAt: created, resolvedAt: r.status === 'resolved' ? ago(r.h - 30) : null,
        },
      });
      const steps = ['submitted', 'assigned', 'in_progress', 'resolved'];
      const upto = steps.indexOf(r.status);
      const notes = { submitted: 'Report submitted', assigned: 'Assigned to department', in_progress: 'Field team working on site', resolved: 'Work completed and verified' };
      for (let i = 0; i <= upto; i += 1) {
        await prisma.civicReportTimeline.create({
          data: { reportId: report.id, status: steps[i], note: notes[steps[i]], changedById: i === 0 ? citizen.id : dept.id, changedAt: ago(r.h - i * Math.min(10, r.h / 4)) },
        });
      }
    }
    log('civic reports');
  }

  if (await isEmpty(prisma.safetyReport)) {
    await prisma.safetyReport.createMany({
      data: SAFETY_REPORTS.map(({ h, ...s }) => ({ ...s, userId: users ? citizen.id : null, createdAt: ago(h) })),
    });
    log('safety reports');
  }

  if (await isEmpty(prisma.roadClosure)) {
    await prisma.roadClosure.createMany({ data: ROAD_CLOSURES.map((r) => ({ ...r, reportedById: users ? responder.id : null })) });
    log('road closures');
  }

  if (await isEmpty(prisma.missingPerson)) {
    await prisma.missingPerson.createMany({
      data: MISSING_PERSONS.map(({ h, ...m }) => ({ ...m, reportedById: users ? citizen.id : null, createdAt: ago(h) })),
    });
    log('missing persons');
  }

  if (await isEmpty(prisma.volunteer)) {
    await prisma.volunteer.createMany({ data: VOLUNTEERS });
    log('volunteers');
  }

  if (await isEmpty(prisma.hospitalCapacity)) {
    await prisma.hospitalCapacity.createMany({ data: HOSPITALS });
    log('hospitals');
  }

  if (await isEmpty(prisma.elevationData)) {
    await prisma.elevationData.createMany({ data: ELEVATION_DATA.map((e) => ({ ...e, region: 'kedarnath' })) });
    await prisma.populationDensity.createMany({
      data: [
        { regionName: 'Kedarnath Temple Township', densityPerSqkm: 4000 },
        { regionName: 'Gaurikund Transit Zone', densityPerSqkm: 2500 },
      ],
    });
    log('terrain transect');
  }

  if (users && (await isEmpty(prisma.notification))) {
    await prisma.notification.createMany({
      data: [
        { userId: citizen.id, type: 'welcome', title: 'Welcome to CivicaX', body: 'You will get flood warnings for the Kedarnath–Mandakini valley here and as browser notifications.', createdAt: ago(48) },
        { userId: citizen.id, type: 'civic_update', title: 'Report CIV-2026-00001 is in progress', body: 'PWD has a field team at the Rambara trail collapse.', createdAt: ago(6) },
        { userId: gov.id, type: 'missing_person', title: 'New missing person report', body: 'Sunita Devi (34) reported missing near the Gaurikund bus stand.', createdAt: ago(5) },
      ],
    });
    log('notifications');
  }
}

async function seedDatabase(prisma, { log = () => {}, reference = true } = {}) {
  await syncDemoUsers(prisma, log);
  if (reference) await seedReferenceData(prisma, log);
}

module.exports = { seedDatabase, syncDemoUsers, seedReferenceData };
