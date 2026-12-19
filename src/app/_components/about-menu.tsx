import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "./icon";
import styles from "./about-menu.module.css";
import { isRouteActive } from "./navigation-state";

const columns = [
  [
    ["building", "About Astronis Global", "Who we are, what we do and what we stand for.", "/about/about-astronis-global"],
    ["file", "Our Story", "Our journey, milestones and evolution.", "/about/our-story"],
    ["target", "Mission, Vision & Purpose", "Our direction for a stronger, more compliant future.", "/about/mission-vision-and-purpose"],
    ["gem", "Core Values & Professional Principles", "The values that guide our people and our work.", "/about/core-values-and-professionals-principles"],
  ],
  [
    ["people", "The Astronis Difference", "What sets us apart.", "/about/the-astronis-difference"],
    ["network", "Our Integrated Advisory Model", "A multidisciplinary approach for end-to-end solutions.", "/about/our-integrated-advisory-model"],
    ["gear", "Our Methodology", "A structured, practical and client-focused approach.", "/about/our-methodology"],
    ["person", "Leadership & Professionals", "Experienced professionals driving client success.", "/about/leadership-and-professionals"],
  ],
  [
    ["pin", "India Presence", "Across key locations, closer to your business.", "/about/india-presence"],
    ["globe", "Global Perspective & International Network", "Cross-border capabilities and global collaboration.", "/about/global-perspective-and-international-network"],
    ["bulb", "Projects, Innovation & Strategic Initiatives", "Building solutions for tomorrow.", "/about/projects-innovation-and-strategic-initiatives"],
    ["award", "Why Choose Astronis Global", "Trusted. Integrated. Result-driven.", "/about/why-choose-astronis-global"],
    ["people", "Our Clients", "Building long-term relationships.", "/clients"],
  ],
] as const;

const quickLinks = [
  ["trophy", "Our Achievements", "Milestones that inspire us", "/about/our-story#milestones-title"],
  ["people", "Join Our Team", "Build a rewarding career", "/about/careers"],
  ["file", "Latest Insights", "News, updates and thought leadership", "/insights"],
  ["message", "Schedule a Meeting", "Start a conversation with our team", "https://www.astronisglobal.com/schedule-meeting"],
] as const;

export default function AboutMenu({ id, onNavigate }: { id: string; onNavigate: () => void }) {
  const pathname = usePathname();

  return <div className={`mega-menu ${styles.menu}`} id={id}>
    
    <div className={styles.body}>
      <div className={styles.columns}>{columns.map((column, index) => <div className={styles.column} key={index}>{column.map(([icon, title, description, href]) => <Link href={href} onClick={onNavigate} key={title} className={`${styles.item} ${isRouteActive(pathname, href) ? "active-submenu-item" : ""}`.trim()}><Icon name={icon} /><span><strong>{title}</strong><small>{description}</small></span><span className={styles.chevron} aria-hidden="true">›</span></Link>)}</div>)}</div>
      <aside className={styles.feature}>
        <div className={styles.featureVisual}><span className={styles.eyebrow}>A global mindset.<br />Local insight.</span><span className={styles.rule} /><h3>Building<br />Trusted<br />Partnerships<br />Worldwide.</h3><Link href="/global-presence" onClick={onNavigate}>Our Global Presence <Icon name="arrow" /></Link></div>
        <div className={styles.stats}><div><strong>11+</strong><span>Years<br />of Experience</span></div><div><strong>1000+</strong><span>Advisory<br />Assignments</span></div><div><strong>30+</strong><span>Countries<br />in Network</span></div></div>
      </aside>
    </div>
    <div className={styles.footer}>{quickLinks.map(([icon, title, description, href]) => {
      const external = /^https?:\/\//.test(href);
      return external
        ? <a href={href} onClick={onNavigate} key={title}><span className={styles.quickIcon}><Icon name={icon} /></span><span className={styles.quickCopy}><strong>{title}</strong><small>{description}</small></span><span className={styles.quickArrow} aria-hidden="true"><Icon name="arrow" /></span></a>
        : <Link href={href} onClick={onNavigate} key={title} aria-current={isRouteActive(pathname, href.split("#")[0]) ? "page" : undefined}><span className={styles.quickIcon}><Icon name={icon} /></span><span className={styles.quickCopy}><strong>{title}</strong><small>{description}</small></span><span className={styles.quickArrow} aria-hidden="true"><Icon name="arrow" /></span></Link>;
    })}</div>
  </div>;
}
