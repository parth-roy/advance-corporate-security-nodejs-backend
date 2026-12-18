// src/scripts/seedAtlasJobs.ts
import "dotenv/config";
import mongoose from "mongoose";
import { Job } from "../models/Job.model";
import { ANSH_FURNITURE_JOBS } from "../data/anshJobsSeed";

async function seed() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error("MONGO_URI not found in .env");
    process.exit(1);
  }

  console.log("Connecting to MongoDB Atlas...");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log("✅ Connected to MongoDB Atlas:", mongoose.connection.host);

  // 1. Close/remove legacy mock & Kalyani Ansh Furniture jobs so only current urgent drives show
  const deleteResult = await Job.updateMany(
    {
      $or: [
        { locality: /Kalyani Industrial Growth Centre/i },
        { description: /Ansh Furniture LLP/i },
        {
          title: {
            $in: [
              "Commercial Security Supervisor",
              "Armed Guard (Ex-Servicemen / CAPF)",
              "Corporate Housekeeping Team Lead",
              "Senior Security Supervisor",
              "Armed Security Guard (Ex-Servicemen)",
            ],
          },
        },
      ],
    },
    { $set: { status: "closed" } }
  );
  console.log(`Closed ${deleteResult.modifiedCount} legacy job postings.`);

  // 2. Upsert active Sri City urgent jobs
  for (const jobData of ANSH_FURNITURE_JOBS) {
    const { _id, ...rest } = jobData as any;
    const upserted = await Job.findOneAndUpdate(
      { title: rest.title, city: rest.city },
      {
        $set: {
          ...rest,
          createdAt: new Date(),
          status: "active",
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    console.log(`✅ Seeded/Upserted: ${upserted?.title} [ID: ${upserted?._id}]`);
  }

  const totalCount = await Job.countDocuments({ status: "active" });
  console.log(`\n🎉 Total active jobs now in DB: ${totalCount}`);

  await mongoose.disconnect();
  console.log("Disconnected from MongoDB.");
}

seed().catch((err) => {
  console.error("❌ Seeding error:", err);
  process.exit(1);
});
