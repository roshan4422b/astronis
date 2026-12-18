import hierarchy from "./service-hierarchy.json";

export type Capability = {
  title: string;
  slug: string;
  children: string[];
  childRoutes?: Record<string, string>;
};

const corporateTransactionChildRoutes: Record<string, string> = {
  "Mergers & Acquisitions": "/services/corporate-commercial-advisory/mergers-acquisitions",
  "Buy or Sell business entity": "/services/corporate-commercial-advisory/buy-or-sell-of-companies",
  "NGO Registration": "/services/corporate-commercial-advisory/mergers-acquisitions-and-transactions/ngo-registration",
  "Transaction Structuring": "/services/corporate-commercial-advisory/transaction-structuring",
  "Private Equity Transactions": "/services/corporate-commercial-advisory/private-equity-transactions",
  "Investment Transactions": "/services/corporate-commercial-advisory/investment-transactions",
  "Governance Framework & Corporate Policies": "/services/corporate-commercial-advisory/governance-framework-corporate-policies",
  "Shareholder Matters": "/services/corporate-commercial-advisory/shareholder-matters",
  "Board & Committee Processes": "/services/corporate-commercial-advisory/board-committee-processes",
  "Corporate Due Diligence": "/services/corporate-commercial-advisory/corporate-due-diligence",
  "Legal Due Diligence": "/services/corporate-commercial-advisory/legal-due-diligence",
};

const corporateGovernanceChildRoutes: Record<string, string> = {
  "Corporate Exit Plan": "/services/corporate-commercial-advisory/corporate-exit-plan",
  "Demerger & Amalgamation": "/services/corporate-commercial-advisory/demerger-amalgamation",
  "Slump Sale": "/services/corporate-commercial-advisory/slump-sale",
};

const investmentAndTransactionChildRoutes: Record<string, string> = {
  "Start-Up/MSME Investment Advisory":
    "/services/business-advisory-contracts/investment-and-transaction-advisory/start-up-msme-investment-advisory",
  "Fundraising Advisory":
    "/services/business-advisory-contracts/investment-and-transaction-advisory/fundraising-advisory",
  "Investor Coordination":
    "/services/corporate-commercial-advisory/investment-and-transaction-advisory/investor-coordination",
  "Commercial Due Diligence":
    "/services/corporate-commercial-advisory/investment-and-transaction-advisory/commercial-due-diligence",
  "India Entry Strategy":
    "/services/corporate-commercial-advisory/investment-and-transaction-advisory/india-entry-strategy",
  "Investment Structuring":
    "/services/corporate-commercial-advisory/investment-and-transaction-advisory/investment-structuring",
  "Organisational Structuring":
    "/services/business-advisory-contracts/investment-and-transaction-advisory/organisational-structuring",
  "Governance & Management Framework":
    "/services/business-advisory-contracts/investment-and-transaction-advisory/governance-management-framework",
};

const regulatoryBankingChildRoutes: Record<string, string> = {
  "RBI Regulatory Advisory":
    "/services/regulatory-services/banking-nbfc-advisory-services/rbi-regulatory-advisory",
  "FinTech Regulatory Advisory":
    "/services/regulatory-services/banking-nbfc-advisory-services/fintech-regulatory-advisory",
  "Payment & Digital Finance Regulatory Advisory":
    "/services/regulatory-services/banking-nbfc-advisory-services/payment-digital-finance-regulatory-advisory",
};

const odiChildRoutes: Record<string, string> = {
  "Restructuring Tax Coordination":
    "/services/fema-fdi-cross-border/odi-compliance-and-support/restructuring-tax-coordination",
  "Overseas Direct Investment":
    "/services/fema-fdi-cross-border/odi-compliance-and-support/overseas-direct-investment",
  "Overseas Joint Venture":
    "/services/fema-fdi-cross-border/odi-compliance-and-support/overseas-joint-venture",
  "ODI Reporting & Compliance":
    "/services/fema-fdi-cross-border/odi-compliance-and-support/odi-reporting-and-compliance",
  "Overseas Subsidiary":
    "/services/fema-fdi-cross-border/odi-compliance-and-support/overseas-subsidiary",
};

const ecbChildRoutes: Record<string, string> = {
  "External Commercial Borrowing":
    "/services/fema-fdi-cross-border/ecb-compliance-and-support/external-commercial-borrowing",
  "ECB Reporting":
    "/services/fema-fdi-cross-border/ecb-compliance-and-support/ecb-reporting",
};

