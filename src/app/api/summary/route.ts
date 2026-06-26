import { NextResponse } from 'next/server';
import { generateExecutiveSummary } from '@/lib/gemini';

export async function POST(request: Request) {
  try {
    const { metrics } = await request.json();

    if (!metrics || typeof metrics.total !== 'number') {
      return NextResponse.json({ error: 'Invalid metrics format. Expected aggregate lead counts.' }, { status: 400 });
    }

    const summary = await generateExecutiveSummary(metrics);

    return NextResponse.json({ summary });
  } catch (error: any) {
    console.error('Summary API error:', error);
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
