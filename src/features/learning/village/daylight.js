const { PI, sin, cos, asin, atan2, min, max } = Math;
const rad = PI / 180;
const minute = 60000;
const smooth = (a, b, x) => {
    const f = max(0, min(1, (x - a) / (b - a)));
    return f * f * (3 - 2 * f);
};

// Civil time is enough for an approximate cycle when the timezone doesn't
// identify a useful reference city. Never prompt for a location on page load.
export function referenceLocation(zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
    if (zone === 'Asia/Taipei') return { latitude: 25.04, longitude: 121.56, label: '台北' };
    return { label: '裝置時間估算' };
}

// NOAA fractional-year approximation. UTC plus longitude gives solar time
// without assuming a fixed local UTC offset. Elevation is geometric, in degrees.
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF
export function daylight(now, location = referenceLocation()) {
    const date = new Date(now),
        year = date.getUTCFullYear();
    const start = Date.UTC(year, 0, 1);
    const gamma = (2 * PI * (now - start - 12 * 60 * minute)) / (Date.UTC(year + 1, 0, 1) - start);
    const correction = 229.18 * (0.000075 + 0.001868 * cos(gamma) - 0.032077 * sin(gamma) - 0.014615 * cos(2 * gamma) - 0.040849 * sin(2 * gamma));
    const declination =
        0.006918 -
        0.399912 * cos(gamma) +
        0.070257 * sin(gamma) -
        0.006758 * cos(2 * gamma) +
        0.000907 * sin(2 * gamma) -
        0.002697 * cos(3 * gamma) +
        0.00148 * sin(3 * gamma);
    const approximate = !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude);
    const latitude = approximate ? 0 : location.latitude * rad;
    const solarMinutes = (now % 86400000) / minute + (approximate ? -date.getTimezoneOffset() : correction + 4 * location.longitude);
    const hour = (solarMinutes / 4 - 180) * rad;
    const vertical = sin(latitude) * sin(declination) + cos(latitude) * cos(declination) * cos(hour);
    const elevation = asin(min(1, max(-1, vertical))) / rad;
    const north = cos(latitude) * sin(declination) - sin(latitude) * cos(declination) * cos(hour);
    const west = cos(declination) * sin(hour);
    // Orient the outpost so sunset is over the mesas to the right of the market.
    const azimuth = atan2(north, west) + 0.39;
    const night = 1 - smooth(-9, 1.7, elevation);
    const day = smooth(0.2, 21, elevation);
    const phase = elevation <= -6 ? '夜晚' : elevation < 5 ? (sin(hour) < 0 ? '黎明' : '黃昏') : '白天';
    return { phase, elevation, azimuth, night, day, label: location.label, located: !!location.located };
}

export function watchDaylight(change) {
    let location = null,
        disposed = false,
        request = 0;
    function refresh() {
        if (!disposed) change(daylight(Date.now(), location ?? referenceLocation()));
    }
    const timer = setInterval(refresh, 30 * 1000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return {
        locate(done) {
            const id = ++request;
            const complete = (coords) => {
                if (disposed || id !== request) return;
                if (coords) {
                    location = {
                        latitude: Math.round(coords.latitude * 10) / 10,
                        longitude: Math.round(coords.longitude * 10) / 10,
                        label: '目前位置',
                        located: true
                    };
                    refresh();
                }
                done(Boolean(coords));
            };
            if (!navigator.geolocation) {
                complete(null);
                return;
            }
            navigator.geolocation.getCurrentPosition(
                (p) => complete(p.coords),
                () => complete(null),
                { enableHighAccuracy: false, timeout: 10000, maximumAge: 900000 }
            );
        },
        reset() {
            request++;
            location = null;
            refresh();
        },
        dispose() {
            disposed = true;
            location = null;
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('pageshow', refresh);
            window.removeEventListener('focus', refresh);
        }
    };
}