const crossBorderChildRoutes: Record<string, string> = {
  "Cross-Border Corporate Structuring":
    "/services/fema-fdi-cross-border/cross-border-compliance-and-support/cross-border-corporate-structuring",
  "Cross-Border M&A":
    "/services/fema-fdi-cross-border/cross-border-compliance-and-support/cross-border-manda",
  "International Joint Ventures":
    "/services/fema-fdi-cross-border/cross-border-compliance-and-support/international-joint-ventures",
  "Foreign Collaboration":
    "/services/fema-fdi-cross-border/cross-border-compliance-and-support/foreign-collaboration",
  "Overseas Expansion":
    "/services/fema-fdi-cross-border/cross-border-compliance-and-support/overseas-expansion",
};

const fdiChildRoutes: Record<string, string> = {
  "FDI Structuring":
    "/services/fema-fdi-cross-border/fdi-compliance-and-support/fdi-structuring",
  "Downstream Investment":
    "/services/fema-fdi-cross-border/fdi-compliance-and-support/downstream-investment",
};

const workplaceComplianceChildRoutes: Record<string, string> = {
  "Employment Disputes":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/employment-disputes",
  "POSH Advisory":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/posh-advisory",
  "Workplace Investigations":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/workplace-investigations",
  "A workplace whistleblower policy":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/a-workplace-whistleblower-policy",
  "HR Compliance Review":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/hr-compliance-review",
  "Payroll / Statutory Coordination":
    "/services/industrial-employment-forensics-advisory/workplace-compliances/payroll-statutory-coordination",
};

const employmentAndLabourChildRoutes: Record<string, string> = {
  "Employment Advisory":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/employment-advisory",
  "Employment Contracts":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/employment-contracts",
  "Labour Law Compliance":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/labour-law-compliance",
  "Human Resource Policies":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/human-resource-policies",
  "Employee Handbook":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/employee-handbook",
  "Termination / Separation Advisory":
    "/services/industrial-employment-forensics-advisory/employment-and-labour/termination-separation-advisory",
};

const riskForensicsChildRoutes: Record<string, string> = {
  "Fraud Risk & Forensic Review":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/fraud-risk-and-forensic-review",
  "Corporate Investigations":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/corporate-investigations",
  "Compliance Investigations":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/compliance-investigations",
  "Due Diligence / Background Review":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/due-diligence-background-review",
  "White-Collar Advisory":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/white-collar-advisory",
  "Anti-Bribery / Ethics Framework":
    "/services/industrial-employment-forensics-advisory/risk-forensics-and-investigations/anti-bribery-ethics-framework",
};

const insolvencyRestructuringChildRoutes: Record<string, string> = {
  "Debt Restructuring":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/debt-restructuring",
  "Distressed Business Advisory":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/distressed-business-advisory",
  "Debt & Restructuring Advisory":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/debt-and-restructuring-advisory",
  "IBC Strategy & Advisory":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/ibc-strategy-and-advisory",
  "CIRP-related Advisory":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/cirp-related-advisory",
  "Resolution Planning Support":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/resolution-planning-support",
  "NCLT & NCLAT Advisory":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/nclt-and-nclat-advisory",
  "Liquidation / Closure Support":
    "/services/banking-insolvency-restructuring-advisory/insolvency-and-restructuring/liquidation-closure-support",
};

const bankingFinancialServicesChildRoutes: Record<string, string> = {
  "Financial Services Regulatory":
    "/services/banking-insolvency-restructuring-advisory/banking-and-financial-services/financial-services-regulatory",
  "Banking - Loan/Security Documentation":
    "/services/banking-insolvency-restructuring-advisory/banking-and-financial-services/banking-loan-security-documentation",
  "Financial Institution Advisory":
    "/services/banking-insolvency-restructuring-advisory/banking-and-financial-services/financial-institution-advisory",
};

