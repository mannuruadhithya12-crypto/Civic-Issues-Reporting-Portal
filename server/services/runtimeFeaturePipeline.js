/**
 * server/services/runtimeFeaturePipeline.js
 * M10.4 Production-Compatible Runtime Feature Pipeline.
 * Exactly reproduces offline pandas/sklearn training feature definitions:
 *  - UTC ISO-Monday week binning (week_of_year 1..53, month 1..12)
 *  - Strict pre-cutoff temporal boundary (createdAt < weekStartMondayUtc)
 *  - Exact BBMP & NYC lag / rolling sums / max / growth ratios
 *  - Exact NYC SLA Python dayofweek (0=Mon..6=Sun)
 *  - Never fits encoders/scalers/calibrators during inference
 */

'use strict';

const MS_DAY = 86400 * 1000;
const MS_WEEK = 7 * MS_DAY;

const FEATURE_SCHEMAS = Object.freeze({
  'bbmp-ward-surge-v2': [
    'lag_1w', 'lag_2w', 'lag_3w', 'lag_4w',
    'roll_4w_sum', 'roll_8w_sum', 'roll_12w_sum', 'roll_4w_max',
    'growth_1w_vs_prev1w', 'ward_lag_4w_sum', 'week_of_year', 'month'
  ],
  'nyc-grid-risk-v2': [
    'lat', 'lon', 'grid_total_lag1w', 'grid_total_lag4w', 'grid_total_lag12w',
    'cat_lag1w', 'cat_lag2w', 'cat_lag4w', 'cat_roll4w_sum', 'cat_roll12w_sum',
    'cat_roll4w_max', 'recent_growth', 'week_of_year', 'month'
  ],
  'nyc-sla-72h-v2': [
    'month', 'day_of_week', 'hour_of_day'
  ]
});

