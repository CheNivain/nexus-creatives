"use client";

import { ArrowUpRight, Check, Copy, Download, MessageCircle, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import css from "./manage.module.css";

export function PortalLink({ name, slug }: { name: string; slug: string }) {
  const [url, setUrl] = useState("");
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    const path = new URL("/p/" + slug, window.location.origin).href;
    setUrl(path);
    setCopied(false);
    setError("");
    setImage("");
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(path, {
      errorCorrectionLevel: "Q", width: 600, margin: 4,
      color: { dark: "#13172fff", light: "#ffffffff" }
    })).then(data => {
      if (current) setImage(data);
    }).catch(() => {
      if (current) setError("The QR code could not be generated.");
    });
    return () => { current = false; };
  }, [slug]);

  useEffect(() => {
    if (!copied) return;
    const timeout = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(timeout);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Select and copy the link above.");
    }
  }

  return (
    <section className={css.linkCard} aria-label="Share your portal">
      {image ? (
        // The download must contain the original QR pixels.
        <img className={css.qr} src={image} alt={`QR code for ${name}`} width={104} height={104}/>
      ) : <QrCode size={80}/>}
      <div>
        <h2>Customer portal</h2>
        <a className={css.inlineLink} href={"/p/" + slug} target="_blank" rel="noopener noreferrer">
          {url || "/p/" + slug} <ArrowUpRight size={15}/>
        </a>
        <div className={css.buttons}>
          <button type="button" disabled={!url} onClick={copy} aria-live="polite">
            {copied ? <Check/> : <Copy/>}{copied ? "Copied" : "Copy link"}
          </button>
          <a href={"https://wa.me/?text=" + encodeURIComponent(`Submit your print request to ${name} here: ${url}`)}
            target="_blank" rel="noopener noreferrer"><MessageCircle/>WhatsApp</a>
          {image && <a href={image} download={slug + "-portal.png"}><Download/>Download QR</a>}
        </div>
        {error && <p className={css.error} role="alert">{error}</p>}
      </div>
    </section>
  );
}
