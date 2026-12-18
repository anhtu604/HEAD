// Ô năm-tháng do EmbedData cung cấp, đã lọc theo địa bàn và nhóm đang chọn.
function monthlyCharts(charts, cells, months, year, risks) {
    const unknown = "Không rõ", other = "Các đối tượng khác", hetero = "Tình dục khác giới";
    const keys = months.map(m => year + "-" + m);
    const total = values => keys.reduce((sum, key) => sum + (values[key] || 0), 0);
    function area(id, title, source, groups, colors, classify = name => name) {
        const rows = keys.map(key => {
            const row = new Map();
            for (const [name, count] of Object.entries(source?.[key] || {})) {
                const group = classify(name);
                const label = groups.includes(group) ? group : unknown;
                row.set(label, (row.get(label) || 0) + count);
            }
            return row;
        });
        charts[id] = {
            id, type: "area", title: title + " theo tháng, năm " + year,
            labels: months.map(m => "Tháng " + m),
            series: [...groups, unknown].map((name, i) => ({
                name, color: name === unknown ? O.grey : colors[i], data: rows.map(row => row.get(name) || 0)
            })).filter(series => series.data.some(Boolean))
        };
    }
    delete charts.trend;
    area("sexNew", "Ca mới theo giới tính", cells.sx, ["Nam", "Nữ"], [O.blue, O.magenta]);
    area("ageChart", "Ca mới theo nhóm tuổi", cells.ag, ht, dt(ht.length));
    area("routeChart", "Ca mới theo đường lây", cells.rt, qt.filter(g => g !== unknown), qt.map(g => ln[g]));
    area("deadAge", "Tử vong theo nhóm tuổi", cells.da, ot, dt(ot.length));
    if (cells.unknown) charts.deadAge.warning = cells.unknown.toLocaleString("vi-VN") + " ca tử vong không rõ ngày, không xếp được theo tháng";
    const rest = "Các nhóm còn lại";
    area("riskTrend", "Ca mới theo nhóm đối tượng", cells.rk, [hetero, "MSM", rest],
        [O.orange, O.aqua, O.violet], g => g === unknown || g === "MSM" ? g : g.includes(hetero) ? hetero : rest);
    const top = Q(risks).map(([g]) => g).filter(g => g !== unknown && g !== other).slice(0, 5);
    area("riskTrend2", "Ca mới theo nhóm đối tượng", cells.rk, [...top, other],
        [O.blue, O.orange, O.aqua, O.magenta, O.violet, O.navy], g => g === unknown || top.includes(g) ? g : other);
    const places = Object.entries(cells.nyC).map(([key, counts]) => [key, total(counts)])
        .filter(([key, count]) => count && U(key) !== "Không xác định")
        .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "vi")).slice(0, 5);
    charts.communeTrend = {
        id: "communeTrend", type: "hbar", title: "Xã, phường có nhiều ca mới nhất trong kỳ",
        labels: places.map(([key]) => n.vien ? key.replace("|", " · ") : U(key)),
        series: [{name: "Mới phát hiện", color: V.total, data: places.map(([, count]) => count)}]
    };
}

function monthlySvg(chart) {
    const note = chart.warning ? '<div class="hx-wnote">' + q(chart.warning) + '</div>' : "";
    if (!chart.series.length) return xt(chart) + note;
    const sums = chart.labels.map((_, i) => chart.series.reduce((sum, row) => sum + row.data[i], 0));
    const height = 200 / Math.max(1, ...sums);
    const x = i => 30 + 600 * i / Math.max(1, sums.length - 1);
    const base = sums.map(() => 235);
    let svg = '<svg viewBox="0 0 660 275" style="width:100%" font-size="13">';
    for (const row of chart.series) {
        const points = base.map((y, i) => x(i) + "," + y).reverse();
        base.forEach((_, i) => base[i] -= row.data[i] * height);
        points.push(...base.map((y, i) => x(i) + "," + y));
        if (base.length === 1) points.push("630," + base[0], "630," + (base[0] + row.data[0] * height));
        svg += '<polygon fill="' + row.color + '" points="' + points.join(" ") + '"><title>' + q(row.name + ": " + row.data.join(", ")) + '</title></polygon>';
    }
    chart.labels.forEach((label, i) => {
        svg += `<text text-anchor="middle" x="${x(i)}" y="257">${q(label)}</text><text text-anchor="middle" x="${x(i)}" y="${base[i]-6}">${sums[i]}</text>`;
    });
    return svg + '</svg>' + chart.series.map(row => `<span style="margin-right:12px"><b style="color:${row.color}">■</b> ${q(row.name)}</span>`).join("") + note;
}