function toIsoWeekMondayUtc(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${dateInput}`);
  const utcDay = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6 (matches Python .dayofweek)
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - utcDay));
  return mon;
}

function getIsoWeekAndMonth(weekMondayUtc) {
  const d = new Date(weekMondayUtc.getTime());
  // ISO week number matches pandas .dt.isocalendar().week
  const target = new Date(d.valueOf());
  const dayNum = (d.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNum + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay()) + 7) % 7);
  }
  const week_of_year = 1 + Math.ceil((firstThursday - target) / MS_WEEK);
  const month = d.getUTCMonth() + 1;
  return { week_of_year, month };
}

function bucketWeeklyCounts(dates, targetWeekMonUtc, numWeeks = 12) {
  const counts = new Array(numWeeks).fill(0);
  const targetMs = targetWeekMonUtc.getTime();
  const minMs = targetMs - numWeeks * MS_WEEK;
  for (const rawDt of dates) {
    const dt = new Date(rawDt);
    const ms = dt.getTime();
    if (Number.isNaN(ms) || ms >= targetMs || ms < minMs) continue; // Strictly pre-cutoff [t-12w, t)
    const diffWeeks = Math.floor((targetMs - 1 - ms) / MS_WEEK); // 0 => t-1w, 1 => t-2w, ...
    if (diffWeeks >= 0 && diffWeeks < numWeeks) {
      counts[diffWeeks] += 1;
    }
  }
  return counts; // index 0 = lag_1w ... index 11 = lag_12w
}

function buildBbmpWeeklyFeatures({ ward, category, cutoffDate, pairEventDates = [], wardAllCatDates = [] }) {
  const weekMon = toIsoWeekMondayUtc(cutoffDate);
  const catBuckets = bucketWeeklyCounts(pairEventDates, weekMon, 12);
  const wardBuckets = bucketWeeklyCounts(wardAllCatDates, weekMon, 4);

  const lag_1w = catBuckets[0];
  const lag_2w = catBuckets[1];
  const lag_3w = catBuckets[2];
  const lag_4w = catBuckets[3];
  const roll_4w_sum = catBuckets.slice(0, 4).reduce((a, b) => a + b, 0);
  const roll_8w_sum = catBuckets.slice(0, 8).reduce((a, b) => a + b, 0);
  const roll_12w_sum = catBuckets.reduce((a, b) => a + b, 0);
  const roll_4w_max = Math.max(...catBuckets.slice(0, 4));
  const growth_1w_vs_prev1w = lag_2w > 0 ? Number((lag_1w / lag_2w).toFixed(4)) : Number(lag_1w);
  const ward_lag_4w_sum = wardBuckets.slice(0, 4).reduce((a, b) => a + b, 0);
  const { week_of_year, month } = getIsoWeekAndMonth(weekMon);

  return {
    ward,
    category,
    week_start: weekMon.toISOString().slice(0, 10),
    lag_1w,
    lag_2w,
    lag_3w,
    lag_4w,
    roll_4w_sum,
    roll_8w_sum,
    roll_12w_sum,
    roll_4w_max,
    growth_1w_vs_prev1w,
    ward_lag_4w_sum,
    week_of_year,
    month
  };
}

function buildNycGridWeeklyFeatures({ lat, lon, borough, category, cutoffDate, catEventDates = [], gridAllCatDates = [] }) {
  const weekMon = toIsoWeekMondayUtc(cutoffDate);
  const catB = bucketWeeklyCounts(catEventDates, weekMon, 12);
  const gridB = bucketWeeklyCounts(gridAllCatDates, weekMon, 12);

  const cat_lag1w = catB[0];
  const cat_lag2w = catB[1];
  const cat_lag4w = catB[3];
  const cat_roll4w_sum = catB.slice(0, 4).reduce((a, b) => a + b, 0);
  const cat_roll12w_sum = catB.reduce((a, b) => a + b, 0);
  const cat_roll4w_max = Math.max(...catB.slice(0, 4));
  const grid_total_lag1w = gridB[0];
  const grid_total_lag4w = gridB.slice(0, 4).reduce((a, b) => a + b, 0);
  const grid_total_lag12w = gridB.reduce((a, b) => a + b, 0);
  const recent_growth = cat_lag2w > 0 ? Number((cat_lag1w / cat_lag2w).toFixed(4)) : Number(cat_lag1w);
  const { week_of_year, month } = getIsoWeekAndMonth(weekMon);

  return {
    lat,
    lon,
    borough,
    category,
    week_start: weekMon.toISOString().slice(0, 10),
    grid_total_lag1w,
    grid_total_lag4w,
    grid_total_lag12w,
    cat_lag1w,
    cat_lag2w,
    cat_lag4w,
    cat_roll4w_sum,
    cat_roll12w_sum,
    cat_roll4w_max,
    recent_growth,
    week_of_year,
    month
  };
}

function buildNycSlaFeatures({ category, agency, borough, location_type, createdDate }) {
  const d = new Date(createdDate);
  if (Number.isNaN(d.getTime())) throw new Error('Invalid createdDate');
  return {
    category,
    agency,
    borough,
    location_type,
    month: d.getUTCMonth() + 1,
    day_of_week: (d.getUTCDay() + 6) % 7, // Python Monday=0..Sunday=6
    hour_of_day: d.getUTCHours()
  };
}

/**
 * Validates numeric feature schemas and strict bounds before sending to Python inference.
 */
function validateFeaturePayload(modelId, features = {}) {
  const required = FEATURE_SCHEMAS[modelId];
  if (!required) return { valid: true, errors: [] };

  const errors = [];
  for (const key of required) {
    if (features[key] === undefined || features[key] === null) {
      errors.push(`Missing required feature '${key}' for schema ${modelId}`);
      continue;
    }
    if (typeof features[key] !== 'number' || !Number.isFinite(features[key])) {
      errors.push(`Feature '${key}' must be a finite number`);
      continue;
    }
    if (key === 'month' && (features[key] < 1 || features[key] > 12)) errors.push('month must be 1..12');
    if (key === 'week_of_year' && (features[key] < 1 || features[key] > 53)) errors.push('week_of_year must be 1..53');
    if (key === 'day_of_week' && (features[key] < 0 || features[key] > 6)) errors.push('day_of_week must be 0..6');
    if (key === 'hour_of_day' && (features[key] < 0 || features[key] > 23)) errors.push('hour_of_day must be 0..23');
    if (!['lat', 'lon', 'growth_1w_vs_prev1w', 'recent_growth'].includes(key) && features[key] < 0) {
      errors.push(`Feature '${key}' cannot be negative`);
    }
  }
  return {
    valid: errors.length === 0,
    status: errors.length === 0 ? 'VALID' : 'FEATURE_SCHEMA_MISMATCH',
    errors
  };
}

module.exports = {
  FEATURE_SCHEMAS,
  toIsoWeekMondayUtc,
  getIsoWeekAndMonth,
  bucketWeeklyCounts,
  buildBbmpWeeklyFeatures,
  buildNycGridWeeklyFeatures,
  buildNycSlaFeatures,
  validateFeaturePayload
};
