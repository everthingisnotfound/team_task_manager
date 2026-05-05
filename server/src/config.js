import dotenv from "dotenv";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required in production.");
}

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is required in production.");
}

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || "postgresql://postgres:postgres@localhost:5432/team_task_manager",
  jwtSecret: process.env.JWT_SECRET || "dev-only-secret-change-before-production",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  isProduction,
  seedDemo: process.env.SEED_DEMO === "true"
};

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: isProduction,
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/"
};
