import type { Pool } from "pg";
import type { Session } from "../model/session.ts";
import type { SessionInput } from "../request/sessionRequest.ts";

type IdRow = { id: string };
function requiredId(row?: IdRow) {
  if (!row) throw new Error("The database did not return a record ID.");
  return row.id;
}

const columns = `s.id, s.title, c.name AS "clientName", t.name AS "trainerName",
  s.starts_at AS "startsAt", s.duration_minutes AS "durationMinutes", s.status`;
const joins =
  "JOIN clients c ON c.id = s.client_id JOIN trainers t ON t.id = s.trainer_id";
const select = `SELECT ${columns} FROM sessions s ${joins}`;

export function createRepository(pool: Pool) {
  async function save(input: SessionInput, id?: string) {
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      if (id) {
        const existing = await db.query(
          "SELECT id FROM sessions WHERE id = $1 FOR UPDATE",
          [id],
        );
        if (!existing.rowCount) {
          await db.query("ROLLBACK");
          return undefined;
        }
      }
      const client = await db.query<IdRow>(
        "INSERT INTO clients(name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
        [input.clientName],
      );
      const trainer = await db.query<IdRow>(
        "INSERT INTO trainers(name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
        [input.trainerName],
      );
      const values = [
        input.title,
        requiredId(client.rows[0]),
        requiredId(trainer.rows[0]),
        input.startsAt,
        input.durationMinutes,
        input.status,
      ];
      const { rows } = id
        ? await db.query<IdRow>(
            `UPDATE sessions SET title=$1, client_id=$2, trainer_id=$3,
            starts_at=$4, duration_minutes=$5, status=$6 WHERE id=$7 RETURNING id`,
            [...values, id],
          )
        : await db.query<IdRow>(
            `INSERT INTO sessions (title, client_id, trainer_id, starts_at, duration_minutes, status)
            VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            values,
          );
      const result = await db.query<Session>(`${select} WHERE s.id = $1`, [
        requiredId(rows[0]),
      ]);
      await db.query("COMMIT");
      return result.rows[0];
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }
  }

  return {
    save,
    async list() {
      return (await pool.query<Session>(`${select} ORDER BY s.starts_at, s.id`))
        .rows;
    },
    async get(id: string) {
      return (await pool.query<Session>(`${select} WHERE s.id = $1`, [id]))
        .rows[0];
    },
    async setStatus(id: string, status: SessionInput["status"]) {
      return (
        await pool.query<Session>(
          `WITH updated AS (UPDATE sessions SET status = $2 WHERE id = $1 RETURNING *)
        SELECT ${columns} FROM updated s ${joins}`,
          [id, status],
        )
      ).rows[0];
    },
    async remove(id: string) {
      const { rowCount } = await pool.query(
        "DELETE FROM sessions WHERE id = $1",
        [id],
      );
      return (rowCount ?? 0) > 0;
    },
  };
}
