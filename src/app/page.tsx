'use client';

import React, { useState, useRef } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle,
  AlertTriangle,
  HelpCircle,
  XCircle,
  TrendingUp,
  Download,
  Search,
  Filter,
  RefreshCw,
  Info,
  ChevronRight,
  Sparkles,
  ExternalLink,
  ChevronDown,
  Building,
  Mail,
  User,
  Globe,
  Settings
} from 'lucide-react';
import { NormalizedLead, normalizeLead, getLeadCategory, LeadCategory } from '@/lib/scoring';

interface AuditedLead extends NormalizedLead {
  score: number;
  scoreBreakdown: {
    businessEmail: number;
    websiteExists: number;
    companyExists: number;
    titleMatches: number;
    companyFound: number;
    total: number;
  };
  category: LeadCategory;
  reasoning: string;
  enrichedData: {
    description?: string;
    industry?: string;
    size?: string;
    website?: string;
  };
  sources: string[];
  highlights: string[];
  status: 'success' | 'partial_failure';
}

export default function Home() {
  const [step, setStep] = useState<'upload' | 'processing' | 'dashboard'>('upload');
  const [leads, setLeads] = useState<any[]>([]);
  const [normalizedLeads, setNormalizedLeads] = useState<NormalizedLead[]>([]);
  const [auditedLeads, setAuditedLeads] = useState<AuditedLead[]>([]);
  const [batchSize, setBatchSize] = useState<number>(5);
  const [progress, setProgress] = useState({ current: 0, total: 0, message: '' });
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | LeadCategory>('All');
  const [selectedLead, setSelectedLead] = useState<AuditedLead | null>(null);
  const [executiveSummary, setExecutiveSummary] = useState('');
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [fileName, setFileName] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // File Upload Handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setIsDragActive(true);
    } else if (e.type === 'dragleave') {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const processFile = (file: File) => {
    setFileName(file.name);
    const extension = file.name.split('.').pop()?.toLowerCase();

    if (extension === 'xlsx' || extension === 'xls') {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          const sheetName = workbook.SheetNames[0];
          const sheet = workbook.Sheets[sheetName];
          const json = XLSX.utils.sheet_to_json(sheet);
          if (json.length === 0) {
            alert('The Excel file is empty.');
            return;
          }
          setLeads(json);
          setNormalizedLeads(json.map((row: any) => normalizeLead(row)));
        } catch (err) {
          console.error(err);
          alert('Failed to parse Excel file.');
        }
      };
      reader.readAsArrayBuffer(file);
    } else if (extension === 'csv') {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          if (results.data.length === 0) {
            alert('The CSV file is empty.');
            return;
          }
          setLeads(results.data);
          setNormalizedLeads(results.data.map((row: any) => normalizeLead(row)));
        },
        error: (err) => {
          console.error(err);
          alert('Failed to parse CSV file.');
        }
      });
    } else {
      alert('Unsupported file format. Please upload a CSV or XLSX file.');
    }
  };

  // Batch Processing Orchestration
  const startAuditing = async () => {
    if (normalizedLeads.length === 0) return;

    setStep('processing');
    setAuditedLeads([]);
    setProgress({ current: 0, total: normalizedLeads.length, message: 'Initializing auditor engine...' });

    const totalLeads = normalizedLeads.length;
    const processedLeads: AuditedLead[] = [];

    // Process in batches
    for (let i = 0; i < totalLeads; i += batchSize) {
      const batch = normalizedLeads.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;
      const totalBatches = Math.ceil(totalLeads / batchSize);

      setProgress({
        current: i,
        total: totalLeads,
        message: `Auditing batch ${batchNum} of ${totalBatches} (${batch.length} leads)...`
      });

      try {
        const response = await fetch('/api/audit-batch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ leads: batch }),
        });

        if (!response.ok) {
          throw new Error(`Failed to audit batch: status ${response.status}`);
        }

        const data = await response.json();
        if (data.leads && Array.isArray(data.leads)) {
          processedLeads.push(...data.leads);
          setAuditedLeads([...processedLeads]);
        }
      } catch (error) {
        console.error(`Error processing batch starting at index ${i}:`, error);
        // Add fallback entries for failed batch to keep progress moving
        const fallbackBatch = batch.map(lead => {
          // Local rule score only
          const breakdown = {
            businessEmail: lead.email && !lead.email.includes('gmail') ? 25 : 0, // simple check
            websiteExists: lead.website ? 15 : 0,
            companyExists: lead.company ? 15 : 0,
            titleMatches: lead.title ? 25 : 0,
            companyFound: 0,
            total: 0
          };
          breakdown.total = breakdown.businessEmail + breakdown.websiteExists + breakdown.companyExists + breakdown.titleMatches;
          const category = getLeadCategory(breakdown.total);
          return {
            ...lead,
            score: breakdown.total,
            scoreBreakdown: breakdown,
            category,
            reasoning: 'Batch API error. Local profile scoring applied.',
            enrichedData: {},
            sources: [],
            highlights: [],
            status: 'partial_failure' as const
          };
        });
        processedLeads.push(...fallbackBatch);
        setAuditedLeads([...processedLeads]);
      }
    }

    setProgress({
      current: totalLeads,
      total: totalLeads,
      message: 'Lead auditing complete! Generating executive summary...'
    });

    setStep('dashboard');

    // Automatically generate executive summary once dashboard is loaded
    await generateSummaryText(processedLeads);
  };

  // Generate Executive Summary
  const generateSummaryText = async (processed: AuditedLead[]) => {
    if (processed.length === 0) return;
    setGeneratingSummary(true);

    const qualified = processed.filter(l => l.category === 'Qualified');
    const warm = processed.filter(l => l.category === 'Warm');
    const review = processed.filter(l => l.category === 'Review');
    const reject = processed.filter(l => l.category === 'Reject');

    // Sort by score to get top 3 leads
    const topLeads = [...processed]
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(l => ({
        name: l.name || 'Anonymous',
        company: l.company || 'Unknown',
        title: l.title || 'Unknown',
        score: l.score
      }));

    const metrics = {
      total: processed.length,
      qualifiedCount: qualified.length,
      warmCount: warm.length,
      reviewCount: review.length,
      rejectCount: reject.length,
      topLeads
    };

    try {
      const response = await fetch('/api/summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ metrics }),
      });

      if (response.ok) {
        const data = await response.json();
        setExecutiveSummary(data.summary);
      } else {
        setExecutiveSummary('Failed to generate AI executive summary. General metrics are calculated below.');
      }
    } catch (error) {
      console.error(error);
      setExecutiveSummary('Network error while generating AI executive summary.');
    } finally {
      setGeneratingSummary(false);
    }
  };

  // Export to XLSX
  const exportToExcel = () => {
    if (auditedLeads.length === 0) return;

    // Filter leads based on current filters if needed, or export all (usually export all is better)
    const exportData = auditedLeads.map((lead) => {
      // Create a flattened object for Excel export
      const row: any = {
        'Auditor Score': lead.score,
        'Lead Category': lead.category,
        'Auditor Reasoning': lead.reasoning,
        'Normalized Name': lead.name,
        'Normalized Email': lead.email,
        'Normalized Company': lead.company,
        'Normalized Title': lead.title,
        'Normalized Website': lead.website,
        'Exa Industry': lead.enrichedData.industry || 'N/A',
        'Exa Company Size': lead.enrichedData.size || 'N/A',
        'Exa Description': lead.enrichedData.description || 'N/A',
      };

      // Add original fields
      Object.keys(lead.originalData).forEach((key) => {
        row[`Raw: ${key}`] = lead.originalData[key];
      });

      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Audited Leads');

    // Styling & Widths
    const max_width = exportData.reduce((w, r) => Math.max(w, Object.keys(r).length), 10);
    worksheet['!cols'] = Array(max_width).fill({ wch: 20 });

    XLSX.writeFile(workbook, `Audited_Leads_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Reset Application
  const resetApp = () => {
    setStep('upload');
    setLeads([]);
    setNormalizedLeads([]);
    setAuditedLeads([]);
    setFileName('');
    setExecutiveSummary('');
    setSelectedLead(null);
  };

  // Filter and search logic
  const filteredLeads = auditedLeads.filter((lead) => {
    const matchesCategory = categoryFilter === 'All' || lead.category === categoryFilter;
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      lead.name.toLowerCase().includes(query) ||
      lead.company.toLowerCase().includes(query) ||
      lead.email.toLowerCase().includes(query) ||
      lead.title.toLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

  // Category badges configuration
  const categoryStyles: Record<LeadCategory, { badge: string; bg: string; text: string; icon: React.ReactNode }> = {
    Qualified: {
      badge: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20',
      bg: 'bg-emerald-500',
      text: 'text-emerald-500',
      icon: <CheckCircle className="w-4 h-4 text-emerald-400" />
    },
    Warm: {
      badge: 'bg-amber-500/10 text-amber-400 border border-amber-500/20',
      bg: 'bg-amber-500',
      text: 'text-amber-500',
      icon: <TrendingUp className="w-4 h-4 text-amber-400" />
    },
    Review: {
      badge: 'bg-violet-500/10 text-violet-400 border border-violet-500/20',
      bg: 'bg-violet-500',
      text: 'text-violet-500',
      icon: <HelpCircle className="w-4 h-4 text-violet-400" />
    },
    Reject: {
      badge: 'bg-rose-500/10 text-rose-400 border border-rose-500/20',
      bg: 'bg-rose-500',
      text: 'text-rose-500',
      icon: <XCircle className="w-4 h-4 text-rose-400" />
    }
  };

  // Stats Calculations
  const totalCount = auditedLeads.length;
  const getCategoryCount = (cat: LeadCategory) => auditedLeads.filter(l => l.category === cat).length;
  const getCategoryPct = (cat: LeadCategory) => totalCount ? Math.round((getCategoryCount(cat) / totalCount) * 100) : 0;

  return (
    <main className="flex-1 bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500/30">
      {/* Background Decor */}
      <div className="absolute top-0 left-0 right-0 h-[500px] bg-gradient-to-b from-indigo-950/20 via-slate-950/0 to-slate-950/0 pointer-events-none -z-10" />
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-indigo-500/5 rounded-full blur-[128px] pointer-events-none -z-10" />
      <div className="absolute top-1/3 left-1/4 w-[500px] h-[500px] bg-purple-500/5 rounded-full blur-[160px] pointer-events-none -z-10" />

      {/* Global Header */}
      <nav className="border-b border-slate-800/80 bg-slate-950/60 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="font-bold text-lg bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-300">
                LeadAuditor
              </span>
              <span className="text-xs text-indigo-400 font-semibold uppercase tracking-wider ml-2 px-1.5 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/20">
                AI Flash
              </span>
            </div>
          </div>
          {step === 'dashboard' && (
            <button
              onClick={resetApp}
              className="flex items-center space-x-2 text-sm text-slate-400 hover:text-white px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 transition-all hover:bg-slate-800"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Audit New File</span>
            </button>
          )}
        </div>
      </nav>

      <div className="max-w-7xl mx-auto px-6 py-10">
        {/* STEP 1: UPLOAD STATE */}
        {step === 'upload' && (
          <div className="max-w-2xl mx-auto mt-10">
            <div className="text-center mb-8">
              <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-b from-white to-slate-400 bg-clip-text text-transparent mb-3">
                AI Lead Qualification Auditor
              </h1>
              <p className="text-slate-400 text-lg">
                Upload your CSV/Excel lead exports. Automatically enrich, score, and qualify candidates instantly with Exa.ai and Gemini.
              </p>
            </div>

            {/* Drag & Drop Card */}
            <div
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`group cursor-pointer relative rounded-2xl border-2 border-dashed p-12 text-center transition-all duration-300 flex flex-col items-center justify-center ${
                isDragActive
                  ? 'border-indigo-500 bg-indigo-500/5'
                  : 'border-slate-800 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-900/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv, .xlsx, .xls"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300 shadow-md">
                {fileName ? (
                  <FileSpreadsheet className="w-8 h-8 text-emerald-400 animate-pulse" />
                ) : (
                  <Upload className="w-8 h-8 text-indigo-400 group-hover:text-indigo-300" />
                )}
              </div>

              {fileName ? (
                <div>
                  <h3 className="text-lg font-bold text-white mb-1">File Uploaded!</h3>
                  <p className="text-indigo-400 text-sm font-medium mb-2">{fileName}</p>
                  <p className="text-slate-500 text-xs">
                    {leads.length} rows loaded. Ready to compile rules and audit.
                  </p>
                </div>
              ) : (
                <div>
                  <h3 className="text-lg font-bold text-slate-200 mb-1">
                    Drag and drop your spreadsheet here
                  </h3>
                  <p className="text-slate-400 text-sm mb-4">or click to browse your files</p>
                  <div className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-400">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
                    <span>Supports CSV, XLSX, XLS</span>
                  </div>
                </div>
              )}
            </div>

            {/* Config & Audit Trigger */}
            {fileName && (
              <div className="mt-6 p-6 rounded-2xl bg-slate-900/50 border border-slate-800 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex items-center space-x-3 w-full md:w-auto">
                  <Settings className="w-5 h-5 text-indigo-400 flex-shrink-0" />
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                      Batch Processing Concurrency
                    </label>
                    <div className="flex items-center space-x-2">
                      <select
                        value={batchSize}
                        onChange={(e) => setBatchSize(Number(e.target.value))}
                        className="bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200 px-3 py-1.5 focus:outline-none focus:border-indigo-500"
                      >
                        <option value={3}>3 leads / batch (Eco)</option>
                        <option value={5}>5 leads / batch (Recommended)</option>
                        <option value={8}>8 leads / batch (Fast)</option>
                        <option value={10}>10 leads / batch (Maximum)</option>
                      </select>
                      <span className="text-xs text-slate-500">
                        Processes multiple API requests simultaneously.
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={startAuditing}
                  className="w-full md:w-auto py-3 px-8 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-500 hover:from-indigo-500 hover:to-violet-400 font-bold text-white text-md shadow-lg shadow-indigo-500/20 hover:shadow-indigo-500/35 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center justify-center space-x-2.5"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>Start Audit Run</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* STEP 2: PROCESSING STATE */}
        {step === 'processing' && (
          <div className="max-w-xl mx-auto mt-20 text-center">
            <div className="w-20 h-20 rounded-3xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center mx-auto mb-8 shadow-xl shadow-indigo-500/5">
              <RefreshCw className="w-10 h-10 text-indigo-400 animate-spin" />
            </div>

            <h2 className="text-2xl font-extrabold text-white mb-2">Auditing Leads</h2>
            <p className="text-slate-400 text-sm mb-6">{progress.message}</p>

            {/* Progress Bar Container */}
            <div className="bg-slate-900 rounded-full h-3.5 border border-slate-850 p-0.5 overflow-hidden mb-3">
              <div
                className="bg-gradient-to-r from-indigo-600 to-violet-500 h-full rounded-full transition-all duration-500"
                style={{ width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%` }}
              />
            </div>

            <div className="flex justify-between text-xs text-slate-500 font-medium px-1">
              <span>{progress.current} of {progress.total} processed</span>
              <span>{progress.total ? Math.round((progress.current / progress.total) * 100) : 0}%</span>
            </div>

            {/* Live stats feed */}
            {auditedLeads.length > 0 && (
              <div className="mt-10 p-5 rounded-2xl bg-slate-900/30 border border-slate-900 text-left">
                <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">Live Feed Status</h4>
                <div className="space-y-2.5 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                  {[...auditedLeads].reverse().slice(0, 4).map((lead, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-900 last:border-0">
                      <div className="flex items-center space-x-2">
                        <span className={`w-2 h-2 rounded-full ${categoryStyles[lead.category].bg}`} />
                        <span className="font-semibold text-slate-200">{lead.name || 'Unknown'}</span>
                        <span className="text-slate-500">at {lead.company || 'Unknown'}</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-indigo-400 font-bold bg-indigo-500/5 px-2 py-0.5 rounded border border-indigo-500/10">{lead.score}/100</span>
                        <span className="text-slate-500 text-[10px]">{lead.category}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: DASHBOARD */}
        {step === 'dashboard' && (
          <div className="space-y-8 animate-in fade-in duration-500">
            
            {/* Top Row: File Overview and Stats */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              
              {/* File Info & Export */}
              <div className="lg:col-span-2 p-6 rounded-2xl bg-slate-900/40 border border-slate-800/80 backdrop-blur-md flex flex-col justify-between">
                <div>
                  <div className="flex items-center space-x-2 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-semibold px-2.5 py-1 rounded-full w-fit mb-4">
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Run Complete</span>
                  </div>
                  <h2 className="text-2xl font-bold text-white mb-1 truncate">{fileName || 'leads_export.xlsx'}</h2>
                  <p className="text-slate-400 text-sm mb-4">Audit of {totalCount} leads complete</p>
                </div>

                <div className="space-y-2 mt-4">
                  <button
                    onClick={exportToExcel}
                    className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 font-bold text-white text-sm shadow-lg shadow-emerald-500/10 flex items-center justify-center space-x-2 hover:-translate-y-0.5 transition-all"
                  >
                    <Download className="w-4.5 h-4.5" />
                    <span>Export Auditor Report (.xlsx)</span>
                  </button>
                  <p className="text-[11px] text-center text-slate-500">
                    Includes enrichment logs, original columns, and score breakdown.
                  </p>
                </div>
              </div>

              {/* Stats Block (4 Columns mapped inside a container) */}
              <div className="lg:col-span-3 grid grid-cols-2 sm:grid-cols-4 gap-4">
                {(['Qualified', 'Warm', 'Review', 'Reject'] as LeadCategory[]).map((cat) => {
                  const style = categoryStyles[cat];
                  const count = getCategoryCount(cat);
                  const pct = getCategoryPct(cat);
                  return (
                    <div
                      key={cat}
                      onClick={() => setCategoryFilter(categoryFilter === cat ? 'All' : cat)}
                      className={`cursor-pointer p-5 rounded-2xl border transition-all duration-300 flex flex-col justify-between group ${
                        categoryFilter === cat
                          ? 'bg-slate-900 border-indigo-500 shadow-lg shadow-indigo-500/5'
                          : 'bg-slate-900/40 border-slate-800 hover:border-slate-700 hover:bg-slate-900/60'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{cat}</span>
                        <div className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 group-hover:scale-105 transition-transform">
                          {style.icon}
                        </div>
                      </div>
                      <div>
                        <div className="flex items-baseline space-x-1.5">
                          <span className="text-3xl font-extrabold text-white">{count}</span>
                          <span className="text-xs text-slate-500">leads</span>
                        </div>
                        {/* Percentage bar */}
                        <div className="w-full bg-slate-950 rounded-full h-1.5 border border-slate-850 mt-3 overflow-hidden">
                          <div className={`${style.bg} h-full rounded-full`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-[10px] text-slate-500 mt-1.5 block font-medium">{pct}% of batch</span>
                      </div>
                    </div>
                  );
                })}
              </div>

            </div>

            {/* AI Executive Summary */}
            <div className="p-6 rounded-2xl bg-gradient-to-r from-slate-900/80 to-slate-900/40 border border-slate-800/80 backdrop-blur-md relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none" />
              <div className="flex items-center space-x-2.5 mb-3.5">
                <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                  <Sparkles className="w-4 h-4 text-indigo-400" />
                </div>
                <h3 className="font-bold text-white text-md">AI Executive Summary</h3>
              </div>

              {generatingSummary ? (
                <div className="flex items-center space-x-3 py-3 text-slate-400 text-sm">
                  <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                  <span>Synthesizing batch insights with Gemini Flash...</span>
                </div>
              ) : (
                <p className="text-slate-300 text-sm leading-relaxed max-w-5xl">
                  {executiveSummary || 'Audit metrics calculated successfully. AI synthesis did not complete.'}
                </p>
              )}
            </div>

            {/* Main Interactive Table & Filter Controls */}
            <div className="bg-slate-900/40 border border-slate-800/80 backdrop-blur-md rounded-2xl overflow-hidden">
              {/* Controls bar */}
              <div className="p-5 border-b border-slate-800 flex flex-col md:flex-row gap-4 items-center justify-between">
                
                {/* Category filters */}
                <div className="flex flex-wrap gap-2 w-full md:w-auto">
                  <button
                    onClick={() => setCategoryFilter('All')}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      categoryFilter === 'All'
                        ? 'bg-white text-slate-900 border-white font-bold'
                        : 'bg-slate-950/40 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    All Leads ({totalCount})
                  </button>
                  {(['Qualified', 'Warm', 'Review', 'Reject'] as LeadCategory[]).map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(cat)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border flex items-center space-x-1.5 transition-all ${
                        categoryFilter === cat
                          ? 'bg-slate-950 text-white border-indigo-500 shadow-md shadow-indigo-500/5'
                          : 'bg-slate-950/40 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-white'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${categoryStyles[cat].bg}`} />
                      <span>{cat} ({getCategoryCount(cat)})</span>
                    </button>
                  ))}
                </div>

                {/* Search input */}
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, company, email..."
                    className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-800/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
                  />
                </div>
              </div>

              {/* Table wrapper */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800/60 bg-slate-900/20 text-slate-400 text-xs font-semibold select-none">
                      <th className="py-4 px-5">Lead</th>
                      <th className="py-4 px-5">Company / Website</th>
                      <th className="py-4 px-5">Audit Score</th>
                      <th className="py-4 px-5">Category</th>
                      <th className="py-4 px-5">AI Audit Reason</th>
                      <th className="py-4 px-5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/40 text-xs">
                    {filteredLeads.length > 0 ? (
                      filteredLeads.map((lead, idx) => {
                        const style = categoryStyles[lead.category];
                        return (
                          <tr
                            key={idx}
                            onClick={() => setSelectedLead(lead)}
                            className="hover:bg-slate-900/30 transition-colors group cursor-pointer"
                          >
                            {/* Lead Identity */}
                            <td className="py-4 px-5">
                              <div>
                                <div className="font-bold text-white text-[13px]">{lead.name || 'Anonymous'}</div>
                                <div className="text-slate-400 flex items-center space-x-1.5 mt-0.5">
                                  <span className="truncate max-w-[150px]">{lead.email || 'No Email'}</span>
                                  {lead.title && (
                                    <>
                                      <span className="text-slate-600 select-none">•</span>
                                      <span className="truncate max-w-[120px] font-medium text-indigo-400">{lead.title}</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Company / Web */}
                            <td className="py-4 px-5">
                              <div>
                                <div className="font-semibold text-slate-200">{lead.company || 'N/A'}</div>
                                {lead.website ? (
                                  <a
                                    href={lead.website}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="text-slate-500 hover:text-indigo-400 flex items-center space-x-1 mt-0.5 underline decoration-slate-700/50 hover:decoration-indigo-500/50 w-fit"
                                  >
                                    <span className="truncate max-w-[180px]">{lead.website.replace(/^https?:\/\//i, '')}</span>
                                    <ExternalLink className="w-2.5 h-2.5 flex-shrink-0" />
                                  </a>
                                ) : (
                                  <span className="text-slate-600 mt-0.5 block italic">No website</span>
                                )}
                              </div>
                            </td>

                            {/* Audit Score */}
                            <td className="py-4 px-5">
                              <div className="flex items-center space-x-2">
                                <span className="font-mono font-extrabold text-[13px] text-white bg-slate-950 border border-slate-800 px-2.5 py-0.5 rounded-lg">
                                  {lead.score}
                                </span>
                                <span className="text-[10px] text-slate-500 font-medium">/100</span>
                              </div>
                            </td>

                            {/* Category Badge */}
                            <td className="py-4 px-5">
                              <span className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${style.badge}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${style.bg}`} />
                                <span>{lead.category}</span>
                              </span>
                            </td>

                            {/* AI Reasoning */}
                            <td className="py-4 px-5">
                              <p className="text-slate-400 max-w-md line-clamp-2 leading-relaxed">
                                {lead.reasoning}
                              </p>
                            </td>

                            {/* Chevron Action */}
                            <td className="py-4 px-5 text-right">
                              <button className="p-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-500 group-hover:text-indigo-400 transition-colors">
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-500 select-none">
                          <div className="w-12 h-12 rounded-2xl border border-slate-800 flex items-center justify-center mx-auto mb-3">
                            <Info className="w-5 h-5 text-slate-600" />
                          </div>
                          <p className="text-sm font-semibold mb-1">No leads match filter criteria</p>
                          <p className="text-xs">Adjust filters or search parameters to find leads.</p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LEAD DETAILS DIALOG (Modal) */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden relative animate-in zoom-in-95 duration-200"
          >
            {/* Header info */}
            <div className="p-6 border-b border-slate-800 flex items-start justify-between">
              <div>
                <span className={`inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold mb-2.5 ${categoryStyles[selectedLead.category].badge}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${categoryStyles[selectedLead.category].bg}`} />
                  <span>{selectedLead.category}</span>
                </span>
                <h3 className="text-xl font-bold text-white">{selectedLead.name || 'Anonymous Lead'}</h3>
                {selectedLead.title && (
                  <p className="text-indigo-400 text-xs font-semibold mt-0.5">{selectedLead.title}</p>
                )}
              </div>

              <div className="flex items-center space-x-3">
                <div className="text-right">
                  <div className="text-2xl font-black font-mono text-white leading-none">{selectedLead.score}</div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mt-1">Audit Score</div>
                </div>
                <button
                  onClick={() => setSelectedLead(null)}
                  className="p-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white transition-colors"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable details */}
            <div className="p-6 overflow-y-auto space-y-6 max-h-[60vh] custom-scrollbar">
              
              {/* AI Reasoning card */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-indigo-950/20 to-slate-950/20 border border-indigo-500/20 relative overflow-hidden">
                <Sparkles className="w-4 h-4 text-indigo-400 absolute top-4 right-4" />
                <h4 className="text-xs font-bold text-indigo-400 uppercase tracking-wider mb-2">AI Auditor Assessment</h4>
                <p className="text-slate-200 text-sm leading-relaxed">{selectedLead.reasoning}</p>
              </div>

              {/* Grid section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Score breakdown */}
                <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/60">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Rule Score Breakdown</h4>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-500" />
                        <span>Business Email (+25)</span>
                      </span>
                      <span className={`font-semibold font-mono ${selectedLead.scoreBreakdown.businessEmail > 0 ? 'text-indigo-400' : 'text-slate-600'}`}>
                        {selectedLead.scoreBreakdown.businessEmail}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Globe className="w-3.5 h-3.5 text-slate-500" />
                        <span>Website Exists (+15)</span>
                      </span>
                      <span className={`font-semibold font-mono ${selectedLead.scoreBreakdown.websiteExists > 0 ? 'text-indigo-400' : 'text-slate-600'}`}>
                        {selectedLead.scoreBreakdown.websiteExists}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-500" />
                        <span>Company Name (+15)</span>
                      </span>
                      <span className={`font-semibold font-mono ${selectedLead.scoreBreakdown.companyExists > 0 ? 'text-indigo-400' : 'text-slate-600'}`}>
                        {selectedLead.scoreBreakdown.companyExists}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <User className="w-3.5 h-3.5 text-slate-500" />
                        <span>Executive Title (+25)</span>
                      </span>
                      <span className={`font-semibold font-mono ${selectedLead.scoreBreakdown.titleMatches > 0 ? 'text-indigo-400' : 'text-slate-600'}`}>
                        {selectedLead.scoreBreakdown.titleMatches}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs pt-2 border-t border-slate-800">
                      <span className="text-slate-400 flex items-center space-x-1.5">
                        <Building className="w-3.5 h-3.5 text-slate-500" />
                        <span>Exa Company Search (+20)</span>
                      </span>
                      <span className={`font-semibold font-mono ${selectedLead.scoreBreakdown.companyFound > 0 ? 'text-indigo-400' : 'text-slate-600'}`}>
                        {selectedLead.scoreBreakdown.companyFound}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Enriched Info */}
                <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/60 flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Exa.ai Web Enrichment</h4>
                    {selectedLead.scoreBreakdown.companyFound > 0 ? (
                      <div className="space-y-3.5 text-xs">
                        {selectedLead.enrichedData.industry && (
                          <div>
                            <span className="text-slate-500 block uppercase tracking-wider text-[9px] font-bold">Industry</span>
                            <span className="text-slate-200 font-semibold">{selectedLead.enrichedData.industry}</span>
                          </div>
                        )}
                        {selectedLead.enrichedData.size && (
                          <div>
                            <span className="text-slate-500 block uppercase tracking-wider text-[9px] font-bold">Estimated Size</span>
                            <span className="text-slate-200 font-semibold">{selectedLead.enrichedData.size}</span>
                          </div>
                        )}
                        {selectedLead.enrichedData.description && (
                          <div>
                            <span className="text-slate-500 block uppercase tracking-wider text-[9px] font-bold">Description</span>
                            <p className="text-slate-300 leading-relaxed max-h-24 overflow-y-auto pr-1">
                              {selectedLead.enrichedData.description}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center space-x-2 text-slate-500 text-xs py-4">
                        <Info className="w-4.5 h-4.5" />
                        <span>No live web search context was successfully retrieved.</span>
                      </div>
                    )}
                  </div>
                </div>

              </div>

              {/* Exa search snippets */}
              {selectedLead.highlights && selectedLead.highlights.length > 0 && (
                <div className="p-5 rounded-2xl bg-slate-950/50 border border-slate-800/60">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Enrichment Source Context Snippets</h4>
                  <div className="space-y-3">
                    {selectedLead.highlights.map((snippet, sIdx) => (
                      <blockquote key={sIdx} className="p-3 bg-slate-900 border-l-2 border-indigo-500 text-xs italic text-slate-300 leading-relaxed">
                        "{snippet}"
                      </blockquote>
                    ))}
                  </div>
                </div>
              )}

              {/* Raw CSV row */}
              <div className="p-5 rounded-2xl bg-slate-950/30 border border-slate-900">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Original Uploaded Row Data</h4>
                <div className="grid grid-cols-2 gap-4 text-[11px] font-mono">
                  {Object.entries(selectedLead.originalData).map(([key, val]) => (
                    <div key={key} className="border-b border-slate-900/60 pb-1">
                      <span className="text-slate-500 block">{key}</span>
                      <span className="text-slate-300 truncate block max-w-xs">{String(val || 'N/A')}</span>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            {selectedLead.website && (
              <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Verify Lead Manually:</span>
                <a
                  href={selectedLead.website}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-all flex items-center space-x-1.5"
                >
                  <span>Visit Company Website</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
