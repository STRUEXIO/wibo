import pg from "pg";
export function createDatabase() {
  return new pg.Pool(
    process.env.DATABASE_URL
      ? { connectionString: process.env.DATABASE_URL }
      : {
          host: process.env.DB_HOST || "localhost",
          port: Number(process.env.DB_PORT || 5432),
          database: process.env.DB_DATABASE || "wibo",
          user: process.env.DB_USERNAME || "wibo",
          password: process.env.DB_PASSWORD,
        },
  );
}
