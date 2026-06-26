import { GoogleGenerativeAI } from '@google/generative-ai';
import { NormalizedLead, ScoreBreakdown, LeadCategory } from './scoring';
import { EnrichedCompanyInfo } from './exa';

const apiKey = process.env.GEMINI_API_KEY || '';
const modelName = process.env.GEMINI_MODEL_NAME || 'gemini-1.5-flash';

// Initialize Gemini client if API key is present
const getGeminiClient = () => {
  if (!apiKey) {
    console.warn('GEMINI_API_KEY is not defined in environment variables.');
    return null;
  }
  return new GoogleGenerativeAI(apiKey);
};

/**
 * Generates audit reasoning for a single lead using Gemini Flash
 */
export async function generateAuditReasoning(
  lead: NormalizedLead,
  enrichment: EnrichedCompanyInfo,
  scoreBreakdown: ScoreBreakdown,
  category: LeadCategory
): Promise<string> {
  const genAI = getGeminiClient();
  if (!genAI) {
    return 'Gemini API key missing. Lead categorized based on rule score.';
  }

  try {
    const model = genAI.getGenerativeModel({ model: modelName });

    const prompt = `You are an AI Lead Qualification Auditor. Write a concise audit reasoning (max 2 sentences, under 40 words) for the lead below.
We have calculated a rule-based score of ${scoreBreakdown.total}/100 and categorized them as "${category}".

Lead Details:
- Name: ${lead.name || 'Unknown'}
- Email: ${lead.email || 'Unknown'}
- Company: ${lead.company || 'Unknown'}
- Job Title: ${lead.title || 'Unknown'}

Web Enrichment:
- Website: ${enrichment.website || 'Not found'}
- Industry: ${enrichment.industry || 'Unknown'}
- Company Size: ${enrichment.size || 'Unknown'}
- Company Description: ${enrichment.description || 'Unknown'}
- Search Context: ${enrichment.highlights?.join(' | ') || 'None'}

Task: Write a highly concise reason explaining the lead status of "${category}" based on the details above. Be objective and direct.`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text().trim();
  } catch (error) {
    console.error(`Gemini generation failed for lead ${lead.email}:`, error);
    return `Lead scored ${scoreBreakdown.total}/100 and classified as ${category} based on profile signals.`;
  }
}

/**
 * Generates an executive summary for the lead batch
 */
export async function generateExecutiveSummary(metrics: {
  total: number;
  qualifiedCount: number;
  warmCount: number;
  reviewCount: number;
  rejectCount: number;
  topLeads: { name: string; company: string; title: string; score: number }[];
}): Promise<string> {
  const genAI = getGeminiClient();
  if (!genAI) {
    return 'Gemini API key missing. Summary metrics are calculated below.';
  }

  try {
    const model = genAI.getGenerativeModel({ model: modelName });

    const qualifiedPct = ((metrics.qualifiedCount / metrics.total) * 100).toFixed(0);
    const warmPct = ((metrics.warmCount / metrics.total) * 100).toFixed(0);
    const reviewPct = ((metrics.reviewCount / metrics.total) * 100).toFixed(0);
    const rejectPct = ((metrics.rejectCount / metrics.total) * 100).toFixed(0);

    const topLeadsList = metrics.topLeads
      .map(l => `- ${l.name} (${l.title} at ${l.company}) - Score: ${l.score}`)
      .join('\n');

    const prompt = `You are a Sales Operations Director. Synthesize a professional executive summary paragraph (max 3 sentences, under 80 words) for this lead batch.

Lead Batch Metrics:
- Total Leads: ${metrics.total}
- Qualified: ${metrics.qualifiedCount} (${qualifiedPct}%)
- Warm: ${metrics.warmCount} (${warmPct}%)
- Needs Review: ${metrics.reviewCount} (${reviewPct}%)
- Rejected: ${metrics.rejectCount} (${rejectPct}%)

Notable Leads:
${topLeadsList || 'None'}

Provide an executive, action-oriented takeaway of the lead quality and opportunities in this batch.`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text().trim();
  } catch (error) {
    console.error('Gemini batch summary failed:', error);
    return 'Summary metric calculations completed. Lead processing is complete.';
  }
}
