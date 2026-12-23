import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';
import { Customer } from '../types';

type TrafficGender = 'male' | 'female' | 'other' | 'unknown';
type TrafficAgeRange = '13-17' | '18-24' | '25-34' | '35-44' | '45-54' | '55+' | 'unknown';
type DeviceType = 'mobile' | 'tablet' | 'desktop';

interface GeoInfo {
  country_code: string;
  country_name: string;
  region: string | null;
  city: string | null;
  timezone: string;
  country_source: 'ip_geo' | 'timezone_fallback' | 'unknown';
}

interface DemographicInfo {
  gender: TrafficGender;
  age_range: TrafficAgeRange;
  demographic_source: 'utm' | 'customer_profile' | 'unknown';
}

const VISITOR_STORAGE_KEY = 'shorttail_visitor_uid';
const SESSION_STORAGE_KEY = 'shorttail_traffic_session';
const GEO_CACHE_KEY = 'shorttail_geo_cache';
const SESSION_IDLE_MS = 30 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30 * 1000;

interface StoredSessionState {
  sessionId: string;
  startedAtMs: number;
  lastActivityMs: number;
  activeMs: number;
  pageViews: number;
  visitedPaths: string[];
}

let initialized = false;
let rpcUnavailable = false;
let sessionState: StoredSessionState | null = null;
let visibleSinceMs: number | null = null;
let currentViewMode = 'store';
let currentCustomerId: string | null = null;
let currentDemographics: DemographicInfo = {
  gender: 'unknown',
  age_range: 'unknown',
  demographic_source: 'unknown',
};
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

function generateUuid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.trim()) return existing;
    const created = generateUuid();
    localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return generateUuid();
  }
}

function getCurrentPath(): string {
  try {
    return `${window.location.pathname}${window.location.search}` || '/';
  } catch {
    return '/';
  }
}

function loadOrCreateSession(): StoredSessionState {
  const now = Date.now();
  const initialPath = getCurrentPath();
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredSessionState;
      if (parsed?.sessionId && now - (parsed.lastActivityMs || 0) < SESSION_IDLE_MS) {
        const updatedPaths = Array.isArray(parsed.visitedPaths) ? [...parsed.visitedPaths] : [];
        if (updatedPaths[updatedPaths.length - 1] !== initialPath && updatedPaths.length < 50) {
          updatedPaths.push(initialPath);
        }
        return {
          sessionId: parsed.sessionId,
          startedAtMs: parsed.startedAtMs || now,
          lastActivityMs: now,
          activeMs: parsed.activeMs || 0,
          pageViews: Math.max(1, parsed.pageViews || 1),
          visitedPaths: updatedPaths.length > 0 ? updatedPaths : [initialPath],
        };
      }
    }
  } catch {
    // ignore storage failures
  }

  return {
    sessionId: generateUuid(),
    startedAtMs: now,
    lastActivityMs: now,
    activeMs: 0,
    pageViews: 1,
    visitedPaths: [initialPath],
  };
}

function persistSessionState(state: StoredSessionState) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors silently
  }
}

function getDeviceType(): DeviceType {
  try {
    const ua = navigator.userAgent || '';
    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
      return 'tablet';
    }
    if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
      return 'mobile';
    }
  } catch {
    // ignore
  }
  return 'desktop';
}

function getBrowserName(): string {
  try {
    const ua = navigator.userAgent || '';
    if (/Edg\//i.test(ua)) return 'Edge';
    if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
    if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
    if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Chrome';
    if (/Firefox\//i.test(ua)) return 'Firefox';
    if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) return 'Safari';
  } catch {
    // ignore
  }
  return 'Other';
}

function getOsName(): string {
  try {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
    if (/Linux/i.test(ua)) return 'Linux';
  } catch {
    // ignore
  }
  return 'Other';
}

function getTimezoneAndLocale(): { timezone: string; locale: string } {
  let timezone = 'UTC';
  let locale = 'en-US';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    // ignore
  }
  try {
    locale = navigator.language || 'en-US';
  } catch {
    // ignore
  }
  return { timezone, locale };
}