const tribunalsDisputeResolutionChildRoutes: Record<string, string> = {
  "National Company Law Tribunal":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/national-company-law-tribunal",
  "Debt Recovery Tribunal (DRT/DRAT)":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/debt-recovery-tribunal-drt-drat",
  "Banking Ombudsman":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/banking-ombudsman",
  "Domestic & International Arbitration":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/domestic-and-international-arbitration",
  "Securities Appellate Tribunal":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/securities-appellate-tribunal",
  "Consumer Commissions":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/consumer-commissions",
  "Economic Offences Wing":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/economic-offences-wing",
  "Regulatory & Administrative Investigations":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/regulatory-administrative-investigations",
  "Mediation & Conciliation Cell":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/mediation-conciliation-cell",
  "Real-Estate regulatory Authority":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/real-estate-regulatory-authority",
  "Central Administrative Tribunal":
    "/services/litigation-dispute-resolution/tribunals-dispute-resolution/central-administrative-tribunal",
};

const technologyPrivacyChildRoutes: Record<string, string> = {
  "DPDP (Digital Personal Data Protection) Compliance":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/dpdp-compliance",
  "Data Protection & Privacy":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/data-protection-and-privacy",
  "Data Processing Agreements":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/data-processing-agreements",
  "AI Governance & Regulatory Advisory":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/ai-governance-regulatory-advisory",
  "Technology Contracts":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/technology-contracts",
  "IT Agreements":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/it-agreements",
  "Cybersecurity Regulatory Advisory":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/cybersecurity-regulatory-advisory",
  "E-Commerce Regulatory":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/e-commerce-regulatory",
  "SaaS (Software as a Service) Agreements":
    "/services/environmental-technology-sector-specific/technology-privacy-and-digital/saas-software-as-a-service-agreements",
};

const sustainabilityChildRoutes: Record<string, string> = {
  "Sustainability Reporting Coordination":
    "/services/environmental-technology-sector-specific/esg-and-sustainability/sustainability-reporting-coordination",
};

const ngoInstitutionalChildRoutes: Record<string, string> = {
  "NGO Registration, Nonprofit Compliance & Institutional Advisory":
    "/services/licensing-registrations/ngo-institutional/ngo-registration-nonprofit-compliance-institutional-advisory",
  "CSR-related Registrations":
    "/services/licensing-registrations/ngo-institutional/csr-related-registrations",
};

const copyrightChildRoutes: Record<string, string> = {
  Assignment:
    "/services/intellectual-property-right-services/copyright/assignment",
  Licensing:
    "/services/intellectual-property-right-services/copyright/licensing",
};

const designsChildRoutes: Record<string, string> = {
  Enforcement:
    "/services/intellectual-property-right-services/designs/enforcement",
};

const businessRegistrationChildRoutes: Record<string, string> = {
  "Import-Export":
    "/services/licensing-registrations/business-registrations/import-export",
  "Trade / Health Licence":
    "/services/licensing-registrations/business-registrations/trade-health-licence",
};

const productIndustrialChildRoutes: Record<string, string> = {
  "WPC-Wood Plastic Composite":
    "/services/licensing-registrations/product-industrial/wpc-wood-plastic-composite",
  "Pollution / Environmental Permissions":
    "/services/licensing-registrations/product-industrial/pollution-environmental-permissions",
};

const descriptions = [
  "Support across business formation, corporate structuring, transactions and governance.",
  "Practical guidance on corporate, financial and consumer regulatory obligations.",
  "Strategic representation and dispute support across courts, tribunals and arbitration.",
  "Connected advice on business strategy, commercial contracts, investment and transactions.",
  "Coordinate registrations, licences and approvals for businesses, products and institutions.",
  "Protect and manage trademarks, copyright, designs, patents and wider IP portfolios.",
  "Coordinate FEMA, FDI, ODI, external borrowing and cross-border business requirements.",
  "Coordinate direct, indirect and international tax obligations with business decisions.",
  "Advisory across banking, financial regulation, insolvency and restructuring matters.",
  "Employment, workplace, labour, forensic and investigation advisory for organisations.",
  "Connected sustainability, technology, privacy and sector-specific business advisory.",
];

const images = [
  "/services/Corporate & Commercial Advisory.png",
  "/services/Regulatory Services.png",
  "/services/Litigation & Dispute Resolution.png",
  "/services/Business Advisory & Contracts.png",
  "/services/Licensing & Registrations.png",
  "/services/Intellectual Property Right Services.png",
  "/services/FEMA_FDI_CROSS.png",
  "/images/services/gst-and-indirect-tax-regulatory-support.webp",
  "/images/services/banking-nbfc-and-financial-services-advisory.webp",
  "/images/services/hr-and-employment-advisory.webp",
  "/images/services/esg-and-sustainability-advisory.webp",
];

const icons = ["building", "shield", "scale", "chart", "file", "shield", "globe", "percent", "building", "people", "globe"];

