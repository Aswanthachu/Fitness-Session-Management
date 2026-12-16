import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(24).toString("hex");
  return `scrypt:${salt}:${(await derive(password, salt)).toString("hex")}`;
}

const dummy = `scrypt:${randomBytes(24).toString("hex")}:${randomBytes(64).toString("hex")}`;
export async function verifyPassword(password: string, saved = dummy) {
  const [, salt, hash] = saved.split(":");
  if (!salt || !hash || !/^scrypt:[a-f0-9]{48}:[a-f0-9]{128}$/.test(saved))
    return false;
  return timingSafeEqual(
    await derive(password, salt),
    Buffer.from(hash, "hex"),
  );
}
