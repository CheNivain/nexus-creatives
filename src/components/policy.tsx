import Link from "next/link";
import { ArrowRight, ArrowUp, FileText, ShieldCheck } from "lucide-react";
import { Brand } from "./ui/brand";
import styles from "./policy.module.css";

type Section = [id: string, title: string, ...paragraphs: string[]];

export function Policy({
  page,
  summary,
  sections,
}: {
  page: "privacy" | "terms";
  summary: string;
  sections: Section[];
}) {
  const privacy = page === "privacy";
  const Icon = privacy ? ShieldCheck : FileText;
  const related = (
    <Link className={styles.related} href={privacy ? "/terms" : "/privacy"}>
      {privacy ? "Terms of use" : "Privacy policy"}
      <ArrowRight size={17} aria-hidden />
    </Link>
  );
  return (
    <div className={styles.page} id="top">
      <header className={styles.bar}>
        <Brand />
        {related}
      </header>
      <main>
        <div className={styles.intro}>
          <div className="eyebrow">
            <Icon size={19} aria-hidden /> Sri Lanka · Print shop pilot
          </div>
          <h1>{privacy ? "Privacy policy" : "Terms of use"}</h1>
          <p>{summary}</p>
        </div>
        <div className={styles.layout}>
          <nav aria-label="On this page">
            <div className="eyebrow">On this page</div>
            {sections.map(([id, title]) => (
              <a href={"#" + id} key={id}>
                {title}
              </a>
            ))}
          </nav>
          <div>
            {sections.map(([id, title, ...paragraphs]) => (
              <section key={id} id={id}>
                <h2>{title}</h2>
                {paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </section>
            ))}
          </div>
        </div>
      </main>
      <footer className={styles.bar}>
        {related}
        <a href="#top" className={styles.related}>
          Back to top <ArrowUp size={17} aria-hidden />
        </a>
      </footer>
    </div>
  );
}
