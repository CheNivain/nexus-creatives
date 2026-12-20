"use client";
function request(
  path: string,
  data: Record<string, unknown> | FormData,
  progress?: (percent: number) => void,
  binary = false,
) {
  const form = data instanceof FormData ? data : new FormData();
  if (!(data instanceof FormData))
    for (const [k, v] of Object.entries(data)) {
      if (v == null) continue;
      if (v instanceof File) form.append(k, v);
      else if (
        Array.isArray(v) &&
        v.length &&
        v.every((x) => x instanceof File)
      )
        for (const x of v) form.append(k, x);
      else if (k !== "files" || !Array.isArray(v) || v.length)
        form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
  return new Promise<unknown>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/" + path);
    xhr.setRequestHeader("X-Nexus", "1");
    xhr.responseType = binary ? "blob" : "json";
    if (progress)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable)
          progress(Math.round((100 * e.loaded) / e.total));
      };
    xhr.onerror = () =>
      reject(new Error("Network error. Check your connection and try again."));
    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(xhr.response);
      let message = "Please try again.";
      try {
        message =
          (binary ? JSON.parse(await xhr.response.text()) : xhr.response)
            ?.error || message;
      } catch {}
      reject(new Error(message));
    };
    xhr.send(form);
  });
}
export function api<T>(
  path: string,
  data: Record<string, unknown> | FormData = {},
  progress?: (percent: number) => void,
): Promise<T> {
  return request(path, data, progress) as Promise<T>;
}
export async function download(
  path: string,
  data: Record<string, unknown>,
  filename: string,
) {
  const blob = (await request(path, data, undefined, true)) as Blob;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function toast(message: string, kind: "success" | "error" = "success") {
  window.dispatchEvent(
    new CustomEvent("nexus-toast", { detail: { message, kind } }),
  );
}
