import { createPrisma } from "../../dist/helper/db/prisma.js";

if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL before seeding demo sessions.");

// Day offsets keep a fresh seed useful for testing past and upcoming sessions.
const fixtures = [
  [-14, 14, 45, "Completed", "Full-body strength", "Maya Thompson", "Lauren Miles"],
  [-11, 16, 30, "Completed", "Mobility reset", "Jordan Lee", "Sam Rivera"],
  [-7, 14, 60, "Cancelled", "Conditioning circuit", "Maya Thompson", "Sam Rivera"],
  [-4, 16, 25, "Scheduled", "Missed technique check", "Taylor Reed", "Alex Chen"],
  [-2, 14, 40, "Completed", "Endurance intervals", "Camila Torres", "Lauren Miles"],
  [-1, 16, 55, "In Progress", "Strength assessment", "Jordan Lee", "Alex Chen"],
  [0, 14, 20, "Completed", "Recovery check-in", "Taylor Reed", "Sam Rivera"],
  [0, 15, 50, "In Progress", "Core stability", "Maya Thompson", "Lauren Miles"],
  [0, 16, 30, "Cancelled", "Group mobility", "Camila Torres", "Alex Chen"],
  [1, 14, 1, "Scheduled", "One-minute readiness check", "Jordan Lee", "Alex Chen"],
  [1, 14, 35, "Scheduled", "Technique review", "Taylor Reed", "Sam Rivera"],
  [1, 16, 45, "Scheduled", "Strength foundations", "Maya Thompson", "Lauren Miles"],
  [2, 15, 1440, "Scheduled", "All-day coaching workshop", "Camila Torres", "Sam Rivera"],
  [3, 16, 60, "Scheduled", "Endurance training", "Jordan Lee", "Lauren Miles"],
  [5, 14, 30, "Scheduled", "Low-impact conditioning", "Taylor Reed", "Alex Chen"],
  [7, 16, 75, "Scheduled", "Strength, balance, and mobility assessment with personalized movement coaching", "Camila Torres", "Sam Rivera"],
  [9, 15, 40, "Cancelled", "Weekend recovery", "Maya Thompson", "Alex Chen"],
  [12, 14, 45, "Scheduled", "Strength foundations", "Jordan Lee", "Lauren Miles"],
];

const prisma = createPrisma(process.env.DATABASE_URL);
const today = new Date();
try {
  const count = await prisma.$transaction(async (tx) => {
    const data = [];
    for (const [index, fixture] of fixtures.entries()) {
      const [offset, hour, durationMinutes, status, title, client, trainer] = fixture;
      const startsAt = new Date(today);
      startsAt.setUTCHours(hour, 0, 0, 0);
      startsAt.setUTCDate(startsAt.getUTCDate() + offset);
      const clientName = `Demo ${client}`;
      const trainerName = `Demo ${trainer}`;
      const { id: clientId } = await tx.client.upsert({
        where: { name: clientName }, create: { name: clientName }, update: {},
      });
      const { id: trainerId } = await tx.trainer.upsert({
        where: { name: trainerName }, create: { name: trainerName }, update: {},
      });
      data.push({
        id: `45c65d05-31cc-4865-b61a-${String(index + 1).padStart(12, "0")}`,
        title: `[Demo] ${title}`,
        clientId,
        trainerId,
        startsAt,
        durationMinutes,
        status,
      });
    }
    return (await tx.session.createMany({ data, skipDuplicates: true })).count;
  });
  console.log(`Added ${count} demo sessions; existing sessions were not changed.`);
} finally {
  await prisma.$disconnect();
}
