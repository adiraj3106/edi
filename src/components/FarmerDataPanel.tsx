import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Database, Image as ImageIcon, LoaderCircle, Search, ShieldAlert, UsersRound } from 'lucide-react';
import type { AgriGuardClaim } from '../types';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const PAGE_SIZE = 25;

type PmfbyRecord = {
  id: number;
  year: number;
  season: string;
  scheme: string;
  state_name: string;
  district_name: string;
  farmer_count: number;
  loanee: number;
  non_loanee: number;
  area_insured: number;
  sum_insured: number;
  gross_premium: number;
  male: number | null;
  female: number | null;
  transgender: number | null;
};

type PmfbyResponse = {
  source: {
    dataset: string;
    agency: string;
    url: string;
    retrieved_at: string;
    granularity: string;
    coverage_years: number[];
    states: string[];
    seasons: string[];
    schemes: string[];
    farmer_count_note: string;
  };
  total: number;
  summary: {
    district_records: number;
    reported_farmer_count_total: number;
    loanee_applications_total: number;
    non_loanee_applications_total: number;
    area_insured_thousand_hectares: number;
    sum_insured_lakh: number;
    gross_premium_lakh: number;
    top_districts: Array<{ district: string; reported_farmer_count: number }>;
  };
  records: PmfbyRecord[];
};

type CropImageExample = {
  crop: string;
  status: string;
  condition: string;
  confidence: number;
  reference_label: string;
  prediction_correct: boolean;
  image_name: string;
};

type CropImageResponse = { examples: CropImageExample[]; metrics?: { source?: string } };
type FarmerGroup = { id: string; name: string; district: string; acres: number; claims: AgriGuardClaim[]; avgRisk: number };

const countFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const decimalFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const percentFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

function formatCount(value: number) { return countFormat.format(value || 0); }
function formatLakh(value: number) { return `₹${decimalFormat.format(value || 0)} lakh`; }