function inferCountryFromTimezone(timezone: string, locale: string): GeoInfo {
  const tzMap: Record<string, { code: string; name: string }> = {
    'Asia/Jakarta': { code: 'ID', name: 'Indonesia' },
    'Asia/Makassar': { code: 'ID', name: 'Indonesia' },
    'Asia/Jayapura': { code: 'ID', name: 'Indonesia' },
    'Asia/Pontianak': { code: 'ID', name: 'Indonesia' },
    'Asia/Singapore': { code: 'SG', name: 'Singapore' },
    'Asia/Kuala_Lumpur': { code: 'MY', name: 'Malaysia' },
    'Asia/Bangkok': { code: 'TH', name: 'Thailand' },
    'Asia/Manila': { code: 'PH', name: 'Philippines' },
    'Asia/Tokyo': { code: 'JP', name: 'Japan' },
    'Asia/Seoul': { code: 'KR', name: 'South Korea' },
    'Australia/Sydney': { code: 'AU', name: 'Australia' },
    'Australia/Melbourne': { code: 'AU', name: 'Australia' },
    'Europe/London': { code: 'GB', name: 'United Kingdom' },
    'America/New_York': { code: 'US', name: 'United States' },
    'America/Los_Angeles': { code: 'US', name: 'United States' },
  };

  if (tzMap[timezone]) {
    return {
      country_code: tzMap[timezone].code,
      country_name: tzMap[timezone].name,
      region: null,
      city: null,
      timezone,
      country_source: 'timezone_fallback',
    };
  }

  const localeParts = locale.split('-');
  if (localeParts.length > 1 && localeParts[1].length === 2) {
    const code = localeParts[1].toUpperCase();
    return {
      country_code: code,
      country_name: code,
      region: null,
      city: null,
      timezone,
      country_source: 'timezone_fallback',
    };
  }

  return {
    country_code: 'UNKNOWN',
    country_name: 'Unknown',
    region: null,
    city: null,
    timezone,
    country_source: 'unknown',
  };
}

async function fetchWithTimeout(url: string, timeoutMs = 3000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function resolveGeoInfo(): Promise<GeoInfo> {
  const { timezone, locale } = getTimezoneAndLocale();

  try {
    const cached = sessionStorage.getItem(GEO_CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as GeoInfo;
      if (parsed?.country_code && parsed.country_code !== 'UNKNOWN') {
        return parsed;
      }
    }
  } catch {
    // ignore
  }

  try {
    const res = await fetchWithTimeout('https://ipwho.is/?fields=success,country,country_code,region,city,timezone');
    if (res.ok) {
      const data = await res.json();
      if (data?.success && data?.country_code) {
        const geo: GeoInfo = {
          country_code: String(data.country_code).toUpperCase(),
          country_name: String(data.country || data.country_code),
          region: data.region ? String(data.region) : null,
          city: data.city ? String(data.city) : null,
          timezone: data.timezone?.id ? String(data.timezone.id) : timezone,
          country_source: 'ip_geo',
        };
        try {
          sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(geo));
        } catch {
          // ignore
        }
        return geo;
      }
    }
  } catch {
    // try secondary geo lookup
  }

  try {
    const res = await fetchWithTimeout('https://ipapi.co/json/');
    if (res.ok) {
      const data = await res.json();
      if (data?.country_code) {
        const geo: GeoInfo = {
          country_code: String(data.country_code).toUpperCase(),
          country_name: String(data.country_name || data.country_code),
          region: data.region ? String(data.region) : null,
          city: data.city ? String(data.city) : null,
          timezone: data.timezone ? String(data.timezone) : timezone,
          country_source: 'ip_geo',
        };
        try {
          sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify(geo));
        } catch {
          // ignore
        }
        return geo;
      }
    }
  } catch {
    // fall back cleanly
  }

  return inferCountryFromTimezone(timezone, locale);
}

function normalizeGender(raw: unknown): TrafficGender {
  if (typeof raw !== 'string') return 'unknown';
  const val = raw.trim().toLowerCase();
  if (['male', 'm', 'man', 'pria', 'laki-laki', 'l'].includes(val)) return 'male';
  if (['female', 'f', 'woman', 'wanita', 'perempuan', 'p'].includes(val)) return 'female';
  if (['other', 'non-binary', 'nonbinary'].includes(val)) return 'other';
  return 'unknown';
}

