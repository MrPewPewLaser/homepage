// Weather module

// One value in a weather row: an icon and its text, kept on one line.
function weatherItem(icon, title, text) {
  return '<span class="whitespace-nowrap"><i class="fas ' + icon + ' mr-0.5 text-muted" title="' + title + '"></i> ' + text + '</span>';
}

async function refreshWeather() {
  try {
    // Get saved location from localStorage
    let weatherUrl = "/api/weather";
    let locationName = "";
    try {
      const savedLoc = window.loadFromStorage('weatherLocation');
      if (savedLoc) {
        const loc = typeof savedLoc === 'string' ? JSON.parse(savedLoc) : savedLoc;
        weatherUrl += "?lat=" + loc.latitude + "&lon=" + loc.longitude;
        locationName = loc.name || "";
      }
    } catch (e) {}

    // Update location display
    const locationEl = document.getElementById("weatherLocation");
    if (locationEl) {
      locationEl.textContent = locationName ? "• " + locationName : "";
    }

    const res = await fetch(weatherUrl, {cache:"no-store"});
    const j = await res.json();

    // Now - current weather
    if (j.current) {
      // Icons are provided by backend
      const nowIcon = j.current.icon || 'fa-question';
      const nowDesc = j.current.iconDescription || 'Unknown';
      const nowIconEl = document.getElementById("weatherNowIcon");
      if (nowIconEl) {
        nowIconEl.innerHTML = '<i class="fas ' + nowIcon + '" title="' + nowDesc + '"></i>';
        nowIconEl.setAttribute('title', nowDesc);
      }
      const nowDataEl = document.getElementById("weatherNowData");
      if (nowDataEl) {
        const items = [];
        
        // Wrap each icon+value pair in a span to prevent breaking
        items.push(weatherItem('fa-thermometer-half', 'Temperature', j.current.temperature.toFixed(0) + (j.current.tempUnit || '°C')));
        items.push(weatherItem('fa-tint', 'Humidity', j.current.humidity.toFixed(0) + '%'));
        items.push(weatherItem('fa-wind', 'Wind', j.current.windSpeed.toFixed(0) + (j.current.windUnit || ' km/h')));
        
        if (j.current.feelsLike !== undefined) {
          items.push(weatherItem('fa-hand-holding', 'Feels like', j.current.feelsLike.toFixed(0) + '°'));
        }
        if (j.current.pressure !== undefined) {
          items.push(weatherItem('fa-compress-arrows-alt', 'Pressure', j.current.pressure.toFixed(0) + ' hPa'));
        }
        if (j.current.windDirection !== undefined) {
          const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
          const dir = dirs[Math.round(j.current.windDirection / 22.5) % 16];
          items.push(weatherItem('fa-compass', 'Wind direction', dir + ' (' + j.current.windDirection + '°)'));
        }
        if (j.current.uvIndex !== undefined) {
          items.push(weatherItem('fa-sun', 'UV Index', j.current.uvIndex.toFixed(0)));
        }
        if (j.current.precipitationProb !== undefined) {
          items.push(weatherItem('fa-cloud-rain', 'Precipitation', j.current.precipitationProb.toFixed(0) + '%'));
        }
        if (j.current.cloudCover !== undefined) {
          items.push(weatherItem('fa-cloud', 'Cloud cover', j.current.cloudCover.toFixed(0) + '%'));
        }
        if (j.current.visibility !== undefined) {
          items.push(weatherItem('fa-eye', 'Visibility', j.current.visibility.toFixed(1) + ' km'));
        }
        if (j.current.dewPoint !== undefined) {
          items.push(weatherItem('fa-droplet', 'Dew point', j.current.dewPoint.toFixed(0) + '°'));
        }

        nowDataEl.innerHTML = items.join(' • ');
      }
    } else {
      const nowIconEl = document.getElementById("weatherNowIcon");
      if (nowIconEl) {
        nowIconEl.innerHTML = "—";
        nowIconEl.removeAttribute('title');
      }
      const nowDataEl = document.getElementById("weatherNowData");
      if (nowDataEl) {
        nowDataEl.textContent = j.summary || "—";
      }
    }

    // Today
    if (j.today) {
      // Use icon from backend if available, fallback to client-side mapping
      const todayIcon = j.today.icon || 'fa-question';
      const todayDesc = j.today.iconDescription || 'Unknown';
      const todayIconEl = document.getElementById("weatherTodayIcon");
      if (todayIconEl) {
        todayIconEl.innerHTML = '<i class="fas ' + todayIcon + '" title="' + todayDesc + '"></i>';
        todayIconEl.setAttribute('title', todayDesc);
      }
      const todayDataEl = document.getElementById("weatherTodayData");
      if (todayDataEl) {
        const items = [];
        
        // Wrap each icon+value pair in a span to prevent breaking
        items.push(weatherItem('fa-temperature-high', 'High', j.today.tempMax.toFixed(0) + '°'));
        items.push(weatherItem('fa-temperature-low', 'Low', j.today.tempMin.toFixed(0) + '°'));
        
        if (j.today.precipitationProb !== undefined) {
          items.push(weatherItem('fa-cloud-rain', 'Precipitation', j.today.precipitationProb.toFixed(0) + '%'));
        }
        
        if (j.today.sunrise) {
          items.push(weatherItem('fa-sun', 'Sunrise', j.today.sunrise));
        }
        
        if (j.today.sunset) {
          items.push(weatherItem('fa-moon', 'Sunset', j.today.sunset));
        }
        
        // UV Index Max - available in daily (and current has UV Index)
        if (j.today.uvIndexMax !== undefined && j.current && j.current.uvIndex !== undefined) {
          items.push(weatherItem('fa-sun', 'UV Index Max', j.today.uvIndexMax.toFixed(0)));
        }
        
        todayDataEl.innerHTML = items.join(' • ');
      }

      // Hide details section since everything is in the main data line
      const todayDetailsEl = document.getElementById("weatherTodayDetails");
      if (todayDetailsEl) {
        todayDetailsEl.style.display = 'none';
      }
    } else {
      const todayIconEl = document.getElementById("weatherTodayIcon");
      if (todayIconEl) {
        todayIconEl.innerHTML = "—";
        todayIconEl.removeAttribute('title');
      }
      const todayDataEl = document.getElementById("weatherTodayData");
      if (todayDataEl) {
        todayDataEl.textContent = "—";
      }
    }

    // Tomorrow
    if (j.tomorrow) {
      // Use icon from backend if available, fallback to client-side mapping
      const tomorrowIcon = j.tomorrow.icon || 'fa-question';
      const tomorrowDesc = j.tomorrow.iconDescription || 'Unknown';
      const tomorrowIconEl = document.getElementById("weatherTomorrowIcon");
      if (tomorrowIconEl) {
        tomorrowIconEl.innerHTML = '<i class="fas ' + tomorrowIcon + '" title="' + tomorrowDesc + '"></i>';
        tomorrowIconEl.setAttribute('title', tomorrowDesc);
      }
      const tomorrowDataEl = document.getElementById("weatherTomorrowData");
      if (tomorrowDataEl) {
        const items = [];
        
        // Wrap each icon+value pair in a span to prevent breaking
        items.push(weatherItem('fa-temperature-high', 'High', j.tomorrow.tempMax.toFixed(0) + '°'));
        items.push(weatherItem('fa-temperature-low', 'Low', j.tomorrow.tempMin.toFixed(0) + '°'));
        
        if (j.tomorrow.precipitationProb !== undefined) {
          items.push(weatherItem('fa-cloud-rain', 'Precipitation', j.tomorrow.precipitationProb.toFixed(0) + '%'));
        }
        
        if (j.tomorrow.sunrise) {
          items.push(weatherItem('fa-sun', 'Sunrise', j.tomorrow.sunrise));
        }
        
        if (j.tomorrow.sunset) {
          items.push(weatherItem('fa-moon', 'Sunset', j.tomorrow.sunset));
        }
        
        // UV Index Max - available in daily (and current has UV Index)
        if (j.tomorrow.uvIndexMax !== undefined && j.current && j.current.uvIndex !== undefined) {
          items.push(weatherItem('fa-sun', 'UV Index Max', j.tomorrow.uvIndexMax.toFixed(0)));
        }
        
        tomorrowDataEl.innerHTML = items.join(' • ');
      }

      // Hide details section since everything is in the main data line
      const tomorrowDetailsEl = document.getElementById("weatherTomorrowDetails");
      if (tomorrowDetailsEl) {
        tomorrowDetailsEl.style.display = 'none';
      }
    } else {
      const tomorrowIconEl = document.getElementById("weatherTomorrowIcon");
      if (tomorrowIconEl) {
        tomorrowIconEl.innerHTML = "—";
        tomorrowIconEl.removeAttribute('title');
      }
      const tomorrowDataEl = document.getElementById("weatherTomorrowData");
      if (tomorrowDataEl) {
        tomorrowDataEl.textContent = "—";
      }
    }

    window.startTimer("weather");
  } catch(err) {
    if (window.debugError) window.debugError('weather', "Error refreshing weather:", err);
  }
}

// Export to window
window.refreshWeather = refreshWeather;
