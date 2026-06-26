import { NextResponse } from 'next/server';
import { NormalizedLead, calculateBaseScore, calculateFinalScore, getLeadCategory } from '@/lib/scoring';
import { enrichLead } from '@/lib/exa';
import { generateAuditReasoning } from '@/lib/gemini';

export const maxDuration = 60; // Allow up to 60s for serverless functions if supported (e.g. Vercel pro)

export async function POST(request: Request) {
  try {
    const { leads }: { leads: NormalizedLead[] } = await request.json();

    if (!leads || !Array.isArray(leads)) {
      return NextResponse.json({ error: 'Invalid input. Expected an array of leads.' }, { status: 400 });
    }

    // Process all leads in the batch in parallel
    const auditedLeads = await Promise.all(
      leads.map(async (lead) => {
        try {
          // 1. Base rule-based score
          const baseBreakdown = calculateBaseScore(lead);

          // 2. Exa enrichment (with URL getContents or search outputSchema)
          const enrichment = await enrichLead(lead.company, lead.website);

          // 3. Final score based on whether company was successfully enriched
          const finalBreakdown = calculateFinalScore(baseBreakdown, enrichment.companyFound);

          // 4. Categorize lead
          const category = getLeadCategory(finalBreakdown.total);

          // 5. Generate concise audit reasoning using Gemini Flash
          const reasoning = await generateAuditReasoning(lead, enrichment, finalBreakdown, category);

          return {
            ...lead,
            score: finalBreakdown.total,
            scoreBreakdown: finalBreakdown,
            category,
            reasoning,
            enrichedData: {
              description: enrichment.description,
              industry: enrichment.industry,
              size: enrichment.size,
              website: enrichment.website,
            },
            sources: enrichment.sources || [],
            highlights: enrichment.highlights || [],
            status: 'success'
          };
        } catch (error: any) {
          console.error(`Error auditing lead ${lead.email || lead.name}:`, error);
          // Fallback if lead enrichment or LLM failed, keep it in the list
          const baseBreakdown = calculateBaseScore(lead);
          const category = getLeadCategory(baseBreakdown.total);
          return {
            ...lead,
            score: baseBreakdown.total,
            scoreBreakdown: baseBreakdown,
            category,
            reasoning: 'Failed to enrich details online. Categorized based on profile signals.',
            enrichedData: { companyFound: false },
            sources: [],
            highlights: [],
            status: 'partial_failure'
          };
        }
      })
    );

    return NextResponse.json({ leads: auditedLeads });
  } catch (error: any) {
    console.error('Audit batch route error:', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