function normalizeAgeRange(raw: unknown): TrafficAgeRange {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 13 && raw <= 17) return '13-17';
    if (raw >= 18 && raw <= 24) return '18-24';
    if (raw >= 25 && raw <= 34) return '25-34';
    if (raw >= 35 && raw <= 44) return '35-44';
    if (raw >= 45 && raw <= 54) return '45-54';
    if (raw >= 55 && raw <= 120) return '55+';
    return 'unknown';
  }
  if (typeof raw !== 'string') return 'unknown';
  const val = raw.trim();
  if (['13-17', '18-24', '25-34', '35-44', '45-54', '55+'].includes(val)) {
    return val as TrafficAgeRange;
  }
  const num = Number(val);
  if (!Number.isNaN(num) && val !== '') {
    return normalizeAgeRange(num);
  }
  return 'unknown';
}

function extractUrlDemographics(): DemographicInfo {
  try {
    const params = new URLSearchParams(window.location.search);
    const genderParam = params.get('utm_gender') || params.get('gender');
    const ageParam = params.get('utm_age') || params.get('age_range') || params.get('age');
    const gender = normalizeGender(genderParam);
    const age_range = normalizeAgeRange(ageParam);

    if (gender !== 'unknown' || age_range !== 'unknown') {
      return {
        gender,
        age_range,
        demographic_source: 'utm',
      };
    }
  } catch {
    // ignore
  }
  return {
    gender: 'unknown',
    age_range: 'unknown',
    demographic_source: 'unknown',
  };
}

function extractCustomerDemographics(customer: Customer | null): DemographicInfo {
  if (!customer) {
    return { gender: 'unknown', age_range: 'unknown', demographic_source: 'unknown' };
  }
  const raw = customer as Customer & Record<string, unknown>;
  const gender = normalizeGender(raw.gender || raw.sex || raw.jenis_kelamin);

  let ageInput: unknown = raw.age_range || raw.age || raw.usia;
  if (!ageInput && typeof raw.birth_year === 'number') {
    ageInput = new Date().getFullYear() - raw.birth_year;
  }
  const age_range = normalizeAgeRange(ageInput);

  if (gender !== 'unknown' || age_range !== 'unknown') {
    return {
      gender,
      age_range,
      demographic_source: 'customer_profile',
    };
  }
  return { gender: 'unknown', age_range: 'unknown', demographic_source: 'unknown' };
}

function computeTimingMetrics(): { durationSeconds: number; activeSeconds: number } {
  if (!sessionState) return { durationSeconds: 0, activeSeconds: 0 };
  const now = Date.now();
  const liveActiveMs =
    visibleSinceMs !== null ? sessionState.activeMs + Math.max(0, now - visibleSinceMs) : sessionState.activeMs;
  const durationSeconds = Math.max(0, Math.round((now - sessionState.startedAtMs) / 1000));
  const activeSeconds = Math.max(0, Math.round(liveActiveMs / 1000));
  return { durationSeconds, activeSeconds };
}

function flushActiveWindow() {
  if (!sessionState || visibleSinceMs === null) return;
  const now = Date.now();
  sessionState.activeMs += Math.max(0, now - visibleSinceMs);
  sessionState.lastActivityMs = now;
  visibleSinceMs = document.visibilityState === 'visible' ? now : null;
  persistSessionState(sessionState);
}

function checkMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return;
  if (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    (error.message && error.message.toLowerCase().includes('could not find the function'))
  ) {
    rpcUnavailable = true;
  }
}

async function sendInitialSession(geo: GeoInfo) {
  if (rpcUnavailable || !sessionState) return;
  const visitorId = getOrCreateVisitorId();
  const { locale } = getTimezoneAndLocale();
  const params = (() => {
    try {
      return new URLSearchParams(window.location.search);
    } catch {
      return new URLSearchParams();
    }
  })();

  try {
    const { error } = await supabase.rpc('track_traffic_session', {
      p_session_id: sessionState.sessionId,
      p_visitor_id: visitorId,
      p_customer_id: currentCustomerId,
      p_entry_path: sessionState.visitedPaths[0] || getCurrentPath(),
      p_view_mode: currentViewMode,
      p_country_code: geo.country_code,
      p_country_name: geo.country_name,
      p_region: geo.region,
      p_city: geo.city,
      p_timezone: geo.timezone,
      p_locale: locale,
      p_country_source: geo.country_source,
      p_gender: currentDemographics.gender,
      p_age_range: currentDemographics.age_range,
      p_demographic_source: currentDemographics.demographic_source,
      p_device_type: getDeviceType(),
      p_browser: getBrowserName(),
      p_os: getOsName(),
      p_referrer: typeof document !== 'undefined' && document.referrer ? document.referrer : null,
      p_utm_source: params.get('utm_source'),
      p_utm_medium: params.get('utm_medium'),
      p_utm_campaign: params.get('utm_campaign'),
    });
    checkMissingRpc(error);
  } catch {
    // stay strictly silent on network/adblock errors
  }
}

