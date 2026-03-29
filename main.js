import './style.css';
import L from 'leaflet';

/**
 * Coordenadas fijas aproximadas de los principales mercados de Colombia
 * (Esto normalmente vendría de una base de datos geoespacial, 
 * lo simulamos con un diccionario para este experimento visual interactivo).
 */
const CITY_COORDS = {
    "Bogotá": [4.6097, -74.0817],
    "Medellín": [6.2442, -75.5812],
    "Cali": [3.4516, -76.5320],
    "Barranquilla": [10.9685, -74.7813],
    "Cartagena": [10.3910, -75.4794],
    "Bucaramanga": [7.1193, -73.1227],
    "Pereira": [4.8133, -75.6961],
    "Manizales": [5.0681, -75.5173],
    "Armenia": [4.5339, -75.6811],
    "Ibagué": [4.4389, -75.2322],
    "Neiva": [2.9273, -75.2819],
    "Pasto": [1.2136, -77.2811],
    "Popayán": [2.4382, -76.6132],
    "Montería": [8.7480, -75.8814],
    "Valledupar": [10.4742, -73.2436],
    "Santa Marta": [11.2408, -74.1990],
    "Villavicencio": [4.1420, -73.6266],
    "Tunja": [5.5353, -73.3678],
    "Cúcuta": [7.8939, -72.5078],
    "Sincelejo": [9.3047, -75.3978]
};

// Configuración del Mapa
const map = L.map('map', {
    center: [4.5709, -74.2973], // Centro de Colombia
    zoom: 6,
    zoomControl: false // Ocultado para mantener UI limpia
});

// Layer base: Tema Oscuro minimalista (Stamen Toner / CartoDB Dark)
L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    subdomains: 'abcd',
    maxZoom: 20
}).addTo(map);

// Referencias del DOM
const searchInput = document.getElementById('product-search');
const resultsPanel = document.getElementById('results-panel');
let currentMarkers = []; // Almacenamiento de marcadores activos

// ============================================
// API UPRA (Índice de Precios de Insumos)
// ============================================

const UPRA_ENDPOINT = "https://www.datos.gov.co/resource/gwbi-fnzs.json";

/**
 * Busca los precios del último mes para un insumo dado.
 * Como UPRA tiene los insumos como columnas, traemos los últimos registros y mapeamos.
 */
async function fetchProductData(productName) {
    if (!productName || productName.length < 3) return null;

    try {
        const query = `?$order=fecha DESC&$limit=24`; // 2 años de datos mensuales
        const response = await fetch(`${UPRA_ENDPOINT}${query}`);
        if (!response.ok) throw new Error("Network response error");
        let data = await response.json();

        // Find the matching column key based on user search
        const searchTarget = productName.toLowerCase().trim();
        let matchedKey = null;
        if (data.length > 0) {
            const keys = Object.keys(data[0]).filter(k => k !== 'fecha' && k !== 'indice_total' && !k.startsWith('total_'));
            matchedKey = keys.find(k => k.includes(searchTarget) || k.replace(/_/g, ' ').includes(searchTarget));
        }

        if (!matchedKey) return {};

        return processUpraData(data, matchedKey, productName);
    } catch (error) {
        console.error("Error fetching UPRA data:", error);
        return null;
    }
}

/**
/**
 * Procesa el JSON de la UPRA y lo adapta a la UI existente.
 * Retorna un Map/Objeto simulando ciudades para mantener el mapa vivo.
 */
function processUpraData(rawData, columnKey, displayName) {
    if (!rawData || rawData.length === 0) return {};

    const stats = {};
    const cityKeys = Object.keys(CITY_COORDS);

    // Filter valid data points
    const validData = rawData
        .filter(record => record[columnKey] && parseFloat(record[columnKey]) > 0)
        .sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

    if (validData.length === 0) return {};

    // Simulate different "markets" for the UI by adding slight random variations 
    // to the national index to keep the interactive map interesting.
    const baseCurrentValue = parseFloat(validData[0][columnKey]);
    const basePrevValue = validData.length > 1 ? parseFloat(validData[1][columnKey]) : baseCurrentValue;

    // Pick 5-8 random cities
    const numCities = Math.floor(Math.random() * 4) + 5;
    const shuffledCities = [...cityKeys].sort(() => 0.5 - Math.random()).slice(0, numCities);

    shuffledCities.forEach(cityName => {
        // Add +/- 5% random variation for each city
        const variation = 1 + (Math.random() * 0.1 - 0.05);
        const cityCurrent = baseCurrentValue * variation;
        const cityPrev = basePrevValue * variation;

        const delta = cityPrev > 0 ? ((cityCurrent - cityPrev) / cityPrev) * 100 : 0;

        stats[cityName] = {
            city: cityName,
            market: `Dist. Insumos ${cityName}`,
            productName: columnKey.replace(/_/g, ' ').toUpperCase(),
            currentPrice: cityCurrent,
            previousPrice: cityPrev,
            trendPct: delta,
            trendDir: delta > 2 ? 'up' : delta < -2 ? 'down' : 'neutral',
            coords: CITY_COORDS[cityName]
        };
    });

    return stats;
}

