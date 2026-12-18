import mongoose from "mongoose";
import { Job } from "../models/Job.model";
import { ANSH_FURNITURE_JOBS } from "../data/anshJobsSeed";

let isConnected = false;

export async function connectDB(): Promise<void> {
  if (isConnected) return;

  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error("MONGO_URI is not defined in environment variables");
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
    });

    isConnected = true;
    console.log("✅ MongoDB connected:", mongoose.connection.host);

    // Retire legacy Kalyani / Ansh Furniture seed jobs and ensure active Sri City urgent jobs are synced
    try {
      await Job.updateMany(
        {
          status: "active",
          $or: [
            { locality: /Kalyani Industrial Growth Centre/i },
            { description: /Ansh Furniture LLP/i },
          ],
        },
        { $set: { status: "closed" } }
      );

      for (const jobData of ANSH_FURNITURE_JOBS) {
        const { _id, ...rest } = jobData as any;
        await Job.findOneAndUpdate(
          { title: rest.title, city: rest.city },
          {
            $set: {
              ...rest,
              status: "active",
              createdAt: new Date(),
            },
          },
          { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
        );
      }
      console.log("✅ Synced active Sri City urgent vacancies in MongoDB.");
    } catch (seedErr) {
      console.warn("⚠️ Job auto-seed check skipped:", (seedErr as Error).message);
    }

    mongoose.connection.on("disconnected", () => {
      console.warn("⚠️  MongoDB disconnected. Reconnecting...");
      isConnected = false;
    });

    mongoose.connection.on("error", (err) => {
      console.error("❌ MongoDB connection error:", err.message);
    });
  } catch (err) {
    console.error("❌ MongoDB connection failed:", err);
    throw err;
  }
}

export async function disconnectDB(): Promise<void> {
  if (!isConnected) return;
  await mongoose.disconnect();
  isConnected = false;
  console.log("MongoDB disconnected.");
}