function sendHeartbeat(isEnd = false, useKeepalive = false) {
  if (rpcUnavailable || !sessionState) return;
  flushActiveWindow();
  const { durationSeconds, activeSeconds } = computeTimingMetrics();

  const payload = {
    p_session_id: sessionState.sessionId,
    p_duration_seconds: durationSeconds,
    p_active_seconds: activeSeconds,
    p_last_path: getCurrentPath(),
    p_view_mode: currentViewMode,
    p_page_views: sessionState.pageViews,
    p_visited_paths: sessionState.visitedPaths,
    p_customer_id: currentCustomerId,
    p_gender: currentDemographics.gender !== 'unknown' ? currentDemographics.gender : null,
    p_age_range: currentDemographics.age_range !== 'unknown' ? currentDemographics.age_range : null,
    p_demographic_source:
      currentDemographics.demographic_source !== 'unknown' ? currentDemographics.demographic_source : null,
    p_is_end: isEnd,
  };

  if (useKeepalive && typeof fetch === 'function') {
    try {
      void fetch(`${SUPABASE_URL}/rest/v1/rpc/track_traffic_heartbeat`, {
        method: 'POST',
        keepalive: true,
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {
      // ignore silently
    }
    return;
  }

  void (async () => {
    try {
      const { error } = await supabase.rpc('track_traffic_heartbeat', payload);
      checkMissingRpc(error);
    } catch {
      // ignore silently
    }
  })();
}

export function initSilentTrafficTracker(initialViewMode = 'store', customer: Customer | null = null) {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  currentViewMode = initialViewMode;
  sessionState = loadOrCreateSession();
  visibleSinceMs = document.visibilityState === 'visible' ? Date.now() : null;
  persistSessionState(sessionState);

  if (customer) {
    currentCustomerId = customer.id || customer.phone || null;
  }

  const urlDemo = extractUrlDemographics();
  const custDemo = extractCustomerDemographics(customer);
  currentDemographics =
    urlDemo.demographic_source !== 'unknown'
      ? urlDemo
      : custDemo;

  // 1. Register initial session immediately using fast timezone fallback, then enrich with IP geolocation
  const { timezone, locale } = getTimezoneAndLocale();
  const quickGeo = inferCountryFromTimezone(timezone, locale);
  void sendInitialSession(quickGeo).then(async () => {
    const exactGeo = await resolveGeoInfo();
    if (exactGeo.country_source === 'ip_geo') {
      await sendInitialSession(exactGeo);
    }
  });

  // 2. Track active foreground visibility & flush duration reliably on tab switch / close
  const handleVisibilityChange = () => {
    if (!sessionState) return;
    if (document.visibilityState === 'hidden') {
      sendHeartbeat(false, true);
    } else {
      visibleSinceMs = Date.now();
    }
  };

  const handlePageExit = () => {
    sendHeartbeat(true, true);
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageExit);
  window.addEventListener('beforeunload', handlePageExit);

  heartbeatTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      sendHeartbeat(false, false);
    }
  }, HEARTBEAT_INTERVAL_MS);

  // Unused timer reference cleanup only if needed in future SPA teardown
  void heartbeatTimer;
}

export function trackTrafficViewChange(viewMode: string) {
  currentViewMode = viewMode;
  if (!initialized || !sessionState) return;
  const path = getCurrentPath();
  sessionState.pageViews += 1;
  sessionState.lastActivityMs = Date.now();
  if (sessionState.visitedPaths[sessionState.visitedPaths.length - 1] !== path && sessionState.visitedPaths.length < 50) {
    sessionState.visitedPaths.push(path);
  }
  persistSessionState(sessionState);
  sendHeartbeat(false, false);
}

export function updateTrafficCustomerContext(customer: Customer | null) {
  currentCustomerId = customer?.id || customer?.phone || null;
  const custDemo = extractCustomerDemographics(customer);
  if (custDemo.demographic_source !== 'unknown') {
    currentDemographics = custDemo;
  }
  if (initialized) {
    sendHeartbeat(false, false);
  }
}