const serviceChildHeroImages: Record<string, string> = {
  "amfi-regulatory-advisory": "Global Finance in Blue Light.png",
  "airports-economic-regulatory-advisory": "Global Business Partnership In Blue.png",
  "banking-advisory": "Global Finance in Blue Light.png",
  "bis-isi-regulatory-advisory": "Commercial Due Diligence.png",
  "bis-bureau-of-indian-standards": "Commercial Due Diligence.png",
  "board-committee-processes": "Organisational Structuring .png",
  "banking-insolvency-restructuring-advisory:fintech-advisory-and-compliance": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory:creditor-and-debtors-advisory": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory:creditor-debtors-advisory": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory:nbfc-compliance": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory:nbfc-formation-licensing-advisory": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory:rbi-regulatory": "Global Finance in Blue Light.png",
  "business-advisory-contracts:business-market-entry-advisory": "India Market Entry Strategy.png",
  "business-advisory-contracts:investment-structuring": "Global Finance in Blue Light.png",
  "business-advisory-contracts:investor-coordination": "Global Business Partnership In Blue.png",
  "central-administrative-tribunal": "Central Administrative Tribunal at Dusk.png",
  "debt-recovery-tribunal-drt-drat": "Global Finance in Blue Light.png",
  "banking-ombudsman": "Global Finance in Blue Light.png",
  "domestic-and-international-arbitration": "Cinematic Blue-Toned Legal Office.png",
  "commercial-due-diligence": "Commercial Due Diligence.png",
  "contract-drafting-review-negotiations": "Corporate Contract Signing in Blue.png",
  "contract-management": "sr Contract Management .png",
  "corporate-compliance": "Prevention of Money Laundring .png",
  "corporate-litigation": "Cinematic Blue-Toned Legal Office.png",
  "brand-protection": "Cinematic Blue-Toned Legal Office.png",
  "entity-structuring": "Organisational Structuring .png",
  "financial-fraud-investigations": "Global Finance in Blue Light.png",
  "governance-framework-corporate-policies": "Organisational Structuring .png",
  "india-entry-strategy": "India Market Entry Strategy.png",
  "import-export": "Global Business Partnership In Blue.png",
  "investment-agreements": "Corporate Contract Signing in Blue.png",
  "ip-due-diligence": "Commercial Due Diligence.png",
  "ip-portfolio-management": "Commercial Due Diligence.png",
  "joint-venture-agreements": "Global Business Partnership In Blue.png",
  "legal-due-diligence": "Commercial Due Diligence.png",
  "logistics": "Global Business Partnership In Blue.png",
  "mca21-roc-matters": "Cinematic Blue-Toned Legal Office.png",
  "prevention-of-money-laundring": "Prevention of Money Laundring .png",
  "rbi-regulatory": "Global Finance in Blue Light.png",
  "rbi-regulatory-advisory": "Global Finance in Blue Light.png",
  "shareholders-agreements": "Corporate Contract Signing in Blue.png",
  "share-subscription-agreements": "Corporate Contract Signing in Blue.png",
  "trade-health-licence": "Prevention of Money Laundring .png",
  "udyam-msme": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:private-limited-company-incorporation": "Organisational Structuring .png",
  "corporate-commercial-advisory:private-limited": "Organisational Structuring .png",
  "corporate-commercial-advisory:one-person-company-opc": "Organisational Structuring .png",
  "corporate-commercial-advisory:opc": "Organisational Structuring .png",
  "corporate-commercial-advisory:public-limited-company": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:section-8-company": "Prevention of Money Laundring .png",
  "corporate-commercial-advisory:llp-formation": "Organisational Structuring .png",
  "corporate-commercial-advisory:partnership-firm": "Global Business Partnership In Blue.png",
  "corporate-commercial-advisory:sole-proprietorship": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:proprietorship": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:wholly-owned-subsidiary": "Organisational Structuring .png",
  "corporate-commercial-advisory:foreign-company-setup": "Global Business Partnership In Blue.png",
  "corporate-commercial-advisory:branch-office": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:liaison-office": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:project-office": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:entity-structuring": "Organisational Structuring .png",
  "corporate-commercial-advisory:group-structuring": "Organisational Structuring .png",
  "corporate-commercial-advisory:holding-subsidiary-structures": "Organisational Structuring .png",
  "corporate-commercial-advisory:holding-and-subsidiary-structures": "Organisational Structuring .png",
  "corporate-commercial-advisory:shareholding-structuring": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:capital-structuring": "Global Finance in Blue Light.png",
  "corporate-commercial-advisory:business-reorganisation": "Organisational Structuring .png",
  "corporate-commercial-advisory:corporate-conversion": "Prevention of Money Laundring .png",
  "corporate-commercial-advisory:succession-family-business-structuring": "Organisational Structuring .png",
  "corporate-commercial-advisory:succession-and-family-business-structuring": "Organisational Structuring .png",
  "corporate-commercial-advisory:corporate-exit-plan": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:demerger-amalgamation": "Global Finance in Blue Light.png",
  "corporate-commercial-advisory:slump-sale": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:mergers-acquisitions": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:buy-or-sell-business-entity": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:buy-or-sell-of-companies": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:ngo-registration": "Cinematic Blue-Toned Legal Office.png",
  "corporate-commercial-advisory:transaction-structuring": "Global Finance in Blue Light.png",
  "corporate-commercial-advisory:private-equity-transactions": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:investment-transactions": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:governance-framework-corporate-policies": "Organisational Structuring .png",
  "corporate-commercial-advisory:governance-framework-and-corporate-policies": "Organisational Structuring .png",
  "corporate-commercial-advisory:shareholder-matters": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:board-committee-processes": "Organisational Structuring .png",
  "corporate-commercial-advisory:board-and-committee-processes": "Organisational Structuring .png",
  "corporate-commercial-advisory:governance-due-diligence-review": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:corporate-due-diligence": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:legal-due-diligence": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:contract-drafting-review-negotiations": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:contract-management": "sr Contract Management .png",
  "corporate-commercial-advisory:shareholders-agreements": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:share-subscription-agreements": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:joint-venture-agreements": "Global Business Partnership In Blue.png",
  "corporate-commercial-advisory:investment-agreements": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:vendor-supply-agreements": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:distribution-agreements": "Global Business Partnership In Blue.png",
  "corporate-commercial-advisory:franchise-agreements": "Global Business Partnership In Blue.png",
  "corporate-commercial-advisory:ndas": "Cinematic Blue-Toned Legal Office.png",
  "corporate-commercial-advisory:employment-consultancy-agreements": "Corporate Contract Signing in Blue.png",
  "corporate-commercial-advisory:corporate-closure-exit": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:commercial-due-diligence": "Commercial Due Diligence.png",
  "corporate-commercial-advisory:india-entry-strategy": "India Market Entry Strategy.png",
  "corporate-commercial-advisory:investment-structuring": "Global Finance in Blue Light.png",
  "corporate-commercial-advisory:investor-coordination": "Global Business Partnership In Blue.png",
  "fema-fdi-cross-border:investment-structuring": "Global Business Partnership In Blue.png",
  "fema-fdi-cross-border:international-joint-ventures": "Global Business Partnership In Blue.png",
  "fema-fdi-cross-border:overseas-joint-venture": "Global Business Partnership In Blue.png",
};

