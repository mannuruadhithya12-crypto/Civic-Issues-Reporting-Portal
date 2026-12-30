// server/services/weatherService.js
// Uses Node.js native globalThis.fetch cleanly without external node-fetch dependency
// Never fabricates weather telemetry when Open-Meteo is unreachable.

let cachedWeatherData = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache

const WMO_WEATHER_MAP = {
    0: { condition: 'Clear Sky', icon: '☀️' },
    1: { condition: 'Mainly Clear', icon: '🌤️' },
    2: { condition: 'Partly Cloudy', icon: '⛅' },
    3: { condition: 'Overcast', icon: '☁️' },
    45: { condition: 'Foggy', icon: '🌫️' },
    48: { condition: 'Depositing Rime Fog', icon: '🌫️' },
    51: { condition: 'Light Drizzle', icon: '🌦️' },
    53: { condition: 'Moderate Drizzle', icon: '🌦️' },
    55: { condition: 'Dense Drizzle', icon: '🌦️' },
    61: { condition: 'Slight Rain', icon: '🌧️' },
    63: { condition: 'Moderate Rain', icon: '🌧️' },
    65: { condition: 'Heavy Rain', icon: '🌧️' },
    71: { condition: 'Slight Snow', icon: '❄️' },
    73: { condition: 'Moderate Snow', icon: '❄️' },
    75: { condition: 'Heavy Snow', icon: '❄️' },
    80: { condition: 'Slight Rain Showers', icon: '🌧️' },
    81: { condition: 'Moderate Rain Showers', icon: '🌧️' },
    82: { condition: 'Violent Rain Showers', icon: '🌧️' },
    95: { condition: 'Thunderstorm', icon: '⛈️' },
    96: { condition: 'Thunderstorm with Hail', icon: '⛈️' },
    99: { condition: 'Heavy Thunderstorm', icon: '⛈️' }
};

const getAqiCategory = (aqi) => {
    if (aqi <= 50) return 'Good';
    if (aqi <= 100) return 'Moderate';
    if (aqi <= 150) return 'Unhealthy (Sensitive Groups)';
    if (aqi <= 200) return 'Unhealthy';
    return 'Very Unhealthy';
};

const UNAVAILABLE_RESPONSE = (errorMsg) => ({
    available: false,
    status: 'UNAVAILABLE',
    source: 'Open-Meteo',
    message: errorMsg || 'Live weather data unavailable',
    temp: 'Unavailable',
    condition: 'Unavailable',
    humidity: 'Unavailable',
    wind: 'Unavailable',
    airQuality: 'Unavailable',
    rainChance: 'Unavailable',
    city: 'Bengaluru',
    updatedAt: new Date().toISOString()
});

/**
 * Fetches real-time weather & air quality data from Open-Meteo API
 * Default location: Bengaluru (12.9716, 77.5946)
 */
async function getRealTimeWeather(lat = 12.9716, lng = 77.5946) {
    const now = Date.now();
    if (cachedWeatherData && cachedWeatherData.available && (now - lastFetchTime) < CACHE_TTL_MS) {
        return cachedWeatherData;
    }

    try {
        const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&hourly=precipitation_probability`;
        const aqiUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lng}&current=us_aqi`;

        const [wRes, aRes] = await Promise.all([
            globalThis.fetch(weatherUrl, { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.json() : null).catch(() => null),
            globalThis.fetch(aqiUrl, { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.json() : null).catch(() => null)
        ]);

        if (!wRes || !wRes.current || typeof wRes.current.temperature_2m !== 'number') {
            return UNAVAILABLE_RESPONSE('Open-Meteo API unreachable or returned incomplete telemetry.');
        }

        const cur = wRes.current;
        const wmoInfo = WMO_WEATHER_MAP[cur.weather_code] || { condition: `WMO Code ${cur.weather_code}` };

        let rainChance = 'Unavailable';
        if (wRes.hourly && Array.isArray(wRes.hourly.precipitation_probability)) {
            const currentHourIndex = new Date().getHours();
            const currentProb = wRes.hourly.precipitation_probability[currentHourIndex] ?? wRes.hourly.precipitation_probability[0];
            if (typeof currentProb === 'number') {
                rainChance = `${Math.round(currentProb)}%`;
            }
        }

        let airQuality = 'Unavailable';
        if (aRes && aRes.current && typeof aRes.current.us_aqi === 'number') {
            airQuality = getAqiCategory(aRes.current.us_aqi);
        }

        cachedWeatherData = {
            available: true,
            status: 'LIVE',
            source: 'Open-Meteo',
            temp: `${Math.round(cur.temperature_2m)}°C`,
            condition: wmoInfo.condition,
            humidity: typeof cur.relative_humidity_2m === 'number' ? `${Math.round(cur.relative_humidity_2m)}%` : 'Unavailable',
            wind: typeof cur.wind_speed_10m === 'number' ? `${Math.round(cur.wind_speed_10m)} km/h` : 'Unavailable',
            airQuality,
            rainChance,
            city: 'Bengaluru',
            updatedAt: new Date().toISOString()
        };
        lastFetchTime = now;
        return cachedWeatherData;
    } catch (err) {
        return UNAVAILABLE_RESPONSE(err.message);
    }
}

module.exports = {
    getRealTimeWeather
};