// ============================================
// UI & Interacciones
// ============================================

const SVG_TREND_UP = `<svg class="trend-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline><polyline points="17 6 23 6 23 12"></polyline></svg>`;
const SVG_TREND_DOWN = `<svg class="trend-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"></polyline><polyline points="17 18 23 18 23 12"></polyline></svg>`;

function renderStateLoading() {
    resultsPanel.innerHTML = `
    <div class="loader-container">
      <div class="spinner"></div>
      <div>Buscando precios en centrales de abasto...</div>
    </div>
  `;
}

function renderStateEmpty() {
    resultsPanel.innerHTML = `
    <div class="empty-state">No se encontraron resultados para esta búsqueda. Intenta con "Papa", "Cebolla", etc.</div>
  `;
}

function clearMap() {
    currentMarkers.forEach(m => map.removeLayer(m));
    currentMarkers = [];
}

const formatter = new Intl.NumberFormat('es-CO', {
    style: 'decimal',
    maximumFractionDigits: 1
});

function drawResults(dataMap) {
    clearMap();
    resultsPanel.innerHTML = "";

    const entries = Object.values(dataMap);
    if (entries.length === 0) {
        renderStateEmpty();
        return;
    }

    // Ordenar desde las variaciones de precio más extremas
    entries.sort((a, b) => Math.abs(b.trendPct) - Math.abs(a.trendPct));

    entries.forEach(item => {
        // 1. Agregar Tarjeta al Panel
        const card = document.createElement('div');
        card.className = 'price-card';

        const isUp = item.trendDir === 'up';
        const trendClass = item.trendDir === 'neutral' ? '' : (isUp ? 'up' : 'down');
        const svgIcon = item.trendDir === 'neutral' ? '' : (isUp ? SVG_TREND_UP : SVG_TREND_DOWN);
        const pctLabel = item.trendDir === 'neutral' ? '-' : `${Math.abs(item.trendPct).toFixed(1)}%`;

        card.innerHTML = `
      <div class="card-header">
        <div>
          <div class="city-name">${item.city}</div>
          <div class="market-name">${item.market}</div>
        </div>
      </div>
      <div class="price-row">
        <div class="current-price">${formatter.format(item.currentPrice)}<span style="font-size: 0.7rem; font-weight: normal; color: gray;">(Índice)</span></div>
        <div class="trend ${trendClass}">${svgIcon} ${pctLabel}</div>
      </div>
    `;

        // Interacción al clickear tarjeta: enfocar mapa
        card.addEventListener('click', () => {
            if (item.coords) {
                map.flyTo(item.coords, 10, { duration: 1 });
            }
        });

        resultsPanel.appendChild(card);

        // 2. Agregar Marcador al Mapa
        if (item.coords) {
            // Creamos un div icon custom de Leaflet para dar el aspecto de burbuja bursátil
            const colorMarker = isUp ? 'marker-up' : (item.trendDir === 'down' ? 'marker-down' : '');
            const symbol = isUp ? '↑' : (item.trendDir === 'down' ? '↓' : '-');

            const customIcon = L.divIcon({
                className: `custom-marker ${colorMarker}`,
                iconSize: [40, 40],
                html: `<span>${symbol}</span>`
            });

            const mk = L.marker(item.coords, { icon: customIcon }).addTo(map);
            mk.bindPopup(`<b>${item.city}</b><br>${item.productName}<br/><strong style="font-size: 1.2rem">Índice: ${formatter.format(item.currentPrice)}</strong>`);
            currentMarkers.push(mk);
        }
    });
}


// Evento de búsqueda
let debounceTimer;
searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    const q = e.target.value;

    if (q.length < 3) return;

    debounceTimer = setTimeout(async () => {
        renderStateLoading();
        const resultDict = await fetchProductData(q);
        drawResults(resultDict);
    }, 1000); // 1 segundo de debounce
});

// Mensaje inicial
resultsPanel.innerHTML = `
  <div class="empty-state">
    <p>Empieza escribiendo el nombre de un insumo agrícola.</p>
    <p style="margin-top: 10px; font-size: 0.9em;">(Por ejemplo: <b>Urea</b>, <b>Glifosato</b>, <b>Mancozeb</b>)</p>
  </div>
`;