const serviceChildHeroFallbacks: Record<string, string> = {
  "corporate-commercial-advisory": "Organisational Structuring .png",
  "regulatory-services": "Prevention of Money Laundring .png",
  "litigation-dispute-resolution": "Cinematic Blue-Toned Legal Office.png",
  "business-advisory-contracts": "India Market Entry Strategy.png",
  "licensing-registrations": "Prevention of Money Laundring .png",
  "intellectual-property-right-services": "Commercial Due Diligence.png",
  "fema-fdi-cross-border": "Global Business Partnership In Blue.png",
  "taxation-compliance": "Global Finance in Blue Light.png",
  "banking-insolvency-restructuring-advisory": "Global Finance in Blue Light.png",
  "industrial-employment-forensics-advisory": "Organisational Structuring .png",
  "environmental-technology-sector-specific": "Global Business Partnership In Blue.png",
};

const childHeroAssetDirectory = "/services/child page of services/Corporate & Commercial";

export function getServiceChildHeroImage(slug: string, serviceSlug?: string): string {
  const filename = (serviceSlug && serviceChildHeroImages[`${serviceSlug}:${slug}`])
    || serviceChildHeroImages[slug]
    || (serviceSlug && serviceChildHeroFallbacks[serviceSlug])
    || "Organisational Structuring .png";
  return `${childHeroAssetDirectory}/${filename}`;
}

