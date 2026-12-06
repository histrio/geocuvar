(() => {
    const element = document.getElementById("activity-map");
    const data = document.getElementById("activity-data");
    if (!element || !data || !window.L) return;

    const map = L.map(element, { scrollWheelZoom: false }).setView([42.7, 19.35], 8);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);

    const count = document.getElementById("heatmap-count");
    const controls = [...document.querySelectorAll("[data-days]")];
    let changesets;
    const HeatSurface = L.Layer.extend({
        initialize(points) {
            this.points = points;
        },
        onAdd(leafletMap) {
            this.map = leafletMap;
            this.canvas = L.DomUtil.create("canvas", "activity-heat-surface");
            this.canvas.style.pointerEvents = "none";
            leafletMap.getPanes().overlayPane.appendChild(this.canvas);
            leafletMap.on("moveend zoomend resize", this.redraw, this);
            this.redraw();
        },
        onRemove(leafletMap) {
            leafletMap.off("moveend zoomend resize", this.redraw, this);
            this.canvas.remove();
        },
        setPoints(points) {
            this.points = points;
            this.redraw();
        },
        redraw() {
            if (!this.map || !this.canvas) return;
            const size = this.map.getSize();
            const origin = this.map.containerPointToLayerPoint([0, 0]);
            this.canvas.width = size.x;
            this.canvas.height = size.y;
            L.DomUtil.setPosition(this.canvas, origin);

            const context = this.canvas.getContext("2d", { willReadFrequently: true });
            const radius = 25;
            const stamp = document.createElement("canvas");
            stamp.width = stamp.height = radius * 2;
            const stampContext = stamp.getContext("2d");
            const gradient = stampContext.createRadialGradient(radius, radius, 0, radius, radius, radius);
            gradient.addColorStop(0, "rgba(0, 0, 0, 1)");
            gradient.addColorStop(0.35, "rgba(0, 0, 0, 0.65)");
            gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
            stampContext.fillStyle = gradient;
            stampContext.fillRect(0, 0, stamp.width, stamp.height);

            context.globalCompositeOperation = "lighter";
            this.points.forEach((point) => {
                const position = this.map.latLngToContainerPoint([point.lat, point.lon]);
                context.globalAlpha = 0.2 + point.intensity * 0.8;
                context.drawImage(stamp, position.x - radius, position.y - radius);
            });
            context.globalAlpha = 1;

            const image = context.getImageData(0, 0, size.x, size.y);
            const pixels = image.data;
            for (let index = 0; index < pixels.length; index += 4) {
                const strength = pixels[index + 3] / 255;
                if (strength < 0.025) continue;
                const colour = heatColour(Math.min(1, strength));
                pixels[index] = colour[0];
                pixels[index + 1] = colour[1];
                pixels[index + 2] = colour[2];
                pixels[index + 3] = Math.min(210, pixels[index + 3]);
            }
            context.putImageData(image, 0, 0);
        }
    });

    function heatColour(value) {
        const stops = [[70, 119, 145], [208, 164, 60], [184, 70, 53], [112, 32, 43]];
        const position = value * (stops.length - 1);
        const lower = Math.floor(position);
        const upper = Math.min(lower + 1, stops.length - 1);
        const fraction = position - lower;
        return stops[lower].map((channel, index) => Math.round(channel + (stops[upper][index] - channel) * fraction));
    }

    const heatSurface = new HeatSurface([]).addTo(map);

    function render(days) {
        const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
        const active = changesets.filter((changeset) => Date.parse(changeset.date) >= cutoff);
        const cells = new Map();
        const cellSize = 0.05;

        active.forEach((changeset) => {
            const [minLon, minLat, maxLon, maxLat] = changeset.bbox;
            const lat = (minLat + maxLat) / 2;
            const lon = (minLon + maxLon) / 2;
            const latCell = Math.floor(lat / cellSize);
            const lonCell = Math.floor(lon / cellSize);
            const key = `${latCell}:${lonCell}`;
            cells.set(key, (cells.get(key) || 0) + 1);
        });

        const maximum = Math.max(...cells.values(), 1);
        const points = [];
        cells.forEach((value, key) => {
            const [latCell, lonCell] = key.split(":").map(Number);
            points.push({
                lat: (latCell + 0.5) * cellSize,
                lon: (lonCell + 0.5) * cellSize,
                intensity: value / maximum
            });
        });
        heatSurface.setPoints(points);
        count.textContent = `${active.length.toLocaleString()} changesets · ${cells.size} cells`;
    }

    try {
        changesets = JSON.parse(data.textContent);
        render(90);
        controls.forEach((control) => control.addEventListener("click", () => {
            controls.forEach((button) => {
                const selected = button === control;
                button.classList.toggle("is-active", selected);
                button.setAttribute("aria-pressed", String(selected));
            });
            render(Number(control.dataset.days));
        }));
    } catch {
        count.textContent = "Could not load activity data";
    }
})();