export function FarmerDataPanel({ claims, onOpenClaim }: { claims: AgriGuardClaim[]; onOpenClaim: (claimId: string) => void }) {
  const [view, setView] = useState<'public' | 'synthetic'>('public');
  const [response, setResponse] = useState<PmfbyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stateFilter, setStateFilter] = useState('Maharashtra');
  const [yearFilter, setYearFilter] = useState('2022');
  const [seasonFilter, setSeasonFilter] = useState('All');
  const [schemeFilter, setSchemeFilter] = useState('PMFBY');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(page * PAGE_SIZE), limit: String(PAGE_SIZE) });
    if (stateFilter !== 'All') params.set('state', stateFilter);
    if (yearFilter !== 'All') params.set('year', yearFilter);
    if (seasonFilter !== 'All') params.set('season', seasonFilter);
    if (schemeFilter !== 'All') params.set('scheme', schemeFilter);
    if (search.trim()) params.set('search', search.trim());
    setLoading(true);
    fetch(`${API_BASE_URL}/public-data/pmfby/districts?${params.toString()}`, { signal: controller.signal })
      .then(async (result) => {
        const body = await result.json();
        if (!result.ok) throw new Error(body.detail || `Could not load PMFBY district data (${result.status}).`);
        return body as PmfbyResponse;
      })
      .then((body) => { setResponse(body); setError(''); })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load public PMFBY data.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [stateFilter, yearFilter, seasonFilter, schemeFilter, search, page]);

  const farmers = useMemo<FarmerGroup[]>(() => {
    const groups = new Map<string, AgriGuardClaim[]>();
    for (const claim of claims) {
      const id = claim.metadata.farmerId;
      groups.set(id, [...(groups.get(id) ?? []), claim]);
    }
    return [...groups].map(([id, groupClaims]) => {
      const first = groupClaims[0];
      return {
        id,
        name: first.metadata.farmerName,
        district: first.metadata.parcel.district,
        acres: first.metadata.parcel.insuredAcres,
        claims: groupClaims.sort((a, b) => b.riskScore.composite - a.riskScore.composite),
        avgRisk: groupClaims.reduce((sum, claim) => sum + claim.riskScore.composite, 0) / groupClaims.length,
      };
    }).sort((a, b) => {
      const aHasRiceMaizeImage = a.claims.some((claim) => claim.modelScores?.cv != null && ['rice', 'maize'].includes(claim.metadata.cropType.toLowerCase()));
      const bHasRiceMaizeImage = b.claims.some((claim) => claim.modelScores?.cv != null && ['rice', 'maize'].includes(claim.metadata.cropType.toLowerCase()));
      return Number(bHasRiceMaizeImage) - Number(aHasRiceMaizeImage) || b.claims.length - a.claims.length || a.name.localeCompare(b.name);
    });
  }, [claims]);

  return (
    <main className="flex-1 overflow-y-auto bg-app-canvas p-5 sm:p-7">
      <div className="mx-auto max-w-[1500px] space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-app-safe">Farmer data sources</p>
            <h2 className="mt-2 font-heading text-[28px] font-semibold tracking-tight text-app-ink">Public statistics & demo records</h2>
            <p className="mt-1.5 max-w-3xl text-sm text-app-muted">Explore public PMFBY district aggregates separately from the synthetic farmer and claim portfolio.</p>
          </div>
          <div className="flex rounded-xl border border-app-line bg-app-panel p-1 shadow-sm" role="tablist" aria-label="Farmer data source">
            <button type="button" role="tab" aria-selected={view === 'public'} onClick={() => setView('public')} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${view === 'public' ? 'bg-app-primary-fill text-white' : 'text-app-muted hover:bg-app-panel-soft hover:text-app-ink'}`}><Database size={14} />Public PMFBY</button>
            <button type="button" role="tab" aria-selected={view === 'synthetic'} onClick={() => setView('synthetic')} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${view === 'synthetic' ? 'bg-app-primary-fill text-white' : 'text-app-muted hover:bg-app-panel-soft hover:text-app-ink'}`}><UsersRound size={14} />Synthetic demo</button>
          </div>
        </header>

        {view === 'public' ? (
          <PublicPmfbyView response={response} loading={loading} error={error} stateFilter={stateFilter} setStateFilter={(value) => { setStateFilter(value); setPage(0); }} yearFilter={yearFilter} setYearFilter={(value) => { setYearFilter(value); setPage(0); }} seasonFilter={seasonFilter} setSeasonFilter={(value) => { setSeasonFilter(value); setPage(0); }} schemeFilter={schemeFilter} setSchemeFilter={(value) => { setSchemeFilter(value); setPage(0); }} search={search} setSearch={(value) => { setSearch(value); setPage(0); }} page={page} setPage={setPage} />
        ) : (
          <SyntheticFarmersView farmers={farmers} claimsCount={claims.length} onOpenClaim={onOpenClaim} />
        )}
      </div>
    </main>
  );
}

