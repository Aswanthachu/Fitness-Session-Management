const columns = `s.id, s.title, c.name AS "clientName", t.name AS "trainerName",
  s.starts_at AS "startsAt", s.duration_minutes AS "durationMinutes", s.status`;
const joins =
  "JOIN clients c ON c.id = s.client_id JOIN trainers t ON t.id = s.trainer_id";
const select = `SELECT ${columns} FROM sessions s ${joins}`;

export function createRepository(pool) {
  async function save(input, id) {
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
      const client = await db.query(
        "INSERT INTO clients(name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
        [input.clientName],
      );
      const trainer = await db.query(
        "INSERT INTO trainers(name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
        [input.trainerName],
      );
      const values = [
        input.title,
        client.rows[0].id,
        trainer.rows[0].id,
        input.startsAt,
        input.durationMinutes,
        input.status,
      ];
      const { rows } = id
        ? await db.query(
            `UPDATE sessions SET title=$1, client_id=$2, trainer_id=$3,
            starts_at=$4, duration_minutes=$5, status=$6 WHERE id=$7 RETURNING id`,
            [...values, id],
          )
        : await db.query(
            `INSERT INTO sessions (title, client_id, trainer_id, starts_at, duration_minutes, status)
            VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            values,
          );
      const result = await db.query(`${select} WHERE s.id = $1`, [rows[0].id]);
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
      return (await pool.query(`${select} ORDER BY s.starts_at, s.id`)).rows;
    },
    async get(id) {
      return (await pool.query(`${select} WHERE s.id = $1`, [id])).rows[0];
    },
    async setStatus(id, status) {
      return (
        await pool.query(
          `WITH updated AS (UPDATE sessions SET status = $2 WHERE id = $1 RETURNING *)
        SELECT ${columns} FROM updated s ${joins}`,
          [id, status],
        )
      ).rows[0];
    },
    async remove(id) {
      return (
        (await pool.query("DELETE FROM sessions WHERE id = $1", [id]))
          .rowCount > 0
      );
    },
  };
}
