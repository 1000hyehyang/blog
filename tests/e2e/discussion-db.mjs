import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const db = await PGlite.create();
await db.exec(await readFile("db/001-discussion.sql", "utf8"));
const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 55439 });
await server.start();
