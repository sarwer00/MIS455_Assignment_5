const COUNTRY_API_BASE = "https://countries.dev";
const OPEN_METEO_BASE = "https://api.open-meteo.com/v1/forecast";
const FEATURED_CODES = ["BGD", "JPN", "CHE", "BRA", "CAN", "EGY", "AUS", "FRA", "NOR"];

const state = {
  allCountriesCache: null,
  countries: [],
  filteredCountries: [],
  activeQuery: "",
  activeRegion: "all",
  unit: "C",
  weatherCache: new Map(),
  activeModalCountry: null,
  activeModalWeather: null,
};

const els = {
  searchForm: document.getElementById("search-form"),
  countryInput: document.getElementById("country-input"),
  clearSearch: document.getElementById("clear-search"),
  quickChips: document.querySelectorAll(".chip[data-country]"),
  regionFilter: document.getElementById("region-filter"),
  resetBtn: document.getElementById("reset-btn"),
  resultsHeading: document.getElementById("results-heading"),
  resultsCount: document.getElementById("results-count"),
  statusMessage: document.getElementById("status-message"),
  countriesGrid: document.getElementById("countries-grid"),
  unitButtons: document.querySelectorAll(".unit-btn[data-unit]"),
  themeToggle: document.getElementById("theme-toggle"),
  modal: document.getElementById("weather-modal"),
  modalFlag: document.getElementById("modal-flag"),
  modalCountryName: document.getElementById("modal-country-name"),
  modalLocationSub: document.getElementById("modal-location-sub"),
  modalBody: document.getElementById("modal-body"),
  closeModal: document.getElementById("close-modal"),
};

