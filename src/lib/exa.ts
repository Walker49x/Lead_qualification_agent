import Exa from 'exa-js';

const apiKey = process.env.EXA_API_KEY || '';

// Initialize Exa client if API key is present
const getExaClient = () => {
  if (!apiKey) {
    console.warn('EXA_API_KEY is not defined in environment variables.');
    return null;
  }
  return new Exa(apiKey);
};

export interface EnrichedCompanyInfo {
  description?: string;
  industry?: string;
  size?: string;
  website?: string;
  highlights?: string[];
  sources?: string[];
  companyFound: boolean;
}

/**
 * Gets company info by URL using getContents
 */
export async function getCompanyInfoByUrl(url: string): Promise<EnrichedCompanyInfo> {
  const exa = getExaClient();
  if (!exa) {
    return { companyFound: false };
  }

  try {
    // Call exa.getContents
    const response = await exa.getContents([url], {
      highlights: true,
      text: { maxCharacters: 1500 } // keep characters compact to save tokens
    });

    if (response && response.results && response.results.length > 0) {
      const result = response.results[0];
      return {
        description: result.text ? result.text.substring(0, 300) + '...' : undefined,
        website: result.url,
        highlights: result.highlights || [],
        sources: [result.url],
        companyFound: true,
      };
    }
  } catch (error) {
    console.error(`Exa getContents failed for ${url}:`, error);
  }

  return { companyFound: false };
}

/**
 * Gets company info by name using search with outputSchema
 */
export async function getCompanyInfoByName(companyName: string): Promise<EnrichedCompanyInfo> {
  const exa = getExaClient();
  if (!exa) {
    return { companyFound: false };
  }

  try {
    const response = await exa.search(companyName, {
      type: 'auto',
      category: 'company',
      numResults: 1,
      systemPrompt: 'Find the official company website or main overview page and extract company metadata.',
      outputSchema: {
        type: 'object',
        required: ['description', 'industry'],
        properties: {
          description: {
            type: 'string',
            description: 'Short description of what the company does'
          },
          industry: {
            type: 'string',
            description: 'Primary industry or sector of the company'
          },
          size: {
            type: 'string',
            description: 'Estimated company size or employee count if available'
          }
        }
      },
      contents: { highlights: true }
    });

    if (response && response.results && response.results.length > 0) {
      const result = response.results[0];
      const outputContent = (response as any).output?.content || {};

      return {
        description: outputContent.description || undefined,
        industry: outputContent.industry || undefined,
        size: outputContent.size || undefined,
        website: result.url,
        highlights: result.highlights || [],
        sources: [result.url],
        companyFound: true,
      };
    }
  } catch (error) {
    console.error(`Exa search failed for company ${companyName}:`, error);
  }

  return { companyFound: false };
}

/**
 * Orchestrates enrichment for a lead based on available details
 */
export async function enrichLead(companyName?: string, websiteUrl?: string): Promise<EnrichedCompanyInfo> {
  // Option 1: Website exists -> use getContents only
  if (websiteUrl && websiteUrl !== 'https://' && websiteUrl.includes('.')) {
    return await getCompanyInfoByUrl(websiteUrl);
  }

  // Option 2: No website, but company name exists -> use search with outputSchema
  if (companyName && companyName.trim() !== '' && companyName.toLowerCase() !== 'n/a') {
    return await getCompanyInfoByName(companyName);
  }

  // Option 3: Neither exists
  return { companyFound: false };
}
