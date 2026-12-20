"use client";

import { useEffect, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Check, ExternalLink, Palette, Store } from "lucide-react";
import { Upload } from "@/components/ui/upload";
import { api } from "@/lib/api";
import { portalInput, portalSlug, type PortalInput } from "@/lib/manage";
import type { Session } from "@/lib/types";
import { Notice, PageTitle } from "./shared";
import { PortalLink } from "./portal-link";
import css from "./manage.module.css";

export function BusinessForm({session, onboarding = false}: {session: Session; onboarding?: boolean}) {
  const business = onboarding ? null : session.business;
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(business?.settings.email_enabled !== false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (window.sessionStorage.getItem("workspace-saved") === "1") {
      setSaved(true);
      window.sessionStorage.removeItem("workspace-saved");
    }
  }, []);
  const [message, setMessage] = useState("");
  const [slugEdited, setSlugEdited] = useState(!onboarding);
  const defaults: PortalInput = business ?? {
    name:"", slug:"", description:"", phone:"", address:"", whatsapp:"", hours:"", website:"",
    email:session.user.email, color:"#6046e8", services:["Business cards","Flyers","Banners","Labels"]
  };
  const {register, handleSubmit, control, setValue, formState:{errors, isSubmitting, isReady}} =
    useForm<PortalInput>({resolver:zodResolver(portalInput), defaultValues:defaults});
  const color = useWatch({control, name:"color"});

  async function save(data: PortalInput) {
    setMessage("");
    setSaved(false);
    try {
      await api(onboarding ? "manage/create" : "manage/update", {
        ...data, logo:files[0], remove_logo:removed, email_enabled:emailEnabled
      });
      if (onboarding) {
        window.location.assign("/app");
        return;
      }
      window.sessionStorage.setItem("workspace-saved","1");
      // Reload the workspace identity and refresh any signed logo URL.
      window.location.reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to save changes.");
    }
  }

  function field(name: Exclude<keyof PortalInput,"services">, title:string, placeholder:string, type="text") {
    return <label className="field">{title}
      <input type={type} placeholder={placeholder} aria-invalid={!!errors[name]} {...register(name)}/>
      {errors[name] && <span className={css.error}>{errors[name].message}</span>}
    </label>;
  }

  return (
    <section className={onboarding ? css.onboarding : css.workspace}>
      <PageTitle title={onboarding ? "Set up your workspace" : "Business settings"}>
        {business && <a className="btn" href={"/p/" + business.slug} target="_blank" rel="noreferrer"><ExternalLink size={16}/>Preview portal</a>}
      </PageTitle>
      {onboarding && <p className="muted">Choose your portal address and the services customers can order. You can update these details at any time.</p>}
      {business && <PortalLink name={business.name} slug={business.slug}/>}
      {business && saved && <Notice>Changes saved.</Notice>}
      <form method="post" inert={!isReady} className={css.parts} noValidate onSubmit={handleSubmit(save)}>
        <section className={css.card}>
          <h2><Store size={18}/>Workspace details</h2>
          <div className={css.grid}>
            <label className="field">Business name
              <input placeholder="Colombo Print Studio" autoComplete="organization"
                {...register("name", {onChange:e => {
                  if (!slugEdited) setValue("slug", portalSlug(e.target.value));
                }})}/>
              {errors.name && <span className={css.error}>{errors.name.message}</span>}
            </label>
            <label className="field">Portal URL
              <span className={css.slug}><span>/p/</span>
                <input aria-label="Portal URL" placeholder="colombo-print-studio"
                  {...register("slug", {onChange:() => setSlugEdited(true)})}/>
              </span>
              {errors.slug && <span className={css.error}>{errors.slug.message}</span>}
            </label>
          </div>
          <label className="field">Business description
            <textarea rows={3} placeholder="Tell customers what you specialise in" {...register("description")}/>
            {errors.description && <span className={css.error}>{errors.description.message}</span>}
          </label>
          <label className="field">Available services
            <input defaultValue={defaults.services.join(", ")} aria-label="Available services"
              onChange={e => setValue("services", e.target.value.split(",").map(s => s.trim()).filter(Boolean),{shouldValidate:true})}/>
            <small>Separate services with commas. Customers choose from these options when submitting a request.</small>
            {errors.services && <span className={css.error}>{errors.services.message || "Use service names up to 80 characters each."}</span>}
          </label>
        </section>
        <section className={css.card}>
          <h2><Palette size={18}/>Portal branding</h2>
          <div className={css.brand}>
            <div className="field">
              <span>Business logo</span>
              {business?.logo_url && !removed && !files.length
                ? <div className={css.buttons}>
                    <img src={business.logo_url} width={64} height={64} alt={business.name}/>
                    <button type="button" onClick={() => setRemoved(true)}>Remove logo</button>
                  </div>
                : <Upload files={files} onChange={setFiles} multiple={false} accept="image/png,image/jpeg,image/webp"/>}
            </div>
            <div className="field">
              <label htmlFor="brand-colour">Brand colour</label>
              <div className={css.color}>
                <input aria-label="Choose colour" type="color" value={/^#[\da-f]{6}$/i.test(color) ? color : "#6046e8"}
                  onChange={e => setValue("color", e.target.value,{shouldValidate:true})}/>
                <input id="brand-colour" {...register("color")}/>
              </div>
              {errors.color && <span className={css.error}>{errors.color.message}</span>}
            </div>
          </div>
        </section>
        <section className={css.card}>
          <h2>Public contact details</h2>
          <div className={css.grid}>
            {field("email", "Contact email","hello@example.com","email")}
            {field("phone", "Contact number","+94 11 234 5678","tel")}
            {field("whatsapp", "WhatsApp number","+94 77 123 4567","tel")}
            {field("website", "Website","https://example.com","url")}
            {field("address", "Business address","Street, city and postcode")}
            {field("hours", "Operating hours","Mon–Fri, 9 am to 6 pm")}
          </div>
          {process.env.NEXT_PUBLIC_PILOT === "1" ? <small>Staff receive updates in their notification centre.</small> :
          <label className={css.check}><input type="checkbox" checked={emailEnabled}
            onChange={e => setEmailEnabled(e.target.checked)}/>Email staff about request updates</label>}
        </section>
        <Notice error>{message}</Notice>
        <div className={css.actions}>
          <button className="btn primary" type="submit" disabled={!isReady || isSubmitting}>
            {isSubmitting ? "Saving…" : onboarding ? <>Create workspace <ArrowRight size={16}/></> : <><Check size={16}/> Save changes</>}
          </button>
        </div>
      </form>
    </section>
  );
}

