import { AwsClient } from "aws4fetch";
import { fail } from "./core";

// A single private bucket. The server owns object keys and never gives
// the browser a token capable of listing or overwriting objects.
export async function r2(
  business: string,
  id: string,
  upload?: { bytes: Buffer; mime: string },
) {
  const {
    R2_ACCOUNT_ID: account,
    R2_BUCKET: bucket,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (
    !account ||
    !bucket ||
    !accessKeyId ||
    !secretAccessKey ||
    !/^[0-9a-f]{32}$/.test(account) ||
    !/^[-a-z0-9]{3,63}$/.test(bucket)
  )
    fail("Private storage needs configuration.", 503);
  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: "auto",
    retries: 1,
  });
  const target =
    "https://" +
    account +
    ".r2.cloudflarestorage.com/" +
    bucket +
    "/" +
    business +
    "/" +
    id;
  const response = await client.fetch(
    target,
    upload
      ? {
          method: "PUT",
          headers: { "If-None-Match": "*", "Content-Type": upload.mime },
          body: new Uint8Array(upload.bytes),
        }
      : { method: "GET", cache: "no-store" },
  );
  if (!response.ok) fail("Private storage is unavailable.", 503);
  return response;
}
