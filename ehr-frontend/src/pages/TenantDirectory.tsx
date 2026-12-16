import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { tenantApi, cdssApi } from '../services/api';
import { Search, ArrowRight, Database, Upload, X, FileText } from 'lucide-react';
import './TenantDirectory.css';

interface SearchResult {
  id: string;
  slug: string;
  name: string;
  baseUrl: string;
  logoUrl?: string;
}

interface RecentClinic {
  slug: string;
  name: string;
}

const RECENT_KEY = 'umoya.recentClinic';
const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 300;

type Status = 'idle' | 'loading' | 'results' | 'empty' | 'error';

interface IngestLiveProgress {
  totalFiles: number;
  processedFiles: number;
  skippedFiles: number;
  totalChunks: number;
  currentFile: string | null;
  elapsedSeconds: number;
  status: string;
}

const CDSSIngestPanel: React.FC<{
  status: 'idle' | 'running' | 'done' | 'error';
  progress: IngestLiveProgress | null;
  error: string;
  onSync: () => void;
  onUpload: (file: File) => void;
}> = ({ status, progress, error, onSync, onUpload }) => {
  const [dragOver, setDragOver] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fmt = (s: number) => (s < 60 ? `${Math.round(s)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`);

  const processed = progress?.processedFiles ?? 0;
  const total = progress?.totalFiles ?? 0;
  const skipped = progress?.skippedFiles ?? 0;
  const chunks = progress?.totalChunks ?? 0;
  const elapsed = progress?.elapsedSeconds ?? 0;
  const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
  const rate = elapsed > 0 && processed > 0 ? processed / elapsed : null;
  const eta = rate && status === 'running' && total > processed ? (total - processed) / rate : null;
  const currentFileName = progress?.currentFile ? progress.currentFile.split('/').pop() ?? progress.currentFile : null;

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f && f.type === 'application/pdf') setUploadFile(f);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) setUploadFile(f);
  };

  const handleConfirmUpload = () => {
    if (uploadFile) {
      onUpload(uploadFile);
      setUploadFile(null);
      setShowUpload(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <button
          onClick={() => { setShowUpload((v) => !v); setUploadFile(null); }}
          disabled={status === 'running'}
          title="Upload a single updated guideline PDF"
          className="inline-flex items-center gap-2 rounded-full border border-[#3B9EFF]/30 bg-[#3B9EFF]/10 px-4 py-3 text-sm font-medium text-[#7DB9FF] transition hover:border-[#3B9EFF]/60 hover:bg-[#3B9EFF]/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          Upload Guideline
        </button>
        <button
          onClick={onSync}
          disabled={status === 'running'}
          className="inline-flex items-center gap-2 rounded-full border border-[#0AA98A]/30 bg-[#0AA98A]/10 px-5 py-3 text-sm font-medium text-[#7DE8CA] transition hover:border-[#0AA98A]/60 hover:bg-[#0AA98A]/20 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {status === 'running' ? <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-[#0AA98A]" /> : <Database className="h-4 w-4" />}
          {status === 'running' ? 'Ingesting...' : status === 'done' ? 'Re-sync Guidelines' : 'Sync CDSS Guidelines'}
        </button>
      </div>

      {showUpload && status !== 'running' && (
        <div className="w-80 rounded-2xl border border-[#3B9EFF]/20 bg-[#0A1525]/90 p-4 shadow-lg backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-semibold text-[#7DB9FF]">Upload updated guideline PDF</span>
            <button onClick={() => { setShowUpload(false); setUploadFile(null); }} className="text-[#4A6080] hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => !uploadFile && fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-5 transition ${dragOver ? 'border-[#3B9EFF]/60 bg-[#3B9EFF]/10' : 'border-white/15 hover:border-[#3B9EFF]/40'}`}
          >
            {uploadFile ? (
              <div className="flex items-center gap-2 text-xs text-[#7DB9FF]">
                <FileText className="h-4 w-4 flex-shrink-0" />
                <span className="truncate max-w-[200px]" title={uploadFile.name}>{uploadFile.name}</span>
                <button onClick={(e) => { e.stopPropagation(); setUploadFile(null); }} className="ml-1 text-[#4A6080] hover:text-white">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <>
                <Upload className="h-6 w-6 text-[#4A6080]" />
                <p className="text-center text-[11px] text-[#4A6080]">Drop PDF here or click to select<br /><span className="text-[#3B9EFF]/70">PDF only · max 50 MB</span></p>
              </>
            )}
          </div>
          <input ref={fileInputRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={handleFileChange} />
          {uploadFile && (
            <button onClick={handleConfirmUpload} className="mt-3 w-full rounded-xl bg-[#3B9EFF] py-2 text-xs font-semibold text-white transition hover:bg-[#1a6aee]">
              Ingest this guideline
            </button>
          )}
          <p className="mt-2 text-[10px] text-[#3A5070]">Existing files are skipped automatically via SHA-256 manifest — only new or changed PDFs are re-indexed.</p>
        </div>
      )}

      {(status === 'running' || status === 'done') && progress && (
        <div className="w-80 rounded-2xl border border-white/10 bg-[#0A1525]/90 p-4 shadow-lg backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#7DE8CA]">{status === 'done' ? 'Ingest complete' : 'Ingesting guidelines...'}</span>
            <span className="tabular-nums text-[#7A92B8]">{processed} / {total} files</span>
          </div>
          <div className="mb-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div className="h-2 rounded-full bg-[#0AA98A] transition-all duration-300" style={{ width: `${pct}%`, boxShadow: status === 'running' ? '0 0 8px rgba(0,200,150,0.6)' : 'none' }} />
          </div>
          <div className="mb-2 flex justify-between text-[11px] text-[#587296]">
            <span>{pct}%{status === 'running' && eta !== null ? ` · ~${fmt(eta)} left` : ''}</span>
            <span>Elapsed: {fmt(elapsed)}</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 px-3 py-2 text-center text-[11px]">
            <div><div className="font-semibold text-white">{processed}</div><div className="text-[#4A6080]">ingested</div></div>
            <div><div className="font-semibold text-[#7A92B8]">{skipped}</div><div className="text-[#4A6080]">skipped</div></div>
            <div><div className="font-semibold text-[#7DB9FF]">{chunks.toLocaleString()}</div><div className="text-[#4A6080]">chunks</div></div>
          </div>
          {status === 'running' && currentFileName && (
            <p className="mt-2 truncate text-[11px] text-[#4A6080]" title={currentFileName}>↳ {currentFileName}</p>
          )}
          {status === 'done' && <p className="mt-2 text-[11px] text-[#7DE8CA]">BM25 index rebuilt · {chunks.toLocaleString()} chunks in ChromaDB</p>}
        </div>
      )}

      {status === 'error' && error && <span className="max-w-xs text-right text-xs text-[#FF7D92]">{error}</span>}
    </div>
  );
};

const TenantDirectory: React.FC = () => {
  const navigate = useNavigate();

  const isSuperAdmin = (() => {
    try { return Boolean(localStorage.getItem('auth_token')); } catch { return false; }
  })();

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [recent, setRecent] = useState<RecentClinic | null>(null);
  const [manualAddress, setManualAddress] = useState('');
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  const [showAdminTools, setShowAdminTools] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [ingestProgress, setIngestProgress] = useState<IngestLiveProgress | null>(null);
  const [ingestError, setIngestError] = useState('');
  const ingestPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      if (raw) setRecent(JSON.parse(raw));
    } catch { /* ignore malformed storage */ }
  }, []);

  const runSearch = (q: string) => {
    const myId = ++requestIdRef.current;
    setStatus('loading');
    tenantApi.searchTenants(q)
      .then((res) => {
        if (requestIdRef.current !== myId) return;
        const data = Array.isArray(res.data) ? res.data : [];
        setResults(data);
        setStatus(data.length > 0 ? 'results' : 'empty');
      })
      .catch(() => {
        if (requestIdRef.current !== myId) return;
        setStatus('error');
      });
  };

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      requestIdRef.current += 1;
      setStatus('idle');
      setResults([]);
      return undefined;
    }
    debounceRef.current = setTimeout(() => runSearch(trimmed), DEBOUNCE_MS);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const handleSelect = (slug: string, name: string) => {
    try { localStorage.setItem(RECENT_KEY, JSON.stringify({ slug, name })); } catch { /* ignore */ }
    navigate(`/ehr/${slug}`);
  };

  const handleManualGo = () => {
    const value = manualAddress.trim();
    if (!value) return;
    if (/^https?:\/\//i.test(value) || value.includes('.')) {
      const url = /^https?:\/\//i.test(value) ? value : `https://${value}`;
      window.location.href = url;
      return;
    }
    navigate(`/ehr/${value}`);
  };

  const stopPoll = () => { if (ingestPollRef.current) { clearInterval(ingestPollRef.current); ingestPollRef.current = null; } };
  const startIngestPoll = (jobId: string) => {
    stopPoll();
    ingestPollRef.current = setInterval(async () => {
      try {
        const res = await cdssApi.getIngestStatus(jobId);
        const d = res.data;
        if (d.liveProgress) setIngestProgress(d.liveProgress);
        if (d.status === 'completed' || d.liveProgress?.status === 'completed') {
          stopPoll();
          setIngestStatus('done');
        } else if (d.status === 'error' || d.status === 'failed') {
          stopPoll();
          setIngestError(d.error ?? 'Ingest failed');
          setIngestStatus('error');
        }
      } catch { /* poll silently */ }
    }, 800);
  };
  const handleSync = async () => {
    setIngestStatus('running');
    setIngestProgress(null);
    setIngestError('');
    stopPoll();
    try {
      const res = await cdssApi.triggerIngest();
      startIngestPoll(res.data.jobId);
    } catch (err: any) {
      setIngestError(err?.response?.data?.detail || err?.message || 'Unknown error');
      setIngestStatus('error');
    }
  };
  const handleUploadGuideline = async (file: File) => {
    setIngestStatus('running');
    setIngestProgress(null);
    setIngestError('');
    stopPoll();
    try {
      const res = await cdssApi.triggerIngest(file);
      startIngestPoll(res.data.jobId);
    } catch (err: any) {
      setIngestError(err?.response?.data?.detail || err?.message || 'Upload failed');
      setIngestStatus('error');
    }
  };
  useEffect(() => () => stopPoll(), []);

  return (
    <div className="tenant-login">
      <div aria-hidden="true" className="blob tenant-blob-a" />
      <div aria-hidden="true" className="blob tenant-blob-b" />

      <div className="glass tenant-card">
        <a href="/" className="tenant-logo">
          <picture>
            <source srcSet="/umoya-logo-light.webp" type="image/webp" />
            <img src="/umoya-logo-light.png" alt="Umoya" />
          </picture>
        </a>

        <div className="tenant-heading">
          <h1>Find your clinic</h1>
          <p>Search your clinic, then continue to its Umoya workspace.</p>
        </div>

        <div className="tenant-search">
          <Search size={18} />
          <input
            type="text"
            placeholder="Clinic name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>

        {status === 'idle' && query.trim().length > 0 && query.trim().length < MIN_QUERY_LENGTH && (
          <p className="tenant-hint">Type at least {MIN_QUERY_LENGTH} letters to search.</p>
        )}

        {status === 'idle' && query.trim().length === 0 && recent && (
          <div className="tenant-rows">
            <span className="tenant-section-label">Recently used</span>
            <button type="button" className="tenant-row" onClick={() => handleSelect(recent.slug, recent.name)}>
              <span className="tenant-row-name">{recent.name}</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}

        {status === 'loading' && (
          <div className="tenant-rows">
            <div className="tenant-skeleton-row" />
            <div className="tenant-skeleton-row" />
            <div className="tenant-skeleton-row" />
          </div>
        )}

        {status === 'results' && (
          <div className="tenant-rows">
            {results.map((tenant) => (
              <button key={tenant.id} type="button" className="tenant-row" onClick={() => handleSelect(tenant.slug, tenant.name)}>
                <span className="tenant-row-name">{tenant.name}</span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        )}

        {status === 'empty' && (
          <p className="tenant-empty">No clinic by that name. Check the spelling or ask your administrator.</p>
        )}

        {status === 'error' && (
          <div className="tenant-error">
            <p>We couldn't load clinics.</p>
            <button type="button" className="tenant-error-retry" onClick={() => runSearch(query.trim())}>
              Try again
            </button>
            <div className="tenant-manual">
              <label htmlFor="manual-clinic-address">Or enter your clinic's web address directly</label>
              <div className="tenant-manual-row">
                <input
                  id="manual-clinic-address"
                  type="text"
                  placeholder="yourclinic.umoyahealth.co.zw"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                />
                <button type="button" onClick={handleManualGo}>Go</button>
              </div>
            </div>
          </div>
        )}

        <p className="tenant-footer-link">
          Not on Umoya yet?{' '}
          <a href="/#access" onClick={(e) => { e.preventDefault(); navigate('/#access'); }}>Request access</a>
        </p>
      </div>

      {isSuperAdmin && (
        <div className="tenant-admin-tools">
          {showAdminTools ? (
            <CDSSIngestPanel status={ingestStatus} progress={ingestProgress} error={ingestError} onSync={handleSync} onUpload={handleUploadGuideline} />
          ) : (
            <button type="button" className="tenant-admin-toggle" onClick={() => setShowAdminTools(true)}>
              Admin tools
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default TenantDirectory;