function PublicPmfbyView({ response, loading, error, stateFilter, setStateFilter, yearFilter, setYearFilter, seasonFilter, setSeasonFilter, schemeFilter, setSchemeFilter, search, setSearch, page, setPage }: {
  response: PmfbyResponse | null; loading: boolean; error: string;
  stateFilter: string; setStateFilter: (value: string) => void; yearFilter: string; setYearFilter: (value: string) => void;
  seasonFilter: string; setSeasonFilter: (value: string) => void; schemeFilter: string; setSchemeFilter: (value: string) => void;
  search: string; setSearch: (value: string) => void; page: number; setPage: (value: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil((response?.total ?? 0) / PAGE_SIZE));
  return <>
    <section className="rounded-2xl border border-app-safe/30 bg-app-safe-soft/40 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <Database size={18} className="mt-0.5 shrink-0 text-app-safe" />
        <div className="space-y-1 text-xs leading-5 text-app-muted">
          <p><strong className="text-app-ink">Real public data:</strong> {response?.source.agency ?? 'Ministry of Agriculture & Farmers Welfare'} PMFBY district-level seasonal records, covering 2018–2022. These are aggregate statistics, not named or individually identifiable farmers.</p>
          <p>{response?.source.farmer_count_note ?? 'Source farmer counts are shown as reported; records are not deduplicated people.'} Crop photographs below come from a separate ICAR image archive and are not linked to these districts or farmer counts.</p>
        </div>
      </div>
    </section>

    <section className="rounded-2xl border border-app-line bg-app-panel p-4 sm:p-5 shadow-sm">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="space-y-1 text-[10px] font-semibold uppercase tracking-wide text-app-muted"><span>State</span><select value={stateFilter} onChange={(event) => setStateFilter(event.target.value)} className="block w-full rounded-lg border border-app-line bg-app-canvas px-3 py-2 text-xs font-medium normal-case tracking-normal text-app-ink"><option value="All">All India</option>{response?.source.states.map((state) => <option key={state}>{state}</option>)}</select></label>
        <label className="space-y-1 text-[10px] font-semibold uppercase tracking-wide text-app-muted"><span>Year</span><select value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} className="block w-full rounded-lg border border-app-line bg-app-canvas px-3 py-2 text-xs font-medium normal-case tracking-normal text-app-ink"><option value="All">All years</option>{response?.source.coverage_years.slice().sort((a, b) => b - a).map((year) => <option key={year}>{year}</option>)}</select></label>
        <label className="space-y-1 text-[10px] font-semibold uppercase tracking-wide text-app-muted"><span>Season</span><select value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)} className="block w-full rounded-lg border border-app-line bg-app-canvas px-3 py-2 text-xs font-medium normal-case tracking-normal text-app-ink"><option value="All">All seasons</option>{response?.source.seasons.map((season) => <option key={season}>{season}</option>)}</select></label>
        <label className="space-y-1 text-[10px] font-semibold uppercase tracking-wide text-app-muted"><span>Scheme</span><select value={schemeFilter} onChange={(event) => setSchemeFilter(event.target.value)} className="block w-full rounded-lg border border-app-line bg-app-canvas px-3 py-2 text-xs font-medium normal-case tracking-normal text-app-ink"><option value="All">All schemes</option>{response?.source.schemes.map((scheme) => <option key={scheme}>{scheme}</option>)}</select></label>
        <label className="space-y-1 text-[10px] font-semibold uppercase tracking-wide text-app-muted"><span>Find district</span><span className="relative block"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search district or state" className="w-full rounded-lg border border-app-line bg-app-canvas py-2 pl-9 pr-3 text-xs font-medium normal-case tracking-normal text-app-ink placeholder:text-app-subtle" /></span></label>
      </div>
    </section>

    {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-app-review/30 bg-app-panel p-4 text-xs text-app-muted"><AlertCircle size={16} className="mt-0.5 shrink-0 text-app-review" /><p><strong className="text-app-ink">Public PMFBY statistics are unavailable.</strong><br />{error}</p></div>}
    {loading && !response && <div className="flex items-center gap-2 rounded-xl border border-app-line bg-app-panel p-5 text-xs text-app-muted"><LoaderCircle size={15} className="animate-spin" />Loading official district records…</div>}

    {response && <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Public PMFBY summary">
        <Metric label="District-season records" value={formatCount(response.summary.district_records)} note="Current filter" />
        <Metric label="Reported farmer count" value={formatCount(response.summary.reported_farmer_count_total)} note="Raw source total; not unique people" />
        <Metric label="Area insured" value={`${decimalFormat.format(response.summary.area_insured_thousand_hectares)}k ha`} note="Thousand hectares, as sourced" />
        <Metric label="Sum insured" value={formatLakh(response.summary.sum_insured_lakh)} note="Source unit: lakh" />
        <Metric label="Gross premium" value={formatLakh(response.summary.gross_premium_lakh)} note="Source unit: lakh" />
      </section>

      <section className="overflow-hidden rounded-2xl border border-app-line bg-app-panel shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-app-line px-4 py-3 sm:px-5">
          <div><h3 className="font-heading text-sm font-semibold text-app-ink">District records</h3><p className="mt-0.5 text-[10px] text-app-muted">{response.total.toLocaleString('en-IN')} rows match the filters</p></div>
          <a href={response.source.url} target="_blank" rel="noreferrer" className="text-[10px] font-semibold text-app-primary underline-offset-2 hover:underline">Source: PMFBY dashboard ↗</a>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1120px] w-full border-collapse text-left text-xs">
            <thead className="bg-app-canvas text-[9px] uppercase tracking-wide text-app-muted"><tr>{['Year / season','State / district','Scheme','Farmer count¹','Loanee apps','Non-loanee apps','Area (000 ha)','Sum insured (₹ L)','Premium (₹ L)','Female %²'].map((title) => <th key={title} className="px-3 py-3 font-semibold">{title}</th>)}</tr></thead>
            <tbody>{response.records.map((record) => <tr key={`${record.id}-${record.scheme}-${record.season}`} className="border-t border-app-line/70 hover:bg-app-canvas/70">
              <td className="px-3 py-3"><span className="font-mono font-semibold text-app-ink">{record.year}</span><span className="ml-1.5 text-app-muted">{record.season}</span></td>
              <td className="px-3 py-3"><span className="block font-semibold text-app-ink">{record.district_name}</span><span className="text-[10px] text-app-muted">{record.state_name}</span></td>
              <td className="px-3 py-3 text-app-muted">{record.scheme}</td>
              <td className="px-3 py-3 font-mono font-semibold text-app-ink">{formatCount(record.farmer_count)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{formatCount(record.loanee)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{formatCount(record.non_loanee)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{decimalFormat.format(record.area_insured || 0)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{decimalFormat.format(record.sum_insured || 0)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{decimalFormat.format(record.gross_premium || 0)}</td>
              <td className="px-3 py-3 font-mono text-app-muted">{record.female == null ? '—' : `${percentFormat.format(record.female)}%`}</td>
            </tr>)}</tbody>
          </table>
          {response.records.length === 0 && !loading && <p className="px-4 py-8 text-center text-xs text-app-muted">No district rows match these filters.</p>}
        </div>
        <div className="flex items-center justify-between border-t border-app-line px-4 py-3 text-[10px] text-app-muted">
          <span>Page {page + 1} of {totalPages}</span>
          <div className="flex gap-2"><button type="button" disabled={page === 0 || loading} onClick={() => setPage(page - 1)} className="flex items-center gap-1 rounded-lg border border-app-line px-2.5 py-1.5 disabled:opacity-40"><ChevronLeft size={13} />Previous</button><button type="button" disabled={page + 1 >= totalPages || loading} onClick={() => setPage(page + 1)} className="flex items-center gap-1 rounded-lg border border-app-line px-2.5 py-1.5 disabled:opacity-40">Next<ChevronRight size={13} /></button></div>
        </div>
      </section>

      <CropReferenceGallery />
      <p className="text-[10px] leading-4 text-app-muted">¹ The source codebook describes the `farmer_count` unit inconsistently. The dashboard displays the raw field and does not interpret it as a count of unique people. ² Gender figures are source-reported percentages for each district-season row. Snapshot retrieved {response.source.retrieved_at}; source coverage is {response.source.coverage_years[0]}–{response.source.coverage_years.at(-1)}.</p>
    </>}
  </>;
}

function CropReferenceGallery() {
  const [items, setItems] = useState<CropImageExample[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/cv-health/demo`, { signal: controller.signal })
      .then(async (result) => {
        const body = await result.json();
        if (!result.ok) throw new Error(body.detail || 'The image archive is not prepared.');
        return body as CropImageResponse;
      })
      .then((body) => setItems(body.examples.slice(0, 6)))
      .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load crop reference images.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  return <section className="space-y-3 rounded-2xl border border-app-line bg-app-panel p-4 sm:p-5 shadow-sm">
    <div className="flex items-start gap-3"><ImageIcon size={17} className="mt-0.5 text-app-primary" /><div><h3 className="font-heading text-sm font-semibold text-app-ink">Crop image references</h3><p className="mt-1 max-w-3xl text-[10px] leading-4 text-app-muted">Rice and maize images from the separate ICAR crop-health archive. They are authentic dataset images, but the PMFBY aggregate file contains no image links, so these are not matched to real farmers or districts.</p></div></div>
    {loading && <p className="flex items-center gap-2 text-xs text-app-muted"><LoaderCircle size={14} className="animate-spin" />Loading ICAR image references…</p>}
    {error && !loading && <p className="rounded-lg bg-app-canvas p-3 text-xs text-app-muted">Image references are unavailable: {error}</p>}
    {items.length > 0 && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <article key={item.image_name} className="overflow-hidden rounded-xl border border-app-line bg-app-canvas">
      <img src={`${API_BASE_URL}/cv-health/demo/images/${encodeURIComponent(item.image_name)}`} alt={`${item.crop} ${item.condition} crop dataset image`} loading="lazy" className="aspect-[16/10] w-full object-cover" />
      <div className="space-y-1.5 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-app-ink">{item.crop} · {item.condition}</span><span className="rounded-full bg-app-panel px-2 py-0.5 text-[9px] text-app-muted">Reference</span></div><p className="text-[10px] text-app-muted">Dataset label: {item.reference_label}</p><p className="text-[10px] text-app-muted">Classifier confidence: {percentFormat.format(item.confidence * 100)}%{item.prediction_correct ? ' · matched label' : ' · label differs'}</p></div>
    </article>)}</div>}
  </section>;
}

function SyntheticFarmersView({ farmers, claimsCount, onOpenClaim }: { farmers: FarmerGroup[]; claimsCount: number; onOpenClaim: (claimId: string) => void }) {
  const [search, setSearch] = useState('');
  const filtered = farmers.filter((farmer) => `${farmer.name} ${farmer.id} ${farmer.district}`.toLowerCase().includes(search.toLowerCase())).slice(0, 24);
  const farmersWithImages = farmers.filter((farmer) => farmer.claims.some((claim) => claim.modelScores?.cv != null)).length;
  return <>
    <section className="rounded-2xl border border-app-review/30 bg-app-review-soft/40 p-4 sm:p-5">
      <div className="flex items-start gap-3"><UsersRound size={18} className="mt-0.5 shrink-0 text-app-review" /><div className="space-y-1 text-xs leading-5 text-app-muted"><p><strong className="text-app-ink">Synthetic demo portfolio:</strong> these farmer IDs, names, claims, and risk scores come from the currently loaded AgriGuard claim dataset. The bundled showcase is synthetic and is not connected to the public PMFBY district aggregates.</p><p>Claim photos appear only where an image was supplied with the active demo portfolio; reference photos are identified separately and are not actual claim evidence.</p></div></div>
    </section>
    <section className="grid gap-3 sm:grid-cols-3">
      <Metric label="Demo farmers" value={formatCount(farmers.length)} note="Synthetic profile records" />
      <Metric label="Demo claims" value={formatCount(claimsCount)} note="Current loaded portfolio" />
      <Metric label="Farmers with CV inputs" value={formatCount(farmersWithImages)} note="At least one image-scored claim" />
    </section>
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h3 className="font-heading text-base font-semibold text-app-ink">Synthetic farmer profiles</h3><p className="mt-1 text-[11px] text-app-muted">Showing up to 24 profiles from the loaded claim dataset</p></div><label className="relative block w-full max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-app-muted" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a demo farmer" className="w-full rounded-lg border border-app-line bg-app-panel py-2 pl-9 pr-3 text-xs text-app-ink placeholder:text-app-subtle" /></label></div>
      {farmers.length === 0 && <div className="rounded-xl border border-app-line bg-app-panel p-6 text-center text-xs text-app-muted"><ShieldAlert size={18} className="mx-auto mb-2 text-app-review" />No synthetic demo claims are loaded. Load the bundled sample from Import Dataset to view farmer profiles and linked claim images.</div>}
      {farmers.length > 0 && filtered.length === 0 && <div className="rounded-xl border border-app-line bg-app-panel p-5 text-center text-xs text-app-muted">No demo farmer matches that search.</div>}
      {filtered.length > 0 && <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{filtered.map((farmer) => <article key={farmer.id} className="overflow-hidden rounded-2xl border border-app-line bg-app-panel shadow-sm">
        <div className="aspect-[16/9] bg-app-canvas">
          {(() => { const photoClaim = farmer.claims.find((claim) => claim.modelScores?.cv != null && ['rice', 'maize'].includes(claim.metadata.cropType.toLowerCase())); return photoClaim ? <ClaimImage key={photoClaim.metadata.claimId} farmerId={farmer.id} claimId={photoClaim.metadata.claimId} /> : <div className="flex h-full flex-col items-center justify-center gap-2 text-[10px] text-app-muted"><ImageIcon size={20} />No Rice/Maize claim photo attached</div>; })()}
        </div>
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-[10px] text-app-muted">{farmer.id}</p><h4 className="mt-0.5 truncate text-sm font-semibold text-app-ink">{farmer.name}</h4><p className="mt-0.5 text-[10px] text-app-muted">{farmer.district} · {farmer.acres.toLocaleString('en-IN')} acres</p></div><span className="shrink-0 rounded-full bg-app-review-soft px-2.5 py-1 text-[9px] font-semibold uppercase tracking-wide text-app-review">Synthetic</span></div>
          <div className="grid grid-cols-3 gap-2 border-y border-app-line py-2 text-center"><div><p className="text-[9px] uppercase text-app-muted">Claims</p><p className="mt-0.5 font-mono text-xs font-semibold text-app-ink">{farmer.claims.length}</p></div><div><p className="text-[9px] uppercase text-app-muted">Mean risk</p><p className="mt-0.5 font-mono text-xs font-semibold text-app-ink">{percentFormat.format(farmer.avgRisk * 100)}%</p></div><div><p className="text-[9px] uppercase text-app-muted">Crops</p><p className="mt-0.5 truncate text-[10px] font-medium text-app-ink">{[...new Set(farmer.claims.map((claim) => claim.metadata.cropType))].slice(0, 2).join(', ') || '—'}</p></div></div>
          <div className="space-y-1.5">{farmer.claims.slice(0, 2).map((claim) => <button key={claim.metadata.claimId} type="button" onClick={() => onOpenClaim(claim.metadata.claimId)} className="flex w-full items-center justify-between gap-3 rounded-lg bg-app-canvas px-2.5 py-2 text-left text-[10px] hover:bg-app-panel-soft"><span className="font-mono font-semibold text-app-ink">{claim.metadata.claimId}</span><span className="truncate text-app-muted">{claim.metadata.cropType} · {percentFormat.format(claim.riskScore.composite * 100)}% risk</span></button>)}</div>
        </div>
      </article>)}</div>}
    </section>
  </>;
}

function ClaimImage({ farmerId, claimId }: { farmerId: string; claimId: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="flex h-full flex-col items-center justify-center gap-2 text-[10px] text-app-muted"><ImageIcon size={20} />Claim image unavailable</div>;
  return <img src={`${API_BASE_URL}/farmers/${encodeURIComponent(farmerId)}/images/${encodeURIComponent(claimId)}`} alt={`Uploaded crop image for synthetic demo claim ${claimId}`} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />;
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <article className="rounded-xl border border-app-line bg-app-panel p-4 shadow-sm"><p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-app-muted">{label}</p><p className="mt-2 truncate font-heading text-xl font-semibold text-app-ink">{value}</p><p className="mt-1 text-[10px] text-app-muted">{note}</p></article>;
}
