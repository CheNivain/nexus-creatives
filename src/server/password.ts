import { scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
export async function passwordHash(
  secret: string,
  salt = randomBytes(16).toString("hex"),
) {
  return (
    salt + ":" + ((await derive(secret, salt, 64)) as Buffer).toString("hex")
  );
}
export async function matches(password: string, saved: string) {
  const test = await passwordHash(password, saved.split(":")[0]);
  return (
    test.length === saved.length &&
    timingSafeEqual(Buffer.from(test), Buffer.from(saved))
  );
}
