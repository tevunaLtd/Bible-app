import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../contexts/AuthContext";
import ShemaBrand from "../components/ShemaBrand";

const input = "w-full rounded-lg border border-[#39424F] bg-[#151922] px-4 py-3 font-sans text-sm text-[#F3F5F8] placeholder-[#667386] outline-none transition focus:border-[#8BD6E8]";
const ORGANISATION_TYPES = [["denomination", "Denomination"], ["church_network", "Church network"], ["ministry_organisation", "Ministry organisation"], ["christian_fellowship", "Christian fellowship"], ["missionary_organisation", "Missionary organisation"], ["other", "Other"]];
const CURRENCIES = [["NGN", "Naira (NGN)"], ["USD", "US Dollars (USD)"], ["GBP", "Pounds Sterling (GBP)"]];
const SETUP_OPTIONS = [
  { id: "register_church", title: "Register a Church", description: "For an independent church with one or multiple branches.", icon: "♧", items: ["Independent church", "Single or multiple branches", "Central church administration", "Members and ministry operations"] },
  { id: "register_organisation", title: "Register an Organisation", description: "For denominations, ministry networks and organisations overseeing multiple churches.", icon: "⌘", items: ["Multiple churches", "Denominational structures", "Central oversight", "Consolidated reporting"] },
];

