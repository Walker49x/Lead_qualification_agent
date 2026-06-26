export interface RawLead {
  [key: string]: string | number | undefined;
}

export interface NormalizedLead {
  name: string;
  email: string;
  company: string;
  website: string;
  title: string;
  originalData: RawLead;
}

export interface ScoreBreakdown {
  businessEmail: number; // Max 25
  websiteExists: number; // Max 15
  companyExists: number; // Max 15
  titleMatches: number;  // Max 25
  companyFound: number;  // Max 20 (post-enrichment)
  total: number;
}

export type LeadCategory = 'Qualified' | 'Warm' | 'Review' | 'Reject';

// List of common free email domains to identify business emails
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'aol.com',
  'mail.com',
  'icloud.com',
  'zoho.com',
  'yandex.com',
  'protonmail.com',
  'proton.me',
  'gmx.com',
  'live.com',
  'msn.com',
  'rediffmail.com',
  'rocketmail.com',
  'sbcglobal.net',
  'bellsouth.net',
  'charter.net',
  'comcast.net',
  'cox.net',
  'earthlink.net',
  'verizon.net',
  'optimum.net',
  'optonline.net',
  'roadrunner.com',
  'rr.com',
  'windstream.net',
  'mailinator.com', // temp mail
  'yopmail.com',
  'tempmail.com',
]);

// Job title keywords indicating decision-maker status
const DECISION_MAKER_KEYWORDS = [
  'founder',
  'ceo',
  'co-founder',
  'director',
  'president',
  'chief',
  'c-level',
  'vp',
  'vice president',
  'owner',
  'principal',
  'partner',
  'head of',
  'lead',
  'manager',
];

/**
 * Normalizes keys of a raw lead object from CSV/XLSX
 */
export function normalizeLead(raw: RawLead): NormalizedLead {
  const normalized: NormalizedLead = {
    name: '',
    email: '',
    company: '',
    website: '',
    title: '',
    originalData: raw,
  };

  const keys = Object.keys(raw);

  for (const key of keys) {
    const lowerKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    const val = String(raw[key] || '').trim();

    if (!val) continue;

    // Email matching
    if (lowerKey === 'email' || lowerKey === 'emailaddress' || lowerKey === 'leademail' || lowerKey === 'mail') {
      normalized.email = val;
    }
    // Name matching
    else if (lowerKey === 'name' || lowerKey === 'fullname' || lowerKey === 'leadname' || lowerKey === 'contactname') {
      normalized.name = val;
    } else if (lowerKey === 'firstname' && !normalized.name) {
      // Basic handling if separated
      const lastName = String(raw['LastName'] || raw['Last Name'] || raw['last_name'] || '').trim();
      normalized.name = `${val} ${lastName}`.trim();
    }
    // Company matching
    else if (lowerKey === 'company' || lowerKey === 'companyname' || lowerKey === 'org' || lowerKey === 'organization') {
      normalized.company = val;
    }
    // Website matching
    else if (
      lowerKey === 'website' ||
      lowerKey === 'url' ||
      lowerKey === 'companywebsite' ||
      lowerKey === 'companyurl' ||
      lowerKey === 'websiteurl'
    ) {
      normalized.website = formatUrl(val);
    }
    // Title matching
    else if (
      lowerKey === 'title' ||
      lowerKey === 'jobtitle' ||
      lowerKey === 'role' ||
      lowerKey === 'position' ||
      lowerKey === 'job'
    ) {
      normalized.title = val;
    }
  }

  // Backup fallback name check if still empty
  if (!normalized.name && (raw['First Name'] || raw['first_name'])) {
    const first = String(raw['First Name'] || raw['first_name'] || '');
    const last = String(raw['Last Name'] || raw['last_name'] || '');
    normalized.name = `${first} ${last}`.trim();
  }

  return normalized;
}

function formatUrl(url: string): string {
  if (!url) return '';
  let cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = 'https://' + cleanUrl;
  }
  return cleanUrl;
}

/**
 * Checks if the email is a business email (non-free domain)
 */
export function isBusinessEmail(email: string): boolean {
  if (!email || !email.includes('@')) return false;
  const domain = email.split('@')[1]?.toLowerCase().trim();
  if (!domain) return false;
  return !FREE_EMAIL_DOMAINS.has(domain);
}

/**
 * Checks if job title matches decision maker keywords
 */
export function isDecisionMaker(title: string): boolean {
  if (!title) return false;
  const lowerTitle = title.toLowerCase();
  return DECISION_MAKER_KEYWORDS.some((keyword) => lowerTitle.includes(keyword));
}

/**
 * Runs local rule-based scoring (Phase 1)
 */
export function calculateBaseScore(lead: NormalizedLead): ScoreBreakdown {
  const breakdown: ScoreBreakdown = {
    businessEmail: 0,
    websiteExists: 0,
    companyExists: 0,
    titleMatches: 0,
    companyFound: 0,
    total: 0,
  };

  // 1. Business Email Check (+25 pts)
  if (lead.email && isBusinessEmail(lead.email)) {
    breakdown.businessEmail = 25;
  }

  // 2. Website Exists Check (+15 pts)
  if (lead.website && lead.website !== 'https://' && lead.website.includes('.')) {
    breakdown.websiteExists = 15;
  }

  // 3. Company Name Exists Check (+15 pts)
  const cleanCompany = lead.company.toLowerCase().trim();
  if (lead.company && cleanCompany !== 'n/a' && cleanCompany !== 'none' && cleanCompany !== 'null') {
    breakdown.companyExists = 15;
  }

  // 4. Title Matches Check (+25 pts)
  if (lead.title && isDecisionMaker(lead.title)) {
    breakdown.titleMatches = 25;
  }

  breakdown.total =
    breakdown.businessEmail + breakdown.websiteExists + breakdown.companyExists + breakdown.titleMatches;

  return breakdown;
}

/**
 * Adds the post-enrichment company found signal (+20 pts)
 */
export function calculateFinalScore(baseBreakdown: ScoreBreakdown, companyFound: boolean): ScoreBreakdown {
  const breakdown = { ...baseBreakdown };
  breakdown.companyFound = companyFound ? 20 : 0;
  breakdown.total =
    breakdown.businessEmail +
    breakdown.websiteExists +
    breakdown.companyExists +
    breakdown.titleMatches +
    breakdown.companyFound;
  return breakdown;
}

/**
 * Categorizes a lead based on final score
 */
export function getLeadCategory(score: number): LeadCategory {
  if (score >= 80) return 'Qualified';
  if (score >= 50) return 'Warm';
  if (score >= 30) return 'Review';
  return 'Reject';
}