export const services = hierarchy.map((service, index) => ({
  ...service,
  canonicalSlug: service.slug,
  number: service.number,
  shortDescription: descriptions[index],
  description: descriptions[index],
  icon: icons[index],
  image: images[index],
  heroImage: images[index],
  category: service.title,
  subServices: service.subServices.map((group) => ({
    ...group,
    ...(service.slug === "corporate-commercial-advisory" && group.slug === "mergers-acquisitions-and-transactions"
      ? { childRoutes: corporateTransactionChildRoutes }
      : {}),
    ...(service.slug === "corporate-commercial-advisory" && group.slug === "corporate-governance-and-entity-structuring"
      ? { childRoutes: corporateGovernanceChildRoutes }
      : {}),
    ...(service.slug === "business-advisory-contracts" && group.slug === "investment-and-transaction-advisory"
      ? { childRoutes: investmentAndTransactionChildRoutes }
      : {}),
    ...(service.slug === "regulatory-services" && group.slug === "banking-nbfc-advisory-services"
      ? { childRoutes: regulatoryBankingChildRoutes }
      : {}),
    ...(service.slug === "fema-fdi-cross-border" && group.slug === "odi-compliance-and-support"
      ? { childRoutes: odiChildRoutes }
      : {}),
    ...(service.slug === "fema-fdi-cross-border" && group.slug === "ecb-compliance-and-support"
      ? { childRoutes: ecbChildRoutes }
      : {}),
    ...(service.slug === "fema-fdi-cross-border" && group.slug === "cross-border-compliance-and-support"
      ? { childRoutes: crossBorderChildRoutes }
      : {}),
    ...(service.slug === "fema-fdi-cross-border" && group.slug === "fdi-compliance-and-support"
      ? { childRoutes: fdiChildRoutes }
      : {}),
    ...(service.slug === "industrial-employment-forensics-advisory" && group.slug === "workplace-compliances"
      ? { childRoutes: workplaceComplianceChildRoutes }
      : {}),
    ...(service.slug === "industrial-employment-forensics-advisory" && group.slug === "employment-and-labour"
      ? { childRoutes: employmentAndLabourChildRoutes }
      : {}),
    ...(service.slug === "industrial-employment-forensics-advisory" && group.slug === "risk-forensics-and-investigations"
      ? { childRoutes: riskForensicsChildRoutes }
      : {}),
    ...(service.slug === "banking-insolvency-restructuring-advisory" && group.slug === "insolvency-and-restructuring"
      ? { childRoutes: insolvencyRestructuringChildRoutes }
      : {}),
    ...(service.slug === "banking-insolvency-restructuring-advisory" && group.slug === "banking-and-financial-services"
      ? { childRoutes: bankingFinancialServicesChildRoutes }
      : {}),
    ...(service.slug === "litigation-dispute-resolution" && group.slug === "tribunals-dispute-resolution"
      ? { childRoutes: tribunalsDisputeResolutionChildRoutes }
      : {}),
    ...(service.slug === "environmental-technology-sector-specific" && group.slug === "technology-privacy-and-digital"
      ? { childRoutes: technologyPrivacyChildRoutes }
      : {}),
    ...(service.slug === "environmental-technology-sector-specific" && group.slug === "esg-and-sustainability"
      ? { childRoutes: sustainabilityChildRoutes }
      : {}),
    ...(service.slug === "licensing-registrations" && group.slug === "ngo-institutional"
      ? { childRoutes: ngoInstitutionalChildRoutes }
      : {}),
    ...(service.slug === "licensing-registrations" && group.slug === "business-registrations"
      ? { childRoutes: businessRegistrationChildRoutes }
      : {}),
    ...(service.slug === "licensing-registrations" && group.slug === "product-industrial"
      ? { childRoutes: productIndustrialChildRoutes }
      : {}),
    ...(service.slug === "intellectual-property-right-services" && group.slug === "copyright"
      ? { childRoutes: copyrightChildRoutes }
      : {}),
    ...(service.slug === "intellectual-property-right-services" && group.slug === "designs"
      ? { childRoutes: designsChildRoutes }
      : {}),
  })) as Capability[],
  highlights: service.subServices.slice(0, 4).map((group) => group.title),
}));

export type Service = (typeof services)[number];
export const serviceBanners = Object.fromEntries(
  services.map(({ canonicalSlug, image }) => [canonicalSlug, image]),
);
