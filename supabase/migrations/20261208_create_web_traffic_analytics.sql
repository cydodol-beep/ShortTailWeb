-- ==============================================================================
-- Migration: Create Web Traffic & Visitor Analytics Table + RPCs + Summary Views
-- Purpose: Silently track hourly, daily, monthly visitors, country, gender,
--          age range, and session duration from the web app into Supabase.
-- Date: 2026-12-08
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Primary Traffic Sessions Table
CREATE TABLE IF NOT EXISTS public.web_traffic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE,
  visitor_id TEXT NOT NULL,
  customer_id TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  active_seconds INTEGER NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
  entry_path TEXT NOT NULL DEFAULT '/',
  last_path TEXT NOT NULL DEFAULT '/',
  view_mode TEXT NOT NULL DEFAULT 'store',
  page_views INTEGER NOT NULL DEFAULT 1 CHECK (page_views >= 1),
  visited_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  country_code TEXT NOT NULL DEFAULT 'UNKNOWN',
  country_name TEXT NOT NULL DEFAULT 'Unknown',
  region TEXT,
  city TEXT,
  timezone TEXT,
  locale TEXT,
  country_source TEXT NOT NULL DEFAULT 'unknown',
  gender TEXT NOT NULL DEFAULT 'unknown' CHECK (gender IN ('male', 'female', 'other', 'unknown')),
  age_range TEXT NOT NULL DEFAULT 'unknown' CHECK (age_range IN ('13-17', '18-24', '25-34', '35-44', '45-54', '55+', 'unknown')),
  demographic_source TEXT NOT NULL DEFAULT 'unknown',
  device_type TEXT NOT NULL DEFAULT 'desktop' CHECK (device_type IN ('mobile', 'tablet', 'desktop')),
  browser TEXT,
  os TEXT,
  referrer TEXT,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.web_traffic_sessions IS 'Silent background visitor analytics tracking hourly/daily/monthly traffic, country, gender, age range, and time spent.';

-- 2. Performance Indexes for Time-Series & Demographic Queries
CREATE INDEX IF NOT EXISTS idx_web_traffic_started_at
  ON public.web_traffic_sessions (started_at DESC);

CREATE INDEX IF NOT EXISTS idx_web_traffic_visitor_id
  ON public.web_traffic_sessions (visitor_id);

CREATE INDEX IF NOT EXISTS idx_web_traffic_country_code
  ON public.web_traffic_sessions (country_code, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_web_traffic_gender
  ON public.web_traffic_sessions (gender);

CREATE INDEX IF NOT EXISTS idx_web_traffic_age_range
  ON public.web_traffic_sessions (age_range);

-- 3. Row Level Security (Write-Only for Public Anon via RPC; Read via Admin / Service Role)
ALTER TABLE public.web_traffic_sessions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'web_traffic_sessions'
      AND policyname = 'Allow anonymous session insert'
  ) THEN
    CREATE POLICY "Allow anonymous session insert"
      ON public.web_traffic_sessions
      FOR INSERT
      TO anon, authenticated
      WITH CHECK (
        session_id IS NOT NULL
        AND length(trim(session_id)) > 0
        AND visitor_id IS NOT NULL
        AND length(trim(visitor_id)) > 0
      );
  END IF;
END $$;