export default function SetupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { profile, refreshProfile, loadWorkspaceContext } = useAuth();
  const [stage, setStage] = useState("select");
  const [setupType, setSetupType] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState("");
  const [locationsLoading, setLocationsLoading] = useState(true);
  const [regionsLoading, setRegionsLoading] = useState(false);
  const [countryOptions, setCountryOptions] = useState([]);
  const [regions, setRegions] = useState([]);
  const [organisationName, setOrganisationName] = useState("");
  const [organisationType, setOrganisationType] = useState("denomination");
  const [churchName, setChurchName] = useState("");
  const [churchStructure, setChurchStructure] = useState("single");
  const [mainBranchName, setMainBranchName] = useState("Main Branch");
  const [officialEmail, setOfficialEmail] = useState("");
  const [officialPhone, setOfficialPhone] = useState("");
  const [country, setCountry] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const selectedCountry = useMemo(() => countryOptions.find((item) => item.name === country), [countryOptions, country]);
  const isChurch = setupType === "register_church";
  const regionRequired = regions.length > 0;
  const returnPath = profile?.workspace_type === "organisation" ? "/organisation" : "/voice";
  const returnLabel = profile?.workspace_type === "organisation" ? "Back to Organisation dashboard" : "Back to Voice dashboard";

  useEffect(() => {
    let alive = true;
    Promise.all([supabase.onboarding.current(), supabase.locations.list()]).then(([onboardingResult, locationsResult]) => {
      if (!alive) return;
      const data = onboardingResult.data;
      const entitled = (data?.products || []).some((item) => item.product_code === "church_management" && item.status === "active");
      const existingTenant = Boolean(profile?.org_id || profile?.church_id);
      if (onboardingResult.error && !existingTenant) setError(onboardingResult.error.message);
      setCanManage(entitled || existingTenant);
      setVoiceOnly(!entitled && !existingTenant);
      setCountryOptions(locationsResult.data?.country_options || (locationsResult.data?.countries || []).map((name) => ({ name, code: "" })));
      setLocationsLoading(false);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [profile?.church_id, profile?.org_id]);

  useEffect(() => {
    if (searchParams.get("mode") === "church" && canManage) {
      setSetupType("register_church");
      setStage("details");
    }
  }, [canManage, searchParams]);

  async function chooseCountry(value) {
    const option = countryOptions.find((item) => item.name === value);
    setCountry(value); setCountryCode(option?.code || ""); setRegion(""); setRegions([]);
    if (option?.currency && CURRENCIES.some(([code]) => code === option.currency)) setCurrency(option.currency);
    if (option?.timezone) setTimezone(option.timezone);
    if (!value) return;
    setRegionsLoading(true);
    const result = await supabase.locations.list({ country: value });
    setRegions(result.data?.regions || []); setRegionsLoading(false);
  }

  async function activateChurchManagement() {
    setError(""); setActivating(true);
    const result = await supabase.onboarding.savePurposes(["use_voice", "use_church_management"]);
    if (result.error) setError(result.error.message); else { setVoiceOnly(false); setCanManage(true); }
    setActivating(false);
  }

  async function submitSetup(event) {
    event.preventDefault(); setError("");
    const primaryName = (isChurch ? churchName : organisationName).trim();
    if (!primaryName) { setError(isChurch ? "Enter your church name." : "Enter your organisation name."); return; }
    if (!country || !countryCode) { setError("Select a country from the list so its ISO country code can be saved."); return; }
    if (!city.trim()) { setError("Enter the headquarters city or town."); return; }
    if (regionRequired && !region.trim()) { setError("Select the state or region for this country."); return; }
    setSaving(true);
    const result = await supabase.onboarding.createTenant({ organisation_name: isChurch ? "" : organisationName.trim(), organisation_type: isChurch ? "church" : organisationType, church_name: isChurch ? churchName.trim() : "", church_structure: isChurch ? churchStructure : undefined, main_branch_name: isChurch && churchStructure === "multiple" ? mainBranchName.trim() : "Main Branch", official_email: officialEmail.trim(), official_phone: officialPhone.trim(), country_code: countryCode, country: country.trim(), region: region.trim(), city: city.trim(), address: address.trim(), postal_code: postalCode.trim(), billing_currency: currency.toUpperCase(), timezone });
    if (result.error) { setError(result.error.message); setSaving(false); return; }
    await refreshProfile();
    await loadWorkspaceContext(result.data?.workspace_id || (isChurch ? `church:${result.data?.church_id}` : `organisation:${result.data?.organisation_id}`));
    setSaving(false);
    navigate(isChurch ? "/church" : "/organisation", { replace: true });
  }

  function beginSetup(type) { setSetupType(type); setStage("details"); setError(""); }

  if (loading) return <div className="min-h-screen bg-[#07131F] p-10 text-[#B9C9D7]">Preparing your Shema workspace…</div>;
  if (voiceOnly || !canManage) return <div className="min-h-screen bg-[#07131F] px-4 py-8 text-[#F3F5F8] sm:px-8"><div className="mx-auto max-w-3xl rounded-2xl border border-[#29445A] bg-[#0A1927] p-8 shadow-2xl sm:p-12"><ShemaBrand size="sm" /><p className="mt-12 font-sans text-xs uppercase tracking-[0.2em] text-[#8BD6E8]">Shema Voice</p><h1 className="mt-3 text-3xl font-semibold">Your Voice workspace is ready</h1><p className="mt-3 max-w-xl font-sans text-sm leading-6 text-[#A3AFBF]">You can use Shema Voice on its own. If you also manage a church or ministry, activate Church Management here and create its workspace without making another account.</p>{error && <p className="mt-5 rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 font-sans text-sm text-red-200">{error}</p>}<div className="mt-8 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => navigate(returnPath, { replace: true })} className="rounded-lg border border-[#3C566D] px-6 py-3 font-sans text-sm font-semibold text-[#D8E4EC]">← {returnLabel}</button><button type="button" onClick={activateChurchManagement} disabled={activating} className="rounded-lg bg-[#8BD6E8] px-6 py-3 font-sans text-sm font-semibold text-[#151922] disabled:opacity-60">{activating ? "Activating…" : "Add Church Management →"}</button></div><p className="mt-5 font-sans text-xs leading-5 text-[#7F96A8]">After activation, you will choose Register a Church or Register an Organisation. Once completed, both workspaces will be available from the workspace switcher.</p></div></div>;

  return (
    <div className="min-h-screen bg-[#07131F] px-4 py-8 text-[#F3F5F8] sm:px-8">
      <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-[#29445A] bg-[#0A1927] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#29445A] px-6 py-5 sm:px-8">
          <ShemaBrand size="sm" />
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigate(returnPath)} className="font-sans text-xs text-[#8BD6E8] hover:text-white">
              ← {returnLabel}
            </button>
            <span className="hidden font-sans text-[11px] uppercase tracking-[0.18em] text-[#A3AFBF] sm:inline">Shema Church Management</span>
          </div>
        </div>
        <div className="h-1 bg-[#29445A]"><div className={`h-full bg-[#13D9EA] transition-all ${stage === "select" ? "w-1/2" : "w-full"}`} /></div>

        {stage === "select" ? (
          <section className="p-6 sm:p-10">
            <p className="font-sans text-xs uppercase tracking-[0.2em] text-[#13D9EA]">Step 1 of 2 · Ministry structure</p>
            <h1 className="mt-4 text-3xl font-semibold">Let&apos;s set up your ministry</h1>
            <p className="mt-3 font-sans text-sm text-[#A3AFBF]">Choose the structure that best represents your ministry.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {SETUP_OPTIONS.map((option) => (
                <article key={option.id} className="rounded-xl border border-[#38536A] bg-[#163545] p-5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#1D4A5B] text-2xl text-[#13D9EA]">{option.icon}</div>
                  <h2 className="mt-5 text-xl font-semibold">{option.title}</h2>
                  <p className="mt-3 min-h-12 font-sans text-sm leading-6 text-[#B9C9D7]">{option.description}</p>
                  <div className="my-5 border-t border-[#38536A]" />
                  <ul className="space-y-3 font-sans text-xs text-[#D6E1E9]">
                    {option.items.map((item) => <li key={item}><span className="mr-2 text-[#13D9EA]">✓</span>{item}</li>)}
                  </ul>
                  <button type="button" onClick={() => beginSetup(option.id)} className="mt-6 w-full rounded-lg bg-[#13D9EA] px-4 py-3 font-sans text-sm font-semibold text-[#06202A]">
                    Set up {option.id === "register_church" ? "church" : "organisation"}
                  </button>
                </article>
              ))}
            </div>
            <p className="mt-6 text-center font-sans text-xs text-[#A3AFBF]">You can add more churches and organisations later, subject to your permissions and subscription.</p>
          </section>
        ) : (
          <form onSubmit={submitSetup} className="mx-auto max-w-3xl space-y-5 p-6 sm:p-10">
            <div>
              <p className="font-sans text-xs uppercase tracking-[0.2em] text-[#13D9EA]">Step 2 of 2 · {isChurch ? "Church details" : "Organisation details"}</p>
              <h1 className="mt-2 text-3xl font-semibold">Complete your {isChurch ? "church" : "organisation"} setup</h1>
              <p className="mt-2 font-sans text-sm text-[#A3AFBF]">Ministry information stays separate from your personal account details.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="font-sans text-sm sm:col-span-2"><span>{isChurch ? "Church name" : "Organisation name"} *</span><input className={`${input} mt-2`} value={isChurch ? churchName : organisationName} onChange={(event) => isChurch ? setChurchName(event.target.value) : setOrganisationName(event.target.value)} required placeholder={isChurch ? "Grace Community Church" : "Kingdom Ministries Network"} /></label>
              {!isChurch && <label className="font-sans text-sm"><span>Organisation type *</span><select className={`${input} mt-2`} value={organisationType} onChange={(event) => setOrganisationType(event.target.value)} required>{ORGANISATION_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>}
              {isChurch && <fieldset className="font-sans text-sm"><legend>Church structure *</legend><div className="mt-2 flex gap-2"><label className="flex flex-1 items-center gap-2 rounded-lg border border-[#39424F] bg-[#151922] px-3 py-3"><input type="radio" checked={churchStructure === "single"} onChange={() => setChurchStructure("single")} />Single location</label><label className="flex flex-1 items-center gap-2 rounded-lg border border-[#39424F] bg-[#151922] px-3 py-3"><input type="radio" checked={churchStructure === "multiple"} onChange={() => setChurchStructure("multiple")} />Multiple branches</label></div></fieldset>}
              {isChurch && churchStructure === "multiple" && <label className="font-sans text-sm"><span>Headquarters / main branch *</span><input className={`${input} mt-2`} value={mainBranchName} onChange={(event) => setMainBranchName(event.target.value)} required /></label>}
              <label className="font-sans text-sm"><span>Official email <em className="text-[#8BA1B2]">(optional)</em></span><input type="email" className={`${input} mt-2`} value={officialEmail} onChange={(event) => setOfficialEmail(event.target.value)} placeholder="office@yourministry.org" /></label>
              <label className="font-sans text-sm"><span>Official phone <em className="text-[#8BA1B2]">(optional)</em></span><input type="tel" className={`${input} mt-2`} value={officialPhone} onChange={(event) => setOfficialPhone(event.target.value)} placeholder="International format" /></label>
              <label className="font-sans text-sm"><span>Country *</span><select className={`${input} mt-2`} value={country} onChange={(event) => chooseCountry(event.target.value)} disabled={locationsLoading} required><option value="">{locationsLoading ? "Loading countries…" : "Select country"}</option>{countryOptions.map((item) => <option key={`${item.code}-${item.name}`} value={item.name}>{item.name}{item.code ? ` (${item.code})` : ""}</option>)}</select></label>
              <label className="font-sans text-sm"><span>State / region {regionRequired ? "*" : ""}</span>{regions.length ? <select className={`${input} mt-2`} value={region} onChange={(event) => setRegion(event.target.value)} disabled={!country || regionsLoading} required={regionRequired}><option value="">{regionsLoading ? "Loading regions…" : "Select state or region"}</option>{regions.map((item) => <option key={item} value={item}>{item}</option>)}</select> : <input className={`${input} mt-2`} value={region} onChange={(event) => setRegion(event.target.value)} disabled={!country} placeholder={country ? "Enter state / region if applicable" : "Choose country first"} />}</label>
              <label className="font-sans text-sm"><span>City / town *</span><input className={`${input} mt-2`} value={city} onChange={(event) => setCity(event.target.value)} required placeholder="Enter city or town" /></label>
              <label className="font-sans text-sm"><span>Postal code <em className="text-[#8BA1B2]">(optional)</em></span><input className={`${input} mt-2`} value={postalCode} onChange={(event) => setPostalCode(event.target.value)} placeholder="Postal code" /></label>
              <label className="font-sans text-sm sm:col-span-2"><span>Street address <em className="text-[#8BA1B2]">(optional)</em></span><input className={`${input} mt-2`} value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Ministry address" /></label>
              <label className="font-sans text-sm"><span>Default currency *</span><select className={`${input} mt-2`} value={currency} onChange={(event) => setCurrency(event.target.value)} required>{CURRENCIES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
              <label className="font-sans text-sm"><span>Default time zone *</span><input className={`${input} mt-2`} value={timezone} onChange={(event) => setTimezone(event.target.value)} required placeholder="Africa/Lagos" /></label>
            </div>
            {selectedCountry && <p className="rounded-lg border border-[#29445A] bg-[#102231] px-4 py-3 text-xs text-[#AFC2D0]">Using ISO country code <span className="font-semibold text-[#8BD6E8]">{countryCode}</span>. Currency and time zone were suggested from the selected country and can be edited.</p>}
            {error && <p className="rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 font-sans text-sm text-red-200">{error}</p>}
            <div className="flex flex-wrap gap-3 border-t border-[#29445A] pt-5">
              <button type="button" onClick={() => setStage("select")} className="rounded-lg border border-[#39424F] px-5 py-3 font-sans text-sm text-[#A3AFBF]">← Back</button>
              <button type="button" onClick={() => navigate(returnPath)} className="rounded-lg border border-[#39424F] px-5 py-3 font-sans text-sm text-[#A3AFBF]">{returnLabel}</button>
              <button type="submit" disabled={saving} className="ml-auto rounded-lg bg-[#13D9EA] px-6 py-3 font-sans text-sm font-semibold text-[#06202A] disabled:opacity-60">{saving ? "Creating workspace…" : "Create workspace →"}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