const WMO_CODES = {
  0: { label: "Clear Sky", icon: "☀️", nightIcon: "🌙" },
  1: { label: "Mainly Clear", icon: "🌤️", nightIcon: "🌙" },
  2: { label: "Partly Cloudy", icon: "⛅", nightIcon: "☁️" },
  3: { label: "Overcast", icon: "☁️", nightIcon: "☁️" },
  45: { label: "Fog", icon: "🌫️", nightIcon: "🌫️" },
  48: { label: "Rime Fog", icon: "🌫️", nightIcon: "🌫️" },
  51: { label: "Light Drizzle", icon: "🌦️", nightIcon: "🌧️" },
  53: { label: "Moderate Drizzle", icon: "🌦️", nightIcon: "🌧️" },
  55: { label: "Dense Drizzle", icon: "🌧️", nightIcon: "🌧️" },
  56: { label: "Light Freezing Drizzle", icon: "🌧️", nightIcon: "🌧️" },
  57: { label: "Dense Freezing Drizzle", icon: "🌧️", nightIcon: "🌧️" },
  61: { label: "Slight Rain", icon: "🌦️", nightIcon: "🌧️" },
  63: { label: "Moderate Rain", icon: "🌧️", nightIcon: "🌧️" },
  65: { label: "Heavy Rain", icon: "🌧️", nightIcon: "🌧️" },
  66: { label: "Light Freezing Rain", icon: "🌨️", nightIcon: "🌨️" },
  67: { label: "Heavy Freezing Rain", icon: "🌨️", nightIcon: "🌨️" },
  71: { label: "Slight Snowfall", icon: "🌨️", nightIcon: "🌨️" },
  73: { label: "Moderate Snowfall", icon: "❄️", nightIcon: "❄️" },
  75: { label: "Heavy Snowfall", icon: "❄️", nightIcon: "❄️" },
  77: { label: "Snow Grains", icon: "❄️", nightIcon: "❄️" },
  80: { label: "Slight Rain Showers", icon: "🌦️", nightIcon: "🌧️" },
  81: { label: "Moderate Rain Showers", icon: "🌧️", nightIcon: "🌧️" },
  82: { label: "Violent Rain Showers", icon: "⛈️", nightIcon: "⛈️" },
  85: { label: "Slight Snow Showers", icon: "🌨️", nightIcon: "🌨️" },
  86: { label: "Heavy Snow Showers", icon: "❄️", nightIcon: "❄️" },
  95: { label: "Thunderstorm", icon: "⛈️", nightIcon: "⛈️" },
  96: { label: "Thunderstorm with Hail", icon: "⛈️", nightIcon: "⛈️" },
  99: { label: "Severe Thunderstorm with Hail", icon: "⛈️", nightIcon: "⛈️" },
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatNumber(num) {
  if (typeof num !== "number" || Number.isNaN(num)) return "N/A";
  return new Intl.NumberFormat("en-US").format(num);
}

function formatTemp(celsius) {
  if (typeof celsius !== "number" || Number.isNaN(celsius)) return "--";
  const value = state.unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
  return `${Math.round(value)}°${state.unit}`;
}

function getWindCompass(deg) {
  if (typeof deg !== "number") return "";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

function getWeatherMeta(code, isDay = 1) {
  const entry = WMO_CODES[code] || { label: "Variable Conditions", icon: "🌤️", nightIcon: "🌙" };
  return {
    label: entry.label,
    icon: isDay ? entry.icon : entry.nightIcon,
  };
}

function formatTime(isoString) {
  if (!isoString) return "--";
  const parts = isoString.split("T");
  return parts[1] ? parts[1].slice(0, 5) : isoString;
}

function formatDayName(dateString, index) {
  if (index === 0) return "Today";
  const date = new Date(`${dateString}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

function normalizeCountry(raw) {
  const commonName =
    typeof raw?.name === "string"
      ? raw.name
      : raw?.name?.common || "Unknown";

  const officialName =
    typeof raw?.name === "string"
      ? raw.nativeName && raw.nativeName !== raw.name
        ? `${raw.name} (${raw.nativeName})`
        : raw.demonym
          ? `${raw.name} · ${raw.demonym}`
          : raw.name
      : raw?.name?.official || commonName;

  const capital = Array.isArray(raw?.capital)
    ? raw.capital.join(", ") || "No official capital"
    : raw?.capital || "No official capital";

  let currencies = "N/A";
  if (Array.isArray(raw?.currencies) && raw.currencies.length) {
    currencies = raw.currencies
      .map((c) => `${c.name || c.code}${c.symbol ? ` (${c.symbol})` : ""}`)
      .join(", ");
  } else if (raw?.currencies && typeof raw.currencies === "object") {
    currencies = Object.entries(raw.currencies)
      .map(([code, info]) => `${info?.name || code}${info?.symbol ? ` (${info.symbol})` : ""}`)
      .join(", ");
  }

  let languages = "N/A";
  if (Array.isArray(raw?.languages) && raw.languages.length) {
    languages = raw.languages
      .slice(0, 3)
      .map((l) => l.name || l.nativeName)
      .filter(Boolean)
      .join(", ");
  } else if (raw?.languages && typeof raw.languages === "object") {
    languages = Object.values(raw.languages).slice(0, 3).join(", ");
  }

  const latlng =
    Array.isArray(raw?.capitalInfo?.latlng) && raw.capitalInfo.latlng.length === 2
      ? raw.capitalInfo.latlng
      : Array.isArray(raw?.latlng) && raw.latlng.length === 2
        ? raw.latlng
        : null;

  return {
    commonName,
    officialName,
    code2: raw?.alpha2Code || raw?.cca2 || "",
    code3: raw?.alpha3Code || raw?.cca3 || "",
    flagUrl: raw?.flags?.svg || raw?.flags?.png || "",
    flagAlt: raw?.flags?.alt || `Flag of ${commonName}`,
    capital,
    region: raw?.region || "World",
    subregion: raw?.subregion || raw?.region || "N/A",
    population: raw?.population,
    area: raw?.area,
    currencies,
    languages,
    latlng,
    timezone: Array.isArray(raw?.timezones) && raw.timezones.length ? raw.timezones[0] : "N/A",
  };
}

function showSkeletons(count = 6) {
  hideStatus();
  els.countriesGrid.innerHTML = Array.from({ length: count })
    .map(
      () => `
      <article class="skeleton-card" aria-hidden="true">
        <div class="skeleton-block sk-flag"></div>
        <div class="skeleton-block sk-line short"></div>
        <div class="skeleton-block sk-line"></div>
        <div class="skeleton-block sk-line tall"></div>
      </article>
    `
    )
    .join("");
}

function showStatus(message, isError = false) {
  els.statusMessage.textContent = message;
  els.statusMessage.classList.remove("hidden", "error");
  if (isError) {
    els.statusMessage.classList.add("error");
  }
}

function hideStatus() {
  els.statusMessage.classList.add("hidden");
  els.statusMessage.classList.remove("error");
  els.statusMessage.textContent = "";
}

function renderCountries(list) {
  state.filteredCountries = list;
  const count = list.length;
  els.resultsCount.textContent = `${count} ${count === 1 ? "country" : "countries"}`;

  if (!count) {
    els.countriesGrid.innerHTML = "";
    showStatus("No matching countries found. Try another search term or region.");
    return;
  }

  hideStatus();
  els.countriesGrid.innerHTML = list
    .map((country, idx) => {
      const population = formatNumber(country.population);
      const area = country.area ? `${formatNumber(country.area)} km²` : country.timezone;
      const areaLabel = country.area ? "Area" : "Timezone";
      const badgeCode = country.code2 || country.code3 || country.region.slice(0, 3).toUpperCase();

      return `
        <article class="country-card" data-index="${idx}">
          <div class="card-flag-wrap">
            <img class="card-flag" src="${escapeHtml(country.flagUrl)}" alt="${escapeHtml(country.flagAlt)}" loading="lazy" />
            <span class="region-badge">${escapeHtml(country.region)}</span>
          </div>

          <div class="card-body">
            <div class="card-title-row">
              <h3 class="card-title">${escapeHtml(country.commonName)}</h3>
              <span class="cca-badge">${escapeHtml(badgeCode)}</span>
            </div>
            <p class="card-official" title="${escapeHtml(country.officialName)}">${escapeHtml(country.officialName)}</p>

            <div class="card-meta-list">
              <div class="meta-item">
                <span class="meta-label">Capital</span>
                <span class="meta-value" title="${escapeHtml(country.capital)}">${escapeHtml(country.capital)}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">Population</span>
                <span class="meta-value">${escapeHtml(population)}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">${escapeHtml(areaLabel)}</span>
                <span class="meta-value" title="${escapeHtml(area)}">${escapeHtml(area)}</span>
              </div>
              <div class="meta-item">
                <span class="meta-label">Subregion</span>
                <span class="meta-value" title="${escapeHtml(country.subregion)}">${escapeHtml(country.subregion)}</span>
              </div>
            </div>

            <div class="card-extra">
              <div class="extra-row">
                <span class="extra-key">Currency</span>
                <span class="extra-val" title="${escapeHtml(country.currencies)}">${escapeHtml(country.currencies)}</span>
              </div>
              <div class="extra-row">
                <span class="extra-key">Languages</span>
                <span class="extra-val" title="${escapeHtml(country.languages)}">${escapeHtml(country.languages)}</span>
              </div>
            </div>
          </div>

          <div class="card-footer">
            <span class="weather-hint">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path>
              </svg>
              Weather Data
            </span>
            <button type="button" class="btn btn-weather" data-weather-index="${idx}">
              More Details
            </button>
          </div>
        </article>
      `;
    })
    .join("");
}

function applyRegionFilter() {
  const region = state.activeRegion;
  if (region === "all") {
    renderCountries(state.countries);
    return;
  }
  const filtered = state.countries.filter(
    (c) => c.region.toLowerCase() === region.toLowerCase()
  );
  renderCountries(filtered);
}

async function fetchFeaturedCountries() {
  state.activeQuery = "";
  els.resultsHeading.textContent = "Featured Countries";
  els.resultsCount.textContent = "Loading...";
  showSkeletons(6);

  try {
    if (!state.allCountriesCache) {
      const res = await fetch(`${COUNTRY_API_BASE}/countries`);
      if (!res.ok) throw new Error(`Country API returned status ${res.status}`);
      const rawAll = await res.json();
      state.allCountriesCache = rawAll.map(normalizeCountry);
    }

    const featured = state.allCountriesCache
      .filter((c) => FEATURED_CODES.includes(c.code3))
      .sort((a, b) => a.commonName.localeCompare(b.commonName));

    state.countries = featured;
    applyRegionFilter();
  } catch (err) {
    els.countriesGrid.innerHTML = "";
    els.resultsCount.textContent = "0 countries";
    showStatus(`Unable to load featured countries: ${err.message}`, true);
  }
}

async function searchCountries(query) {
  const trimmed = query.trim();
  if (!trimmed) {
    await fetchFeaturedCountries();
    return;
  }

  state.activeQuery = trimmed;
  els.resultsHeading.textContent = `Search Results for "${trimmed}"`;
  els.resultsCount.textContent = "Searching...";
  showSkeletons(3);

  try {
    const res = await fetch(
      `${COUNTRY_API_BASE}/name/${encodeURIComponent(trimmed)}`
    );

    if (res.status === 404) {
      state.countries = [];
      renderCountries([]);
      showStatus(`No country matched "${trimmed}". Check the spelling or try a quick suggestion above.`);
      return;
    }

    if (!res.ok) {
      throw new Error(`Country API returned status ${res.status}`);
    }

    const raw = await res.json();
    const normalized = (Array.isArray(raw) ? raw : [raw])
      .map(normalizeCountry)
      .sort((a, b) => a.commonName.localeCompare(b.commonName));

    state.countries = normalized;
    applyRegionFilter();
  } catch (err) {
    els.countriesGrid.innerHTML = "";
    els.resultsCount.textContent = "0 countries";
    showStatus(`Search failed: ${err.message}`, true);
  }
}

async function fetchRegionCountries(region) {
  els.resultsHeading.textContent = `${region} Countries`;
  els.resultsCount.textContent = "Loading...";
  showSkeletons(6);

  try {
    const res = await fetch(
      `${COUNTRY_API_BASE}/region/${encodeURIComponent(region)}`
    );
    if (!res.ok) throw new Error(`Region lookup returned status ${res.status}`);
    const raw = await res.json();
    const normalized = raw
      .map(normalizeCountry)
      .sort((a, b) => a.commonName.localeCompare(b.commonName));

    state.countries = normalized;
    renderCountries(normalized);
  } catch (err) {
    els.countriesGrid.innerHTML = "";
    els.resultsCount.textContent = "0 countries";
    showStatus(`Unable to load ${region} countries: ${err.message}`, true);
  }
}

function getCoordinates(country) {
  if (Array.isArray(country?.latlng) && country.latlng.length === 2) {
    return {
      lat: Number(country.latlng[0]),
      lon: Number(country.latlng[1]),
      source: country.capital && country.capital !== "No official capital"
        ? `${country.capital} / Country Coordinates`
        : "Country Coordinates",
    };
  }
  return null;
}

async function fetchWeather(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (state.weatherCache.has(key)) {
    return state.weatherCache.get(key);
  }

  const params = new URLSearchParams({
    latitude: lat,
    longitude: lon,
    current:
      "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m",
    daily:
      "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max",
    timezone: "auto",
    forecast_days: "5",
  });

  const res = await fetch(`${OPEN_METEO_BASE}?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Weather API responded with status ${res.status}`);
  }
  const data = await res.json();
  state.weatherCache.set(key, data);
  return data;
}

function renderWeatherModalBody(country, weather, coords) {
  const current = weather.current || {};
  const daily = weather.daily || {};
  const meta = getWeatherMeta(current.weather_code, current.is_day);
  const windDir = getWindCompass(current.wind_direction_10m);
  const todaySunrise = formatTime(daily.sunrise?.[0]);
  const todaySunset = formatTime(daily.sunset?.[0]);
  const todayUv = daily.uv_index_max?.[0] ?? "--";
  const todayRainProb = daily.precipitation_probability_max?.[0] ?? "--";

  const forecastHtml = (daily.time || [])
    .map((dateStr, i) => {
      const dayMeta = getWeatherMeta(daily.weather_code?.[i], 1);
      const maxTemp = formatTemp(daily.temperature_2m_max?.[i]);
      const minTemp = formatTemp(daily.temperature_2m_min?.[i]);
      const rainChance = daily.precipitation_probability_max?.[i] ?? 0;
      return `
        <div class="forecast-day">
          <span class="f-day-name">${escapeHtml(formatDayName(dateStr, i))}</span>
          <span class="f-day-icon" title="${escapeHtml(dayMeta.label)}">${dayMeta.icon}</span>
          <span class="f-day-temps">
            ${escapeHtml(maxTemp)} <span class="f-day-min">/ ${escapeHtml(minTemp)}</span>
          </span>
          <span class="f-day-rain">💧 ${escapeHtml(rainChance)}%</span>
        </div>
      `;
    })
    .join("");

  els.modalBody.innerHTML = `
    <div class="weather-hero-card">
      <div class="weather-main-left">
        <span class="weather-emoji" aria-hidden="true">${meta.icon}</span>
        <div>
          <div class="weather-temp">${escapeHtml(formatTemp(current.temperature_2m))}</div>
          <div class="weather-cond">${escapeHtml(meta.label)}</div>
        </div>
      </div>
      <div class="weather-main-right">
        <span>Feels like <strong>${escapeHtml(formatTemp(current.apparent_temperature))}</strong></span>
        <span>Timezone: <strong>${escapeHtml(weather.timezone || "Auto")}</strong></span>
        <span>Updated: <strong>${escapeHtml(formatTime(current.time))} local</strong></span>
      </div>
    </div>

    <div class="weather-metrics-grid">
      <div class="metric-tile">
        <span class="metric-label">Humidity</span>
        <span class="metric-val">${escapeHtml(current.relative_humidity_2m ?? "--")}%</span>
        <span class="metric-sub">Relative moisture</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Wind</span>
        <span class="metric-val">${escapeHtml(current.wind_speed_10m ?? "--")} km/h</span>
        <span class="metric-sub">Direction: ${escapeHtml(windDir || "--")} (${escapeHtml(current.wind_direction_10m ?? "--")}°)</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Precipitation</span>
        <span class="metric-val">${escapeHtml(current.precipitation ?? 0)} mm</span>
        <span class="metric-sub">Rain chance: ${escapeHtml(todayRainProb)}%</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Cloud Cover</span>
        <span class="metric-val">${escapeHtml(current.cloud_cover ?? "--")}%</span>
        <span class="metric-sub">Max UV Index: ${escapeHtml(todayUv)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Pressure</span>
        <span class="metric-val">${escapeHtml(current.surface_pressure ?? "--")} hPa</span>
        <span class="metric-sub">Surface atmospheric</span>
      </div>
      <div class="metric-tile">
        <span class="metric-label">Daylight</span>
        <span class="metric-val">${escapeHtml(todaySunrise)} / ${escapeHtml(todaySunset)}</span>
        <span class="metric-sub">Sunrise &amp; Sunset</span>
      </div>
    </div>

    <div>
      <h3 class="forecast-heading">5-Day Outlook (${escapeHtml(coords.source)})</h3>
      <div class="forecast-strip">${forecastHtml}</div>
    </div>
  `;
}

async function openWeatherModal(country) {
  const coords = getCoordinates(country);
  const commonName = country.commonName || "Country";

  state.activeModalCountry = { country, coords };
  state.activeModalWeather = null;

  els.modalFlag.src = country.flagUrl;
  els.modalFlag.alt = `Flag of ${commonName}`;
  els.modalCountryName.textContent = `${commonName} — Weather Details`;
  els.modalLocationSub.textContent = coords
    ? `${coords.source} · Lat ${coords.lat.toFixed(2)}, Lon ${coords.lon.toFixed(2)}`
    : "Coordinates unavailable";

  els.modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  if (!coords) {
    els.modalBody.innerHTML = `
      <div class="status-box error">
        Coordinates are unavailable for ${escapeHtml(commonName)}, so weather data cannot be retrieved.
      </div>
    `;
    return;
  }

  els.modalBody.innerHTML = `
    <div class="modal-loading">
      <div class="spinner" aria-hidden="true"></div>
      <p>Fetching live meteorological data from Open-Meteo...</p>
    </div>
  `;

  try {
    const weather = await fetchWeather(coords.lat, coords.lon);
    state.activeModalWeather = weather;
    renderWeatherModalBody(country, weather, coords);
  } catch (err) {
    els.modalBody.innerHTML = `
      <div class="status-box error">
        Unable to load weather details: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

function closeWeatherModal() {
  els.modal.classList.add("hidden");
  document.body.style.overflow = "";
  state.activeModalCountry = null;
  state.activeModalWeather = null;
}

function initTheme() {
  const saved = localStorage.getItem("terracast_theme");
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme", theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("terracast_theme", next);
}

function bindEvents() {
  els.searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    searchCountries(els.countryInput.value);
  });

  els.countryInput.addEventListener("input", () => {
    els.clearSearch.classList.toggle("hidden", !els.countryInput.value.trim());
  });

  els.clearSearch.addEventListener("click", () => {
    els.countryInput.value = "";
    els.clearSearch.classList.add("hidden");
    els.countryInput.focus();
    els.regionFilter.value = "all";
    state.activeRegion = "all";
    fetchFeaturedCountries();
  });

  els.quickChips.forEach((chip) => {
    chip.addEventListener("click", () => {
      const country = chip.dataset.country;
      els.countryInput.value = country;
      els.clearSearch.classList.remove("hidden");
      els.regionFilter.value = "all";
      state.activeRegion = "all";
      searchCountries(country);
    });
  });

  els.regionFilter.addEventListener("change", () => {
    const region = els.regionFilter.value;
    state.activeRegion = region;

    if (!state.activeQuery) {
      if (region === "all") {
        fetchFeaturedCountries();
      } else {
        fetchRegionCountries(region);
      }
    } else {
      applyRegionFilter();
    }
  });

  els.resetBtn.addEventListener("click", () => {
    els.countryInput.value = "";
    els.clearSearch.classList.add("hidden");
    els.regionFilter.value = "all";
    state.activeRegion = "all";
    fetchFeaturedCountries();
  });

  els.countriesGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-weather-index]");
    if (!btn) return;
    const idx = Number(btn.dataset.weatherIndex);
    const country = state.filteredCountries[idx];
    if (country) {
      openWeatherModal(country);
    }
  });

  els.closeModal.addEventListener("click", closeWeatherModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) {
      closeWeatherModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.modal.classList.contains("hidden")) {
      closeWeatherModal();
    }
  });

  els.unitButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const unit = btn.dataset.unit;
      if (!unit || unit === state.unit) return;
      state.unit = unit;
      els.unitButtons.forEach((b) => {
        const isActive = b.dataset.unit === unit;
        b.classList.toggle("active", isActive);
        b.setAttribute("aria-pressed", String(isActive));
      });
      if (state.activeModalCountry && state.activeModalWeather) {
        renderWeatherModalBody(
          state.activeModalCountry.country,
          state.activeModalWeather,
          state.activeModalCountry.coords
        );
      }
    });
  });

  els.themeToggle.addEventListener("click", toggleTheme);
}

initTheme();
bindEvents();
fetchFeaturedCountries();