-- 4. RPC: Upsert Initial Session Metadata (Called silently on app load)
CREATE OR REPLACE FUNCTION public.track_traffic_session(
  p_session_id TEXT,
  p_visitor_id TEXT,
  p_customer_id TEXT DEFAULT NULL,
  p_entry_path TEXT DEFAULT '/',
  p_view_mode TEXT DEFAULT 'store',
  p_country_code TEXT DEFAULT 'UNKNOWN',
  p_country_name TEXT DEFAULT 'Unknown',
  p_region TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_timezone TEXT DEFAULT NULL,
  p_locale TEXT DEFAULT NULL,
  p_country_source TEXT DEFAULT 'unknown',
  p_gender TEXT DEFAULT 'unknown',
  p_age_range TEXT DEFAULT 'unknown',
  p_demographic_source TEXT DEFAULT 'unknown',
  p_device_type TEXT DEFAULT 'desktop',
  p_browser TEXT DEFAULT NULL,
  p_os TEXT DEFAULT NULL,
  p_referrer TEXT DEFAULT NULL,
  p_utm_source TEXT DEFAULT NULL,
  p_utm_medium TEXT DEFAULT NULL,
  p_utm_campaign TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gender TEXT;
  v_age_range TEXT;
  v_device TEXT;
BEGIN
  v_gender := CASE
    WHEN lower(coalesce(p_gender, '')) IN ('male', 'female', 'other') THEN lower(p_gender)
    ELSE 'unknown'
  END;

  v_age_range := CASE
    WHEN p_age_range IN ('13-17', '18-24', '25-34', '35-44', '45-54', '55+') THEN p_age_range
    ELSE 'unknown'
  END;

  v_device := CASE
    WHEN lower(coalesce(p_device_type, '')) IN ('mobile', 'tablet', 'desktop') THEN lower(p_device_type)
    ELSE 'desktop'
  END;

  INSERT INTO public.web_traffic_sessions (
    session_id,
    visitor_id,
    customer_id,
    entry_path,
    last_path,
    view_mode,
    visited_paths,
    country_code,
    country_name,
    region,
    city,
    timezone,
    locale,
    country_source,
    gender,
    age_range,
    demographic_source,
    device_type,
    browser,
    os,
    referrer,
    utm_source,
    utm_medium,
    utm_campaign
  )
  VALUES (
    p_session_id,
    p_visitor_id,
    p_customer_id,
    coalesce(nullif(p_entry_path, ''), '/'),
    coalesce(nullif(p_entry_path, ''), '/'),
    coalesce(nullif(p_view_mode, ''), 'store'),
    jsonb_build_array(coalesce(nullif(p_entry_path, ''), '/')),
    coalesce(nullif(upper(p_country_code), ''), 'UNKNOWN'),
    coalesce(nullif(p_country_name, ''), 'Unknown'),
    p_region,
    p_city,
    p_timezone,
    p_locale,
    coalesce(nullif(p_country_source, ''), 'unknown'),
    v_gender,
    v_age_range,
    coalesce(nullif(p_demographic_source, ''), 'unknown'),
    v_device,
    p_browser,
    p_os,
    p_referrer,
    p_utm_source,
    p_utm_medium,
    p_utm_campaign
  )
  ON CONFLICT (session_id) DO UPDATE SET
    last_seen_at = NOW(),
    updated_at = NOW(),
    customer_id = COALESCE(EXCLUDED.customer_id, public.web_traffic_sessions.customer_id),
    country_code = CASE
      WHEN public.web_traffic_sessions.country_code = 'UNKNOWN' AND EXCLUDED.country_code <> 'UNKNOWN'
        THEN EXCLUDED.country_code
      WHEN public.web_traffic_sessions.country_source <> 'ip_geo' AND EXCLUDED.country_source = 'ip_geo'
        THEN EXCLUDED.country_code
      ELSE public.web_traffic_sessions.country_code
    END,
    country_name = CASE
      WHEN public.web_traffic_sessions.country_code = 'UNKNOWN' AND EXCLUDED.country_code <> 'UNKNOWN'
        THEN EXCLUDED.country_name
      WHEN public.web_traffic_sessions.country_source <> 'ip_geo' AND EXCLUDED.country_source = 'ip_geo'
        THEN EXCLUDED.country_name
      ELSE public.web_traffic_sessions.country_name
    END,
    region = COALESCE(EXCLUDED.region, public.web_traffic_sessions.region),
    city = COALESCE(EXCLUDED.city, public.web_traffic_sessions.city),
    country_source = CASE
      WHEN EXCLUDED.country_source = 'ip_geo' THEN 'ip_geo'
      ELSE public.web_traffic_sessions.country_source
    END,
    gender = CASE
      WHEN public.web_traffic_sessions.gender = 'unknown' AND EXCLUDED.gender <> 'unknown'
        THEN EXCLUDED.gender
      ELSE public.web_traffic_sessions.gender
    END,
    age_range = CASE
      WHEN public.web_traffic_sessions.age_range = 'unknown' AND EXCLUDED.age_range <> 'unknown'
        THEN EXCLUDED.age_range
      ELSE public.web_traffic_sessions.age_range
    END,
    demographic_source = CASE
      WHEN public.web_traffic_sessions.demographic_source = 'unknown' AND EXCLUDED.demographic_source <> 'unknown'
        THEN EXCLUDED.demographic_source
      ELSE public.web_traffic_sessions.demographic_source
    END;
END;
$$;

-- 5. RPC: Update Duration, Active Time, Page Views & Exit Timestamp
CREATE OR REPLACE FUNCTION public.track_traffic_heartbeat(
  p_session_id TEXT,
  p_duration_seconds INTEGER DEFAULT 0,
  p_active_seconds INTEGER DEFAULT 0,
  p_last_path TEXT DEFAULT NULL,
  p_view_mode TEXT DEFAULT NULL,
  p_page_views INTEGER DEFAULT 1,
  p_visited_paths JSONB DEFAULT NULL,
  p_customer_id TEXT DEFAULT NULL,
  p_gender TEXT DEFAULT NULL,
  p_age_range TEXT DEFAULT NULL,
  p_demographic_source TEXT DEFAULT NULL,
  p_is_end BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gender TEXT;
  v_age_range TEXT;
BEGIN
  v_gender := CASE
    WHEN lower(coalesce(p_gender, '')) IN ('male', 'female', 'other') THEN lower(p_gender)
    ELSE NULL
  END;

  v_age_range := CASE
    WHEN p_age_range IN ('13-17', '18-24', '25-34', '35-44', '45-54', '55+') THEN p_age_range
    ELSE NULL
  END;

  UPDATE public.web_traffic_sessions
  SET
    last_seen_at = NOW(),
    updated_at = NOW(),
    ended_at = CASE WHEN p_is_end THEN NOW() ELSE ended_at END,
    duration_seconds = GREATEST(duration_seconds, COALESCE(p_duration_seconds, 0)),
    active_seconds = GREATEST(active_seconds, COALESCE(p_active_seconds, 0)),
    last_path = COALESCE(NULLIF(p_last_path, ''), last_path),
    view_mode = COALESCE(NULLIF(p_view_mode, ''), view_mode),
    page_views = GREATEST(page_views, COALESCE(p_page_views, 1)),
    visited_paths = CASE
      WHEN p_visited_paths IS NOT NULL AND jsonb_typeof(p_visited_paths) = 'array'
        THEN p_visited_paths
      ELSE visited_paths
    END,
    customer_id = COALESCE(NULLIF(p_customer_id, ''), customer_id),
    gender = COALESCE(v_gender, gender),
    age_range = COALESCE(v_age_range, age_range),
    demographic_source = COALESCE(NULLIF(p_demographic_source, ''), demographic_source)
  WHERE session_id = p_session_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.track_traffic_session(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION public.track_traffic_heartbeat(
  TEXT, INTEGER, INTEGER, TEXT, TEXT, INTEGER, JSONB, TEXT, TEXT, TEXT, TEXT, BOOLEAN
) TO anon, authenticated;

-- 6. Ready-to-Use Analytics Summary Views (WIB / Asia/Jakarta Timezone)

-- 6a. Hourly Visitors
CREATE OR REPLACE VIEW public.v_traffic_hourly AS
SELECT
  date_trunc('hour', started_at AT TIME ZONE 'Asia/Jakarta') AS hour_wib,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY 1
ORDER BY 1 DESC;

-- 6b. Daily Visitors
CREATE OR REPLACE VIEW public.v_traffic_daily AS
SELECT
  (started_at AT TIME ZONE 'Asia/Jakarta')::date AS date_wib,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY 1
ORDER BY 1 DESC;

-- 6c. Monthly Visitors
CREATE OR REPLACE VIEW public.v_traffic_monthly AS
SELECT
  date_trunc('month', started_at AT TIME ZONE 'Asia/Jakarta')::date AS month_wib,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY 1
ORDER BY 1 DESC;

-- 6d. Visitors by Country
CREATE OR REPLACE VIEW public.v_traffic_by_country AS
SELECT
  country_code,
  country_name,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY country_code, country_name
ORDER BY unique_visitors DESC, total_sessions DESC;

-- 6e. Visitors by Gender
CREATE OR REPLACE VIEW public.v_traffic_by_gender AS
SELECT
  gender,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY gender
ORDER BY unique_visitors DESC;

-- 6f. Visitors by Age Range
CREATE OR REPLACE VIEW public.v_traffic_by_age_range AS
SELECT
  age_range,
  COUNT(*) AS total_sessions,
  COUNT(DISTINCT visitor_id) AS unique_visitors,
  ROUND(AVG(duration_seconds), 1) AS avg_duration_seconds,
  ROUND(AVG(active_seconds), 1) AS avg_active_seconds
FROM public.web_traffic_sessions
GROUP BY age_range
ORDER BY age_range ASC;
